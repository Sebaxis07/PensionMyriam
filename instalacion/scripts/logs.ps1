# Muestra los logs de los servicios. Sin argumentos, sigue los logs de
# todos los servicios (Ctrl+C para salir). Con un nombre de servicio,
# muestra solo ese (ej: instalacion\logs.bat caddy).
param(
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$Servicios
)
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
. "$PSScriptRoot\comun\Comun.ps1"

if (-not (Test-Path $Global:ArchivoEnvInfra)) { Fallar "No se encontró $Global:ArchivoEnvInfra. Ejecuta primero instalacion\instalar.bat." }
if (-not (Verificar-Docker -NoAbrirDockerDesktop)) { exit 1 }

Write-Host "(Ctrl+C para salir)"
# A través de cmd y no de Invoke-Compose: acá SÍ interesa ver el error
# estándar, porque buena parte de lo que escriben los contenedores sale
# por ahí (Invoke-Compose lo descarta a propósito, ver Comun.ps1), y
# además así el seguimiento en vivo con -f se muestra tal cual.
$ListaServicios = ""
if ($Servicios) { $ListaServicios = " " + (($Servicios | ForEach-Object { """$_""" }) -join " ") }
Push-Location $Global:DirInfra
try {
  cmd /c "docker compose --env-file ""$Global:ArchivoEnvInfra"" logs -f --tail=200$ListaServicios"
} finally {
  Pop-Location
}
