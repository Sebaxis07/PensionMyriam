#!/usr/bin/env bash
# Script unificado para ejecutar CP-14, CP-15, CP-16 (lectura), CP-14w, CP-15w y CP-16 con pg_dump (escritura).
# Variables configurables:
#   ENTORNO: local o droplet (por defecto: local)
#   URL_BASE: URL del servicio HTTP o HTTPS (por defecto: http://localhost:8080)
#   EMAIL: cuenta demo para autenticacion (por defecto: admin.demo@pension-local.test)
#   PASSWORD: clave de la cuenta demo (por defecto: DemoPension2026!)
#   ANON_KEY: opcional para PostgREST y GoTrue
# Uso:
#   ENTORNO=droplet URL_BASE=https://tu-dominio.cl bash pruebas-carga/ejecutar-todo.sh
#   ENTORNO=local URL_BASE=http://localhost:8080 bash pruebas-carga/ejecutar-todo.sh --simular
set -euo pipefail

ENTORNO="${ENTORNO:-local}"
URL_BASE="${URL_BASE:-http://localhost:8080}"
EMAIL="${EMAIL:-admin.demo@pension-local.test}"
PASSWORD="${PASSWORD:-DemoPension2026!}"
ANON_KEY="${ANON_KEY:-}"
SIMULAR=0

if [ "${1:-}" = "--simular" ]; then
  SIMULAR=1
fi

if [ "$ENTORNO" != "local" ] && [ "$ENTORNO" != "droplet" ]; then
  echo "ERROR: ENTORNO debe ser 'local' o 'droplet' (recibido: $ENTORNO)." >&2
  exit 1
fi

FECHA="$(date +%Y-%m-%d)"
DIR_SALIDA="pruebas-carga/resultados/${FECHA}_${ENTORNO}"
DIR_ESCRITURA="${DIR_SALIDA}/escritura"

if [ "$ENTORNO" = "local" ]; then
  ROTULO_ENTORNO="ENTORNO: Docker local, NO es un Droplet de DigitalOcean"
else
  ROTULO_ENTORNO="ENTORNO: Droplet real de DigitalOcean (${URL_BASE})"
fi

mostrar_o_ejecutar() {
  if [ "$SIMULAR" -eq 1 ]; then
    echo "[SIMULAR] $*"
  else
    eval "$@"
  fi
}

echo "$ROTULO_ENTORNO"
echo "Fecha: $FECHA"
echo "URL_BASE: $URL_BASE"
echo "Carpeta de salida: $DIR_SALIDA"

if [ "$SIMULAR" -eq 1 ]; then
  echo "Modo simulacion activo: no se ejecutaran comandos ni se modificaran archivos."
  echo "[SIMULAR] mkdir -p $DIR_SALIDA $DIR_ESCRITURA"
  echo "[SIMULAR] Capturar entorno: uname -a, df -h, docker --version, k6 version, docker images --digests, docker compose -f infra/docker-compose.yml ps, git rev-parse HEAD"
  echo "[SIMULAR] Capturar recursos lectura: free -m, vmstat 2, docker stats cada 2s y bash pruebas-carga/cp16-memoria-bajo-carga.sh 40"
  echo "[SIMULAR] k6 run --summary-export $DIR_SALIDA/cp14-lectura-summary.json -e BASE_URL=$URL_BASE -e EMAIL=$EMAIL -e PASSWORD=*** pruebas-carga/cp14-carga-30-vus.js"
  echo "[SIMULAR] k6 run --summary-export $DIR_SALIDA/cp15-lectura-summary.json -e BASE_URL=$URL_BASE -e EMAIL=$EMAIL -e PASSWORD=*** pruebas-carga/cp15-rafaga-270-filas.js"
  echo "[SIMULAR] Capturar recursos escritura: free -m, vmstat 2, docker stats cada 2s, bash pruebas-carga/cp16-memoria-bajo-carga.sh 15 y pg_dump en contenedor respaldo"
  echo "[SIMULAR] k6 run --summary-export $DIR_ESCRITURA/cp14w-escritura-summary.json -e BASE_URL=$URL_BASE -e EMAIL=$EMAIL -e PASSWORD=*** pruebas-carga/cp14w-escritura-30-vus.js"
  echo "[SIMULAR] k6 run --summary-export $DIR_ESCRITURA/cp15w-escritura-summary.json -e BASE_URL=$URL_BASE -e EMAIL=$EMAIL -e PASSWORD=*** pruebas-carga/cp15w-rafaga-270-escrituras.js"
  echo "[SIMULAR] Verificar conteo de filas en PostgreSQL antes y despues sin UPDATE ni DELETE sobre consumo"
  exit 0
