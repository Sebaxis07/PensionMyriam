#!/usr/bin/env bash
# Pone una contraseña nueva a una cuenta de este computador, cuando
# alguien la olvidó. NO muestra ni recupera la contraseña anterior (está
# guardada como hash bcrypt y no se puede leer): la reemplaza por una
# nueva que escribes acá.
#
# Es el "procedimiento manual del equipo" que reemplaza al correo de
# recuperación: el sistema no tiene SMTP ni autorregistro a propósito.
# Requiere estar sentado frente a este computador (ya con acceso a
# infra/.env), igual que restaurar.sh o desinstalar.sh.
#
# Uso:
#   bash instalacion/scripts/clave-nueva.sh [correo]
set -uo pipefail

CORREO="${1:-}"

cd "$(dirname "${BASH_SOURCE[0]}")"
# shellcheck source=comun/comun.sh
source "./comun/comun.sh"
inicializar_log "clave-nueva"

echo "========================================================================"
echo " Pensión Señora Myriam · contraseña nueva para una cuenta"
echo "========================================================================"
echo

[ -f "$ARCHIVO_ENV_INFRA" ] || fallar "No se encontró $ARCHIVO_ENV_INFRA. Ejecuta primero bash instalacion/scripts/instalar.sh."
verificar_docker || fallar "Revisa Docker e inténtalo de nuevo."

CONTENEDOR_PG="$(compose ps -q postgres)"
[ -n "$CONTENEDOR_PG" ] || fallar "La base de datos no está corriendo. Ejecuta bash instalacion/scripts/levantar.sh y vuelve a intentarlo."

PGPASSWORD="$(env_obtener "$ARCHIVO_ENV_INFRA" POSTGRES_PASSWORD)"
export PGPASSWORD

# ---------------------------------------------------------------------
# 1) Mostrar las cuentas que existen (solo rol, correo y nombre; nada
#    secreto) para no tener que adivinar el correo.
# ---------------------------------------------------------------------
echo "Cuentas que existen en este computador:"
echo
docker exec -e PGPASSWORD "$CONTENEDOR_PG" \
  psql -U supabase_admin -d postgres \
  -c "select rol, email, nombre from public.usuario order by rol, created_at;" 2>>"$ARCHIVO_LOG"
echo

# ---------------------------------------------------------------------
# 2) Qué cuenta se va a cambiar
# ---------------------------------------------------------------------
if [ -z "$CORREO" ]; then
  # Si hay una sola Administradora, se ofrece como valor por omisión: es
  # el caso que motiva este script casi siempre.
  SUGERIDO="$(docker exec -e PGPASSWORD "$CONTENEDOR_PG" \
    psql -U supabase_admin -d postgres -tA \
    -c "select email from public.usuario where rol = 'administradora' and email is not null order by created_at limit 1;" 2>>"$ARCHIVO_LOG" | tr -d '[:space:]')"
  if [ -n "$SUGERIDO" ]; then
    read -r -p "Correo de la cuenta a cambiar [$SUGERIDO]: " CORREO
    CORREO="${CORREO:-$SUGERIDO}"
  else
    read -r -p "Correo de la cuenta a cambiar: " CORREO
  fi
fi
[ -n "$(printf '%s' "$CORREO" | tr -d '[:space:]')" ] || fallar "No se indicó ningún correo."

# Si la cuenta existe o no se comprueba más abajo, en la misma corrida de
# psql que hace el cambio: el correo viaja por variable de entorno y se
# usa con :'v_email', que psql escapa solo. Pegar el valor dentro del
# texto del SQL sería una vía de inyección (y se rompería con un
# apóstrofo en el correo).

