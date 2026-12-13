# Levanta el sistema en este computador y abre la pagina en el
# navegador. Es el archivo del dia a dia: NO vuelve a pedir datos, no
# genera secretos nuevos y no borra nada.
#
# Uso:
#   doble clic en instalacion\levantar.bat          (modo normal, https://localhost)
#   doble clic en instalacion\levantar-dev.bat      (modo desarrollo, http://localhost:5173)
#
#   -Dev              modo desarrollo: ademas del backend, deja corriendo el
#                     servidor de Vite con recarga en caliente (para el equipo).
#   -SinNavegador     no abre el navegador solo.
#   -SoloServicios    solo levanta los servicios y termina (sin esperar ni abrir nada).
param(
  [switch]$Dev,
  [switch]$SinNavegador,
  [switch]$SoloServicios
)

$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
. "$PSScriptRoot\comun\Comun.ps1"
Inicializar-Log "levantar"

Write-Host "========================================================================"
if ($Dev) {
  Write-Host " Pension Senora Myriam - levantar en MODO DESARROLLO"
} else {
  Write-Host " Pension Senora Myriam - levantar el sistema"
}
Write-Host "========================================================================"
Log-Info "Registro detallado de esta ejecucion: $Global:ArchivoLog"
Write-Host ""

# -----------------------------------------------------------------------
# 1) ¿Ya está instalado?
# -----------------------------------------------------------------------
if (-not (Test-Path $Global:ArchivoEnvInfra)) {
  Log-Error2 "Este computador todavía no tiene el sistema instalado."
  Write-Host "  -> Ejecuta primero instalacion\instalar.bat (se hace una sola vez)."
  exit 1
}
if (-not (Test-Path $Global:ArchivoEnvApp)) {
  Log-Error2 "Falta la configuración de la aplicación web ($Global:ArchivoEnvApp)."
  Write-Host "  -> Ejecuta instalacion\instalar.bat: la vuelve a generar sin perder datos."
  exit 1
}

# Instalaciones anteriores al arreglo de HTTPS quedan al día acá, sin
# reinstalar y sin perder datos (ver Migrar-ConfiguracionTls).
Migrar-ConfiguracionTls

# -----------------------------------------------------------------------
# 2) Docker (lo busca aunque no esté en el PATH y lo abre si hace falta)
# -----------------------------------------------------------------------
Log-Info "Paso 1 de 4 - Revisando Docker..."
if (-not (Verificar-Docker)) {
  Fallar "Sin Docker no se puede levantar el sistema."
}
Write-Host ""

# -----------------------------------------------------------------------
# 3) Levantar los servicios
# -----------------------------------------------------------------------
Log-Info "Paso 2 de 4 - Levantando los servicios (base de datos, cuentas, API, sincronización, HTTPS)..."
Log-Info "La primera vez de cada día puede tardar un par de minutos."
if ((Invoke-ComposeLog up -d --wait --wait-timeout 300) -ne 0) {
  Invoke-Compose ps
  Fallar "No todos los servicios quedaron saludables. Revisa el log y ejecuta instalacion\logs.bat para ver el detalle."
}
Log-Ok "Servicios arriba."
Write-Host ""

if ($SoloServicios) {
  Invoke-Compose ps
  Write-Host ""
  Write-Host "  Direccion para abrir la aplicacion: https://localhost"
  exit 0
}

# -----------------------------------------------------------------------
# 4) Modo desarrollo: Vite con recarga en caliente
# -----------------------------------------------------------------------
if ($Dev) {
  Log-Info "Paso 3 de 4 - Preparando el servidor de desarrollo..."
  if (-not (Verificar-Node)) { Fallar "Instala Node.js 20 o superior y vuelve a intentarlo." }

  if (-not (Test-Path (Join-Path $Global:DirApp "node_modules"))) {
    Log-Info "Faltan las dependencias de la aplicación: instalándolas (puede tardar varios minutos)..."
    Push-Location $Global:DirApp
    try {
      if ((Invoke-Nativo -Linea "npm install --no-audit --no-fund") -ne 0) {
        Fallar "Falló ""npm install"". Revisa el log para el detalle."
      }
    } finally { Pop-Location }
    Log-Ok "Dependencias instaladas."
  }

  Write-Host ""
  Write-Host "========================================================================"
  Log-Ok "Backend arriba. Iniciando el servidor de desarrollo..."
  Write-Host ""
  Write-Host "  Aplicacion (recarga en caliente): http://localhost:5173"
  Write-Host "  Backend por HTTPS:                https://localhost"
  Write-Host ""
  Write-Host "  OJO: la aplicacion habla con el backend en https://localhost, asi que"
  Write-Host "  la primera vez hay que abrir https://localhost en el navegador y"
  Write-Host "  aceptar el aviso de certificado; si no, el inicio de sesion falla sin"
  Write-Host "  mensaje claro (ver INSTALACION_LOCAL.md)."
  Write-Host ""
  Write-Host "  Para detener el servidor de desarrollo: Ctrl + C en esta ventana."
  Write-Host "  (los servicios de Docker siguen corriendo; se apagan con detener.bat)"
  Write-Host "========================================================================"
  Write-Host ""

  if (-not $SinNavegador) { Abrir-Navegador "http://localhost:5173" }

  Push-Location $Global:DirApp
  try {
    # En primer plano a propósito: la ventana queda ocupada mostrando el
    # servidor de Vite, y Ctrl+C lo detiene.
    cmd /c "npm run dev -- --host"
  } finally { Pop-Location }
  exit 0
}

