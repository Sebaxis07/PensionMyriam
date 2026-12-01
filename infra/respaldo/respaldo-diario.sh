#!/usr/bin/env bash
# P-13 (cierre de entrega). Respaldo diario automático y verificado.
#
# Corre dentro del contenedor `respaldo` de infra/docker-compose.yml, que
# usa la misma imagen de Postgres y por lo tanto ya trae pg_dump y
# pg_restore. No monta el socket de Docker a propósito: darle a un
# contenedor acceso al demonio de Docker equivale a darle root del
# servidor, y este proyecto no puede permitirse eso por un respaldo.
# En vez de eso se conecta a Postgres por la red interna de Compose.
#
# Qué hace cada noche:
#   1. duerme hasta la hora configurada (RESPALDO_HORA, por defecto 02:30
#      de Santiago),
#   2. genera el volcado comprimido con pg_dump -Fc,
#   3. LO VERIFICA volviéndolo a leer con pg_restore --list, porque un
#      archivo que existe pero no se puede abrir no es un respaldo,
#   4. lo cifra si hay clave configurada,
#   5. registra la corrida en public.respaldo_ejecucion, que es lo que
#      vuelve medible el SLA-03,
#   6. borra los respaldos más viejos que RESPALDO_DIAS_RETENCION.
#
# Funciona igual en el equipo con Windows y en el Droplet: todo ocurre
# dentro del contenedor.
set -uo pipefail

ZONA="${RESPALDO_ZONA:-America/Santiago}"
HORA="${RESPALDO_HORA:-02:30}"
DIR="${RESPALDO_DIR:-/respaldos}"
RETENCION="${RESPALDO_DIAS_RETENCION:-14}"
PGHOST="${RESPALDO_PGHOST:-postgres}"
PGUSER="${RESPALDO_PGUSER:-supabase_admin}"
PGDATABASE="${RESPALDO_PGDATABASE:-postgres}"
export PGPASSWORD="${POSTGRES_PASSWORD:-}"
export TZ="$ZONA"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S %Z')] $*"; }

