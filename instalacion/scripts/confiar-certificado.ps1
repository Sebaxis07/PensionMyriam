# Instala en este computador el certificado raíz que genera Caddy, para
# que el navegador deje de desconfiar de https://localhost.
#
# POR QUÉ HACE FALTA (no es solo para quitarse de encima la advertencia):
# los navegadores se NIEGAN a registrar un Service Worker cuando el
# certificado no es de confianza, incluso si la persona hizo clic en
# "Continuar de todas formas". Sin Service Worker, la aplicación deja de
# funcionar sin conexión, que es justamente lo que la pensión necesita.
# El síntoma exacto en la consola del navegador es:
#
#   Failed to register a ServiceWorker for scope ('https://localhost/')
#   with script ('https://localhost/sw.js'): An SSL certificate error
#   occurred when fetching the script.
#
# Lo que se instala es la CA local de Caddy, creada en ESTE computador y
# que solo vive acá: no es un certificado de una autoridad pública ni
# sirve para ningún otro sitio de internet.
#
# Uso:
#   doble clic en instalacion\confiar-certificado.bat
#   instalacion\confiar-certificado.bat -Quitar     (para desinstalarlo)
param(
  [switch]$Quitar,
  [switch]$SinPreguntar
)

$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
. "$PSScriptRoot\comun\Comun.ps1"
Inicializar-Log "confiar-certificado"

Write-Host "========================================================================"
Write-Host " Pension Senora Miriam - certificado de confianza para https://localhost"
Write-Host "========================================================================"
Write-Host ""

$ArchivoCa = Join-Path $Global:DirInstalacion "certificado-raiz-caddy.crt"

# ---------------------------------------------------------------------
# Si el archivo no está (instalación vieja, o se borró), se saca del
# contenedor de Caddy, que es donde lo genera.
# ---------------------------------------------------------------------
if (-not $Quitar -and -not (Test-Path $ArchivoCa)) {
  Log-Info "No está el archivo del certificado: se copia del sistema en marcha..."
  if (-not (Test-Path $Global:ArchivoEnvInfra)) {
    Fallar "No se encontró $Global:ArchivoEnvInfra. Ejecuta primero instalacion\instalar.bat."
  }
  if (-not (Verificar-Docker)) { Fallar "Revisa Docker e inténtalo de nuevo." }
  for ($i = 0; $i -lt 5; $i++) {
    Invoke-ComposeLog cp """caddy:/data/caddy/pki/authorities/local/root.crt""" """$ArchivoCa""" | Out-Null
    if (Test-Path $ArchivoCa) { break }
    Start-Sleep -Seconds 2
  }
  if (-not (Test-Path $ArchivoCa)) {
    Fallar "No se pudo obtener el certificado. Levanta el sistema con instalacion\levantar.bat y vuelve a intentarlo."
  }
  Log-Ok "Certificado copiado en: $ArchivoCa"
}
if (-not (Test-Path $ArchivoCa)) {
  Fallar "No se encontró $ArchivoCa, así que no hay nada que quitar."
}

$Certificado = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 $ArchivoCa
Write-Host "  Certificado:  $($Certificado.Subject)"
Write-Host "  Valido hasta: $($Certificado.NotAfter.ToString('dd-MM-yyyy'))"
Write-Host "  Huella:       $($Certificado.Thumbprint)"
Write-Host ""

# El almacén del USUARIO (y no el del equipo completo) a propósito: no
# necesita permisos de administrador y alcanza para los navegadores
# basados en Chromium (Chrome, Brave, Edge), que usan el almacén de
# Windows.
$Almacen = New-Object System.Security.Cryptography.X509Certificates.X509Store("Root", "CurrentUser")

