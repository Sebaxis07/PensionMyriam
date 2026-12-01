#!/usr/bin/env bash
# P-08. Carga una lista larga de contraseñas filtradas en
# public.contrasena_filtrada, sin tocar la migración 0035.
#
# Para qué: la migración deja una lista inicial de 255 contraseñas muy
# conocidas. El control C-01 del Anexo 2 (OWASP ASVS 5.0, V6.2.12) pide
# revisar contra una lista de contraseñas filtradas, y las listas útiles
# tienen miles de entradas. Esas listas no se versionan en este
# repositorio: pesan varios megabytes y no son obra del equipo.
#
# De dónde sacar la lista (POR COMPLETAR POR EL EQUIPO, hay que
# descargarla una vez y dejarla en el servidor):
#   SecLists, Passwords/Common-Credentials/10-million-password-list-top-10000.txt
#   o cualquier lista equivalente, un valor por línea, texto plano.
#
# Uso:
#   bash db/seguridad/cargar-contrasenas-filtradas.sh <archivo.txt>
#
# Funciona igual en Linux (Droplet) y en Windows con Git Bash, porque
# todo pasa por `docker exec`.
set -euo pipefail

ARCHIVO="${1:-}"
CONTENEDOR="${PG_CONTENEDOR:-pension-myriam-postgres-1}"
ENV_INFRA="${ENV_INFRA:-infra/.env}"

cd "$(dirname "$0")/../.."

if [ -z "$ARCHIVO" ]; then
  echo "Falta el archivo con la lista. Uso: bash db/seguridad/cargar-contrasenas-filtradas.sh <archivo.txt>" >&2
  exit 2
fi
if [ ! -f "$ARCHIVO" ]; then
  echo "No existe el archivo: $ARCHIVO" >&2
  exit 2
fi
if [ ! -f "$ENV_INFRA" ]; then
  echo "No se encontró $ENV_INFRA. Levanta el stack primero." >&2
  exit 2
fi

CLAVE="$(grep -E '^POSTGRES_PASSWORD=' "$ENV_INFRA" | head -n1 | cut -d= -f2-)"
if [ -z "$CLAVE" ]; then
  echo "No se pudo leer POSTGRES_PASSWORD de $ENV_INFRA." >&2
  exit 2
fi

ANTES="$(docker exec -e PGPASSWORD="$CLAVE" "$CONTENEDOR" \
  psql -U supabase_admin -d postgres -tAc 'select count(*) from public.contrasena_filtrada')"

echo "Cargando $(wc -l < "$ARCHIVO") líneas desde $ARCHIVO..."

# Se normaliza acá: minúsculas, sin espacios al borde, sin líneas vacías
# ni duplicadas. La tabla tiene PK sobre el valor, así que un reintento
# no duplica nada.
tr -d '\r' < "$ARCHIVO" \
  | tr '[:upper:]' '[:lower:]' \
  | sed 's/^[[:space:]]*//; s/[[:space:]]*$//' \
  | grep -v '^$' \
  | sort -u \
  | docker exec -i -e PGPASSWORD="$CLAVE" "$CONTENEDOR" \
      psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
      -c "create temporary table carga_contrasenas (valor text);" \
      -c "\\copy carga_contrasenas (valor) from stdin" \
      -c "insert into public.contrasena_filtrada (valor) select valor from carga_contrasenas on conflict (valor) do nothing;"

DESPUES="$(docker exec -e PGPASSWORD="$CLAVE" "$CONTENEDOR" \
  psql -U supabase_admin -d postgres -tAc 'select count(*) from public.contrasena_filtrada')"

echo "Lista de bloqueo: $ANTES -> $DESPUES contraseñas."
