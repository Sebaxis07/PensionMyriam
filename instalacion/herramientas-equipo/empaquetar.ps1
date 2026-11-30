# Genera el ZIP final del proyecto, listo para entregar a un tercero.
# Herramienta de uso del EQUIPO antes de entregar el proyecto (no la
# necesita quien instala). Arma una copia filtrada del repositorio sin
# node_modules, .git, .env, volúmenes, respaldos ni datos reales, la
# revisa con verificar-paquete.ps1 y, solo si pasa, genera el .zip.
#
# Uso: doble clic en instalacion/herramientas-equipo/empaquetar.bat
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
. "$PSScriptRoot\..\scripts\comun\Comun.ps1"
Inicializar-Log "empaquetar"

$DirSalida = Join-Path $Global:DirInstalacion "_dist"
$Staging   = Join-Path $Global:DirInstalacion "_paquete_tmp"
$Marca     = Get-Date -Format "yyyyMMdd-HHmmss"
$NombreZip = "pension-myriam-instalable-$Marca.zip"

New-Item -ItemType Directory -Force -Path $DirSalida | Out-Null
if (Test-Path $Staging) { Remove-Item -Recurse -Force $Staging }
New-Item -ItemType Directory -Force -Path $Staging | Out-Null

Log-Info "Copiando el proyecto sin archivos pesados, secretos ni datos reales..."
$ArgsRobocopy = @(
  $Global:RaizProyecto, $Staging, "/E",
  "/XD", ".git", "node_modules", "dist", "test-results", "playwright-report",
          "ev", "Evtitu", "infoentr", ".claude", "_paquete_tmp", "_dist", "logs", "respaldos",
          "herramientas-equipo",
  "/XF", "*.env", ".env.local.backup", "*.log", "iniciar_local.bat", "iniciar_cloudflare.bat",
          "docker-compose.override.yml", "seed-demo-reunion-cliente.sh",
          "reset-datos-dev.sql", "reset-datos-dev.bat", "certificado-raiz-caddy.crt",
  "/NFL", "/NDL", "/NJH", "/NJS", "/NP"
)
& robocopy @ArgsRobocopy | Out-Null
if ($LASTEXITCODE -ge 8) { Fallar "Falló la copia filtrada del proyecto (robocopy, código $LASTEXITCODE)." }

Log-Info "Revisando el paquete antes de comprimirlo..."
& powershell -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot\verificar-paquete.ps1" -Carpeta $Staging
if ($LASTEXITCODE -ne 0) {
  Log-Error2 "El paquete NO se generó: corrige lo que indicó la revisión y vuelve a ejecutar este script."
  Log-Error2 "La copia quedó en $Staging para que puedas inspeccionarla."
  exit 1
}

Log-Info "Comprimiendo..."
$RutaFinal = Join-Path $DirSalida $NombreZip
Compress-Archive -Path (Join-Path $Staging "*") -DestinationPath $RutaFinal -CompressionLevel Optimal

Remove-Item -Recurse -Force $Staging

$Tamano = "{0:N1} MB" -f ((Get-Item $RutaFinal).Length / 1MB)
Log-Ok "Paquete generado: $RutaFinal ($Tamano)"
$Hash = Get-FileHash -Algorithm SHA256 -Path $RutaFinal
"$($Hash.Hash)  $RutaFinal" | Tee-Object -FilePath $Global:ArchivoLog -Append | Write-Host
