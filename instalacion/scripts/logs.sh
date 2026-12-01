#!/usr/bin/env bash
# Muestra los logs de los servicios. Sin argumentos, sigue los logs de
# todos los servicios (Ctrl+C para salir). Con un nombre de servicio,
# muestra solo ese (ej: instalacion/scripts/logs.sh caddy).
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source "./comun/comun.sh"

[ -f "$ARCHIVO_ENV_INFRA" ] || fallar "No se encontró $ARCHIVO_ENV_INFRA. Ejecuta primero instalacion/scripts/instalar.sh."
verificar_docker || exit 1

echo "(Ctrl+C para salir)"
compose logs -f --tail=200 "$@"
