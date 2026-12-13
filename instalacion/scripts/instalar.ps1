# Instalador local (Windows) del Sistema de Gestión - Pensión Señora
# Miriam. Deja todo funcionando en este computador con datos de
# demostración ficticios. Seguro de volver a ejecutar: no borra nada
# que ya exista (secretos, base de datos, cuenta Administradora).
#
# Uso:
#   doble clic en instalacion\instalar.bat
#   (o en una consola: powershell -ExecutionPolicy Bypass -File instalacion\scripts\instalar.ps1 [-SinDemo])

param(
  [switch]$SinDemo
)

$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
. "$PSScriptRoot\comun\Comun.ps1"
Inicializar-Log "instalar"

Write-Host "========================================================================"
Write-Host " Sistema de Gestión - Pensión Señora Myriam - Instalador local"
Write-Host "========================================================================"
Log-Info "Registro detallado de esta instalación: $Global:ArchivoLog"
Write-Host ""

# -----------------------------------------------------------------------
# 1) Requisitos
# -----------------------------------------------------------------------
Log-Info "Paso 1 de 7 - Verificando requisitos..."
if (-not (Verificar-Docker)) { Fallar "Instala Docker Desktop y vuelve a ejecutar este instalador." }
if (-not (Verificar-Node))   { Fallar "Instala Node.js y vuelve a ejecutar este instalador." }
# La revisión de puertos se omite si los servicios de esta instalación ya
# están corriendo: son ellos los que tienen tomados el 80 y el 443, y
# volver a ejecutar el instalador tiene que seguir siendo seguro (por
# ejemplo, para crear la cuenta Administradora de una instalación en la
# que ese paso quedó pendiente).
if (Hay-ServiciosCorriendo) {
  Log-Aviso "Los servicios de esta instalación ya están corriendo: se omite la revisión de puertos (los está usando este mismo sistema)."
} elseif (-not (Verificar-PuertosRequeridos)) {
  Fallar "Libera los puertos indicados y vuelve a ejecutar este instalador."
}
Write-Host ""

# -----------------------------------------------------------------------
# 2) infra\.env - secretos aleatorios, generados una sola vez
# -----------------------------------------------------------------------
Log-Info "Paso 2 de 7 - Preparando configuración y secretos..."
if (Test-Path $Global:ArchivoEnvInfra) {
  Log-Aviso "Ya existe $Global:ArchivoEnvInfra de una instalación anterior: se reutiliza sin tocar los secretos."
  Migrar-ConfiguracionTls
} else {
  Copy-Item (Join-Path $Global:DirInfra ".env.example") $Global:ArchivoEnvInfra
  Env-Fijar $Global:ArchivoEnvInfra "POSTGRES_PASSWORD" (Generar-Secreto 24)
  Env-Fijar $Global:ArchivoEnvInfra "JWT_SECRET" (Generar-Secreto 32)
  Env-Fijar $Global:ArchivoEnvInfra "AUTH_DB_PASSWORD" (Generar-Secreto 24)
  Env-Fijar $Global:ArchivoEnvInfra "AUTHENTICATOR_DB_PASSWORD" (Generar-Secreto 24)
  Env-Fijar $Global:ArchivoEnvInfra "POWERSYNC_DB_PASSWORD" (Generar-Secreto 24)
  Env-Fijar $Global:ArchivoEnvInfra "SITE_URL" "https://localhost"
  Env-Fijar $Global:ArchivoEnvInfra "SITE_DOMAIN" ":443"
  # HTTPS local con la CA interna de Caddy y certificados a demanda, para
  # que funcionen igual https://localhost y https://<IP de la Wi-Fi>.
  Env-Fijar $Global:ArchivoEnvInfra "CADDY_TLS_SNIPPET" "tls-local.caddy"
  Log-Ok "Se generaron secretos nuevos en $Global:ArchivoEnvInfra (nunca se guardan en el repositorio)."
}

$JwtSecret = Env-Obtener $Global:ArchivoEnvInfra "JWT_SECRET"
if (-not $JwtSecret) { Fallar "No se pudo leer JWT_SECRET de $Global:ArchivoEnvInfra." }

