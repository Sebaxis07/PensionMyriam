# Detiene los servicios sin borrar nada (datos, secretos y la imagen
# compilada de la app quedan intactos). Para volver a levantar todo:
# instalacion\levantar.bat
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
. "$PSScriptRoot\comun\Comun.ps1"
Inicializar-Log "detener"

if (-not (Test-Path $Global:ArchivoEnvInfra)) { Fallar "No se encontró $Global:ArchivoEnvInfra. No hay nada que detener." }
if (-not (Verificar-Docker)) { Fallar "Revisa Docker e inténtalo de nuevo." }

Log-Info "Deteniendo los servicios..."
if ((Invoke-ComposeLog stop) -eq 0) {
  Log-Ok "Servicios detenidos."
} else {
  Fallar "No se pudieron detener los servicios. Revisa el log: $Global:ArchivoLog."
}
