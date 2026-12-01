#!/usr/bin/env bash
# Respalda la base de datos completa a una carpeta local (con fecha),
# sin depender de ningún servicio en la nube (Google Drive, etc.).
# Cifrado opcional con "age" (--cifrar). No necesita detener nada: el
# volcado es consistente aunque la app siga en uso.
#
# Uso:
#   bash instalacion/scripts/respaldar.sh [--cifrar]
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source "./comun/comun.sh"
inicializar_log "respaldar"

CIFRAR=0
for arg in "$@"; do
  case "$arg" in
    --cifrar) CIFRAR=1 ;;
    *) echo "Opción no reconocida: $arg" >&2; exit 2 ;;
  esac
done

[ -f "$ARCHIVO_ENV_INFRA" ] || fallar "No se encontró $ARCHIVO_ENV_INFRA. No hay nada que respaldar."
verificar_docker || fallar "Revisa Docker e inténtalo de nuevo."

DIR_RESPALDOS="$DIR_INSTALACION/respaldos"
mkdir -p "$DIR_RESPALDOS"

CONTENEDOR_PG="$(compose ps -q postgres)"
[ -n "$CONTENEDOR_PG" ] || fallar "Postgres no está corriendo. Ejecuta instalacion/scripts/levantar.sh primero."

MARCA="$(fecha_archivo)"
ARCHIVO_DUMP="$DIR_RESPALDOS/respaldo-pension-myriam-${MARCA}.dump"
PGPASSWORD="$(env_obtener "$ARCHIVO_ENV_INFRA" POSTGRES_PASSWORD)"

log_info "Generando respaldo (formato comprimido de pg_dump)..."
if ! docker exec -e PGPASSWORD="$PGPASSWORD" "$CONTENEDOR_PG" \
     pg_dump -U supabase_admin -d postgres -Fc > "$ARCHIVO_DUMP" 2>>"$ARCHIVO_LOG"; then
  rm -f "$ARCHIVO_DUMP"
  fallar "Falló el respaldo. Revisa el log: $ARCHIVO_LOG."
fi
log_ok "Respaldo generado: $ARCHIVO_DUMP ($(du -h "$ARCHIVO_DUMP" | cut -f1))"

if [ "$CIFRAR" -eq 1 ]; then
  existe_comando age || fallar "Pediste --cifrar pero no está instalado \"age\". Instálalo (https://github.com/FiloSottile/age) o repite el respaldo sin --cifrar."

  ARCHIVO_RECIPIENTE="$DIR_RESPALDOS/clave-publica-respaldo.txt"
  if [ ! -f "$ARCHIVO_RECIPIENTE" ]; then
    existe_comando age-keygen || fallar "Falta \"age-keygen\" (viene con age) para generar la clave de cifrado."
    log_aviso "No hay una clave de cifrado todavía: se genera una nueva, solo para este computador."
    TMP_CLAVE="$(mktemp)"
    age-keygen -o "$TMP_CLAVE" 2>>"$ARCHIVO_LOG"
    grep "^# public key:" "$TMP_CLAVE" | sed 's/^# public key: //' > "$ARCHIVO_RECIPIENTE"
    echo
    echo "=========================================================================="
    echo " GUARDA ESTA CLAVE PRIVADA EN UN LUGAR SEGURO (gestor de contraseñas, USB"
    echo " aparte, etc.). NO se guarda en ningún archivo de este computador y es la"
    echo " ÚNICA forma de recuperar los respaldos cifrados. Si la pierdes, los"
    echo " respaldos cifrados quedan inservibles."
    echo "=========================================================================="
    cat "$TMP_CLAVE"
    echo "=========================================================================="
    rm -f "$TMP_CLAVE"
    read -r -p "Presiona Enter cuando ya la hayas guardado para continuar... "
  fi

  age -R "$ARCHIVO_RECIPIENTE" -o "${ARCHIVO_DUMP}.age" "$ARCHIVO_DUMP" 2>>"$ARCHIVO_LOG" \
    || fallar "Falló el cifrado del respaldo."
  rm -f "$ARCHIVO_DUMP"
  log_ok "Respaldo cifrado: ${ARCHIVO_DUMP}.age"
fi
