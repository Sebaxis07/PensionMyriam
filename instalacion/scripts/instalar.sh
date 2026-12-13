#!/usr/bin/env bash
# Instalador local (Linux/macOS) del Sistema de Gestión - Pensión Señora
# Miriam. Deja todo funcionando en este computador con datos de
# demostración ficticios. Pensado para ejecutarse una sola vez, pero es
# seguro volver a ejecutarlo: no borra nada que ya exista (secretos,
# base de datos, cuenta Administradora).
#
# Uso:
#   bash instalacion/scripts/instalar.sh [--sin-demo]
#
#   --sin-demo   no carga los datos ficticios de demostración.
set -uo pipefail

SIN_DEMO=0
for arg in "$@"; do
  case "$arg" in
    --sin-demo) SIN_DEMO=1 ;;
    *) echo "Opción no reconocida: $arg" >&2; exit 2 ;;
  esac
done

cd "$(dirname "${BASH_SOURCE[0]}")"
# shellcheck source=comun/comun.sh
source "./comun/comun.sh"
inicializar_log "instalar"

echo "========================================================================"
echo " Sistema de Gestión - Pensión Señora Myriam · Instalador local"
echo "========================================================================"
log_info "Registro detallado de esta instalación: $ARCHIVO_LOG"
echo

# -----------------------------------------------------------------------
# 1) Requisitos
# -----------------------------------------------------------------------
log_info "Paso 1 de 7 · Verificando requisitos..."
verificar_docker || fallar "Instala Docker y vuelve a ejecutar este instalador."
verificar_node || fallar "Instala Node.js y vuelve a ejecutar este instalador."
# La revisión de puertos se omite si los servicios de esta instalación ya
# están corriendo: son ellos los que tienen tomados el 80 y el 443, y
# volver a ejecutar el instalador tiene que seguir siendo seguro (por
# ejemplo, para crear la cuenta Administradora de una instalación en la
# que ese paso quedó pendiente).
if hay_servicios_corriendo; then
  log_aviso "Los servicios de esta instalación ya están corriendo: se omite la revisión de puertos (los está usando este mismo sistema)."
else
  verificar_puertos_requeridos || fallar "Libera los puertos indicados y vuelve a ejecutar este instalador."
fi
echo

# -----------------------------------------------------------------------
# 2) infra/.env — secretos aleatorios, generados una sola vez
# -----------------------------------------------------------------------
log_info "Paso 2 de 7 · Preparando configuración y secretos..."
if [ -f "$ARCHIVO_ENV_INFRA" ]; then
  log_aviso "Ya existe $ARCHIVO_ENV_INFRA de una instalación anterior: se reutiliza sin tocar los secretos."
  migrar_configuracion_tls
else
  cp "$DIR_INFRA/.env.example" "$ARCHIVO_ENV_INFRA"
  env_fijar "$ARCHIVO_ENV_INFRA" "POSTGRES_PASSWORD" "$(generar_secreto 24)"
  env_fijar "$ARCHIVO_ENV_INFRA" "JWT_SECRET" "$(generar_secreto 32)"
  env_fijar "$ARCHIVO_ENV_INFRA" "AUTH_DB_PASSWORD" "$(generar_secreto 24)"
  env_fijar "$ARCHIVO_ENV_INFRA" "AUTHENTICATOR_DB_PASSWORD" "$(generar_secreto 24)"
  env_fijar "$ARCHIVO_ENV_INFRA" "POWERSYNC_DB_PASSWORD" "$(generar_secreto 24)"
  # Modo local por defecto: todo por HTTPS en un solo puerto (443), sin
  # dominio, válido tanto para https://localhost como para la IP de la
  # red Wi-Fi local (modo red local, ver INSTALACION_LOCAL.md) sin
  # tener que recompilar nada al cambiar de forma de acceder.
  env_fijar "$ARCHIVO_ENV_INFRA" "SITE_URL" "https://localhost"
  env_fijar "$ARCHIVO_ENV_INFRA" "SITE_DOMAIN" ":443"
  # HTTPS local con la CA interna de Caddy y certificados a demanda, para
  # que funcionen igual https://localhost y https://<IP de la Wi-Fi>.
  env_fijar "$ARCHIVO_ENV_INFRA" "CADDY_TLS_SNIPPET" "tls-local.caddy"
  log_ok "Se generaron secretos nuevos en $ARCHIVO_ENV_INFRA (nunca se guardan en el repositorio)."
fi

