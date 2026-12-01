#!/usr/bin/env bash
# Revisa una carpeta (normalmente la carpeta de empaquetado temporal
# que arma instalacion/herramientas-equipo/empaquetar.sh) buscando secretos, archivos .env
# reales o datos personales/reales que NUNCA deben ir en el ZIP final.
# Termina con código distinto de 0 si encuentra algo sospechoso.
#
# Uso: bash instalacion/herramientas-equipo/verificar-paquete.sh <carpeta-a-revisar>
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source "../scripts/comun/comun.sh"

CARPETA="${1:-}"
[ -n "$CARPETA" ] && [ -d "$CARPETA" ] || fallar "Uso: bash instalacion/herramientas-equipo/verificar-paquete.sh <carpeta-a-revisar>"

PROBLEMAS=0

reportar() {
  log_error "$1"
  PROBLEMAS=$((PROBLEMAS + 1))
}

log_info "Revisando: $CARPETA"

# ---------------------------------------------------------------------
# 1) Archivos .env reales (nunca .env.example)
# ---------------------------------------------------------------------
while IFS= read -r f; do
  reportar "Archivo .env real encontrado: $f"
done < <(find "$CARPETA" -type f -name "*.env" ! -name "*.env.example" 2>/dev/null)

while IFS= read -r f; do
  reportar "Archivo .env (nombre exacto) encontrado: $f"
done < <(find "$CARPETA" -type f -name ".env" 2>/dev/null)

# ---------------------------------------------------------------------
# 2) Carpetas/archivos con datos reales o de uso exclusivamente interno
#    del equipo, que no deben llegar a un tercero.
# ---------------------------------------------------------------------
RUTAS_PROHIBIDAS=(
  "ev"
  "Evtitu"
  "docs/infoentr"
  ".env.local.backup"
  "infra/docker-compose.override.yml"
  "instalacion/herramientas-equipo"
  "iniciar_local.bat"
  "iniciar_cloudflare.bat"
  "db/seed-demo-reunion-cliente.sh"
  "db/reset-datos-dev.sql"
  "db/reset-datos-dev.bat"
  ".git"
  ".claude"
)
for ruta in "${RUTAS_PROHIBIDAS[@]}"; do
  if [ -e "$CARPETA/$ruta" ]; then
    reportar "Ruta que no debe ir en el paquete: $ruta"
  fi
done

# ---------------------------------------------------------------------
# 3) node_modules, dist y resultados de pruebas (peso/ruido, no secreto)
# ---------------------------------------------------------------------
while IFS= read -r d; do
  reportar "Carpeta pesada/generada que no debe ir en el paquete: ${d#$CARPETA/}"
done < <(find "$CARPETA" -type d \( -name node_modules -o -name dist -o -name test-results -o -name playwright-report \) 2>/dev/null)

# ---------------------------------------------------------------------
# 4) Patrones de secretos "escapados" en el código (llaves privadas,
#    tokens de proveedores conocidos). No reemplaza una revisión
#    humana, pero atrapa el error más común: pegar un secreto real en
#    un archivo de código o de documentación por accidente.
# ---------------------------------------------------------------------
if existe_comando grep; then
  PATRON='-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----|AKIA[0-9A-Z]{16}|sk_live_[0-9a-zA-Z]{16,}|xox[baprs]-[0-9A-Za-z-]{10,}'
  while IFS= read -r linea; do
    reportar "Posible secreto real en: $linea"
  done < <(grep -rlEI "$PATRON" "$CARPETA" --exclude-dir=.git 2>/dev/null)
fi

echo
if [ "$PROBLEMAS" -eq 0 ]; then
  log_ok "No se encontraron problemas. El paquete está limpio para empaquetar."
  exit 0
else
  log_error "Se encontraron $PROBLEMAS problema(s). No se debe generar el ZIP hasta corregirlos."
  exit 1
fi
