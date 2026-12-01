# Muestra el estado de cada servicio y si la aplicación responde.
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
. "$PSScriptRoot\comun\Comun.ps1"

if (-not (Test-Path $Global:ArchivoEnvInfra)) { Fallar "No se encontró $Global:ArchivoEnvInfra. Ejecuta primero instalacion\instalar.bat." }
# -NoAbrirDockerDesktop: este script solo informa, no debe ponerse a
# abrir Docker Desktop ni a esperarlo. Para prender el sistema está
# instalacion\levantar.bat.
if (-not (Verificar-Docker -NoAbrirDockerDesktop)) { exit 1 }

Write-Host "=== Estado de los servicios ==="
# --all (y no -a) a propósito: "-a" se confundiría con una abreviatura del
# parámetro -Argumentos de Invoke-Compose y la llamada fallaría. Muestra
# también los contenedores apagados: si el sistema está detenido, una
# tabla vacía no se entiende, "Exited" sí.
Invoke-Compose ps --all
Write-Host ""
Write-Host "=== Aplicación web (https://localhost) ==="
# -SkipCertificateCheck solo existe en PowerShell 7+; en Windows
# PowerShell 5.1 (la que trae Windows por defecto) hay que desactivar
# la validación del certificado a mano, porque el de Caddy es de una
# CA local (tls internal), no de una autoridad pública.
$callbackOriginal = [System.Net.ServicePointManager]::ServerCertificateValidationCallback
[System.Net.ServicePointManager]::ServerCertificateValidationCallback = { $true }
try {
  $resp = Invoke-WebRequest -Uri "https://localhost" -TimeoutSec 5 -UseBasicParsing
  if ($resp.StatusCode -eq 200) {
    Log-Ok "La aplicación responde (HTTP 200)."
  } else {
    Log-Aviso "La aplicación respondió con código: $($resp.StatusCode) (puede estar recién iniciando)."
  }
} catch {
  # Caddy redirige el puerto 80 a HTTPS: si contesta con un 301/308, el
  # servidor está arriba y lo único que falló fue la conexión segura
  # desde esta consola (ocurre en consolas con permisos recortados).
  $RedirigeHttp = $false
  try {
    Invoke-WebRequest -Uri "http://localhost" -TimeoutSec 5 -UseBasicParsing -MaximumRedirection 0 | Out-Null
  } catch {
    $codigoHttp = $null
    try { $codigoHttp = [int]$_.Exception.Response.StatusCode } catch { }
    if ($codigoHttp -eq 301 -or $codigoHttp -eq 302 -or $codigoHttp -eq 307 -or $codigoHttp -eq 308) { $RedirigeHttp = $true }
  }
  if ($RedirigeHttp) {
    Log-Aviso "El servidor responde y redirige a HTTPS, pero esta consola no pudo completar la conexión segura. Abre https://localhost en el navegador para comprobarlo."
  } else {
    Log-Aviso "La aplicación no respondió todavía (puede estar recién iniciando). Abre https://localhost en el navegador para comprobarlo a mano."
  }
} finally {
  [System.Net.ServicePointManager]::ServerCertificateValidationCallback = $callbackOriginal
}
