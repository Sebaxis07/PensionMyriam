#!/usr/bin/env bash
# Detiene los servicios sin borrar nada (datos, secretos y la imagen
# compilada de la app quedan intactos). Para volver a levantar todo:
# instalacion/scripts/levantar.sh
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source "./comun/comun.sh"
inicializar_log "detener"

[ -f "$ARCHIVO_ENV_INFRA" ] || fallar "No se encontró $ARCHIVO_ENV_INFRA. No hay nada que detener."
verificar_docker || fallar "Revisa Docker e inténtalo de nuevo."

log_info "Deteniendo los servicios..."
compose stop >> "$ARCHIVO_LOG" 2>&1 && log_ok "Servicios detenidos." || fallar "No se pudieron detener los servicios. Revisa el log: $ARCHIVO_LOG."
