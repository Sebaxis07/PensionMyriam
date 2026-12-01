# Funciones compartidas por los scripts .ps1 de /instalacion (Windows).
# No se ejecuta solo: cada script hace `. "$PSScriptRoot\comun\Comun.ps1"`.
# Idempotente por diseño: ninguna función de aquí abajo debe romper nada
# si se llama más de una vez.

$ErrorActionPreference = "Stop"

# Consola en UTF-8: sin esto, los acentos y la ñ de los mensajes salen
# ilegibles en la consola de Windows (CMD/PowerShell heredan por
# defecto el codepage regional, no UTF-8).
try {
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  $OutputEncoding = [System.Text.Encoding]::UTF8
} catch {}

# ---------------------------------------------------------------------
# Rutas base
# ---------------------------------------------------------------------
# Este archivo vive en instalacion\scripts\comun\Comun.ps1 -> la raíz
# del repositorio queda 3 niveles arriba.
$Global:RaizProyecto     = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
$Global:DirInstalacion   = Join-Path $Global:RaizProyecto "instalacion"
$Global:DirInfra         = Join-Path $Global:RaizProyecto "infra"
$Global:DirApp           = Join-Path $Global:RaizProyecto "app"
$Global:DirDb            = Join-Path $Global:RaizProyecto "db"
$Global:DirLogs          = Join-Path $Global:DirInstalacion "logs"
$Global:ArchivoEnvInfra  = Join-Path $Global:DirInfra ".env"
$Global:ArchivoEnvApp    = Join-Path $Global:DirApp ".env"

New-Item -ItemType Directory -Force -Path $Global:DirLogs | Out-Null

# ---------------------------------------------------------------------
# Log
# ---------------------------------------------------------------------
$Global:ArchivoLog = $null

function Inicializar-Log {
  param([string]$Nombre = "instalador")
  $marca = Get-Date -Format "yyyyMMdd-HHmmss"
  $Global:ArchivoLog = Join-Path $Global:DirLogs "$Nombre-$marca.log"
  "" | Out-File -FilePath $Global:ArchivoLog -Encoding utf8
}

function _LogLinea {
  param([string]$Nivel, [string]$Msg)
  if ($Global:ArchivoLog) {
    $fecha = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    Add-Content -Path $Global:ArchivoLog -Value "[$fecha] [$Nivel] $Msg" -Encoding utf8
  }
}

function Log-Info  { param([string]$Msg) Write-Host "[INFO]  $Msg" -ForegroundColor Cyan;    _LogLinea "INFO" $Msg }
function Log-Ok     { param([string]$Msg) Write-Host "[OK]    $Msg" -ForegroundColor Green;   _LogLinea "OK" $Msg }
function Log-Aviso  { param([string]$Msg) Write-Host "[AVISO] $Msg" -ForegroundColor Yellow;  _LogLinea "AVISO" $Msg }
function Log-Error2 { param([string]$Msg) Write-Host "[ERROR] $Msg" -ForegroundColor Red;     _LogLinea "ERROR" $Msg }

function Fallar {
  param([string]$Msg)
  Log-Error2 $Msg
  Log-Error2 "Revisa el detalle en: $Global:ArchivoLog"
  exit 1
}

function Confirmar {
  param([string]$Mensaje)
  $r = Read-Host "$Mensaje [s/N]"
  return $r -match '^(s|si|sí|y|yes)$'
}

# ---------------------------------------------------------------------
# Requisitos
# ---------------------------------------------------------------------
function Existe-Comando {
  param([string]$Nombre)
  return [bool](Get-Command $Nombre -ErrorAction SilentlyContinue)
}

