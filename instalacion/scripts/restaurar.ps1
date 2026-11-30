# Restaura un respaldo generado por instalacion\respaldar.bat. ACCIÓN
# DESTRUCTIVA: reemplaza todos los datos actuales por los del respaldo.
# Pide confirmación explícita antes de continuar.
#
# Uso:
#   instalacion\restaurar.bat -Archivo "ruta\archivo.dump"
#   instalacion\restaurar.bat                     (usa el respaldo más reciente)
param([string]$Archivo)
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
. "$PSScriptRoot\comun\Comun.ps1"
Inicializar-Log "restaurar"

if (-not (Test-Path $Global:ArchivoEnvInfra)) { Fallar "No se encontró $Global:ArchivoEnvInfra. Ejecuta primero instalacion\instalar.bat." }
if (-not (Verificar-Docker)) { Fallar "Revisa Docker e inténtalo de nuevo." }

$DirRespaldos = Join-Path $Global:DirInstalacion "respaldos"

if (-not $Archivo) {
  $masReciente = Get-ChildItem -Path $DirRespaldos -Filter "respaldo-pension-myriam-*.dump*" -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $masReciente) { Fallar "No se encontró ningún respaldo en $DirRespaldos. Indica la ruta con -Archivo." }
  $Archivo = $masReciente.FullName
  Log-Info "Se usará el respaldo más reciente: $Archivo"
}
if (-not (Test-Path $Archivo)) { Fallar "No existe el archivo: $Archivo" }

Write-Host "=========================================================================="
Write-Host " ESTO REEMPLAZA TODOS LOS DATOS ACTUALES (reservas, consumos, cuentas,"
Write-Host " empresas) por los del respaldo. No se puede deshacer."
Write-Host "=========================================================================="
if (-not (Confirmar "¿Seguro que quieres restaurar `"$Archivo`" y perder los datos actuales?")) {
  Fallar "Restauración cancelada por el usuario."
}

$ArchivoDump = $Archivo
$ArchivoTemporal = $null
if ($Archivo -like "*.age") {
  if (-not (Existe-Comando "age")) { Fallar "El respaldo está cifrado y no está instalado `"age`" para descifrarlo." }
  $ArchivoIdentidad = Read-Host "Ruta del archivo con tu clave privada age (identity)"
  if (-not (Test-Path $ArchivoIdentidad)) { Fallar "No existe ese archivo de clave privada." }
  $ArchivoTemporal = [System.IO.Path]::GetTempFileName()
  if ((Invoke-Nativo -Linea "age -d -i ""$ArchivoIdentidad"" -o ""$ArchivoTemporal"" ""$Archivo""") -ne 0) {
    Fallar "No se pudo descifrar el respaldo (¿clave privada incorrecta?)."
  }
  $ArchivoDump = $ArchivoTemporal
}

if ((Invoke-ComposeLog up -d --wait --wait-timeout 60 postgres) -ne 0) {
  Fallar "No se pudo levantar Postgres. Revisa el log."
}

Log-Info "Deteniendo el resto de los servicios para restaurar sin escrituras simultáneas..."
Invoke-ComposeLog stop gotrue postgrest powersync caddy | Out-Null

$ContenedorPg = (Invoke-Compose ps -q postgres | Select-Object -First 1)
$PgPassword = Env-Obtener $Global:ArchivoEnvInfra "POSTGRES_PASSWORD"

Log-Info "Restaurando (esto puede tardar varios minutos)..."
$env:PGPASSWORD = $PgPassword
try {
  $codigoRestore = Invoke-Nativo `
    -Linea "docker exec -i -e PGPASSWORD $ContenedorPg pg_restore -U supabase_admin -d postgres --clean --if-exists --no-owner" `
    -EntradaDesdeArchivo $ArchivoDump
} finally {
  Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
}
if ($codigoRestore -eq 0) {
  Log-Ok "Restauración completa."
} else {
  Log-Error2 "pg_restore reportó errores. Revisa el log: $Global:ArchivoLog (algunos avisos sobre roles del sistema son normales; si la app no abre después, repite la restauración)."
}

if ($ArchivoTemporal) { Remove-Item -Force $ArchivoTemporal }

Log-Info "Reiniciando el resto de los servicios..."
if ((Invoke-ComposeLog up -d --wait --wait-timeout 180) -ne 0) {
  Fallar "Los servicios no volvieron a quedar saludables después de restaurar. Revisa el log."
}
Log-Ok "Todo arriba de nuevo. Verifica los datos en https://localhost"
