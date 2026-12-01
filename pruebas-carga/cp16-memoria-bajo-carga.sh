#!/usr/bin/env bash
# CP-16: Medicion de memoria RAM bajo carga y conteo de OOMKilled en los contenedores Docker.
# Umbral declarado en el informe: consumo total bajo los 970 MiB de limites y 0 OOMKilled.
#
# Uso (con el stack levantado):
#   bash pruebas-carga/cp16-memoria-bajo-carga.sh [segundos]
set -euo pipefail

DURACION="${1:-35}"
SALIDA="pruebas-carga/resultados/cp16-memoria-$(date +%Y%m%d-%H%M%S).log"
mkdir -p pruebas-carga/resultados

if ! docker info >/dev/null 2>&1; then
  echo "ERROR: Docker no esta corriendo. Levanta Docker Desktop y el stack de infra/docker-compose.yml." >&2
  exit 1
fi

echo "=== CP-16 Medicion de memoria durante ${DURACION}s ===" | tee "$SALIDA"
for i in $(seq 1 "$DURACION"); do
  echo "--- Segundo $i ---" >> "$SALIDA"
  docker stats --no-stream --format "{{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}" >> "$SALIDA"
  sleep 1
done

echo "=== Verificacion OOMKilled ===" | tee -a "$SALIDA"
docker inspect $(docker ps -q) --format '{{.Name}} OOMKilled={{.State.OOMKilled}}' | tee -a "$SALIDA"
echo "Resultado guardado en $SALIDA"