# Busca docker.exe aunque no esté en el PATH de esta consola. Es el
# caso más común en Windows: Docker Desktop instalado en una carpeta
# distinta de la de fábrica (por ejemplo en otro disco), o un PATH que
# todavía no se refrescó después de instalarlo. Si lo encuentra, agrega
# su carpeta al PATH solo de este proceso (no toca la configuración del
# sistema) y devuelve $true.
function Resolver-Docker {
  if (Existe-Comando "docker") { return $true }

  $candidatas = @(
    (Join-Path $env:ProgramFiles "Docker\Docker\resources\bin"),
    (Join-Path ${env:ProgramFiles(x86)} "Docker\Docker\resources\bin"),
    (Join-Path $env:LOCALAPPDATA "Programs\DockerDesktop\resources\bin"),
    (Join-Path $env:LOCALAPPDATA "Docker\resources\bin")
  )

  # Donde dice el registro de Windows que quedó instalado Docker
  # Desktop (cubre instalaciones en cualquier disco, como E:\Docker).
  $clavesUninstall = @(
    "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*",
    "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*"
  )
  foreach ($clave in $clavesUninstall) {
    $entradas = Get-ItemProperty $clave -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -like "Docker Desktop*" -and $_.InstallLocation }
    foreach ($e in $entradas) {
      $candidatas += (Join-Path $e.InstallLocation "resources\bin")
    }
  }

  foreach ($dir in $candidatas) {
    if ($dir -and (Test-Path (Join-Path $dir "docker.exe"))) {
      $env:PATH = "$dir;$env:PATH"
      Log-Aviso "Docker no estaba en el PATH de esta consola; se encontró en $dir y se usa solo para esta ejecución."
      return $true
    }
  }
  return $false
}

# Ruta del ejecutable de Docker Desktop (para poder abrirlo solo).
function Ruta-DockerDesktop {
  $candidatas = @(
    (Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"),
    (Join-Path $env:LOCALAPPDATA "Programs\DockerDesktop\Docker Desktop.exe")
  )
  foreach ($clave in @("HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*",
                       "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*")) {
    $entradas = Get-ItemProperty $clave -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -like "Docker Desktop*" -and $_.InstallLocation }
    foreach ($e in $entradas) { $candidatas += (Join-Path $e.InstallLocation "Docker Desktop.exe") }
  }
  foreach ($ruta in $candidatas) {
    if ($ruta -and (Test-Path $ruta)) { return $ruta }
  }
  return $null
}