fi

for cmd in docker k6 git; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: falta comando requerido '$cmd'." >&2
    exit 1
  fi
done

mkdir -p "$DIR_SALIDA" "$DIR_ESCRITURA"
COMMIT="$(git rev-parse HEAD)"
INICIO="$(date '+%Y-%m-%d %H:%M:%S %z')"

capturar_entorno() {
  local archivo="$1"
  {
    echo "$ROTULO_ENTORNO"
    echo "Fecha y hora inicio: $INICIO"
    echo "Commit: $COMMIT"
    echo "URL_BASE: $URL_BASE"
    echo "Version Docker: $(docker --version)"
    echo "Version k6: $(k6 version)"
    echo ""
    echo "=== uname -a ==="
    uname -a
    echo ""
    echo "=== df -h ==="
    df -h /
    echo ""
    echo "=== Imagenes y digests ==="
    docker images --digests --format 'table {{.Repository}}\t{{.Tag}}\t{{.Digest}}\t{{.Size}}'
    echo ""
    echo "=== docker compose ps ==="
    docker compose -f infra/docker-compose.yml ps
  } > "$archivo"
}

capturar_stats_2s() {
  local archivo="$1"
  local muestras="$2"
  echo "$ROTULO_ENTORNO" > "$archivo"
  for i in $(seq 1 "$muestras"); do
    echo "--- Muestra $i ($(date '+%Y-%m-%d %H:%M:%S')) ---" >> "$archivo"
    docker stats --no-stream --format '{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}' >> "$archivo"
    sleep 2
  done
}

# Fase 1: Lectura (CP-14, CP-15 y CP-16)
capturar_entorno "$DIR_SALIDA/entorno-lectura.txt"
{
  echo "$ROTULO_ENTORNO"
  echo "=== free -m ANTES ($INICIO) ==="
  free -m
} > "$DIR_SALIDA/recursos-lectura-free-vmstat.log"

vmstat 2 25 >> "$DIR_SALIDA/recursos-lectura-free-vmstat.log" &
PID_VMSTAT=$!
capturar_stats_2s "$DIR_SALIDA/docker-stats-lectura.log" 22 &
PID_STATS=$!
bash pruebas-carga/cp16-memoria-bajo-carga.sh 40 >/dev/null &
PID_CP16=$!

sleep 2

{
  echo "$ROTULO_ENTORNO"
  echo "Comando: k6 run --summary-export $DIR_SALIDA/cp14-lectura-summary.json -e BASE_URL=$URL_BASE pruebas-carga/cp14-carga-30-vus.js"
  k6 run --summary-export "$DIR_SALIDA/cp14-lectura-summary.json" \
    -e BASE_URL="$URL_BASE" -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" -e ANON_KEY="$ANON_KEY" \
    pruebas-carga/cp14-carga-30-vus.js
} > "$DIR_SALIDA/cp14-lectura-k6.txt" 2>&1

{
  echo "$ROTULO_ENTORNO"
  echo "Comando: k6 run --summary-export $DIR_SALIDA/cp15-lectura-summary.json -e BASE_URL=$URL_BASE pruebas-carga/cp15-rafaga-270-filas.js"
  k6 run --summary-export "$DIR_SALIDA/cp15-lectura-summary.json" \
    -e BASE_URL="$URL_BASE" -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" -e ANON_KEY="$ANON_KEY" \
    pruebas-carga/cp15-rafaga-270-filas.js
} > "$DIR_SALIDA/cp15-lectura-k6.txt" 2>&1

wait "$PID_VMSTAT" "$PID_STATS" "$PID_CP16" || true
{
  echo "=== free -m DESPUES ($(date '+%Y-%m-%d %H:%M:%S %z')) ==="
  free -m
} >> "$DIR_SALIDA/recursos-lectura-free-vmstat.log"

ULT_CP16="$(ls -t pruebas-carga/resultados/cp16-memoria-*.log 2>/dev/null | head -n 1 || true)"
if [ -n "$ULT_CP16" ]; then
  { echo "$ROTULO_ENTORNO"; cat "$ULT_CP16"; } > "$DIR_SALIDA/cp16-memoria-lectura.log"
  rm -f "$ULT_CP16"
fi