if (Test-Path $Global:ArchivoEnvApp) {
  Log-Aviso "Ya existe $Global:ArchivoEnvApp de una instalación anterior: se reutiliza sin tocarlo."
} else {
  Copy-Item (Join-Path $Global:DirApp ".env.example") $Global:ArchivoEnvApp
  $AnonKey = node "$PSScriptRoot\comun\generar-jwt.cjs" $JwtSecret "anon"
  # Sin esta comprobación, un fallo de node dejaría la clave vacía en
  # app\.env y la aplicación no podría hablar con el backend, con un
  # error confuso recién al intentar iniciar sesión.
  if ($LASTEXITCODE -ne 0 -or -not $AnonKey -or "$AnonKey".Split('.').Count -ne 3) {
    Fallar "No se pudo generar la clave de acceso de la aplicación (comun\generar-jwt.cjs). Revisa que Node.js funcione: ""node -v""."
  }
  Env-Fijar $Global:ArchivoEnvApp "VITE_SUPABASE_URL" "https://localhost"
  Env-Fijar $Global:ArchivoEnvApp "VITE_SUPABASE_ANON_KEY" $AnonKey
  Env-Fijar $Global:ArchivoEnvApp "VITE_POWERSYNC_URL" "https://localhost/sync"
  Log-Ok "Se generó $Global:ArchivoEnvApp con una clave anónima firmada con el secreto de esta instalación."
}
Write-Host ""

# -----------------------------------------------------------------------
# 3) Compilar la aplicación web (Caddy sirve app\dist)
# -----------------------------------------------------------------------
Log-Info "Paso 3 de 7 - Compilando la aplicación web (puede tardar varios minutos la primera vez)..."
Push-Location $Global:DirApp
try {
  if ((Invoke-Nativo -Linea "npm install --no-audit --no-fund") -ne 0) {
    Fallar "Falló ""npm install"" (descarga de dependencias). Revisa el log para el detalle."
  }
  if ((Invoke-Nativo -Linea "npm run build") -ne 0) {
    Fallar "Falló la compilación (""npm run build""). Revisa el log para el detalle."
  }
} finally {
  Pop-Location
}
Log-Ok "Aplicación web compilada en app\dist."
Write-Host ""

# -----------------------------------------------------------------------
# 4) Levantar el backend con Docker Compose
# -----------------------------------------------------------------------
Log-Info "Paso 4 de 7 - Levantando los servicios (Postgres, autenticación, API, sincronización, HTTPS)..."
if ((Invoke-ComposeLog up -d --wait --wait-timeout 300) -ne 0) {
  Invoke-Compose ps
  Fallar "No todos los servicios quedaron saludables. Revisa el log y ejecuta ""instalacion\logs.bat"" para más detalle."
}
Log-Ok "Todos los servicios están arriba."
Write-Host ""

# -----------------------------------------------------------------------
# 5) Certificado raíz de Caddy (para instalarlo en celulares, modo red local)
# -----------------------------------------------------------------------
$ContenedorPg = (Invoke-Compose ps -q postgres | Select-Object -First 1)
if (-not $ContenedorPg) { Fallar "No se encontró el contenedor de Postgres en ejecución." }