# ---------------------------------------------------------------------
# 3) La contraseña nueva (mismas reglas que crear_cuenta_usuario)
# ---------------------------------------------------------------------
echo
echo "La contraseña nueva debe tener al menos 12 caracteres (regla del sistema, HU-35)."
echo "No se guarda en ningún archivo ni se muestra en pantalla."
INTENTOS=0
while true; do
  INTENTOS=$((INTENTOS + 1))
  if [ "$INTENTOS" -gt 5 ]; then
    fallar "Demasiados intentos. Vuelve a ejecutar este script cuando tengas la contraseña decidida."
  fi
  read -r -s -p "Contraseña nueva (mínimo 12 caracteres): " CLAVE1; echo
  read -r -s -p "Repite la contraseña nueva: " CLAVE2; echo
  if [ "$CLAVE1" != "$CLAVE2" ]; then
    echo "Las contraseñas no coinciden, intenta de nuevo."
  elif [ "${#CLAVE1}" -lt 12 ]; then
    echo "La contraseña debe tener al menos 12 caracteres."
  elif [ -z "$(printf '%s' "$CLAVE1" | tr -d '[:space:]')" ]; then
    echo "La contraseña no puede ser solo espacios."
  else
    break
  fi
done

# ---------------------------------------------------------------------
# 4) Cambiarla
# ---------------------------------------------------------------------
# El hash se calcula igual que en public.crear_cuenta_usuario
# (extensions.crypt con gen_salt('bf')), que es lo que GoTrue espera en
# auth.users.encrypted_password. El "and length(...) >= 12" repite la
# validación dentro de la base de datos: así una contraseña corta no
# puede entrar ni siquiera por error de este script.
#
# Además se borran las sesiones abiertas de esa cuenta: si alguien seguía
# con sesión iniciada en otro celular, tendrá que volver a entrar con la
# contraseña nueva.
SALIDA="$(CLAVE_EMAIL="$CORREO" CLAVE_NUEVA="$CLAVE1" docker exec -i \
  -e PGPASSWORD -e CLAVE_EMAIL -e CLAVE_NUEVA "$CONTENEDOR_PG" \
  psql -U supabase_admin -d postgres -tA -v ON_ERROR_STOP=1 <<'SQL' 2>>"$ARCHIVO_LOG"
\getenv v_email CLAVE_EMAIL
\getenv v_pass CLAVE_NUEVA
select 'CUENTAS_CON_ESE_CORREO:' || count(*) from auth.users where lower(email) = lower(:'v_email');
update auth.users
   set encrypted_password = extensions.crypt(:'v_pass', extensions.gen_salt('bf')),
       updated_at = now()
 where lower(email) = lower(:'v_email')
   and length(:'v_pass') >= 12
   and btrim(:'v_pass') <> ''
returning 'CLAVE_CAMBIADA:' || email;
delete from auth.refresh_tokens where user_id in (select id::text from auth.users where lower(email) = lower(:'v_email'));
delete from auth.sessions where user_id in (select id from auth.users where lower(email) = lower(:'v_email'));
SQL
)"
CODIGO=$?
unset CLAVE1 CLAVE2
echo "$SALIDA" >> "$ARCHIVO_LOG"

if [ "$CODIGO" -ne 0 ] || ! echo "$SALIDA" | grep -q "CLAVE_CAMBIADA:"; then
  # Distinguir los dos motivos posibles ayuda a saber qué corregir.
  if echo "$SALIDA" | grep -q "CUENTAS_CON_ESE_CORREO:0"; then
    fallar "No existe ninguna cuenta con el correo $CORREO en este computador. Revisa la lista de arriba y vuelve a intentarlo."
  fi
  MOTIVO="$(grep "ERROR:" "$ARCHIVO_LOG" | tail -n1 | sed 's/.*ERROR:[[:space:]]*//')"
  if [ -n "$MOTIVO" ]; then
    fallar "No se pudo cambiar la contraseña: $MOTIVO"
  else
    fallar "No se pudo cambiar la contraseña. El detalle está en: $ARCHIVO_LOG"
  fi
fi

echo
echo "========================================================================"
log_ok "Contraseña cambiada para: $CORREO"
echo
echo "  Entra en https://localhost con ese correo y la contraseña nueva."
echo "  Si esa cuenta tenía la sesión abierta en algún celular, ahí habrá que"
echo "  volver a iniciar sesión."
echo "========================================================================"
