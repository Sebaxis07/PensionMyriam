# Pone una contraseña nueva a una cuenta de este computador, cuando
# alguien la olvidó. NO muestra ni recupera la contraseña anterior (está
# guardada como hash bcrypt y no se puede leer): la reemplaza por una
# nueva que escribes acá.
#
# Es el "procedimiento manual del equipo" que reemplaza al correo de
# recuperación: el sistema no tiene SMTP ni autorregistro a propósito.
# Requiere estar sentado frente a este computador (ya con acceso a
# infra\.env), igual que restaurar.bat o desinstalar.bat.
#
# Uso:
#   doble clic en instalacion\clave-nueva.bat
#   (o en una consola: powershell -File instalacion\scripts\clave-nueva.ps1 -Correo "admin@...")
param(
  [string]$Correo
)

$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
. "$PSScriptRoot\comun\Comun.ps1"
Inicializar-Log "clave-nueva"

Write-Host "========================================================================"
Write-Host " Pension Senora Miriam - contrasena nueva para una cuenta"
Write-Host "========================================================================"
Write-Host ""

if (-not (Test-Path $Global:ArchivoEnvInfra)) {
  Fallar "No se encontró $Global:ArchivoEnvInfra. Ejecuta primero instalacion\instalar.bat."
}
if (-not (Verificar-Docker)) { Fallar "Revisa Docker e inténtalo de nuevo." }

$ContenedorPg = (Invoke-Compose ps -q postgres | Select-Object -First 1)
if (-not $ContenedorPg) {
  Fallar "La base de datos no está corriendo. Ejecuta instalacion\levantar.bat y vuelve a intentarlo."
}
$PgPassword = Env-Obtener $Global:ArchivoEnvInfra "POSTGRES_PASSWORD"
$env:PGPASSWORD = $PgPassword