if ($Quitar) {
  $Almacen.Open("ReadWrite")
  try {
    $Existentes = @($Almacen.Certificates | Where-Object { $_.Thumbprint -eq $Certificado.Thumbprint })
    if ($Existentes.Count -eq 0) {
      Log-Info "Ese certificado no estaba instalado: no hay nada que hacer."
      exit 0
    }
    if (-not $SinPreguntar -and -not (Confirmar "¿Quitar este certificado de las autoridades de confianza de tu usuario?")) {
      Log-Info "Cancelado."
      exit 0
    }
    foreach ($c in $Existentes) { $Almacen.Remove($c) }
    Log-Ok "Certificado quitado. El navegador volverá a avisar que https://localhost no es de confianza."
  } finally {
    $Almacen.Close()
  }
  exit 0
}

# ---------------------------------------------------------------------
# Instalar
# ---------------------------------------------------------------------
$Almacen.Open("ReadOnly")
try {
  $YaEsta = @($Almacen.Certificates | Where-Object { $_.Thumbprint -eq $Certificado.Thumbprint }).Count -gt 0
} finally {
  $Almacen.Close()
}

if ($YaEsta) {
  Log-Ok "Este certificado ya estaba instalado como de confianza: no hay nada que hacer."
  Write-Host ""
  Write-Host "  Si el navegador sigue reclamando, cierra TODAS sus ventanas y vuelve a"
  Write-Host "  abrir https://localhost (los navegadores recuerdan el error anterior"
  Write-Host "  hasta que se reinician por completo)."
  exit 0
}

Write-Host "Se va a agregar ese certificado a las autoridades de confianza de TU usuario"
Write-Host "de Windows (no del computador completo, asi que no hace falta ser"
Write-Host "administrador). Windows va a pedir una confirmacion aparte: hay que"
Write-Host "responder que Si."
Write-Host ""
if (-not $SinPreguntar -and -not (Confirmar "¿Continuar?")) {
  Log-Info "Cancelado. Sin este paso, la aplicación no puede funcionar sin conexión."
  exit 0
}

$Almacen.Open("ReadWrite")
try {
  $Almacen.Add($Certificado)
} catch {
  Fallar "No se pudo instalar el certificado: $($_.Exception.Message)"
} finally {
  $Almacen.Close()
}

# Comprobar de verdad que quedó, en vez de confiar en que no hubo error.
$Almacen.Open("ReadOnly")
try {
  $Quedo = @($Almacen.Certificates | Where-Object { $_.Thumbprint -eq $Certificado.Thumbprint }).Count -gt 0
} finally {
  $Almacen.Close()
}
if (-not $Quedo) {
  Fallar "El certificado no quedó instalado (¿se respondió No a la confirmación de Windows?). Vuelve a ejecutar instalacion\confiar-certificado.bat."
}

Write-Host ""
Write-Host "========================================================================"
Log-Ok "Certificado instalado como de confianza."
Write-Host ""
Write-Host "  AHORA: cierra TODAS las ventanas del navegador y vuelve a abrir"
Write-Host "  https://localhost. Los navegadores recuerdan el error de certificado"
Write-Host "  hasta que se reinician del todo, y mientras lo recuerdan siguen"
Write-Host "  negandose a registrar el Service Worker."
Write-Host ""
Write-Host "  Para comprobar que quedo bien: en https://localhost no debe aparecer"
Write-Host "  ninguna advertencia, y la consola del navegador (F12) no debe repetir"
Write-Host "  el error \"Failed to register a ServiceWorker\"."
Write-Host ""
Write-Host "  Si usas Firefox: tiene su propio almacen de certificados y no mira el"
Write-Host "  de Windows. Hay que importar el mismo archivo en Ajustes -> Privacidad"
Write-Host "  y seguridad -> Ver certificados -> Autoridades -> Importar:"
Write-Host "    $ArchivoCa"
Write-Host ""
Write-Host "  En los celulares es otro procedimiento (el mismo archivo, instalado en"
Write-Host "  el telefono): ver INSTALACION_LOCAL.md, seccion 5."
Write-Host "========================================================================"
