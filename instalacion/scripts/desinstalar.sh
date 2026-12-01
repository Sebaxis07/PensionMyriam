#!/usr/bin/env bash
# Desinstala por completo: borra los contenedores, las imágenes
# descargadas quedan (no ocupan sentido borrarlas) pero los VOLÚMENES
# (toda la base de datos) y los secretos generados se eliminan.
# ACCIÓN IRREVERSIBLE. Pide confirmación explícita.
#
# Uso: bash instalacion/scripts/desinstalar.sh
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source "./comun/comun.sh"
inicializar_log "desinstalar"

echo "=========================================================================="
echo " Esto va a BORRAR DEFINITIVAMENTE:"
echo "  - Todos los contenedores y volúmenes (reservas, consumos, cuentas,"
echo "    empresas, TODO lo que haya en la base de datos)."
echo "  - Los secretos generados (infra/.env, app/.env)."
echo " No se puede deshacer. Si quieres conservar los datos, antes ejecuta:"
echo "   bash instalacion/scripts/respaldar.sh"
echo "=========================================================================="
confirmar "¿Seguro que quieres desinstalar y borrar todos los datos?" \
  || { log_info "Desinstalación cancelada."; exit 0; }
confirmar "Última confirmación: ¿de verdad quieres continuar?" \
  || { log_info "Desinstalación cancelada."; exit 0; }

if [ -f "$ARCHIVO_ENV_INFRA" ]; then
  log_info "Deteniendo y eliminando contenedores y volúmenes..."
  compose down -v --remove-orphans >> "$ARCHIVO_LOG" 2>&1 \
    || log_aviso "Docker Compose reportó un problema al bajar los servicios (revisa el log), se continúa con la limpieza de archivos."
else
  log_aviso "No había una instalación activa (no se encontró $ARCHIVO_ENV_INFRA)."
fi

rm -f "$ARCHIVO_ENV_INFRA" "$ARCHIVO_ENV_APP" "$DIR_INSTALACION/certificado-raiz-caddy.crt"
rm -rf "$DIR_APP/dist"

log_ok "Desinstalación completa. Para instalar de nuevo: bash instalacion/scripts/instalar.sh"
log_info "Los respaldos en instalacion/respaldos/ NO se borraron."