# -----------------------------------------------------------------------
# 5) Modo normal: asegurar que la app esté compilada (Caddy sirve app\dist)
# -----------------------------------------------------------------------
Log-Info "Paso 3 de 4 - Revisando la aplicación web compilada..."
$IndexCompilado = Join-Path $Global:DirApp "dist\index.html"
if (-not (Test-Path $IndexCompilado)) {
  Log-Aviso "No hay una versión compilada de la aplicación (app\dist): se compila ahora."
  if (-not (Verificar-Node)) { Fallar "Instala Node.js 20 o superior y vuelve a intentarlo." }
  Push-Location $Global:DirApp
  try {
    if ((Invoke-Nativo -Linea "npm install --no-audit --no-fund") -ne 0) {
      Fallar "Falló ""npm install"" (descarga de dependencias). Revisa el log para el detalle."
    }
    if ((Invoke-Nativo -Linea "npm run build") -ne 0) {
      Fallar "Falló la compilación (""npm run build""). Revisa el log para el detalle."
    }
  } finally { Pop-Location }
  Log-Ok "Aplicación compilada en app\dist."
} else {
  Log-Ok "La aplicación ya está compilada."
}
Write-Host ""

# -----------------------------------------------------------------------
# 6) ¿Responde la página?
# -----------------------------------------------------------------------
Log-Info "Paso 4 de 4 - Comprobando que la página responda..."
# El certificado de https://localhost lo firma la CA interna de Caddy, no
# una autoridad publica: en Windows PowerShell 5.1 hay que desactivar la
# validacion a mano (-SkipCertificateCheck solo existe en PowerShell 7+).
$callbackOriginal = [System.Net.ServicePointManager]::ServerCertificateValidationCallback
[System.Net.ServicePointManager]::ServerCertificateValidationCallback = { $true }
$Responde = $false
try {
  for ($i = 0; $i -lt 10; $i++) {
    try {
      $resp = Invoke-WebRequest -Uri "https://localhost" -TimeoutSec 5 -UseBasicParsing
      if ($resp.StatusCode -eq 200) { $Responde = $true; break }
    } catch { }
    Start-Sleep -Seconds 3
  }
} finally {
  [System.Net.ServicePointManager]::ServerCertificateValidationCallback = $callbackOriginal
}

if ($Responde) {
  Log-Ok "La página responde en https://localhost"
} else {
  # Antes de alarmar: ¿contesta al menos en HTTP? Caddy redirige 80 -> 443,
  # así que un 301/308 significa que el servidor SÍ está arriba y el
  # problema es solo que esta consola no pudo completar la conexión segura
  # (pasa en consolas con permisos recortados). En el navegador funciona.
  $RedirigeHttp = $false
  try {
    Invoke-WebRequest -Uri "http://localhost" -TimeoutSec 5 -UseBasicParsing -MaximumRedirection 0 | Out-Null
  } catch {
    $codigoHttp = $null
    try { $codigoHttp = [int]$_.Exception.Response.StatusCode } catch { }
    if ($codigoHttp -eq 301 -or $codigoHttp -eq 302 -or $codigoHttp -eq 307 -or $codigoHttp -eq 308) { $RedirigeHttp = $true }
  }
  if ($RedirigeHttp) {
    Log-Aviso "El servidor está respondiendo y redirigiendo a HTTPS, pero esta consola no pudo completar la conexión segura. Abre https://localhost en el navegador: ahí debería funcionar."
  } else {
    Log-Aviso "La página todavía no responde. Suele ser que los servicios están terminando de arrancar: espera un minuto y abre https://localhost a mano. Si sigue igual, ejecuta instalacion\estado.bat y instalacion\logs.bat."
  }
}
Write-Host ""

# -----------------------------------------------------------------------
# 7) Resumen (incluida la dirección para los celulares en la misma Wi-Fi)
# -----------------------------------------------------------------------
Write-Host "========================================================================"
Log-Ok "Sistema levantado."
Write-Host ""
Write-Host "  En este computador:  https://localhost"

$IpsLan = @()
try {
  $IpsLan = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
    Where-Object {
      $_.IPAddress -notlike "127.*" -and
      $_.IPAddress -notlike "169.254.*" -and
      $_.PrefixOrigin -ne "WellKnown"
    } | Select-Object -ExpandProperty IPAddress -Unique
} catch { }
if ($IpsLan.Count -gt 0) {
  Write-Host ""
  Write-Host "  Desde los celulares conectados a la misma Wi-Fi:"
  foreach ($ip in $IpsLan) { Write-Host "    https://$ip" }
  Write-Host "  (la primera vez el celular avisa que el certificado no es de una"
  Write-Host "   autoridad conocida: es esperado. Para que no vuelva a avisar, instala"
  Write-Host "   instalacion\certificado-raiz-caddy.crt en el celular - ver"
  Write-Host "   INSTALACION_LOCAL.md, seccion 5.)"
}
if ((Certificado-EsDeConfianza) -eq $false) {
  Write-Host ""
  Log-Aviso "Este computador todavía no confía en el certificado de https://localhost, así que el navegador NO va a dejar que la aplicación funcione sin conexión."
  Write-Host "  -> Para arreglarlo (una sola vez): instalacion\confiar-certificado.bat"
}
Write-Host ""
Write-Host "  Para apagar el sistema:    instalacion\detener.bat"
Write-Host "  Para ver si esta arriba:   instalacion\estado.bat"
Write-Host "========================================================================"

if (-not $SinNavegador) { Abrir-Navegador "https://localhost" }
