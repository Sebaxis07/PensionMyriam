# Desinstala por completo: borra los contenedores y los VOLÚMENES
# (toda la base de datos) y los secretos generados. ACCIÓN
# IRREVERSIBLE. Pide confirmación explícita.
#
# Uso: doble clic en instalacion\desinstalar.bat
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
. "$PSScriptRoot\comun\Comun.ps1"
Inicializar-Log "desinstalar"

Write-Host "=========================================================================="
Write-Host " Esto va a BORRAR DEFINITIVAMENTE:"
Write-Host "  - Todos los contenedores y volúmenes (reservas, consumos, cuentas,"
Write-Host "    empresas, TODO lo que haya en la base de datos)."
Write-Host "  - Los secretos generados (infra\.env, app\.env)."
Write-Host " No se puede deshacer. Si quieres conservar los datos, antes ejecuta:"
Write-Host "   instalacion\respaldar.bat"
Write-Host "=========================================================================="
if (-not (Confirmar "¿Seguro que quieres desinstalar y borrar todos los datos?")) {
  Log-Info "Desinstalación cancelada."; exit 0
}
if (-not (Confirmar "Última confirmación: ¿de verdad quieres continuar?")) {
  Log-Info "Desinstalación cancelada."; exit 0
}

if (Test-Path $Global:ArchivoEnvInfra) {
  Log-Info "Deteniendo y eliminando contenedores y volúmenes..."
  if ((Invoke-ComposeLog down -v --remove-orphans) -ne 0) {
    Log-Aviso "Docker Compose reportó un problema al bajar los servicios (revisa el log), se continúa con la limpieza de archivos."
  }
} else {
  Log-Aviso "No había una instalación activa (no se encontró $Global:ArchivoEnvInfra)."
}

Remove-Item -Force -ErrorAction SilentlyContinue $Global:ArchivoEnvInfra, $Global:ArchivoEnvApp, (Join-Path $Global:DirInstalacion "certificado-raiz-caddy.crt")
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $Global:DirApp "dist")

Log-Ok "Desinstalación completa. Para instalar de nuevo: instalacion\instalar.bat"
Log-Info "Los respaldos en instalacion\respaldos\ NO se borraron."