$ArchivoCa = Join-Path $Global:DirInstalacion "certificado-raiz-caddy.crt"
# Por Invoke-Nativo (a través de cmd) y no por PowerShell directo:
# "docker compose cp" informa su progreso por el error estándar, y en
# PowerShell 5.1 eso se vuelve una excepción que corta el instalador.
# Las rutas van entre comillas por si la carpeta tiene espacios.
for ($i = 0; $i -lt 5; $i++) {
  Invoke-ComposeLog cp """caddy:/data/caddy/pki/authorities/local/root.crt""" """$ArchivoCa""" | Out-Null
  if (Test-Path $ArchivoCa) { break }
  Start-Sleep -Seconds 2
}
if (Test-Path $ArchivoCa) {
  Log-Ok "Certificado raíz de Caddy guardado en: $ArchivoCa (para instalarlo en celulares, ver INSTALACION_LOCAL.md)."

  # Instalarlo en este computador no es un lujo: los navegadores se
  # niegan a registrar el Service Worker si el certificado no es de
  # confianza (incluso después de aceptar la advertencia a mano), y sin
  # Service Worker la aplicación NO funciona sin conexión.
  if ((Certificado-EsDeConfianza) -eq $false) {
    Write-Host ""
    Write-Host "Falta un paso para que la aplicacion funcione SIN CONEXION: este computador"
    Write-Host "todavia no confia en el certificado de https://localhost. Mientras no confie,"
    Write-Host "el navegador se niega a instalar la parte de la aplicacion que la hace andar"
    Write-Host "sin senal (aunque uno acepte la advertencia a mano)."
    Write-Host "Windows va a pedir una confirmacion aparte: hay que responder que Si."
    Write-Host ""
    if (Confirmar "¿Instalar ese certificado como de confianza ahora?") {
      & powershell -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot\confiar-certificado.ps1" -SinPreguntar
      if ($LASTEXITCODE -ne 0 -or (Certificado-EsDeConfianza) -ne $true) {
        Log-Aviso "No quedó instalado el certificado. Puedes hacerlo después con instalacion\confiar-certificado.bat."
      }
    } else {
      Log-Aviso "Se omitió. Cuando quieras hacerlo: instalacion\confiar-certificado.bat (sin eso, la aplicación no funciona sin conexión)."
    }
  }
} else {
  Log-Aviso "No se pudo copiar el certificado raíz de Caddy todavía. Puedes obtenerlo más tarde con instalacion\confiar-certificado.bat (ver INSTALACION_LOCAL.md)."
}
Write-Host ""

# -----------------------------------------------------------------------
# 6) Cuenta Administradora inicial
# -----------------------------------------------------------------------
Log-Info "Paso 5 de 7 - Cuenta Administradora..."
$PgPassword = Env-Obtener $Global:ArchivoEnvInfra "POSTGRES_PASSWORD"
# Sin "2>>" de PowerShell: si psql escribe algo en el error estándar,
# esa redirección corta el script con una excepción cruda (ver
# Invoke-Nativo en comun\Comun.ps1). Acá solo interesa el número que
# imprime, así que se descarta el error estándar dentro de cmd.
$YaHayAdmin = (cmd /c "docker exec -e PGPASSWORD=$PgPassword $ContenedorPg psql -U supabase_admin -d postgres -tA -c ""select count(*) from public.usuario where rol = 'administradora';"" 2>nul") | Select-Object -First 1
if ($YaHayAdmin) { $YaHayAdmin = "$YaHayAdmin".Trim() }

