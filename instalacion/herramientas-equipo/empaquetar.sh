#!/usr/bin/env bash
# Genera el ZIP final del proyecto, listo para entregar a un tercero.
# Herramienta de uso del EQUIPO antes de entregar el proyecto (no la
# necesita quien instala). Arma una copia filtrada del repositorio sin
# node_modules, .git, .env, volúmenes, respaldos ni datos reales, la
# revisa con verificar-paquete.sh y, solo si pasa, genera el .zip.
#
# Uso: bash instalacion/herramientas-equipo/empaquetar.sh
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source "../scripts/comun/comun.sh"
inicializar_log "empaquetar"

existe_comando zip || fallar "Falta el comando \"zip\". Instálalo con: sudo apt install zip (Ubuntu/Debian) o brew install zip (macOS)."

DIR_SALIDA="$DIR_INSTALACION/_dist"
STAGING="$DIR_INSTALACION/_paquete_tmp"
MARCA="$(fecha_archivo)"
NOMBRE_ZIP="pension-myriam-instalable-${MARCA}.zip"

mkdir -p "$DIR_SALIDA"
rm -rf "$STAGING"
mkdir -p "$STAGING"

log_info "Copiando el proyecto sin archivos pesados, secretos ni datos reales..."
tar \
  --exclude='.git' \
  --exclude='node_modules' \
  --exclude='*/node_modules' \
  --exclude='app/dist' \
  --exclude='*.env' \
  --exclude='.env' \
  --exclude='.env.local.backup' \
  --exclude='ev' \
  --exclude='Evtitu' \
  --exclude='docs/infoentr' \
  --exclude='*.log' \
  --exclude='iniciar_local.bat' \
  --exclude='iniciar_cloudflare.bat' \
  --exclude='infra/docker-compose.override.yml' \
  --exclude='db/seed-demo-reunion-cliente.sh' \
  --exclude='db/reset-datos-dev.sql' \
  --exclude='db/reset-datos-dev.bat' \
  --exclude='instalacion/logs' \
  --exclude='instalacion/respaldos' \
  --exclude='instalacion/herramientas-equipo' \
  --exclude='instalacion/certificado-raiz-caddy.crt' \
  --exclude='instalacion/_paquete_tmp' \
  --exclude='instalacion/_dist' \
  --exclude='.claude' \
  --exclude='test-results' \
  --exclude='app/test-results' \
  --exclude='app/playwright-report' \
  -cf - -C "$RAIZ_PROYECTO" . | tar -xf - -C "$STAGING"

log_info "Revisando el paquete antes de comprimirlo..."
if ! bash "./verificar-paquete.sh" "$STAGING"; then
  log_error "El paquete NO se generó: corrige lo que indicó la revisión y vuelve a ejecutar este script."
  log_error "La copia quedó en $STAGING para que puedas inspeccionarla."
  exit 1
fi

log_info "Comprimiendo..."
(
  cd "$STAGING"
  zip -rq "$DIR_SALIDA/$NOMBRE_ZIP" .
) || fallar "Falló la compresión del ZIP."

rm -rf "$STAGING"

RUTA_FINAL="$DIR_SALIDA/$NOMBRE_ZIP"
TAMANO="$(du -h "$RUTA_FINAL" | cut -f1)"
log_ok "Paquete generado: $RUTA_FINAL ($TAMANO)"
if existe_comando sha256sum; then
  sha256sum "$RUTA_FINAL" | tee -a "$ARCHIVO_LOG"
fi
