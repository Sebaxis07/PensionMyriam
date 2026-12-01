# =====================================================================
# Carga db/seed_demo_costos_v2.sql SOLO en la base de desarrollo local.
# Nunca ejecutar contra producción.
# =====================================================================
param(
  [string]$Container = "pension-myriam-postgres-1",
  [string]$Database = "postgres"
)

$ErrorActionPreference = "Stop"

if ($Database -match "prod|real") {
  throw "BLOQUEADO: no se permite ejecutar seed demo sobre una base llamada '$Database'."
}

Write-Host "Cargando seed_demo_costos_v2.sql en contenedor '$Container' (base '$Database')..." -ForegroundColor Cyan

$sql = @"
SET app.entorno_demo = 'SI_SOLO_DESARROLLO';
$(Get-Content -Raw -Path (Join-Path $PSScriptRoot "..\db\seed_demo_costos_v2.sql"))
"@

$sql | docker exec -i $Container sh -c "PGPASSWORD=`"`$POSTGRES_PASSWORD`" psql -U supabase_admin -d $Database -v ON_ERROR_STOP=1"
if ($LASTEXITCODE -ne 0) {
  throw "Falló la carga del seed demo (exit $LASTEXITCODE)."
}

Write-Host "Seed demo de Costos v2 cargado correctamente." -ForegroundColor Green
