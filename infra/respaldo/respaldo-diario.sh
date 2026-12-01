#!/usr/bin/env bash
# P-13 y Punto 5 (cierre de entrega): respaldo diario automatico, cifrado por defecto y verificado.
#
# Corre dentro del contenedor `respaldo` de infra/docker-compose.yml (construido desde
# infra/respaldo/Dockerfile con pg_dump, pg_restore, age y rclone).
#
# Modos de ejecucion:
#   bash /opt/respaldo-diario.sh                        ciclo nocturno continuo
#   bash /opt/respaldo-diario.sh --probar-copia-externa verifica configuracion de rclone y falla claro si falta
set -uo pipefail

ZONA="${RESPALDO_ZONA:-America/Santiago}"
HORA="${RESPALDO_HORA:-02:30}"
DIR="${RESPALDO_DIR:-/respaldos}"
RETENCION="${RESPALDO_DIAS_RETENCION:-14}"
PGHOST="${RESPALDO_PGHOST:-postgres}"
PGUSER="${RESPALDO_PGUSER:-supabase_admin}"
PGDATABASE="${RESPALDO_PGDATABASE:-postgres}"
PERMITIR_SIN_CIFRAR="${RESPALDO_PERMITIR_SIN_CIFRAR:-0}"
RCLONE_CONFIG_RUTA="${RCLONE_CONFIG:-/root/.config/rclone/rclone.conf}"
export PGPASSWORD="${POSTGRES_PASSWORD:-}"
export TZ="$ZONA"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S %Z')] $*"; }

