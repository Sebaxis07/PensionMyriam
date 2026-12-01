# Pruebas de carga y coleccion de API (CP-14, CP-15 y CP-16)

Estos artefactos permiten reproducir las pruebas de rendimiento citadas en el informe (referencia en `auditoria/CONTRADICCIONES.txt` punto C-08).

## Contenido

1. `cp14-carga-30-vus.js`: 30 usuarios virtuales concurrentes durante 30 segundos (umbral `p(95) < 500ms` y 0% errores).
2. `cp15-rafaga-270-filas.js`: rafaga de 270 iteraciones sobre `v_consumo_vigente` (umbral `p(95) < 1000ms` y 0% errores).
3. `cp16-memoria-bajo-carga.sh`: captura `docker stats` segundo a segundo y verifica `OOMKilled=false` en todos los contenedores.
4. `postman_coleccion_api.json`: coleccion importable en Postman o Bruno con casos de autenticacion, inmutabilidad y aislamiento por rol.

## Como ejecutar

Con Docker levantado (`infra/docker-compose.yml`) y `k6` instalado (o usando `docker run --rm --network host grafana/k6`):
1. En una terminal inicia la captura de memoria (CP-16):
   `bash pruebas-carga/cp16-memoria-bajo-carga.sh 60`
2. En otra terminal corre CP-14 y CP-15 guardando el resumen:
   `k6 run -e BASE_URL=http://localhost:8080 -e ANON_KEY=TU_ANON_KEY pruebas-carga/cp14-carga-30-vus.js | tee pruebas-carga/resultados/cp14-ultimo.log`
   `k6 run -e BASE_URL=http://localhost:8080 -e ANON_KEY=TU_ANON_KEY pruebas-carga/cp15-rafaga-270-filas.js | tee pruebas-carga/resultados/cp15-ultimo.log`