try {
  # ---------------------------------------------------------------------
  # 1) Mostrar las cuentas que existen (solo rol, correo y nombre; nada
  #    secreto) para no tener que adivinar el correo.
  # ---------------------------------------------------------------------
  Write-Host "Cuentas que existen en este computador:"
  Write-Host ""
  cmd /c "docker exec -e PGPASSWORD $ContenedorPg psql -U supabase_admin -d postgres -c ""select rol, email, nombre from public.usuario order by rol, created_at;"" 2>nul"
  Write-Host ""

  # ---------------------------------------------------------------------
  # 2) Qué cuenta se va a cambiar
  # ---------------------------------------------------------------------
  if (-not $Correo) {
    # Si hay una sola Administradora, se ofrece como valor por omisión:
    # es el caso que motiva este script casi siempre.
    $CorreoSugerido = (cmd /c "docker exec -e PGPASSWORD $ContenedorPg psql -U supabase_admin -d postgres -tA -c ""select email from public.usuario where rol = 'administradora' and email is not null order by created_at limit 1;"" 2>nul") | Select-Object -First 1
    if ($CorreoSugerido) { $CorreoSugerido = "$CorreoSugerido".Trim() }
    if ($CorreoSugerido) {
      $Correo = Read-Host "Correo de la cuenta a cambiar [$CorreoSugerido]"
      if (-not $Correo) { $Correo = $CorreoSugerido }
    } else {
      $Correo = Read-Host "Correo de la cuenta a cambiar"
    }
  }
  if (-not "$Correo".Trim()) { Fallar "No se indicó ningún correo." }
  $Correo = "$Correo".Trim()

  # Si la cuenta existe o no se comprueba más abajo, en la misma corrida
  # de psql que hace el cambio: el correo viaja por variable de entorno y
  # se usa con :'v_email', que psql escapa solo. Pegar el valor dentro del
  # texto del SQL sería una vía de inyección (y se rompería con un
  # apóstrofo en el correo).

  # ---------------------------------------------------------------------
  # 3) La contraseña nueva (mismas reglas que crear_cuenta_usuario)
  # ---------------------------------------------------------------------
  Write-Host ""
  Write-Host "La contraseña nueva debe tener al menos 12 caracteres (regla del sistema, HU-35)."
  Write-Host "No se guarda en ningún archivo ni se muestra en pantalla."
  $ClaveNueva = $null
  $Intentos = 0
  while ($true) {
    $Intentos++
    if ($Intentos -gt 5) {
      Fallar "Demasiados intentos. Vuelve a ejecutar instalacion\clave-nueva.bat cuando tengas la contraseña decidida."
    }
    $C1 = Read-Host "Contraseña nueva (mínimo 12 caracteres)" -AsSecureString
    $C2 = Read-Host "Repite la contraseña nueva" -AsSecureString
    $T1 = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToGlobalAllocUnicode($C1))
    $T2 = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToGlobalAllocUnicode($C2))
    if ($T1 -ne $T2) {
      Write-Host "Las contraseñas no coinciden, intenta de nuevo."
    } elseif ($T1.Length -lt 12) {
      Write-Host "La contraseña debe tener al menos 12 caracteres."
    } elseif (-not $T1.Trim()) {
      Write-Host "La contraseña no puede ser solo espacios."
    } else {
      $ClaveNueva = $T1
      break
    }
  }

  # ---------------------------------------------------------------------
  # 4) Cambiarla
  # ---------------------------------------------------------------------
  # El hash se calcula igual que en public.crear_cuenta_usuario
  # (extensions.crypt con gen_salt('bf')), que es lo que GoTrue espera en
  # auth.users.encrypted_password. El "and length(...) >= 12" repite la
  # validación dentro de la base de datos: así una contraseña corta no
  # puede entrar ni siquiera por error de este script.
  #
  # Además se borran las sesiones abiertas de esa cuenta: si alguien
  # seguía con sesión iniciada en otro celular, tendrá que volver a
  # entrar con la contraseña nueva.
  $env:CLAVE_EMAIL = $Correo
  $env:CLAVE_NUEVA = $ClaveNueva
  $Sql = @(
    "\getenv v_email CLAVE_EMAIL",
    "\getenv v_pass CLAVE_NUEVA",
    "select 'CUENTAS_CON_ESE_CORREO:' || count(*) from auth.users where lower(email) = lower(:'v_email');",
    "update auth.users",
    "   set encrypted_password = extensions.crypt(:'v_pass', extensions.gen_salt('bf')),",
    "       updated_at = now()",
    " where lower(email) = lower(:'v_email')",
    "   and length(:'v_pass') >= 12",
    "   and btrim(:'v_pass') <> ''",
    "returning 'CLAVE_CAMBIADA:' || email;",
    "delete from auth.refresh_tokens where user_id in (select id::text from auth.users where lower(email) = lower(:'v_email'));",
    "delete from auth.sessions where user_id in (select id from auth.users where lower(email) = lower(:'v_email'));"
  ) -join "`n"
  $ArchivoSql = Join-Path $env:TEMP "pension-myriam-clave-nueva.sql"
  # Sin BOM y con saltos de línea de Unix: psql corre dentro del
  # contenedor Linux y un \r al final de cada línea le estorba.
  [System.IO.File]::WriteAllText($ArchivoSql, $Sql + "`n", (New-Object System.Text.UTF8Encoding($false)))

  try {
    $Codigo = Invoke-Nativo `
      -Linea "docker exec -i -e PGPASSWORD -e CLAVE_EMAIL -e CLAVE_NUEVA $ContenedorPg psql -U supabase_admin -d postgres -tA -v ON_ERROR_STOP=1 -f /dev/stdin" `
      -EntradaDesdeArchivo $ArchivoSql
  } finally {
    Remove-Item -Force -ErrorAction SilentlyContinue $ArchivoSql
    Remove-Item Env:\CLAVE_NUEVA, Env:\CLAVE_EMAIL -ErrorAction SilentlyContinue
    $ClaveNueva = $null
  }

  # El log guarda la salida de psql (sin la contraseña: viaja por
  # variable de entorno, no por la línea de comandos).
  $Cambiada = (Get-Content $Global:ArchivoLog -ErrorAction SilentlyContinue |
    Where-Object { $_ -match 'CLAVE_CAMBIADA:' } | Select-Object -Last 1)

  if ($Codigo -ne 0 -or -not $Cambiada) {
    # Distinguir los dos motivos posibles ayuda a saber qué corregir.
    $Conteo = (Get-Content $Global:ArchivoLog -ErrorAction SilentlyContinue |
      Where-Object { $_ -match 'CUENTAS_CON_ESE_CORREO:' } | Select-Object -Last 1)
    if ($Conteo -match 'CUENTAS_CON_ESE_CORREO:\s*0\s*$') {
      Fallar "No existe ninguna cuenta con el correo $Correo en este computador. Revisa la lista de arriba y vuelve a intentarlo."
    }
    $Motivo = (Get-Content $Global:ArchivoLog -ErrorAction SilentlyContinue |
      Where-Object { $_ -match 'ERROR:' } | Select-Object -Last 1)
    if ($Motivo -and $Motivo -match 'ERROR:\s*(.+)$') { $Motivo = $Matches[1].Trim() }
    if ($Motivo) {
      Fallar "No se pudo cambiar la contraseña: $Motivo"
    } else {
      Fallar "No se pudo cambiar la contraseña. El detalle está en: $Global:ArchivoLog"
    }
  }

  Write-Host ""
  Write-Host "========================================================================"
  Log-Ok "Contraseña cambiada para: $Correo"
  Write-Host ""
  Write-Host "  Entra en https://localhost con ese correo y la contraseña nueva."
  Write-Host "  Si esa cuenta tenia la sesion abierta en algun celular, ahi habra que"
  Write-Host "  volver a iniciar sesion."
  Write-Host "========================================================================"
} finally {
  Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
}