registrar() {
  # Deja la corrida en la bitácora. Si la base no responde, no se puede
  # registrar nada, pero el archivo ya existe: se avisa por el log y se
  # sigue, nunca se aborta el ciclo.
  local fecha="$1" archivo="$2" bytes="$3" resultado="$4" verificado="$5" cifrado="$6" detalle="$7"
  psql -h "$PGHOST" -U "$PGUSER" -d "$PGDATABASE" -v ON_ERROR_STOP=1 -q <<SQL || log "AVISO: no se pudo registrar la corrida en la bitácora."
insert into public.respaldo_ejecucion
  (fecha, terminado_en, archivo, tamano_bytes, resultado, verificado, cifrado, copia_externa, detalle)
values
  ('$fecha', now(), $(if [ -n "$archivo" ]; then echo "'$archivo'"; else echo "null"; fi),
   $(if [ -n "$bytes" ]; then echo "$bytes"; else echo "null"; fi),
   '$resultado', $verificado, $cifrado, false,
   $(if [ -n "$detalle" ]; then echo "'$(printf '%s' "$detalle" | sed "s/'/''/g")'"; else echo "null"; fi));
SQL
}

copiar_fuera_del_equipo() {
  # La copia a un destino externo (el Google Drive del equipo, por
  # ejemplo) necesita una credencial de rclone que no está en el
  # repositorio ni puede inventarse. Queda preparada y apagada: si el
  # equipo configura RCLONE_REMOTO y monta su rclone.conf, se activa sin
  # tocar este archivo.
  #
  # POR COMPLETAR POR EL EQUIPO: configurar RCLONE_REMOTO y el archivo
  # rclone.conf en el Droplet.
  local archivo="$1"
  if [ -z "${RCLONE_REMOTO:-}" ]; then
    return 1
  fi
  if ! command -v rclone >/dev/null 2>&1; then
    log "AVISO: RCLONE_REMOTO está configurado pero rclone no está instalado en la imagen."
    return 1
  fi
  rclone copy "$archivo" "$RCLONE_REMOTO" && return 0
  log "AVISO: la copia con rclone falló."
  return 1
}

respaldar_una_vez() {
  local fecha marca archivo bytes detalle verificado cifrado
  fecha="$(date '+%Y-%m-%d')"
  marca="$(date '+%Y%m%d-%H%M%S')"
  archivo="$DIR/respaldo-pension-myriam-${marca}.dump"
  verificado=false
  cifrado=false
  detalle=""

  mkdir -p "$DIR"
  log "Generando respaldo en $archivo ..."

  if ! pg_dump -h "$PGHOST" -U "$PGUSER" -d "$PGDATABASE" -Fc > "$archivo" 2>/tmp/respaldo.err; then
    detalle="pg_dump falló: $(head -c 400 /tmp/respaldo.err)"
    log "ERROR: $detalle"
    rm -f "$archivo"
    registrar "$fecha" "" "" "fallido" false false "$detalle"
    return 1
  fi

  bytes="$(stat -c %s "$archivo" 2>/dev/null || echo 0)"
  if [ "$bytes" -lt 1024 ]; then
    detalle="el volcado quedó en $bytes bytes, demasiado chico para ser válido"
    log "ERROR: $detalle"
    registrar "$fecha" "$archivo" "$bytes" "fallido" false false "$detalle"
    return 1
  fi

  # Verificación real: volver a leer el archivo. Esto es lo que separa
  # "se generó un archivo" de "hay un respaldo".
  if pg_restore --list "$archivo" > /dev/null 2>/tmp/verifica.err; then
    verificado=true
    log "Verificado: el volcado se puede leer de vuelta ($bytes bytes)."
  else
    detalle="el volcado no se pudo leer de vuelta: $(head -c 400 /tmp/verifica.err)"
    log "ERROR: $detalle"
    registrar "$fecha" "$archivo" "$bytes" "fallido" false false "$detalle"
    return 1
  fi

  # Cifrado opcional. Se usa age si está disponible (es lo que declara el
  # informe) y si no, openssl con una clave de paso, que viene en la
  # imagen. Sin clave configurada, el archivo queda sin cifrar y así se
  # registra, sin fingir lo contrario.
  if [ -n "${RESPALDO_CLAVE_PUBLICA_AGE:-}" ] && command -v age >/dev/null 2>&1; then
    if age -r "$RESPALDO_CLAVE_PUBLICA_AGE" -o "${archivo}.age" "$archivo"; then
      rm -f "$archivo"
      archivo="${archivo}.age"
      bytes="$(stat -c %s "$archivo" 2>/dev/null || echo 0)"
      cifrado=true
      log "Cifrado con age."
    else
      log "AVISO: el cifrado con age falló, queda el volcado sin cifrar."
    fi
  elif [ -n "${RESPALDO_CLAVE:-}" ]; then
    if openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:RESPALDO_CLAVE -in "$archivo" -out "${archivo}.enc"; then
      rm -f "$archivo"
      archivo="${archivo}.enc"
      bytes="$(stat -c %s "$archivo" 2>/dev/null || echo 0)"
      cifrado=true
      log "Cifrado con openssl."
    else
      log "AVISO: el cifrado con openssl falló, queda el volcado sin cifrar."
      rm -f "${archivo}.enc"
    fi
  else
    detalle="sin cifrar: no hay clave configurada (RESPALDO_CLAVE_PUBLICA_AGE o RESPALDO_CLAVE)"
    log "AVISO: $detalle"
  fi

  copiar_fuera_del_equipo "$archivo" || true

  registrar "$fecha" "$archivo" "$bytes" "ok" "$verificado" "$cifrado" "$detalle"
  log "Respaldo listo."

  # Retención: no dejar que el disco del Droplet se llene.
  find "$DIR" -name 'respaldo-pension-myriam-*' -type f -mtime "+$RETENCION" -print -delete 2>/dev/null || true
  return 0
}

segundos_hasta_la_hora() {
  local objetivo ahora
  objetivo="$(date -d "today $HORA" +%s 2>/dev/null)" || return 1
  ahora="$(date +%s)"
  if [ "$objetivo" -le "$ahora" ]; then
    objetivo="$(date -d "tomorrow $HORA" +%s)"
  fi
  echo $((objetivo - ahora))
}

log "Servicio de respaldo iniciado. Hora diaria: $HORA ($ZONA). Carpeta: $DIR. Retención: $RETENCION días."

# RESPALDO_AL_INICIAR=1 fuerza una corrida inmediata. Sirve para probar
# el servicio sin esperar a la madrugada.
if [ "${RESPALDO_AL_INICIAR:-0}" = "1" ]; then
  log "RESPALDO_AL_INICIAR=1: se corre uno de inmediato."
  respaldar_una_vez || true
fi

while true; do
  espera="$(segundos_hasta_la_hora)" || espera=86400
  log "Próximo respaldo en $espera segundos."
  sleep "$espera"
  respaldar_una_vez || log "La corrida de hoy falló. Se reintenta mañana a la misma hora."
done
