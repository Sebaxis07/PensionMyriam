# Revisa una carpeta (normalmente la carpeta de empaquetado temporal
# que arma herramientas-equipo\empaquetar.ps1) buscando secretos, .env
# reales o datos personales/reales que NUNCA deben ir en el ZIP final.
# Termina con código de salida distinto de 0 si encuentra algo
# sospechoso.
#
# Uso: instalacion\herramientas-equipo\verificar-paquete.bat <carpeta>
param(
  [Parameter(Mandatory = $true)][string]$Carpeta
)
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
. "$PSScriptRoot\..\scripts\comun\Comun.ps1"

if (-not (Test-Path $Carpeta)) { Fallar "No existe la carpeta: $Carpeta" }
$Carpeta = (Resolve-Path $Carpeta).Path

$Problemas = 0
function Reportar { param([string]$Msg) Log-Error2 $Msg; $script:Problemas++ }

Log-Info "Revisando: $Carpeta"

# 1) Archivos .env reales
Get-ChildItem -Path $Carpeta -Recurse -File -Filter "*.env" -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -notlike "*.env.example" } |
  ForEach-Object { Reportar "Archivo .env real encontrado: $($_.FullName)" }
Get-ChildItem -Path $Carpeta -Recurse -File -Filter ".env" -ErrorAction SilentlyContinue |
  ForEach-Object { Reportar "Archivo .env (nombre exacto) encontrado: $($_.FullName)" }

# 2) Rutas prohibidas
$RutasProhibidas = @(
  "ev", "Evtitu", "docs\infoentr", ".env.local.backup",
  "infra\docker-compose.override.yml", "iniciar_local.bat", "iniciar_cloudflare.bat",
  "instalacion\herramientas-equipo",
  "db\seed-demo-reunion-cliente.sh", "db\reset-datos-dev.sql", "db\reset-datos-dev.bat",
  ".git", ".claude"
)
foreach ($ruta in $RutasProhibidas) {
  $completa = Join-Path $Carpeta $ruta
  if (Test-Path $completa) { Reportar "Ruta que no debe ir en el paquete: $ruta" }
}

# 3) node_modules, dist, resultados de pruebas
Get-ChildItem -Path $Carpeta -Recurse -Directory -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -in @("node_modules", "dist", "test-results", "playwright-report") } |
  ForEach-Object { Reportar "Carpeta pesada/generada que no debe ir en el paquete: $($_.FullName.Substring($Carpeta.Length + 1))" }

# 4) Patrones de secretos "escapados"
$Patron = '-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----|AKIA[0-9A-Z]{16}|sk_live_[0-9a-zA-Z]{16,}|xox[baprs]-[0-9A-Za-z-]{10,}'
Get-ChildItem -Path $Carpeta -Recurse -File -ErrorAction SilentlyContinue |
  Where-Object { $_.FullName -notmatch '\\\.git\\' } |
  ForEach-Object {
    try {
      $contenido = Get-Content -Raw -ErrorAction Stop $_.FullName
      if ($contenido -match $Patron) { Reportar "Posible secreto real en: $($_.FullName)" }
    } catch {}
  }

Write-Host ""
if ($Problemas -eq 0) {
  Log-Ok "No se encontraron problemas. El paquete está limpio para empaquetar."
  exit 0
} else {
  Log-Error2 "Se encontraron $Problemas problema(s). No se debe generar el ZIP hasta corregirlos."
  exit 1
}