registrar() {
  local fecha="$1" archivo="$2" bytes="$3" resultado="$4" verificado="$5" cifrado="$6" copia_externa="$7" detalle="$8"
  psql -h "$PGHOST" -U "$PGUSER" -d "$PGDATABASE" -v ON_ERROR_STOP=1 -q <<SQL || log "AVISO: no se pudo registrar la corrida en la bitacora."
insert into public.respaldo_ejecucion
  (fecha, terminado_en, archivo, tamano_bytes, resultado, verificado, cifrado, copia_externa, detalle)
values
  ('$fecha', now(), $(if [ -n "$archivo" ]; then echo "'$archivo'"; else echo "null"; fi),
   $(if [ -n "$bytes" ]; then echo "$bytes"; else echo "null"; fi),
   '$resultado', $verificado, $cifrado, $copia_externa,
   $(if [ -n "$detalle" ]; then echo "'$(printf '%s' "$detalle" | sed "s/'/''/g")'"; else echo "null"; fi));
SQL
}

verificar_config_copia_externa() {
  if [ -z "${RCLONE_REMOTO:-}" ]; then
    log "ERROR: falta configurar RCLONE_REMOTO en infra/.env (ejemplo: gdrive:pension-miriam-respaldos)."
    return 1
  fi
  if ! command -v rclone >/dev/null 2>&1; then
    log "ERROR: rclone no esta instalado en la imagen del contenedor respaldo."
    return 1
  fi
  if [ ! -s "$RCLONE_CONFIG_RUTA" ] || ! grep -q '^\[' "$RCLONE_CONFIG_RUTA"; then
    log "ERROR: falta el archivo de credenciales rclone.conf en $RCLONE_CONFIG_RUTA (define RCLONE_CONFIG_HOST en infra/.env)."
    return 1
  fi
  return 0
}

copiar_fuera_del_equipo() {
  local archivo="$1"
  if ! verificar_config_copia_externa; then
    return 1
  fi
  if rclone --config "$RCLONE_CONFIG_RUTA" copy "$archivo" "$RCLONE_REMOTO"; then
    log "Copia externa completada en $RCLONE_REMOTO."
    return 0
  fi
  log "ERROR: la subida con rclone hacia $RCLONE_REMOTO fallo."
  return 1
}

if [ "${1:-}" = "--probar-copia-externa" ]; then
  verificar_config_copia_externa || exit 1
  rclone --config "$RCLONE_CONFIG_RUTA" lsd "$RCLONE_REMOTO" >/dev/null 2>&1 || {
    log "ERROR: no se pudo listar el destino remoto $RCLONE_REMOTO. Revisa la credencial OAuth en rclone.conf."
    exit 1
  }
  log "OK: conexion con destino externo $RCLONE_REMOTO verificada."
  exit 0
fi

respaldar_una_vez() {
  local fecha marca archivo bytes detalle verificado cifrado copia_externa
  fecha="$(date '+%Y-%m-%d')"
  marca="$(date +%Y%m%d-%H%M%S)"
  archivo="$DIR/respaldo-pension-myriam-${marca}.dump"
  verificado=false
  cifrado=false
  copia_externa=false
  detalle=""

  mkdir -p "$DIR"
  log "Generando respaldo en $archivo ..."

  if ! pg_dump -h "$PGHOST" -U "$PGUSER" -d "$PGDATABASE" -Fc > "$archivo" 2>/tmp/respaldo.err; then
    detalle="pg_dump fallo: $(head -c 400 /tmp/respaldo.err)"
    log "ERROR: $detalle"
    rm -f "$archivo"
    registrar "$fecha" "" "" "fallido" false false false "$detalle"
    return 1
  fi

  bytes="$(stat -c %s "$archivo" 2>/dev/null || echo 0)"
  if [ "$bytes" -lt 1024 ]; then
    detalle="el volcado quedo en $bytes bytes, demasiado chico para ser valido"
    log "ERROR: $detalle"
    rm -f "$archivo"
    registrar "$fecha" "$archivo" "$bytes" "fallido" false false false "$detalle"
    return 1
  fi

  if pg_restore --list "$archivo" > /dev/null 2>/tmp/verifica.err; then
    verificado=true
    log "Verificado: el volcado se puede leer de vuelta ($bytes bytes)."
  else
    detalle="el volcado no se pudo leer de vuelta: $(head -c 400 /tmp/verifica.err)"
    log "ERROR: $detalle"
    rm -f "$archivo"
    registrar "$fecha" "$archivo" "$bytes" "fallido" false false false "$detalle"
    return 1
  fi

  # Cifrado obligatorio por defecto (age preferido, openssl como respaldo).
  if [ -n "${RESPALDO_CLAVE_PUBLICA_AGE:-}" ]; then
    if ! command -v age >/dev/null 2>&1; then
      detalle="RESPALDO_CLAVE_PUBLICA_AGE esta definida pero age no esta instalado en la imagen"
      log "ERROR: $detalle"
      rm -f "$archivo"
      registrar "$fecha" "" "" "fallido" "$verificado" false false "$detalle"
      return 1
    fi
    if age -r "$RESPALDO_CLAVE_PUBLICA_AGE" -o "${archivo}.age" "$archivo"; then
      rm -f "$archivo"
      archivo="${archivo}.age"
      bytes="$(stat -c %s "$archivo" 2>/dev/null || echo 0)"
      cifrado=true
      log "Cifrado con age."
    else
      detalle="el cifrado con age fallo y se descarto el volcado sin cifrar"
      log "ERROR: $detalle"
      rm -f "$archivo" "${archivo}.age"
      registrar "$fecha" "" "" "fallido" "$verificado" false false "$detalle"
      return 1
    fi
  elif [ -n "${RESPALDO_CLAVE:-}" ]; then
    if openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:RESPALDO_CLAVE -in "$archivo" -out "${archivo}.enc"; then
      rm -f "$archivo"
      archivo="${archivo}.enc"
      bytes="$(stat -c %s "$archivo" 2>/dev/null || echo 0)"
      cifrado=true
      log "Cifrado con openssl."
    else
      detalle="el cifrado con openssl fallo y se descarto el volcado sin cifrar"
      log "ERROR: $detalle"
      rm -f "$archivo" "${archivo}.enc"
      registrar "$fecha" "" "" "fallido" "$verificado" false false "$detalle"
      return 1
    fi
  elif [ "$PERMITIR_SIN_CIFRAR" = "1" ]; then
    detalle="sin cifrar por configuracion explicita (RESPALDO_PERMITIR_SIN_CIFRAR=1)"
    log "AVISO: $detalle"
  else
    detalle="cifrado obligatorio: define RESPALDO_CLAVE_PUBLICA_AGE (recomendado) o RESPALDO_CLAVE en infra/.env"
    log "ERROR: $detalle"
    rm -f "$archivo"
    registrar "$fecha" "" "" "fallido" "$verificado" false false "$detalle"
    return 1
  fi

  if copiar_fuera_del_equipo "$archivo"; then
    copia_externa=true
  else
    if [ -n "$detalle" ]; then
      detalle="$detalle. Copia externa no realizada."
    else
      detalle="Copia externa no realizada: falta RCLONE_REMOTO o rclone.conf."
    fi
  fi

  registrar "$fecha" "$archivo" "$bytes" "ok" "$verificado" "$cifrado" "$copia_externa" "$detalle"
  log "Respaldo listo (verificado=$verificado cifrado=$cifrado copia_externa=$copia_externa)."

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

log "Servicio de respaldo iniciado. Hora diaria: $HORA ($ZONA). Carpeta: $DIR. Retencion: $RETENCION dias."

if [ "${RESPALDO_AL_INICIAR:-0}" = "1" ]; then
  log "RESPALDO_AL_INICIAR=1: se corre uno de inmediato."
  respaldar_una_vez || true
fi

while true; do
  espera="$(segundos_hasta_la_hora)" || espera=86400
  log "Proximo respaldo en $espera segundos."
  sleep "$espera"
  respaldar_una_vez || log "La corrida de hoy fallo. Se reintenta manana a la misma hora."
done