JWT_SECRET="$(env_obtener "$ARCHIVO_ENV_INFRA" "JWT_SECRET")"
[ -n "$JWT_SECRET" ] || fallar "No se pudo leer JWT_SECRET de $ARCHIVO_ENV_INFRA."

if [ -f "$ARCHIVO_ENV_APP" ]; then
  log_aviso "Ya existe $ARCHIVO_ENV_APP de una instalación anterior: se reutiliza sin tocarlo."
else
  cp "$DIR_APP/.env.example" "$ARCHIVO_ENV_APP"
  ANON_KEY="$(node "./comun/generar-jwt.cjs" "$JWT_SECRET" "anon")"
  # Sin esta comprobación, un fallo de node dejaría la clave vacía en
  # app/.env y la aplicación no podría hablar con el backend, con un
  # error confuso recién al intentar iniciar sesión.
  case "$ANON_KEY" in
    *.*.*) : ;;
    *) fallar "No se pudo generar la clave de acceso de la aplicación (comun/generar-jwt.cjs). Revisa que Node.js funcione: \"node -v\"." ;;
  esac
  env_fijar "$ARCHIVO_ENV_APP" "VITE_SUPABASE_URL" "https://localhost"
  env_fijar "$ARCHIVO_ENV_APP" "VITE_SUPABASE_ANON_KEY" "$ANON_KEY"
  env_fijar "$ARCHIVO_ENV_APP" "VITE_POWERSYNC_URL" "https://localhost/sync"
  log_ok "Se generó $ARCHIVO_ENV_APP con una clave anónima firmada con el secreto de esta instalación."
fi
echo

# -----------------------------------------------------------------------
# 3) Compilar la aplicación web (Caddy sirve app/dist)
# -----------------------------------------------------------------------
log_info "Paso 3 de 7 · Compilando la aplicación web (puede tardar varios minutos la primera vez)..."
(
  cd "$DIR_APP"
  npm install --no-audit --no-fund >> "$ARCHIVO_LOG" 2>&1 || exit 1
  npm run build >> "$ARCHIVO_LOG" 2>&1 || exit 1
) || fallar "Falló la compilación de la aplicación web. Revisa el log para el detalle."
log_ok "Aplicación web compilada en app/dist."
echo

# -----------------------------------------------------------------------
# 4) Levantar el backend con Docker Compose
# -----------------------------------------------------------------------
log_info "Paso 4 de 7 · Levantando los servicios (Postgres, autenticación, API, sincronización, HTTPS)..."
compose up -d --wait --wait-timeout 300 >> "$ARCHIVO_LOG" 2>&1
if [ $? -ne 0 ]; then
  echo
  compose ps
  fallar "No todos los servicios quedaron saludables. Revisa el log y \"instalacion/scripts/logs.sh\" para más detalle."
fi
log_ok "Todos los servicios están arriba."
echo

# -----------------------------------------------------------------------
# 5) Certificado raíz de Caddy, para instalarlo en celulares (modo red local)
# -----------------------------------------------------------------------
CONTENEDOR_PG="$(compose ps -q postgres)"
[ -n "$CONTENEDOR_PG" ] || fallar "No se encontró el contenedor de Postgres en ejecución."

ARCHIVO_CA="$DIR_INSTALACION/certificado-raiz-caddy.crt"
for _ in 1 2 3 4 5; do
  compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$ARCHIVO_CA" >/dev/null 2>&1 && break
  sleep 2
done
if [ -f "$ARCHIVO_CA" ]; then
  log_ok "Certificado raíz de Caddy guardado en: $ARCHIVO_CA (para instalarlo en celulares, ver INSTALACION_LOCAL.md)."
  # Instalarlo en este computador no es un lujo: los navegadores se
  # niegan a registrar el Service Worker si el certificado no es de
  # confianza (incluso después de aceptar la advertencia a mano), y sin
  # Service Worker la aplicación NO funciona sin conexión.
  echo
  log_aviso "Falta un paso para que la aplicación funcione SIN CONEXIÓN: que este computador confíe en ese certificado."
  echo "  -> Ejecútalo cuando termine la instalación (pide sudo):"
  echo "     bash instalacion/scripts/confiar-certificado.sh"
else
  log_aviso "No se pudo copiar el certificado raíz de Caddy todavía. Puedes obtenerlo más tarde con el mismo comando (ver INSTALACION_LOCAL.md)."
fi
echo

# -----------------------------------------------------------------------
# 6) Cuenta Administradora inicial
# -----------------------------------------------------------------------
log_info "Paso 5 de 7 · Cuenta Administradora..."
YA_HAY_ADMIN="$(docker exec -e PGPASSWORD="$(env_obtener "$ARCHIVO_ENV_INFRA" POSTGRES_PASSWORD)" "$CONTENEDOR_PG" \
  psql -U supabase_admin -d postgres -tA -c "select count(*) from public.usuario where rol = 'administradora';" 2>>"$ARCHIVO_LOG")"