if ($YaHayAdmin -and $YaHayAdmin -ne "0") {
  Log-Aviso "Ya existe una cuenta Administradora de una instalación anterior: no se solicita otra."
} else {
  Write-Host "Vamos a crear la cuenta de la Administradora. La contraseña NO se guarda en ningún"
  Write-Host "archivo ni se muestra en pantalla."
  Write-Host "La contraseña debe tener al menos 12 caracteres (es la regla del sistema, HU-35)."

  # Todo el paso de la cuenta se reintenta: si la base de datos rechaza
  # los datos (por ejemplo una contraseña corta), antes se caía la
  # instalación completa y había que volver a correrla desde cero,
  # recompilando la aplicación otra vez. Ahora solo se vuelve a preguntar.
  $CuentaCreada = $false
  $IntentoCuenta = 0
  while (-not $CuentaCreada) {
  $IntentoCuenta++
  if ($IntentoCuenta -gt 3) {
    Fallar "No se pudo crear la cuenta Administradora después de 3 intentos. El resto del sistema quedó instalado y corriendo: para reintentar solo esta parte, vuelve a ejecutar instalacion\instalar.bat."
  }

  $AdminEmail = Read-Host "Correo para la Administradora [admin@pension-local.test]"
  if (-not $AdminEmail) { $AdminEmail = "admin@pension-local.test" }
  $AdminNombre = Read-Host "Nombre de la Administradora [Administradora]"
  if (-not $AdminNombre) { $AdminNombre = "Administradora" }

  # Las mismas reglas que valida public.crear_cuenta_usuario, revisadas
  # acá para avisar antes de ir a la base de datos.
  if ($AdminEmail -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') {
    Write-Host "Ese correo no parece válido (hace falta algo como nombre@dominio.cl). Probemos de nuevo."
    continue
  }
  if (-not $AdminNombre.Trim()) {
    Write-Host "El nombre no puede quedar vacío. Probemos de nuevo."
    continue
  }

  $AdminPassPlano = $null
  # Con límite de intentos a propósito: si este script se ejecuta sin una
  # consola interactiva (por ejemplo desde una tarea programada o un
  # pipeline), Read-Host devuelve vacío cada vez y un "while ($true)"
  # quedaría girando para siempre sin que nadie vea el problema.
  $Intentos = 0
  while ($true) {
    $Intentos++
    if ($Intentos -gt 5) {
      Fallar "Demasiados intentos con la contraseña. Si estás ejecutando el instalador sin una consola interactiva, córrelo a mano con doble clic en instalacion\instalar.bat."
    }
    $Pass1 = Read-Host "Contraseña (mínimo 12 caracteres)" -AsSecureString
    $Pass2 = Read-Host "Repite la contraseña" -AsSecureString
    $P1 = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToGlobalAllocUnicode($Pass1))
    $P2 = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToGlobalAllocUnicode($Pass2))
    if ($P1 -ne $P2) {
      Write-Host "Las contraseñas no coinciden, intenta de nuevo."
    } elseif ($P1.Length -lt 12) {
      # 12 y no 8: es lo que exige public.crear_cuenta_usuario desde la
      # migración 0017 (HU-35, política propia por sobre el mínimo de 8
      # de OWASP ASVS 5.0). Con 8 acá, la base de datos rechazaba la
      # cuenta y la instalación se caía al final.
      Write-Host "La contraseña debe tener al menos 12 caracteres."
    } elseif (-not $P1.Trim()) {
      Write-Host "La contraseña no puede ser solo espacios."
    } else {
      $AdminPassPlano = $P1
      break
    }
  }

  # La contraseña viaja SOLO por variables de entorno (docker exec -e
  # NOMBRE, sin "=valor"), nunca escrita en la línea de comandos: así no
  # queda visible para otros procesos del computador ni en el log. El
  # archivo temporal contiene únicamente las instrucciones \getenv de
  # psql, ningún dato secreto.
  $env:PGPASSWORD   = $PgPassword
  $env:ADMIN_EMAIL  = $AdminEmail
  $env:ADMIN_PASS   = $AdminPassPlano
  $env:ADMIN_NOMBRE = $AdminNombre

  $SqlCrearAdmin = @(
    "\getenv v_email ADMIN_EMAIL",
    "\getenv v_pass ADMIN_PASS",
    "\getenv v_nombre ADMIN_NOMBRE",
    "select public.crear_cuenta_usuario(:'v_email', :'v_pass', :'v_nombre', 'administradora');"
  ) -join "`n"
  $ArchivoSqlAdmin = Join-Path $env:TEMP "pension-myriam-crear-admin.sql"
  # Sin BOM y con saltos de línea de Unix: psql corre dentro del
  # contenedor Linux y un \r al final de cada línea le estorba.
  [System.IO.File]::WriteAllText($ArchivoSqlAdmin, $SqlCrearAdmin + "`n", (New-Object System.Text.UTF8Encoding($false)))
  try {
    $codigo = Invoke-Nativo `
      -Linea "docker exec -i -e PGPASSWORD -e ADMIN_EMAIL -e ADMIN_PASS -e ADMIN_NOMBRE $ContenedorPg psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f /dev/stdin" `
      -EntradaDesdeArchivo $ArchivoSqlAdmin
  } finally {
    Remove-Item -Force -ErrorAction SilentlyContinue $ArchivoSqlAdmin
    Remove-Item Env:\ADMIN_PASS, Env:\ADMIN_EMAIL, Env:\ADMIN_NOMBRE, Env:\PGPASSWORD -ErrorAction SilentlyContinue
    $AdminPassPlano = $null
  }
  if ($codigo -eq 0) {
    $CuentaCreada = $true
    Log-Ok "Cuenta Administradora creada: $AdminEmail"
  } else {
    # El motivo lo escribió psql en el log ("ERROR: La contraseña debe
    # tener al menos 12 caracteres.", por ejemplo). Mostrarlo acá evita
    # que haya que ir a leer el archivo para entender qué corregir.
    $Motivo = (Get-Content $Global:ArchivoLog -ErrorAction SilentlyContinue |
      Where-Object { $_ -match 'ERROR:' } | Select-Object -Last 1)
    if ($Motivo -and $Motivo -match 'ERROR:\s*(.+)$') { $Motivo = $Matches[1].Trim() }
    if ($Motivo) {
      Log-Aviso "La base de datos no aceptó la cuenta: $Motivo"
    } else {
      Log-Aviso "La base de datos no aceptó la cuenta. El detalle está en: $Global:ArchivoLog"
    }
    Write-Host "Probemos otra vez (el resto de la instalación ya está hecho)."
    Write-Host ""
  }
  }
}
Write-Host ""

