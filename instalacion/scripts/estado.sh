#!/usr/bin/env bash
# Muestra el estado de cada servicio y si la aplicación responde.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source "./comun/comun.sh"

[ -f "$ARCHIVO_ENV_INFRA" ] || fallar "No se encontró $ARCHIVO_ENV_INFRA. Ejecuta primero instalacion/scripts/instalar.sh."
verificar_docker || exit 1

echo "=== Estado de los servicios ==="
compose ps --all
echo
echo "=== Aplicación web (https://localhost) ==="
if existe_comando curl; then
  CODIGO="$(curl -sk -o /dev/null -w '%{http_code}' --max-time 5 https://localhost || echo "sin respuesta")"
  if [ "$CODIGO" = "200" ]; then
    log_ok "La aplicación responde (HTTP 200)."
  else
    log_aviso "La aplicación respondió con código: $CODIGO (puede estar recién iniciando)."
  fi
else
  log_aviso "No se encontró \"curl\" para probar la respuesta HTTP. Abre https://localhost en el navegador para comprobarlo a mano."
fi
