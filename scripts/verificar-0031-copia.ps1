<#
.SYNOPSIS
  Prueba la migración 0031_unidades_base_y_umbrales.sql sobre una BASE COPIA
  (nunca sobre la base real), verificando:
    1. Idempotencia: corre 0031 DOS veces seguidas sin errores ni re-escalado.
    2. Preservación de valor: tabla antes/después por insumo
       (unidad, cantidad_total, costo_promedio, cantidad_total * costo_promedio)
       y total general con tolerancia declarada <= $0,01.

.EXAMPLE
  .\scripts\verificar-0031-copia.ps1 -DumpPath .\respaldo_pre_0031.dump
#>
param(
  [string]$Container = "pension-myriam-postgres-1",
  [string]$DumpPath = "",
  [string]$DbCopia = "pension_copia_0031",
  [string]$PgPassword = "",
  [double]$ToleranciaPesos = 0.01
)

$ErrorActionPreference = "Continue"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$Mig0031 = Join-Path $RepoRoot "db\migrations\0031_unidades_base_y_umbrales.sql"

if (-not $PgPassword) {
  $PgPassword = (docker exec $Container printenv POSTGRES_PASSWORD).Trim()
}

function Invoke-Psql {
  param([string]$Db, [string]$Sql, [switch]$TuplesOnly)
  $extra = if ($TuplesOnly) { @("-t", "-A") } else { @() }
  $Sql | docker exec -i -e "PGPASSWORD=$PgPassword" $Container psql -U supabase_admin -d $Db -v ON_ERROR_STOP=1 @extra -f /dev/stdin
  if ($LASTEXITCODE -ne 0) { throw "psql falló sobre $Db (exit $LASTEXITCODE)" }
}

Write-Host "=== Verificación de migración 0031 sobre COPIA ($DbCopia) ===" -ForegroundColor Cyan

Invoke-Psql -Db "postgres" -Sql "DROP DATABASE IF EXISTS $DbCopia;" | Out-Null
Invoke-Psql -Db "postgres" -Sql "CREATE DATABASE $DbCopia;" | Out-Null

try {
  if ($DumpPath -and (Test-Path $DumpPath)) {
    Write-Host "[1/5] Restaurando respaldo custom desde $DumpPath en $DbCopia..."
    Get-Content -Encoding Byte -ReadCount 0 $DumpPath | docker exec -i -e "PGPASSWORD=$PgPassword" $Container pg_restore -U supabase_admin -d $DbCopia --no-owner --no-acl 2>$null | Out-Null
  } else {
    Write-Host "[1/5] Creando copia en vuelo de 'postgres' dentro de '$DbCopia' (sin tocar la original)..."
    docker exec -e "PGPASSWORD=$PgPassword" $Container bash -lc "pg_dump -U supabase_admin -Fc postgres 2>/dev/null | pg_restore -U supabase_admin -d $DbCopia --no-owner --no-acl 2>/dev/null || true" | Out-Null
  }

  Write-Host "[2/5] Capturando estado ANTES por insumo..."
  Invoke-Psql -Db $DbCopia -Sql @"
    DROP TABLE IF EXISTS public._verif_0031_antes;
    CREATE TABLE public._verif_0031_antes AS
    SELECT id,
           nombre,
           unidad_medida AS unidad_antes,
           cantidad_total::numeric(18, 4) AS cantidad_antes,
           costo_promedio::numeric(18, 6) AS costo_antes,
           round((cantidad_total * costo_promedio)::numeric, 2) AS valor_antes
      FROM public.insumo;
"@ | Out-Null

  $sqlContent = (Get-Content -Raw -Encoding UTF8 $Mig0031) -replace "`r`n", "`n"
  Write-Host "[3/5] Aplicando 0031 (corrida 1 de 2)..."
  Invoke-Psql -Db $DbCopia -Sql $sqlContent | Out-Null
  Write-Host "[4/5] Aplicando 0031 por segunda vez (prueba de idempotencia)..."
  Invoke-Psql -Db $DbCopia -Sql $sqlContent | Out-Null
  Write-Host "      -> Idempotencia OK (2 corridas consecutivas sin error)." -ForegroundColor Green

  Write-Host "[5/5] Reporte comparativo ANTES vs DESPUÉS (tolerancia declarada: `$$ToleranciaPesos):" -ForegroundColor Cyan
  Invoke-Psql -Db $DbCopia -Sql @"
    SELECT a.nombre,
           a.unidad_antes || ' -> ' || i.unidad_base AS unidad,
           a.cantidad_antes,
           i.cantidad_total AS cantidad_despues,
           a.costo_antes,
           i.costo_promedio AS costo_despues,
           a.valor_antes,
           round((i.cantidad_total * i.costo_promedio)::numeric, 2) AS valor_despues,
           round(((i.cantidad_total * i.costo_promedio) - a.valor_antes)::numeric, 2) AS diferencia
      FROM public._verif_0031_antes a
      JOIN public.insumo i ON i.id = a.id
     ORDER BY a.nombre;
"@

  Invoke-Psql -Db $DbCopia -Sql @"
    SELECT count(*) AS total_insumos,
           coalesce(round(sum(a.valor_antes)::numeric, 2), 0) AS total_valor_antes,
           coalesce(round(sum(i.cantidad_total * i.costo_promedio)::numeric, 2), 0) AS total_valor_despues,
           coalesce(round(sum((i.cantidad_total * i.costo_promedio) - a.valor_antes)::numeric, 2), 0) AS diferencia_total
      FROM public._verif_0031_antes a
      JOIN public.insumo i ON i.id = a.id;
"@

  $diffRaw = (Invoke-Psql -Db $DbCopia -TuplesOnly -Sql @"
    SELECT coalesce(round(sum(abs((i.cantidad_total * i.costo_promedio) - a.valor_antes))::numeric, 4), 0)
      FROM public._verif_0031_antes a
      JOIN public.insumo i ON i.id = a.id;
"@ | Select-Object -Last 1).Trim()

  $diffNum = [double]$diffRaw
  if ($diffNum -gt $ToleranciaPesos) {
    throw "ERROR: La suma de diferencias ($diffNum) supera la tolerancia declarada ($ToleranciaPesos)."
  }
  Write-Host "VERIFICACION OK: diferencia total = $diffNum (tolerancia <= $ToleranciaPesos)." -ForegroundColor Green
} finally {
  Write-Host "Limpiando base copia temporal ($DbCopia)..."
  Invoke-Psql -Db "postgres" -Sql "DROP DATABASE IF EXISTS $DbCopia;" | Out-Null
}