# En Windows, Docker Desktop necesita el componente WSL2. Si falta, el
# motor de Docker arranca y se cae a los pocos segundos (síntoma
# típico: "unexpected EOF" o "pipe/dockerDesktopLinuxEngine ... no se
# puede encontrar el archivo" en medio de la instalación). Avisarlo
# antes vale más que fallar a mitad de camino.
function Verificar-Wsl2 {
  $wsl = Join-Path $env:windir "System32\wsl.exe"
  if (-not (Test-Path $wsl)) { return $true }  # Windows sin wsl.exe: no se puede concluir nada
  $salida = (cmd /c "`"$wsl`" --status 2>&1")
  if ($LASTEXITCODE -eq 0) { return $true }
  $salida = "$salida"
  if ($salida -match "WSL_E_WSL_OPTIONAL_COMPONENT_REQUIRED" -or $salida -match "componente opcional" -or $salida -match "optional component") {
    Log-Error2 "Falta el componente WSL2 de Windows, que Docker Desktop necesita para funcionar."
    Write-Host "  -> Abre PowerShell COMO ADMINISTRADOR y ejecuta:"
    Write-Host "       wsl --install"
    Write-Host "     Despues REINICIA el computador y vuelve a ejecutar este archivo."
    Write-Host "  (Sin WSL2, Docker Desktop parece abrirse pero su motor se apaga solo"
    Write-Host "   a los pocos segundos y la instalacion falla a mitad de camino.)"
    return $false
  }
  # Cualquier otro error de wsl.exe no es concluyente: se sigue y, si
  # Docker no responde, el mensaje de Verificar-Docker lo explica.
  return $true
}

# Intenta abrir Docker Desktop y espera a que el motor responda.
# Devuelve $true si quedó listo dentro del tiempo de espera.
function Iniciar-DockerDesktop {
  param([int]$SegundosEspera = 120)
  $exe = Ruta-DockerDesktop
  if (-not $exe) { return $false }
  Log-Info "Docker Desktop no está corriendo todavía: abriéndolo (puede tardar hasta dos minutos)..."
  Start-Process -FilePath $exe -ErrorAction SilentlyContinue | Out-Null
  $limite = (Get-Date).AddSeconds($SegundosEspera)
  while ((Get-Date) -lt $limite) {
    Start-Sleep -Seconds 4
    cmd /c "docker info >nul 2>&1"
    if ($LASTEXITCODE -eq 0) {
      Log-Ok "Docker Desktop quedó listo."
      return $true
    }
  }
  return $false
}

function Verificar-Docker {
  param([switch]$NoAbrirDockerDesktop)

  if (-not (Resolver-Docker)) {
    Log-Error2 "No se encontró Docker instalado en este computador."
    Write-Host "  -> Instala Docker Desktop (incluye Docker Compose y WSL2):"
    Write-Host "     https://www.docker.com/products/docker-desktop/"
    Write-Host "  En Windows 10/11, Docker Desktop requiere WSL2 habilitado. Si la instalación de"
    Write-Host "  Docker Desktop lo pide, ejecuta en una consola como Administrador:"
    Write-Host "     wsl --install"
    Write-Host "  y reinicia el computador. Luego vuelve a ejecutar este instalador."
    return $false
  }

  cmd /c "docker info >nul 2>&1"
  if ($LASTEXITCODE -ne 0) {
    # Antes de pedirle nada a la persona: si falta WSL2, decirlo, porque
    # abrir Docker Desktop no va a servir de nada.
    if (-not (Verificar-Wsl2)) { return $false }
    if (-not $NoAbrirDockerDesktop) {
      if (Iniciar-DockerDesktop) {
        cmd /c "docker compose version >nul 2>&1"
        if ($LASTEXITCODE -ne 0) {
          Log-Error2 "Docker está instalado pero falta el plugin ""docker compose"" (v2)."
          Write-Host "  -> Actualiza Docker Desktop a una versión reciente (ya lo incluye)."
          return $false
        }
        Log-Ok "Docker y Docker Compose disponibles."
        return $true
      }
    }
    Log-Error2 "Docker está instalado pero no responde. ¿Docker Desktop está corriendo?"
    Write-Host "  -> Abre Docker Desktop desde el menú de inicio y espera a que el ícono de la"
    Write-Host "     ballena diga ""Docker Desktop is running"" antes de reintentar."
    Write-Host "  -> Si Docker Desktop se abre y se cierra solo, revisa que WSL2 esté instalado:"
    Write-Host "     en PowerShell como Administrador, ""wsl --install"" y reiniciar el computador."
    return $false
  }

  cmd /c "docker compose version >nul 2>&1"
  if ($LASTEXITCODE -ne 0) {
    Log-Error2 "Docker está instalado pero falta el plugin ""docker compose"" (v2)."
    Write-Host "  -> Actualiza Docker Desktop a una versión reciente (ya lo incluye)."
    return $false
  }
  Log-Ok "Docker y Docker Compose disponibles."
  return $true
}

# Igual que Resolver-Docker, pero para Node.js: lo busca en las
# carpetas donde lo deja el instalador oficial si no está en el PATH de
# esta consola (pasa cuando Node se instaló sin reiniciar la sesión).
function Resolver-Node {
  if (Existe-Comando "node") { return $true }
  $candidatas = @(
    (Join-Path $env:ProgramFiles "nodejs"),
    (Join-Path ${env:ProgramFiles(x86)} "nodejs"),
    (Join-Path $env:LOCALAPPDATA "Programs\nodejs"),
    (Join-Path $env:APPDATA "npm")
  )
  foreach ($dir in $candidatas) {
    if ($dir -and (Test-Path (Join-Path $dir "node.exe"))) {
      $env:PATH = "$dir;$env:PATH"
      Log-Aviso "Node.js no estaba en el PATH de esta consola; se encontró en $dir y se usa solo para esta ejecución."
      return $true
    }
  }
  return $false
}

function Verificar-Node {
  if (-not (Resolver-Node)) {
    Log-Error2 "No se encontró Node.js instalado (se necesita para compilar la aplicación web)."
    Write-Host "  -> Instala Node.js 20 LTS o superior: https://nodejs.org/"
    return $false
  }
  $version = (node -v) -replace '^v', ''
  $mayor = [int]($version.Split('.')[0])
  if ($mayor -lt 20) {
    Log-Aviso "Se detectó Node.js v$version, se recomienda 20 o superior. Se continúa, pero si falla la compilación, actualiza Node."
  } else {
    Log-Ok "Node.js v$version disponible."
  }
  return $true
}

function Verificar-PuertoLibre {
  param([int]$Puerto)
  $conexiones = Get-NetTCPConnection -LocalPort $Puerto -State Listen -ErrorAction SilentlyContinue
  return (-not $conexiones)
}

function Verificar-PuertosRequeridos {
  $puertos = @(80, 443, 5432, 3000, 8081, 9999)
  $algunOcupado = $false
  foreach ($p in $puertos) {
    if (-not (Verificar-PuertoLibre -Puerto $p)) {
      Log-Error2 "El puerto $p ya está en uso por otro programa en este computador."
      $algunOcupado = $true
    }
  }
  if ($algunOcupado) {
    Write-Host "  -> Cierra el programa que esté usando esos puertos (IIS, Skype, otro Postgres, XAMPP, etc.)"
    Write-Host "     y vuelve a ejecutar este instalador. Para ver qué proceso es, en PowerShell:"
    Write-Host "       Get-Process -Id (Get-NetTCPConnection -LocalPort <puerto>).OwningProcess"
    return $false
  }
  Log-Ok "Puertos 80, 443, 5432, 3000, 8081 y 9999 libres."
  return $true
}

# ---------------------------------------------------------------------
# Secretos
# ---------------------------------------------------------------------
function Generar-Secreto {
  param([int]$Bytes = 24)
  $buffer = New-Object byte[] $Bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buffer)
  return -join ($buffer | ForEach-Object { $_.ToString("x2") })
}

# ---------------------------------------------------------------------
# Lectura/escritura de archivos .env
# ---------------------------------------------------------------------
function Env-Obtener {
  param([string]$Archivo, [string]$Clave)
  if (-not (Test-Path $Archivo)) { return $null }
  $linea = Get-Content $Archivo | Where-Object { $_ -match "^$([regex]::Escape($Clave))=" } | Select-Object -Last 1
  if (-not $linea) { return $null }
  return $linea.Substring($Clave.Length + 1)
}

function Env-Fijar {
  param([string]$Archivo, [string]$Clave, [string]$Valor)
  if (-not (Test-Path $Archivo)) { New-Item -ItemType File -Path $Archivo | Out-Null }
  $contenido = @(Get-Content $Archivo -ErrorAction SilentlyContinue)
  $patron = "^$([regex]::Escape($Clave))="
  $encontrada = $false
  $nuevo = $contenido | ForEach-Object {
    if ($_ -match $patron) { $encontrada = $true; "$Clave=$Valor" } else { $_ }
  }
  if (-not $encontrada) { $nuevo += "$Clave=$Valor" }
  Set-Content -Path $Archivo -Value $nuevo -Encoding utf8
}

# ---------------------------------------------------------------------
# Configuración de TLS: pone al día una instalación anterior
# ---------------------------------------------------------------------
# Las instalaciones hechas antes del arreglo de HTTPS tienen en
# infra/.env la variable vieja CADDY_TLS_INTERNAL="tls internal", que no
# servía: con una dirección de sitio sin nombre de host (":443"), Caddy
# quedaba sin ningún nombre para el cual emitir certificado y todos los
# handshakes morían con "tlsv1 alert internal error" (la página no
# cargaba por HTTPS). Ahora el Caddyfile importa tls-local.caddy, que
# además activa certificados a demanda.
#
# Esta función deja esas instalaciones funcionando sin tener que
# reinstalar ni perder datos. Es idempotente.
function Migrar-ConfiguracionTls {
  if (-not (Test-Path $Global:ArchivoEnvInfra)) { return }
  $snippet = Env-Obtener $Global:ArchivoEnvInfra "CADDY_TLS_SNIPPET"
  if ($snippet) { return }
  $viejo = Env-Obtener $Global:ArchivoEnvInfra "CADDY_TLS_INTERNAL"
  if (-not $viejo) { return }
  Env-Fijar $Global:ArchivoEnvInfra "CADDY_TLS_SNIPPET" "tls-local.caddy"
  Log-Aviso "Se actualizó la configuración de HTTPS de esta instalación (CADDY_TLS_SNIPPET). No se perdió ningún dato."
}

# ---------------------------------------------------------------------
# Docker Compose
# ---------------------------------------------------------------------
# OJO: el parámetro NO puede llamarse $Args. "Args" es una variable
# automática de PowerShell y, además, cualquier argumento que empiece
# con "-a" (como el "docker compose ps -a" de más abajo) se interpreta
# como una abreviatura del nombre del parámetro -Args en vez de pasarse
# a docker, y la llamada falla con "No se encuentra ningún parámetro de
# posición que acepte el argumento 'ps'".
function Invoke-Compose {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Argumentos)
  Push-Location $Global:DirInfra
  try {
    # Las dos protecciones de abajo son imprescindibles en Windows
    # PowerShell 5.1, y NO se pueden poner en quien llama (un "2>$null"
    # en la llamada a esta función redirige el flujo de error de la
    # función, no el del programa externo de adentro):
    #
    # - $ErrorActionPreference local en "Continue": cada línea que docker
    #   escriba en el error estándar se convierte en ErrorRecord y, con
    #   "Stop" heredado del script, corta la ejecución con una excepción
    #   cruda. Y docker usa el error estándar para cosas que no son
    #   errores: el progreso de "compose cp", avisos de configuración,
    #   etc. (así moría el paso del certificado raíz).
    # - 2>$null: descarta ese ruido para que lo que devuelve esta función
    #   sea solo la salida real. Importa porque hay llamadas que leen el
    #   resultado, como "ps -q postgres", donde un aviso colado en la
    #   primera línea daría un id de contenedor equivocado.
    #
    # Para los comandos largos (up, pull, stop, down) usar
    # Invoke-ComposeLog, que además guarda todo en el log y devuelve el
    # código de salida.
    $ErrorActionPreference = 'Continue'
    & docker compose --env-file $Global:ArchivoEnvInfra @Argumentos 2>$null
  } finally {
    Pop-Location
  }
}

# Ejecuta una línea de comandos nativa (docker, psql, npm...) a través
# de cmd.exe, mandando TODA su salida al log.
#
# Por qué cmd y no una redirección de PowerShell: en Windows
# PowerShell 5.1 (la que trae Windows de fábrica), redirigir el error
# estándar de un programa externo con "2>>" o "*>>" convierte cada
# línea de error en un ErrorRecord; con $ErrorActionPreference = "Stop"
# eso corta el script con una excepción cruda en inglés y nunca se
# alcanza el mensaje explicativo en español. Dentro de cmd la
# redirección es del sistema operativo y no pasa por PowerShell.
#
# Devuelve el código de salida del programa (0 = bien).
#
# Nota sobre "-f docker-compose.yml": NO se pasa nunca. Al indicar -f
# explícitamente, Docker Compose deja de cargar solo
# infra/docker-compose.override.yml, así que un script que use -f y
# otro que no terminan trabajando sobre configuraciones distintas del
# mismo proyecto (por ejemplo, recreando los contenedores con otros
# puertos). Igual que los scripts .sh, acá se entra a infra/ y se deja
# que Compose arme la configuración completa.
function Invoke-Nativo {
  param(
    [Parameter(Mandatory = $true)][string]$Linea,
    [string]$EntradaDesdeArchivo
  )
  $redireccionEntrada = ""
  if ($EntradaDesdeArchivo) { $redireccionEntrada = " < ""$EntradaDesdeArchivo""" }
  $destino = if ($Global:ArchivoLog) { $Global:ArchivoLog } else { Join-Path $env:TEMP "pension-myriam-nativo.log" }
  cmd /c "$Linea$redireccionEntrada >> ""$destino"" 2>&1"
  return $LASTEXITCODE
}

# Igual que Invoke-Compose, pero mandando toda la salida al log y
# devolviendo el código de salida (para los comandos largos: up, pull,
# stop, down).
function Invoke-ComposeLog {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Argumentos)
  Push-Location $Global:DirInfra
  try {
    return (Invoke-Nativo -Linea ("docker compose --env-file ""$Global:ArchivoEnvInfra"" " + ($Argumentos -join ' ')))
  } finally {
    Pop-Location
  }
}

# ¿Ya hay contenedores de ESTA instalación corriendo? Sirve para no
# confundir "el puerto 443 está ocupado por otro programa" con "el puerto
# 443 lo está usando este mismo sistema, que ya está levantado".
function Hay-ServiciosCorriendo {
  if (-not (Test-Path $Global:ArchivoEnvInfra)) { return $false }
  $ids = @(Invoke-Compose ps -q | Where-Object { $_ })
  return ($ids.Count -gt 0)
}

# ¿Está el certificado raíz de Caddy entre las autoridades de confianza
# de este usuario de Windows? Devuelve $null si todavía no existe el
# archivo del certificado (no se puede saber).
#
# Importa porque los navegadores NO registran un Service Worker si el
# certificado no es de confianza, aunque la persona haya aceptado la
# advertencia a mano: sin eso, la aplicación no funciona sin conexión.
function Certificado-EsDeConfianza {
  $archivo = Join-Path $Global:DirInstalacion "certificado-raiz-caddy.crt"
  if (-not (Test-Path $archivo)) { return $null }
  try {
    $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 $archivo
    foreach ($ubicacion in @("CurrentUser", "LocalMachine")) {
      $almacen = New-Object System.Security.Cryptography.X509Certificates.X509Store("Root", $ubicacion)
      $almacen.Open("ReadOnly")
      try {
        if (@($almacen.Certificates | Where-Object { $_.Thumbprint -eq $cert.Thumbprint }).Count -gt 0) { return $true }
      } finally {
        $almacen.Close()
      }
    }
    return $false
  } catch {
    return $null
  }
}

# Abre una dirección en el navegador predeterminado.
function Abrir-Navegador {
  param([string]$Url)
  try { Start-Process $Url | Out-Null } catch {
    Log-Aviso "No se pudo abrir el navegador solo. Abre esta dirección a mano: $Url"
  }
}

function Esperar-SalidaExitosa {
  param([string]$Servicio, [int]$Intentos = 60)
  for ($i = 0; $i -lt $Intentos; $i++) {
    $linea = (Invoke-Compose ps --all --format '{{.Service}} {{.ExitCode}} {{.State}}') |
      Where-Object { $_ -match "^$Servicio\s" }
    if ($linea -match "exited") {
      $codigo = ($linea -split '\s+')[1]
      return ($codigo -eq "0")
    }
    Start-Sleep -Seconds 2
  }
  return $false
}

function Esperar-ServicioSaludable {
  param([string]$Servicio, [int]$Intentos = 60)
  for ($i = 0; $i -lt $Intentos; $i++) {
    $linea = (Invoke-Compose ps --format '{{.Service}} {{.Health}} {{.State}}') |
      Where-Object { $_ -match "^$Servicio\s" }
    if ($linea -match "healthy") { return $true }
    Start-Sleep -Seconds 2
  }
  return $false
}
