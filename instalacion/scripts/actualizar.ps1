# Aplica una actualización del proyecto (nuevas migraciones, nueva
# versión de la app) SIN perder datos. Pensado para cuando se
# reemplazan los archivos del proyecto por una versión más nueva (y se
# deja intacta la carpeta instalacion\, en especial infra\.env y
# app\.env, que no se tocan en una actualización).
#
# Uso: doble clic en instalacion\actualizar.bat
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
. "$PSScriptRoot\comun\Comun.ps1"
Inicializar-Log "actualizar"

if (-not (Test-Path $Global:ArchivoEnvInfra)) { Fallar "No se encontró $Global:ArchivoEnvInfra. Esto no es una actualización: ejecuta instalacion\instalar.bat primero." }
if (-not (Test-Path $Global:ArchivoEnvApp)) { Fallar "No se encontró $Global:ArchivoEnvApp. Esto no es una actualización: ejecuta instalacion\instalar.bat primero." }
if (-not (Verificar-Docker)) { Fallar "Revisa Docker e inténtalo de nuevo." }
if (-not (Verificar-Node)) { Fallar "Instala Node.js y vuelve a intentarlo." }

Log-Info "Recompilando la aplicación web con el código nuevo..."
Push-Location $Global:DirApp
try {
  if ((Invoke-Nativo -Linea "npm install --no-audit --no-fund") -ne 0) {
    Fallar "Falló ""npm install"" (descarga de dependencias). Revisa el log para el detalle."
  }
  if ((Invoke-Nativo -Linea "npm run build") -ne 0) {
    Fallar "Falló la compilación. Revisa el log para el detalle."
  }
} finally {
  Pop-Location
}
Log-Ok "Aplicación recompilada."

Log-Info "Intentando descargar versiones más nuevas de las imágenes (si no hay internet, se sigue con las que ya están descargadas)..."
if ((Invoke-ComposeLog pull) -ne 0) {
  Log-Aviso "No se pudieron descargar imágenes nuevas (¿sin internet?). Se continúa con las imágenes que ya están en este computador."
}

Log-Info "Reiniciando los servicios y aplicando las migraciones nuevas (las ya aplicadas se saltan solas)..."
if ((Invoke-ComposeLog up -d --wait --wait-timeout 300) -eq 0) {
  Log-Ok "Actualización completa. Ningún dato se perdió."
  Invoke-Compose ps
} else {
  Invoke-Compose ps
  Fallar "Algo falló al reiniciar los servicios. Revisa el log: $Global:ArchivoLog (tus datos siguen intactos; no se borró ningún volumen)."
}
