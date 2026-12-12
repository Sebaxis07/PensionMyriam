#!/usr/bin/env bash
# Sprint 0 — aplica db/migrations/*.sql (en orden) dos veces desde cero
# contra un Postgres desechable (imagen Supabase, con pgTAP ya
# incluido) y corre los pgTAP mínimos. No toca ninguna base persistente.
#
# Requiere Docker. Uso: bash db/dev-run.sh
set -euo pipefail

CONTAINER=pension_myriam_pg_dev
IMAGE=supabase/postgres:15.8.1.049   # incluye pgTAP, pg_cron, uuid-ossp, btree_gist
# El puerto solo sirve para inspeccionar la base a mano: los pgTAP corren
# por `docker exec`, no por TCP. Se deja configurable porque Windows
# reserva rangos enteros para Hyper-V/WSL (ver
# `netsh int ipv4 show excludedportrange protocol=tcp`) y 54329 cae
# dentro de uno de ellos en algunas maquinas del equipo, con lo que
# `docker run -p` falla con "ports are not available".
PORT="${PGTAP_PORT:-54329}"
PGPASSWORD=devpassword

cd "$(dirname "$0")/.."

apply_migrations() {
  for m in db/migrations/*.sql; do
    echo "  -> $m"
    # "postgres" no es superusuario real en esta imagen (solo
    # "supabase_admin" lo es); estas migraciones necesitan superusuario
    # (create extension pg_cron, alter de roles reservados como
    # authenticator/supabase_auth_admin, bypassrls).
    #
    # tr -d '\r': en Windows con core.autocrlf=true, el checkout deja
    # los .sql con CRLF aunque el repo los guarda en LF. Postgres rompe
    # al parsear un cuerpo plpgsql entre $$...$$ cuyo primer salto de
    # línea es CRLF ("syntax error at or near $"), así que se limpia
    # antes de mandarlo por stdin — inofensivo en Linux/mac, donde ya
    # no hay \r que quitar.
    tr -d '\r' < "$m" | \
      docker exec -i -e PGPASSWORD="$PGPASSWORD" "$CONTAINER" \
        psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f /dev/stdin
  done
}

start_fresh_postgres() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  docker run -d --name "$CONTAINER" \
    -e POSTGRES_PASSWORD="$PGPASSWORD" \
    -p "$PORT:5432" \
    "$IMAGE" >/dev/null

  # La imagen supabase/postgres arranca primero en modo temporal (solo
  # socket Unix, sin TCP) para correr sus migraciones internas de
  # bootstrap, y luego se reinicia a su modo final (que sí escucha TCP).
  # `pg_isready` sin -h usa el socket por defecto y detectaría como sana
  # esa instancia temporal, justo antes de que se apague para reiniciar
  # ("database system is shutting down"). Forzar TCP evita esa carrera.
  echo "Esperando a que Postgres acepte conexiones..."
  for i in $(seq 1 60); do
    docker exec "$CONTAINER" pg_isready -U postgres -h 127.0.0.1 >/dev/null 2>&1 && return 0
    sleep 1
  done
  echo "Postgres no respondió a tiempo." >&2
  exit 1
}

run_migrations_from_scratch() {
  echo "=== Levantando Postgres desechable (intento) ==="
  start_fresh_postgres
  echo "=== Aplicando migraciones ==="
  apply_migrations
  echo "=== Migraciones aplicadas limpias. Destruyendo contenedor. ==="
  docker rm -f "$CONTAINER" >/dev/null
}

echo ">>> Corrida 1 de 2 (desde cero)"
run_migrations_from_scratch
echo ">>> Corrida 2 de 2 (desde cero, contenedor nuevo otra vez)"
run_migrations_from_scratch
echo ">>> Las migraciones corrieron limpias dos veces desde cero. OK."

echo "=== Levantando Postgres para pgTAP (se deja arriba para los tests) ==="
start_fresh_postgres
apply_migrations

echo "=== Habilitando pgtap y corriendo pgTAP ==="
docker exec -e PGPASSWORD="$PGPASSWORD" "$CONTAINER" \
  psql -U postgres -c "create extension if not exists pgtap;"

FAIL=0
TOTAL_FILES=0
OK_FILES=0
RED_FILES=0
ABORTED_FILES=0
TOTAL_OK=0
TMP_OUT=$(mktemp)
trap 'rm -f "$TMP_OUT"' EXIT

for f in db/pgtap/*.sql; do
  TOTAL_FILES=$((TOTAL_FILES + 1))
  echo "--- $f ---"
  RC=0
  tr -d '\r' < "$f" | \
    docker exec -i -e PGPASSWORD="$PGPASSWORD" "$CONTAINER" \
      psql -U postgres -v ON_ERROR_STOP=1 -f /dev/stdin >"$TMP_OUT" 2>&1 || RC=$?
  cat "$TMP_OUT"

  FILE_OK=$(grep -cE '^[[:space:]]*ok [0-9]+ -' "$TMP_OUT" || true)
  TOTAL_OK=$((TOTAL_OK + FILE_OK))

  if [ "$RC" -ne 0 ]; then
    echo ">>> ABORTADO: $f (psql exit $RC)"
    ABORTED_FILES=$((ABORTED_FILES + 1))
    FAIL=1
  elif grep -qE '^[[:space:]]*not ok\b' "$TMP_OUT"; then
    FILE_NOK=$(grep -cE '^[[:space:]]*not ok\b' "$TMP_OUT" || true)
    echo ">>> FALLA ($FILE_NOK rojas): $f"
    RED_FILES=$((RED_FILES + 1))
    FAIL=1
  elif grep -qE 'Looks like you (planned|failed)' "$TMP_OUT"; then
    echo ">>> FALLA (plan/resumen TAP): $f"
    RED_FILES=$((RED_FILES + 1))
    FAIL=1
  else
    OK_FILES=$((OK_FILES + 1))
  fi
done

echo "=== Limpiando contenedor de desarrollo ==="
docker rm -f "$CONTAINER" >/dev/null

echo "=== Resumen pgTAP: $TOTAL_FILES archivos ($OK_FILES verdes, $RED_FILES con rojas, $ABORTED_FILES abortados), $TOTAL_OK aserciones en verde ==="

if [ "$FAIL" -ne 0 ]; then
  echo ">>> Hubo fallas en pgTAP. Revisar salida arriba."
  exit 1
fi
echo ">>> pgTAP OK. Sprint 0 / esquema: listo para Docker Compose."
