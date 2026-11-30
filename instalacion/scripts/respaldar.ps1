# Respalda la base de datos completa a una carpeta local (con fecha),
# sin depender de ningún servicio en la nube. Cifrado opcional con
# "age" (-Cifrar) si está instalado. No necesita detener nada.
#
# Uso: doble clic en instalacion\respaldar.bat (o: respaldar.bat -Cifrar)
param([switch]$Cifrar)
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
. "$PSScriptRoot\comun\Comun.ps1"
Inicializar-Log "respaldar"

if (-not (Test-Path $Global:ArchivoEnvInfra)) { Fallar "No se encontró $Global:ArchivoEnvInfra. No hay nada que respaldar." }
if (-not (Verificar-Docker)) { Fallar "Revisa Docker e inténtalo de nuevo." }

$DirRespaldos = Join-Path $Global:DirInstalacion "respaldos"
New-Item -ItemType Directory -Force -Path $DirRespaldos | Out-Null

$ContenedorPg = (Invoke-Compose ps -q postgres | Select-Object -First 1)
if (-not $ContenedorPg) { Fallar "Postgres no está corriendo. Ejecuta instalacion\levantar.bat primero." }

$Marca = Get-Date -Format "yyyyMMdd-HHmmss"
$ArchivoDump = Join-Path $DirRespaldos "respaldo-pension-myriam-$Marca.dump"
$PgPassword = Env-Obtener $Global:ArchivoEnvInfra "POSTGRES_PASSWORD"

Log-Info "Generando respaldo (formato comprimido de pg_dump)..."
# La contraseña viaja por variable de entorno (docker exec -e PGPASSWORD,
# sin "=valor") para que no quede visible en la línea de comandos.
$env:PGPASSWORD = $PgPassword
try {
  cmd /c "docker exec -e PGPASSWORD $ContenedorPg pg_dump -U supabase_admin -d postgres -Fc > ""$ArchivoDump"" 2>> ""$Global:ArchivoLog"""
  $codigoDump = $LASTEXITCODE
} finally {
  Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
}
if ($codigoDump -ne 0 -or -not (Test-Path $ArchivoDump)) {
  Remove-Item -ErrorAction SilentlyContinue $ArchivoDump
  Fallar "Falló el respaldo. Revisa el log: $Global:ArchivoLog."
}
$Tamano = "{0:N1} MB" -f ((Get-Item $ArchivoDump).Length / 1MB)
Log-Ok "Respaldo generado: $ArchivoDump ($Tamano)"

if ($Cifrar) {
  if (-not (Existe-Comando "age")) { Fallar "Pediste -Cifrar pero no está instalado `"age`". Instálalo (https://github.com/FiloSottile/age) o repite el respaldo sin -Cifrar." }

  $ArchivoRecipiente = Join-Path $DirRespaldos "clave-publica-respaldo.txt"
  if (-not (Test-Path $ArchivoRecipiente)) {
    if (-not (Existe-Comando "age-keygen")) { Fallar "Falta `"age-keygen`" (viene con age) para generar la clave de cifrado." }
    Log-Aviso "No hay una clave de cifrado todavía: se genera una nueva, solo para este computador."
    $TmpClave = [System.IO.Path]::GetTempFileName()
    if ((Invoke-Nativo -Linea "age-keygen -o ""$TmpClave""") -ne 0) {
      Fallar "No se pudo generar la clave de cifrado con age-keygen. Revisa el log."
    }
    $lineaPublica = Get-Content $TmpClave | Where-Object { $_ -match "^# public key:" }
    ($lineaPublica -replace "^# public key: ", "") | Set-Content $ArchivoRecipiente -Encoding utf8

    Write-Host ""
    Write-Host "=========================================================================="
    Write-Host " GUARDA ESTA CLAVE PRIVADA EN UN LUGAR SEGURO (gestor de contraseñas, USB"
    Write-Host " aparte, etc.). NO se guarda en ningún archivo de este computador y es la"
    Write-Host " ÚNICA forma de recuperar los respaldos cifrados. Si la pierdes, los"
    Write-Host " respaldos cifrados quedan inservibles."
    Write-Host "=========================================================================="
    Get-Content $TmpClave | Write-Host
    Write-Host "=========================================================================="
    Remove-Item -Force $TmpClave
    Read-Host "Presiona Enter cuando ya la hayas guardado para continuar"
  }

  if ((Invoke-Nativo -Linea "age -R ""$ArchivoRecipiente"" -o ""$ArchivoDump.age"" ""$ArchivoDump""") -ne 0) {
    Fallar "Falló el cifrado del respaldo. El respaldo SIN cifrar quedó en: $ArchivoDump"
  }
  Remove-Item -Force $ArchivoDump
  Log-Ok "Respaldo cifrado: $ArchivoDump.age"
}
