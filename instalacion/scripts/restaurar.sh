#!/usr/bin/env bash
# Restaura un respaldo generado por instalacion/scripts/respaldar.sh. ACCIÓN
# DESTRUCTIVA: reemplaza todos los datos actuales por los del respaldo.
# Pide confirmación explícita antes de continuar.
#
# Uso:
#   bash instalacion/scripts/restaurar.sh <archivo.dump | archivo.dump.age | archivo.dump.enc>
#   bash instalacion/scripts/restaurar.sh            (elige el respaldo más reciente)
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source "./comun/comun.sh"
inicializar_log "restaurar"

[ -f "$ARCHIVO_ENV_INFRA" ] || fallar "No se encontró $ARCHIVO_ENV_INFRA. Ejecuta primero instalacion/scripts/instalar.sh."
verificar_docker || fallar "Revisa Docker e inténtalo de nuevo."

DIR_RESPALDOS="$DIR_INSTALACION/respaldos"
ARCHIVO="${1:-}"

if [ -z "$ARCHIVO" ]; then
  ARCHIVO="$(ls -t "$DIR_RESPALDOS"/respaldo-pension-myriam-*.dump* 2>/dev/null | head -n1 || true)"
  [ -n "$ARCHIVO" ] || fallar "No se encontró ningún respaldo en $DIR_RESPALDOS. Indica la ruta de un archivo .dump, .dump.age o .dump.enc."
  log_info "Se usará el respaldo más reciente: $ARCHIVO"
fi
[ -f "$ARCHIVO" ] || fallar "No existe el archivo: $ARCHIVO"

echo "=========================================================================="
echo " ESTO REEMPLAZA TODOS LOS DATOS ACTUALES (reservas, consumos, cuentas,"
echo " empresas) por los del respaldo. No se puede deshacer."
echo "=========================================================================="
confirmar "¿Seguro que quieres restaurar \"$ARCHIVO\" y perder los datos actuales?" \
  || fallar "Restauración cancelada por el usuario."

ARCHIVO_DUMP="$ARCHIVO"
ARCHIVO_TEMPORAL=""
if [[ "$ARCHIVO" == *.age ]]; then
  existe_comando age || fallar "El respaldo está cifrado y no está instalado \"age\" para descifrarlo."
  read -r -p "Ruta del archivo con tu clave privada age (identity): " ARCHIVO_IDENTIDAD
  [ -f "$ARCHIVO_IDENTIDAD" ] || fallar "No existe ese archivo de clave privada."
  ARCHIVO_TEMPORAL="$(mktemp)"
  age -d -i "$ARCHIVO_IDENTIDAD" -o "$ARCHIVO_TEMPORAL" "$ARCHIVO" 2>>"$ARCHIVO_LOG" \
    || fallar "No se pudo descifrar el respaldo (¿clave privada incorrecta?)."
  ARCHIVO_DUMP="$ARCHIVO_TEMPORAL"
elif [[ "$ARCHIVO" == *.enc ]]; then
  # P-13: el respaldo automático cifra con openssl cuando el equipo
  # definió RESPALDO_CLAVE en infra/.env. Es la misma clave que hay que
  # escribir acá. Si se perdió, el respaldo no se puede abrir: no hay
  # puerta trasera, y por eso la carpeta de traspaso tiene que decir
  # dónde está guardada.
  existe_comando openssl || fallar "El respaldo está cifrado con openssl y openssl no está instalado."
  read -r -s -p "Clave del respaldo (RESPALDO_CLAVE): " CLAVE_RESPALDO
  echo
  [ -n "$CLAVE_RESPALDO" ] || fallar "No se ingresó ninguna clave."
  ARCHIVO_TEMPORAL="$(mktemp)"
  RESPALDO_CLAVE="$CLAVE_RESPALDO" openssl enc -d -aes-256-cbc -pbkdf2 \
    -pass env:RESPALDO_CLAVE -in "$ARCHIVO" -out "$ARCHIVO_TEMPORAL" 2>>"$ARCHIVO_LOG" \
    || fallar "No se pudo descifrar el respaldo (¿clave incorrecta?)."
  ARCHIVO_DUMP="$ARCHIVO_TEMPORAL"
fi

compose up -d --wait --wait-timeout 60 postgres >> "$ARCHIVO_LOG" 2>&1 \
  || fallar "No se pudo levantar Postgres. Revisa el log."

log_info "Deteniendo el resto de los servicios para restaurar sin escrituras simultáneas..."
compose stop gotrue postgrest powersync caddy >> "$ARCHIVO_LOG" 2>&1

CONTENEDOR_PG="$(compose ps -q postgres)"
PGPASSWORD="$(env_obtener "$ARCHIVO_ENV_INFRA" POSTGRES_PASSWORD)"

log_info "Restaurando (esto puede tardar varios minutos)..."
if docker exec -i -e PGPASSWORD="$PGPASSWORD" "$CONTENEDOR_PG" \
     pg_restore -U supabase_admin -d postgres --clean --if-exists --no-owner < "$ARCHIVO_DUMP" >> "$ARCHIVO_LOG" 2>&1; then
  log_ok "Restauración completa."
else
  log_aviso "pg_restore terminó con avisos. Los de los esquemas del sistema (vault, pgsodium, extensiones ya existentes) son NORMALES y no significan que el respaldo falle: la imagen de Postgres ya trae esos objetos creados. El detalle está en $ARCHIVO_LOG. Si después de esto la aplicación no abre, vuelve a ejecutar la restauración."
fi

[ -n "$ARCHIVO_TEMPORAL" ] && rm -f "$ARCHIVO_TEMPORAL"

# -----------------------------------------------------------------------
# P-17 (cierre de entrega). Reparar los dueños de los esquemas.
#
# pg_restore recrea cada objeto a nombre de quien restaura, que acá es
# supabase_admin. Los esquemas auth, powersync y storage quedan entonces
# con el dueño equivocado, y el sistema arranca roto de una forma que no
# se nota al principio: GoTrue entra en bucle con "relation
# schema_migrations already exists" y PowerSync muere con "permission
# denied for database postgres". Se comprobó restaurando un respaldo real
# el 30 de noviembre de 2026.
#
# Este paso es idempotente: si los dueños ya están bien, no cambia nada.
# -----------------------------------------------------------------------
log_info "Devolviendo los esquemas a sus dueños (auth, powersync, storage)..."
if tr -d '\r' < "./comun/reparar-propietarios.sql" | docker exec -i -e PGPASSWORD="$PGPASSWORD" "$CONTENEDOR_PG" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f /dev/stdin >> "$ARCHIVO_LOG" 2>&1; then
  log_ok "Dueños corregidos."
else
  log_error "No se pudieron corregir los dueños de los esquemas. La aplicación puede no abrir. Revisa $ARCHIVO_LOG."
fi

log_info "Reiniciando el resto de los servicios..."
compose up -d --wait --wait-timeout 180 >> "$ARCHIVO_LOG" 2>&1 \
  || fallar "Los servicios no volvieron a quedar saludables después de restaurar. Revisa el log."
log_ok "Todo arriba de nuevo. Verifica los datos en https://localhost"