if [ "${YA_HAY_ADMIN:-0}" != "0" ]; then
  log_aviso "Ya existe una cuenta Administradora de una instalación anterior: no se solicita otra."
else
  echo "Vamos a crear la cuenta de la Administradora. La contraseña NO se guarda en ningún"
  echo "archivo ni se muestra en pantalla."
  echo "La contraseña debe tener al menos 12 caracteres (es la regla del sistema, HU-35)."

  # Todo el paso de la cuenta se reintenta: si la base de datos rechaza
  # los datos (por ejemplo una contraseña corta), antes se caía la
  # instalación completa y había que volver a correrla desde cero,
  # recompilando la aplicación otra vez. Ahora solo se vuelve a preguntar.
  CUENTA_CREADA=0
  INTENTO_CUENTA=0
  while [ "$CUENTA_CREADA" -eq 0 ]; do
    INTENTO_CUENTA=$((INTENTO_CUENTA + 1))
    if [ "$INTENTO_CUENTA" -gt 3 ]; then
      fallar "No se pudo crear la cuenta Administradora después de 3 intentos. El resto del sistema quedó instalado y corriendo: para reintentar solo esta parte, vuelve a ejecutar bash instalacion/scripts/instalar.sh"
    fi

    read -r -p "Correo para la Administradora [admin@pension-local.test]: " ADMIN_EMAIL
    ADMIN_EMAIL="${ADMIN_EMAIL:-admin@pension-local.test}"
    read -r -p "Nombre de la Administradora [Administradora]: " ADMIN_NOMBRE
    ADMIN_NOMBRE="${ADMIN_NOMBRE:-Administradora}"

    # Las mismas reglas que valida public.crear_cuenta_usuario, revisadas
    # acá para avisar antes de ir a la base de datos.
    case "$ADMIN_EMAIL" in
      *?@?*.?*) : ;;
      *) echo "Ese correo no parece válido (hace falta algo como nombre@dominio.cl). Probemos de nuevo."; continue ;;
    esac
    if [ -z "$(printf '%s' "$ADMIN_NOMBRE" | tr -d '[:space:]')" ]; then
      echo "El nombre no puede quedar vacío. Probemos de nuevo."
      continue
    fi

    # Con límite de intentos a propósito: si este script se ejecuta sin una
    # terminal interactiva, "read" devuelve vacío cada vez y un "while
    # true" quedaría girando para siempre sin que nadie vea el problema.
    INTENTOS=0
    while true; do
      INTENTOS=$((INTENTOS + 1))
      if [ "$INTENTOS" -gt 5 ]; then
        fallar "Demasiados intentos con la contraseña. Si estás ejecutando el instalador sin una terminal interactiva, córrelo a mano: bash instalacion/scripts/instalar.sh"
      fi
      read -r -s -p "Contraseña (mínimo 12 caracteres): " ADMIN_PASS; echo
      read -r -s -p "Repite la contraseña: " ADMIN_PASS2; echo
      if [ "$ADMIN_PASS" != "$ADMIN_PASS2" ]; then
        echo "Las contraseñas no coinciden, intenta de nuevo."
      elif [ "${#ADMIN_PASS}" -lt 12 ]; then
        # 12 y no 8: es lo que exige public.crear_cuenta_usuario desde la
        # migración 0017 (HU-35, política propia por sobre el mínimo de 8
        # de OWASP ASVS 5.0). Con 8 acá, la base de datos rechazaba la
        # cuenta y la instalación se caía al final.
        echo "La contraseña debe tener al menos 12 caracteres."
      elif [ -z "$(printf '%s' "$ADMIN_PASS" | tr -d '[:space:]')" ]; then
        echo "La contraseña no puede ser solo espacios."
      else
        break
      fi
    done

    # -i es obligatorio. Sin esa opcion, `docker exec` no conecta la
    # entrada estandar, psql no recibe este heredoc, no ejecuta nada y
    # termina con codigo 0. El guion leia ese 0, marcaba CUENTA_CREADA=1
    # y escribia "Cuenta Administradora creada" sin haber creado nada.
    # El sintoma recien aparecia en el paso siguiente, cuando
    # db/seed-instalacion-demo.sql abortaba con "No hay ninguna cuenta
    # Administradora creada todavia", y la usuaria no podia entrar al
    # sistema. La version PowerShell de este mismo paso (instalar.ps1) ya
    # llevaba -i, asi que solo afectaba a Linux y macOS, que es justo el
    # camino que documenta el manual de instalacion en servidor.
    docker exec -i \
      -e PGPASSWORD="$(env_obtener "$ARCHIVO_ENV_INFRA" POSTGRES_PASSWORD)" \
      -e ADMIN_EMAIL="$ADMIN_EMAIL" -e ADMIN_PASS="$ADMIN_PASS" -e ADMIN_NOMBRE="$ADMIN_NOMBRE" \
      "$CONTENEDOR_PG" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 <<'SQL' >> "$ARCHIVO_LOG" 2>&1