# Fase 2: Escritura (CP-14w, CP-15w y CP-16 con pg_dump en respaldo)
capturar_entorno "$DIR_ESCRITURA/entorno-escritura.txt"
ANTES_BD="$(docker compose -f infra/docker-compose.yml exec -T postgres psql -U postgres -d postgres -tA -c 'SELECT count(*) FROM public.consumo;')"

{
  echo "$ROTULO_ENTORNO"
  echo "=== free -m ANTES ($(date '+%Y-%m-%d %H:%M:%S %z')) ==="
  free -m
} > "$DIR_ESCRITURA/recursos-escritura-free-vmstat.log"

vmstat 2 18 >> "$DIR_ESCRITURA/recursos-escritura-free-vmstat.log" &
PID_VMSTAT_W=$!
capturar_stats_2s "$DIR_ESCRITURA/docker-stats-escritura.log" 15 &
PID_STATS_W=$!
bash pruebas-carga/cp16-memoria-bajo-carga.sh 15 >/dev/null &
PID_CP16_W=$!

sleep 2

docker compose -f infra/docker-compose.yml exec -T respaldo bash -c \
  'export PGPASSWORD="$POSTGRES_PASSWORD"; pg_dump -h postgres -U supabase_admin -d postgres -Fc > /tmp/cp16-prueba-carga.dump && pg_restore --list /tmp/cp16-prueba-carga.dump > /dev/null && stat -c "%s" /tmp/cp16-prueba-carga.dump && rm -f /tmp/cp16-prueba-carga.dump' \
  > "$DIR_ESCRITURA/pgdump-respaldo.log" 2>&1 &
PID_DUMP=$!

{
  echo "$ROTULO_ENTORNO"
  echo "Comando: k6 run --summary-export $DIR_ESCRITURA/cp14w-escritura-summary.json -e BASE_URL=$URL_BASE pruebas-carga/cp14w-escritura-30-vus.js"
  k6 run --summary-export "$DIR_ESCRITURA/cp14w-escritura-summary.json" \
    -e BASE_URL="$URL_BASE" -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" -e ANON_KEY="$ANON_KEY" \
    pruebas-carga/cp14w-escritura-30-vus.js
} > "$DIR_ESCRITURA/cp14w-escritura-k6.txt" 2>&1

{
  echo "$ROTULO_ENTORNO"
  echo "Comando: k6 run --summary-export $DIR_ESCRITURA/cp15w-escritura-summary.json -e BASE_URL=$URL_BASE pruebas-carga/cp15w-rafaga-270-escrituras.js"
  k6 run --summary-export "$DIR_ESCRITURA/cp15w-escritura-summary.json" \
    -e BASE_URL="$URL_BASE" -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" -e ANON_KEY="$ANON_KEY" \
    pruebas-carga/cp15w-rafaga-270-escrituras.js
} > "$DIR_ESCRITURA/cp15w-escritura-k6.txt" 2>&1

wait "$PID_DUMP" "$PID_VMSTAT_W" "$PID_STATS_W" "$PID_CP16_W" || true
DESPUES_BD="$(docker compose -f infra/docker-compose.yml exec -T postgres psql -U postgres -d postgres -tA -c 'SELECT count(*) FROM public.consumo;')"

{
  echo "$ROTULO_ENTORNO"
  echo "Filas en public.consumo antes: $ANTES_BD"
  echo "Filas en public.consumo despues: $DESPUES_BD"
  echo "Incremento medido: $((DESPUES_BD - ANTES_BD)) (esperado: 360)"
  echo "Salida pg_dump en respaldo:"
  cat "$DIR_ESCRITURA/pgdump-respaldo.log"
} > "$DIR_ESCRITURA/verificacion-bd-escritura.txt"

{
  echo "=== free -m DESPUES ($(date '+%Y-%m-%d %H:%M:%S %z')) ==="
  free -m
} >> "$DIR_ESCRITURA/recursos-escritura-free-vmstat.log"

ULT_CP16_W="$(ls -t pruebas-carga/resultados/cp16-memoria-*.log 2>/dev/null | head -n 1 || true)"
if [ -n "$ULT_CP16_W" ]; then
  { echo "$ROTULO_ENTORNO"; cat "$ULT_CP16_W"; } > "$DIR_ESCRITURA/cp16-memoria-escritura.log"
  rm -f "$ULT_CP16_W"
fi

echo "Ejecucion completa finalizada. Resultados guardados en $DIR_SALIDA"
