#!/usr/bin/env bash
# Aplica una actualización del proyecto (nuevas migraciones, nueva
# versión de la app) SIN perder datos. Pensado para cuando se
# reemplazan los archivos del proyecto por una versión más nueva (y se
# deja intacta la carpeta instalacion/, en especial infra/.env y
# app/.env, que no se tocan en una actualización).
#
# Uso: bash instalacion/scripts/actualizar.sh
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source "./comun/comun.sh"
inicializar_log "actualizar"

[ -f "$ARCHIVO_ENV_INFRA" ] || fallar "No se encontró $ARCHIVO_ENV_INFRA. Esto no es una actualización: ejecuta instalacion/scripts/instalar.sh primero."
[ -f "$ARCHIVO_ENV_APP" ] || fallar "No se encontró $ARCHIVO_ENV_APP. Esto no es una actualización: ejecuta instalacion/scripts/instalar.sh primero."
verificar_docker || fallar "Revisa Docker e inténtalo de nuevo."
verificar_node || fallar "Instala Node.js y vuelve a intentarlo."

log_info "Recompilando la aplicación web con el código nuevo..."
(
  cd "$DIR_APP"
  npm install --no-audit --no-fund >> "$ARCHIVO_LOG" 2>&1 || exit 1
  npm run build >> "$ARCHIVO_LOG" 2>&1 || exit 1
) || fallar "Falló la compilación. Revisa el log para el detalle."
log_ok "Aplicación recompilada."

log_info "Intentando descargar versiones más nuevas de las imágenes (si no hay internet, se sigue con las que ya están descargadas)..."
compose pull >> "$ARCHIVO_LOG" 2>&1 || log_aviso "No se pudieron descargar imágenes nuevas (¿sin internet?). Se continúa con las imágenes que ya están en este computador."

log_info "Reiniciando los servicios y aplicando las migraciones nuevas (las ya aplicadas se saltan solas)..."
if compose up -d --wait --wait-timeout 300 >> "$ARCHIVO_LOG" 2>&1; then
  log_ok "Actualización completa. Ningún dato se perdió."
  compose ps
else
  compose ps
  fallar "Algo falló al reiniciar los servicios. Revisa el log: $ARCHIVO_LOG (tus datos siguen intactos; no se borró ningún volumen)."
fi