\getenv v_email ADMIN_EMAIL
\getenv v_pass ADMIN_PASS
\getenv v_nombre ADMIN_NOMBRE
select public.crear_cuenta_usuario(:'v_email', :'v_pass', :'v_nombre', 'administradora');
SQL
    CODIGO_ADMIN=$?
    unset ADMIN_PASS ADMIN_PASS2
    if [ "$CODIGO_ADMIN" -eq 0 ]; then
      CUENTA_CREADA=1
      log_ok "Cuenta Administradora creada: $ADMIN_EMAIL"
    else
      # El motivo lo escribió psql en el log ("ERROR: La contraseña debe
      # tener al menos 12 caracteres.", por ejemplo). Mostrarlo acá evita
      # que haya que ir a leer el archivo para entender qué corregir.
      MOTIVO="$(grep "ERROR:" "$ARCHIVO_LOG" | tail -n1 | sed 's/.*ERROR:[[:space:]]*//')"
      if [ -n "$MOTIVO" ]; then
        log_aviso "La base de datos no aceptó la cuenta: $MOTIVO"
      else
        log_aviso "La base de datos no aceptó la cuenta. El detalle está en: $ARCHIVO_LOG"
      fi
      echo "Probemos otra vez (el resto de la instalación ya está hecho)."
      echo
    fi
  done
fi
echo

# -----------------------------------------------------------------------
# 7) Datos de demostración (ficticios)
# -----------------------------------------------------------------------
log_info "Paso 6 de 7 · Datos de demostración..."
CARGAR_DEMO=1
if [ "$SIN_DEMO" -eq 1 ]; then
  CARGAR_DEMO=0
elif ! confirmar "¿Cargar datos de demostración ficticios (habitaciones, una empresa de ejemplo y consumos de ejemplo)?"; then
  CARGAR_DEMO=0
fi

if [ "$CARGAR_DEMO" -eq 1 ]; then
  tr -d '\r' < "$DIR_DB/seed-instalacion-demo.sql" | \
    docker exec -i -e PGPASSWORD="$(env_obtener "$ARCHIVO_ENV_INFRA" POSTGRES_PASSWORD)" "$CONTENEDOR_PG" \
      psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f /dev/stdin >> "$ARCHIVO_LOG" 2>&1
  if [ $? -ne 0 ]; then
    log_aviso "No se pudieron cargar los datos de demostración (revisa el log). El resto de la instalación sigue funcionando igual."
  else
    log_ok "Datos de demostración cargados. Cuenta de ejemplo: encargada.demo@pension-local.test / DemoPension2026!"
  fi
else
  log_info "Se omiten los datos de demostración (--sin-demo o se respondió que no)."
fi
echo

# -----------------------------------------------------------------------
# 8) Resumen final
# -----------------------------------------------------------------------
log_info "Paso 7 de 7 · Resumen"
echo "========================================================================"
log_ok "Instalación lista."
echo
echo "  Dirección para abrir la aplicación: https://localhost"
echo "  (el navegador va a avisar que el certificado no es de una autoridad"
echo "   conocida porque es un certificado local generado por Caddy — es"
echo "   esperado; elige \"Avanzado\" / \"Continuar de todas formas\". Ver"
echo "   INSTALACION_LOCAL.md para instalarlo como certificado de confianza,"
echo "   especialmente si vas a usar la app desde celulares.)"
echo
compose ps
echo
echo "  Próximos pasos (bash instalacion/scripts/<script>):"
echo "   - Levantar y abrir la página: levantar.sh"
echo "   - Apagar:                     detener.sh"
echo "   - Ver si está funcionando:    estado.sh"
echo "   - Ver registros técnicos:     logs.sh"
echo "   - Respaldar la base de datos: respaldar.sh"
echo "   - Guía completa y modo red local (celulares por Wi-Fi): INSTALACION_LOCAL.md"
echo "========================================================================"