# -----------------------------------------------------------------------
# 7) Datos de demostración (ficticios)
# -----------------------------------------------------------------------
Log-Info "Paso 6 de 7 - Datos de demostración..."
$CargarDemo = $true
if ($SinDemo) {
  $CargarDemo = $false
} elseif (-not (Confirmar "¿Cargar datos de demostración ficticios (habitaciones, una empresa de ejemplo y consumos de ejemplo)?")) {
  $CargarDemo = $false
}

if ($CargarDemo) {
  # Copia temporal sin los \r de Windows: el psql del contenedor es
  # Linux (equivale al "tr -d '\r'" de la versión .sh).
  $SeedOriginal = Join-Path $Global:DirDb "seed-instalacion-demo.sql"
  $SeedSinCr = Join-Path $env:TEMP "pension-myriam-seed-demo.sql"
  [System.IO.File]::WriteAllText(
    $SeedSinCr,
    ([System.IO.File]::ReadAllText($SeedOriginal) -replace "`r", ""),
    (New-Object System.Text.UTF8Encoding($false)))
  $env:PGPASSWORD = $PgPassword
  try {
    $codigo = Invoke-Nativo `
      -Linea "docker exec -i -e PGPASSWORD $ContenedorPg psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f /dev/stdin" `
      -EntradaDesdeArchivo $SeedSinCr
  } finally {
    Remove-Item -Force -ErrorAction SilentlyContinue $SeedSinCr
    Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
  }
  if ($codigo -ne 0) {
    Log-Aviso "No se pudieron cargar los datos de demostración (revisa el log). El resto de la instalación sigue funcionando igual."
  } else {
    Log-Ok "Datos de demostración cargados. Cuenta de ejemplo: encargada.demo@pension-local.test / DemoPension2026!"
  }
} else {
  Log-Info "Se omiten los datos de demostración (-SinDemo o se respondió que no)."
}
Write-Host ""

# -----------------------------------------------------------------------
# 8) Resumen final
# -----------------------------------------------------------------------
Log-Info "Paso 7 de 7 - Resumen"
Write-Host "========================================================================"
Log-Ok "Instalación lista."
Write-Host ""
Write-Host "  Dirección para abrir la aplicación: https://localhost"
Write-Host "  (el navegador va a avisar que el certificado no es de una autoridad"
Write-Host "   conocida porque es un certificado local generado por Caddy - es"
Write-Host "   esperado; elige `"Avanzado`" / `"Continuar de todas formas`". Ver"
Write-Host "   INSTALACION_LOCAL.md para instalarlo como certificado de confianza,"
Write-Host "   especialmente si vas a usar la app desde celulares.)"
Write-Host ""
Invoke-Compose ps
Write-Host ""
Write-Host "  Próximos pasos (doble clic en la carpeta instalacion\):"
Write-Host "   - Levantar y abrir la página: levantar.bat"
Write-Host "   - Apagar:                     detener.bat"
Write-Host "   - Ver si está funcionando:    estado.bat"
Write-Host "   - Ver registros técnicos:     logs.bat"
Write-Host "   - Respaldar la base de datos: respaldar.bat"
Write-Host "   - Guía completa y modo red local (celulares por Wi-Fi): INSTALACION_LOCAL.md"
Write-Host "========================================================================"
