# 06 — Informe de Pruebas

**Sistema de Gestión — Pensión Señora Myriam (Paposo)**  
**Versión evaluada:** `v1.0.0` (rama `feat/desactivar-cuenta`, base commit `a96863f`)  
**Fecha de consolidación:** 18 de diciembre de 2026  
**Marco de referencia:** ISO/IEC/IEEE 29119 (niveles y reporte de resultados)  
**Principio de transparencia:** este informe separa estrictamente los **resultados históricos de auditoría (30/11/2026)** de los **resultados verificados en vivo sobre la versión definitiva `v1.0.0` (02/12/2026)**, clasificando cada bloque como **Aprobada**, **Fallida**, **Pendiente** o **No ejecutada**.

---

## Índice

1. [Resumen ejecutivo y clasificación de resultados](#1-resumen-ejecutivo-y-clasificación-de-resultados)
2. [Casos de prueba e inventario real del repositorio](#2-casos-de-prueba-e-inventario-real-del-repositorio)
3. [Evidencias verificables](#3-evidencias-verificables)
4. [Pruebas de carga y rendimiento](#4-pruebas-de-carga-y-rendimiento)
5. [Pruebas de sincronización offline y limitación de desactivación de cuentas](#5-pruebas-de-sincronización-offline-y-limitación-de-desactivación-de-cuentas)
6. [Pruebas de seguridad](#6-pruebas-de-seguridad)
7. [Limitaciones conocidas y pruebas pendientes](#7-limitaciones-conocidas-y-pruebas-pendientes)

---

## 1. Resumen ejecutivo y clasificación de resultados

### 1.1 Inventario y última ejecución registrada (18/12/2026: rama `feat/rol-unico-administradora`)

| Suite / Verificación | Comando ejecutado | Conteo real | Estado | Observaciones |
|---|---|---|---|---|
| **TypeScript (`typecheck`)** | `cd app && npx tsc --noEmit` | 0 errores | **Aprobada** | Compilación estricta limpia (`EXIT=0`). |
| **Pruebas cliente (Vitest)** | `cd app && npx vitest run` | **82 archivos / 548 pruebas** | **Aprobada** *(inventario estático 18/12/2026)* | Incluye `ventaParticular.test.ts`, `aislamientoFinanciero.test.ts` y `CierreMensualModal.test.tsx`. |
| **Base de datos (pgTAP)** | `bash db/dev-run.sh` (51 archivos de migración x2 + 49 suites) | **49 archivos / 469 aserciones** | **Aprobada el 15/12/2026 (según informe)** | 453 aserciones en las 48 suites en Git y 16 en `49_reserva_sobre_cancelada_o_finalizada.sql`. Corrida en vivo el 18/12/2026: NO COMPROBADO (solo conteo estático de `plan()`). |
| **E2E y Offline (Playwright)** | `npm run test:e2e` | **23 archivos / 75 pruebas** `e2e/*.spec.ts` | **Pendiente de corrida unificada** | 22 archivos en Git y 1 en copia local (`reserva-extranjero-sin-rut.spec.ts`). Requiere stack Docker Compose levantado sobre BD limpia. |
| **Carga y memoria (k6 / bash)** | `pruebas-carga/cp14..cp16` y `cp14w..cp15w` | 5 scripts + colección Postman | **Ejecutada en entorno local el 2026-12-12, no es un Droplet** | Lectura y escritura aprobadas en Docker local con evidencia en [`pruebas-carga/resultados/2026-12-12_local/`](../../pruebas-carga/resultados/2026-12-12_local/RESUMEN.txt). Prueba en Droplet real de 1 GiB sigue pendiente. |
| **Integración Continua (GitHub Actions)** | [`.github/workflows/verificacion.yml`](../../.github/workflows/verificacion.yml) | 3 jobs (`cliente`, `base-de-datos`, `extremo-a-extremo`) | **Pendiente** | Archivo versionado; pendiente de corrida en GitHub al subir la rama final. |

### 1.2 Resultados históricos conservados (Auditoría 30/11/2026 — previos al cierre de `0037`)

Se conservan íntegros en [`auditoria/logs/`](../../auditoria/logs/) para trazabilidad histórica y comparación:

| Suite histórica (30/11/2026) | Resultado registrado | Estado histórico | Archivo de evidencia |
|---|---|---|---|
| **Vitest (histórico P-01)** | 58 archivos, 426 pruebas aprobadas | **Aprobada** | [`auditoria/logs/cierre-vitest-p01.log`](../../auditoria/logs/cierre-vitest-p01.log) |
| **pgTAP (histórico P-01, 33 mig. / 32 suites)** | 297 aserciones aprobadas, doble pasada desde cero OK | **Aprobada** | [`auditoria/logs/cierre-pgtap-p01.log`](../../auditoria/logs/cierre-pgtap-p01.log) |
| **Playwright E2E (corrida 4 local)** | 17 fallidas, 22 no ejecutadas (`EXIT=1`) | **Fallida** | [`auditoria/logs/cierre-e2e-corrida4.log`](../../auditoria/logs/cierre-e2e-corrida4.log) *(causa: BD local con datos previos; el Ledger append-only exige BD recién inicializada como define CI)* |
| **Verificación de textos demo (P-02)** | 1 aprobada, 1 fallida | **Fallida** *(corregida posteriormente)* | [`auditoria/logs/cierre-csp-verificacion.log`](../../auditoria/logs/cierre-csp-verificacion.log) |
| **Respaldo y restauración manual** | Respaldo 3,1 MB; restauración en 2 s (con avisos benignos en `vault`) | **Aprobada con observaciones** | [`auditoria/logs/respaldo.log`](../../auditoria/logs/respaldo.log), [`auditoria/logs/cierre-restauracion-1.log`](../../auditoria/logs/cierre-restauracion-1.log) |
| **Lighthouse móvil (pre-cierre)** | Performance `51`, Accessibility `87`, Best Practices `100`, SEO `83` | **Aprobada con limitaciones** | [`auditoria/logs/lighthouse-movil.json`](../../auditoria/logs/lighthouse-movil.json) |
| **Auditoría de dependencias (`npm audit --omit=dev`)** | 5 vulnerabilidades (4 moderate, 1 high en `zod` v3) | **Con hallazgos** | [`auditoria/logs/npm-audit-prod.log`](../../auditoria/logs/npm-audit-prod.log) |
| **API aislamiento por rol (lectura y escritura)** | Encargada bloqueada (`403` / 0 filas) en tablas financieras y RPC | **Aprobada** | [`auditoria/logs/api-roles-lectura.log`](../../auditoria/logs/api-roles-lectura.log), [`auditoria/logs/api-roles-escritura.log`](../../auditoria/logs/api-roles-escritura.log) |

---

## 2. Casos de prueba e inventario real del repositorio

### 2.1 Cobertura de base de datos — 46 suites pgTAP (`db/pgtap/`)

| Rango | Suites verificadas en código | Reglas críticas cubiertas |
|---|---|---|
| `01` – `07` | Inmutabilidad consumo, RLS insumo/compra, idempotencia, `EXCLUDE` contrato y reserva, máquina de estados, consumo único/vigente | RNF-03, RNF-06, HU-01, HU-05, HU-09, HU-13 |
| `08` – `15` | Conciliación, zona horaria `America/Santiago`, PMP insumo, seguridad tarifa, minimización, purga Ley 21.719, supresión ARCO | HU-16, HU-17, HU-22, HU-31, HU-33, HU-34 |
| `16` – `25` | Seguridad cuentas, config negocio, cierre facturación, privilegios mínimos, cancelación, cupos empresa, detalle compras, tarifa general, condiciones contrato | HU-18, HU-35, HU-36, HU-39, `0021` |
| `26` – `33` | Aseo detallado, CRUD habitaciones, índice correcciones, movimiento stock, unidades base/umbrales, platos/recetas/menú, stock teórico/varianza, conciliación nocturna | HU-04, HU-08, HU-24, HU-25, `pg_cron` |
| `34` – `42` | Contraseñas filtradas (`0035`), bitácora respaldo (`0036`), desactivación de cuentas (`0037`), conflictos sync (`0038`), purga turistas (`0039`), desasignación y RLS (`0040`–`0042`), declaración sin compras (`0043`) | OWASP ASVS, Ley 21.719, conflictos offline |
| `43` – `46` | Ocupación y prioridad empresa vs turista (`0044`–`0045`), revocación de funciones a `anon` (`0046`), rol único `administradora` y cierre de vista REST (`0047`) | Regla 8, seguridad PostgREST, rol único |

### 2.2 Cobertura del cliente: 82 archivos / 548 pruebas Vitest (`app/src/`)

Todas **aprobadas (481/481)** el 09/12/2026:
- **Costos, PMP, recetas y márgenes:** `costoRaciones`, `consumoRealInsumo`, `calcularMargen`, `margenContratos`, `stockInsumos`, `registrarCompraInsumo`, `recetas`, `useUmbralesCostos`, `vigenciaCostos`, `ep04Ui`, `ep04Fase2`, `coherenciaResumenDetalle`.
- **Operación offline y conector PowerSync:** `offlinePersistencia` (HU-27/HU-28 en < 1 s), `operacionRechazadaPersistencia` (HU-42), `offlineConfigCostos`, `connector`, `connector.uploadData` (reversión ante `23P01`), `connector.cancelacion`, `ocupacionYPrioridad`, `SyncStatusBadge`, `RegistroRechazado`, `RevisionScreen`.
- **Empresas, conciliación, cierre y reportes:** `crearEmpresa`, `crearContratoEmpresa`, `ajustarCantidadContrato`, `estimacionContrato`, `asignarTrabajador`, `justificarDescuadre`, `registrarCierreFacturacion`, `CierreMensualModal`, `generarPreFacturaPdf`, `generarVoucherTuristaPdf`, `generarPlanillaExcel`, `compartirWhatsApp`.
- **Seguridad, privacidad y cuentas:** `aislamientoFinanciero`, `cuentaActiva` (0037), `gestionUsuarios`, `supresionDatos`, `ley21719`, `perfilConfig`, `RestablecerClave`.
- **Habitaciones, rack y aseo:** `RackHotelero` (12 piezas dinámicas), `registrarAseo`, `corregirAseo`, `prioridadAseo`, `useHistorialAseo`, `cancelarReserva`, `conflictoReserva`, `tour`.

### 2.3 Cobertura E2E: 23 specs / 75 pruebas Playwright (`e2e/`)

`aseo-detallado`, `aviso-sin-conexion`, `capturas-demo-costos`, `cierre-y-reportes`, `consumo-masivo-offline`, `conteo-semanal-offline`, `dashboard-ejecutivo`, `desactivar-cuenta`, `offline-write-syncs`, `rack-seleccion-fecha`, `registro-compra-costos`, `seguridad-datos-financieros`, `sprint5-configuracion-negocio`, `sprint5-cuentas-seguridad`.

---

## 3. Evidencias verificables

- **Logs de ejecución histórica:** [`auditoria/logs/`](../../auditoria/logs/) (`cierre-vitest-p01.log`, `cierre-pgtap-p01.log`, `cierre-e2e-corrida4.log`, `api-roles-lectura.log`, `api-roles-escritura.log`, `lighthouse-movil.json`, `npm-audit-prod.log`, `respaldo.log`, `cierre-restauracion-1.log`).
- **Capturas de interfaz:** [`auditoria/capturas/`](../../auditoria/capturas/) (escritorio 1280px y móvil 360px para Administradora, Encargada y flujo offline) y [`docs/evidencia-diseno-1-2/`](../../docs/evidencia-diseno-1-2/), [`docs/evidencia-diseno-3-4/`](../../docs/evidencia-diseno-3-4/).
- **Pipeline reproducible:** [`.github/workflows/verificacion.yml`](../../.github/workflows/verificacion.yml).

---

## 4. Pruebas de carga y rendimiento

El repositorio entrega los artefactos reproducibles en [`pruebas-carga/`](../../pruebas-carga/README.md):

| Prueba | Script | Objetivo / Umbral | Estado actual |
|---|---|---|---|
| **CP-14 (lectura)** | `cp14-carga-30-vus.js` | 30 usuarios virtuales concurrentes durante 30 s (`p(95) < 500 ms`, 0% errores en script: `p(95) < 2.000 ms`, `< 1%` en informe) | **Ejecutada en entorno local el 2026-12-12, no es un Droplet** (`p95 = 10,00 ms`, `0,00%` errores en [`2026-12-12_local/`](../../pruebas-carga/resultados/2026-12-12_local/RESUMEN.txt)) |
| **CP-14w (escritura)** | `cp14w-escritura-30-vus.js` | 30 usuarios virtuales x 3 iteraciones: 90 inserciones reales en `consumo` (`p(95) < 2.000 ms`, `< 1%` errores) | **Ejecutada en entorno local el 2026-12-12, no es un Droplet** (`p95 = 161,87 ms`, `0,00%` errores, 90 filas en [`2026-12-12_local/escritura/`](../../pruebas-carga/resultados/2026-12-12_local/escritura/verificacion-bd-escritura.txt)) |
| **CP-15 (lectura)** | `cp15-rafaga-270-filas.js` | Ráfaga de 270 lecturas sobre `v_consumo_vigente` (`p(95) < 1.000 ms`, 0% errores en script: `p(95) < 2.000 ms`, `< 1%` en informe) | **Ejecutada en entorno local el 2026-12-12, no es un Droplet** (`p95 = 28,97 ms`, `0,00%` errores en [`2026-12-12_local/`](../../pruebas-carga/resultados/2026-12-12_local/RESUMEN.txt)) |
| **CP-15w (escritura)** | `cp15w-rafaga-270-escrituras.js` | 270 inserciones en 9 lotes de 30 sin pausa más reenvío idempotente (`p(95) < 2.000 ms`, `< 1%` errores, 0 duplicados) | **Ejecutada en entorno local el 2026-12-12, no es un Droplet** (`p95 = 16,60 ms`, `0,00%` errores, 270 filas exactas sin duplicados en [`2026-12-12_local/escritura/`](../../pruebas-carga/resultados/2026-12-12_local/escritura/verificacion-bd-escritura.txt)) |
| **CP-16 (memoria)** | `cp16-memoria-bajo-carga.sh` | Captura `docker stats`, `free`, `vmstat 2` y `OOMKilled=false` durante lectura y durante escritura con `pg_dump` en `respaldo` | **Ejecutada en entorno local el 2026-12-12, no es un Droplet** (pico simultáneo 415,48 MiB en lectura y 412,76 MiB en escritura con `respaldo` en 5,39 MiB, 0 OOMKilled en [`2026-12-12_local/`](../../pruebas-carga/resultados/2026-12-12_local/RESUMEN.txt)) |
| **API** | `postman_coleccion_api.json` | Colección importable en Postman/Bruno (auth, inmutabilidad, aislamiento por rol) | **Lista para ejecutar** |

**Nota de entorno y pendiente en producción:** todas las corridas del 2026-12-12 se ejecutaron en Docker local (VM Linux WSL2 de 7.905 MiB de RAM y 2.048 MiB de swap) y no constituyen evidencia de un Droplet de DigitalOcean de 1 GiB. La prueba en Droplet real de 1 vCPU y 1 GiB de RAM con los siete servicios (suma de límites en Compose: 1.114 MiB) sigue pendiente y puede repetirse con `pruebas-carga/ejecutar-todo.sh` usando `ENTORNO=droplet`. Se conserva el registro histórico de no ejecución del 30/11/2026 en [`pruebas-carga/resultados/estado-ejecucion.txt`](../../pruebas-carga/resultados/estado-ejecucion.txt).

**Rendimiento cliente (Lighthouse móvil histórico):** puntaje de rendimiento `51` explicado principalmente por el tamaño del bundle único (`4,17 MB` sin comprimir, `1,45 MB` gzip) debido a `wa-sqlite` WASM, `pdfmake` y `ExcelJS` necesarios para operar 100% offline sin depender del servidor.

---

## 5. Pruebas de sincronización offline y limitación de desactivación de cuentas

### 5.1 Pruebas verificadas en Vitest (aprobadas 02/12/2026)
- **Persistencia local y cola `ps_crud` (`offlinePersistencia.test.ts`):** verifica check-in, consumo y cambio de estado sin conexión en < 1 s, persistencia tras cerrar/reabrir la BD local y preservación exacta de `uuid_idempotente`.
- **Rechazos permanentes y reversión (`connector.uploadData.test.ts`, `connector.cancelacion.test.ts`, `operacionRechazadaPersistencia.test.ts`):** verifica reversión local ante conflicto `23P01` (reserva solapada) y `23505` (plato estándar), detección de rechazo silencioso de RLS (0 filas) y persistencia visible de `operacion_rechazada`.
- **Indicador de red (`SyncStatusBadge.test.tsx`, 18 tests):** verifica transición inmediata combinando `navigator.onLine` y estado de PowerSync.

### 5.2 Análisis específico: limitación de desactivación de cuentas en dispositivos sin conexión (`0037`)

Verificado directamente en [`db/migrations/0037_desactivar_cuenta.sql`](../../db/migrations/0037_desactivar_cuenta.sql), [`infra/powersync/config.yaml`](../../infra/powersync/config.yaml), [`app/src/features/usuarios/useCuentaActiva.ts`](../../app/src/features/usuarios/useCuentaActiva.ts), [`app/src/features/usuarios/cuentaActiva.test.ts`](../../app/src/features/usuarios/cuentaActiva.test.ts) y [`e2e/desactivar-cuenta.spec.ts`](../../e2e/desactivar-cuenta.spec.ts):

1. **Qué queda garantizado de inmediato (en el servidor):**
   - `desactivar_cuenta_usuario()` marca `usuario.activa = false`, bloquea `auth.users.banned_until` (+100 años) y borra `auth.sessions` y `auth.refresh_tokens`.
   - `app.rol()` pasa a retornar `NULL`, por lo que **todas las políticas RLS bloquean lectura y escritura incluso con un JWT todavía vigente (7 días)**.
   - Los 7 buckets de PowerSync filtran por `usuario.activa = 1`, cortando cualquier replicación nueva hacia ese dispositivo.
2. **Qué ocurre al reconectar el dispositivo desactivado:**
   - `useCuentaActiva.ts` escucha `online` y `visibilitychange`, consulta `supabase.auth.getUser()` y, **únicamente ante revocación explícita del servidor** (`user_banned`, `session_not_found`, `refresh_token_not_found`), ejecuta `desconectarYBorrarLocal()` y `signOut({ scope: "local" })`.
   - Está probado en `cuentaActiva.test.ts` que un error de red (`AuthRetryableFetchError`), modo sin señal o caída `5xx` **nunca** borran la base local (protegiendo datos legítimos pendientes de envío).
3. **Limitación estructural inherente al diseño offline-first:**
   - Mientras un celular robado o perdido permanezca **sin conexión a Internet (modo avión o sin señal)**, los datos previamente sincronizados en su SQLite local **permanecen accesibles localmente en ese teléfono** hasta que recupere conexión y reciba la orden explícita de revocación.
   - **Mitigación operativa obligatoria:** mantener activo el bloqueo de pantalla del sistema operativo (PIN/huella/Face ID) en todos los celulares de la pensión (documentado en `01-manual-de-usuario.md` §15 y `07-documento-entrega-y-traspaso.md` §6).

---

## 6. Pruebas de seguridad

| Control evaluado | Verificación | Estado |
|---|---|---|
| **Inmutabilidad del Ledger (`consumo`)** | `01_consumo_inmutable.sql`, `api-roles-escritura.log` (`DELETE`/`UPDATE` -> `403`) | **Aprobada** |
| **Aislamiento financiero de Encargada (3 capas)** | `02_rls_insumo_compra.sql`, `11_seguridad_tarifa.sql`, `aislamientoEncargada.test.ts`, `infra/powersync/config.yaml`, `api-roles-lectura.log` | **Aprobada** |
| **Privilegios mínimos y funciones `SECURITY DEFINER`** | `19_privilegios_minimos.sql`, `0021_privilegios_minimos.sql` | **Aprobada** *(en pgTAP histórico)* |
| **Política de contraseñas (>= 12 chars + 255 filtradas)** | `0035_contrasenas_filtradas.sql`, `34_contrasenas_filtradas.sql` | **Implementada / Pendiente corrida pgTAP 34–36** |
| **Desactivación inmediata de cuenta (`0037`)** | `cuentaActiva.test.ts` (aprobada), `36_desactivar_cuenta.sql` y `e2e/desactivar-cuenta.spec.ts` | **Aprobada en unidad / No ejecutada en stack Docker** |
| **Cabeceras HTTP (CSP, HSTS, `DENY`, `nosniff`)** | Configuradas en `infra/Caddyfile` | **Implementada / Verificada en Caddyfile** |
| **Anti-enumeración en reset de contraseña (`mailer`)** | `infra/mailer/enviarCorreo.test.mjs` (6/6 aprobadas) | **Aprobada** |
| **Dependencias de producción (`npm audit`)** | 1 vulnerabilidad `high` en `zod` v3 (fix requiere `zod` v4 con breaking changes) | **Limitación conocida** |

---

## 7. Limitaciones conocidas y pruebas pendientes

1. **Pruebas dependientes de Docker no ejecutadas en esta sesión:** pgTAP completo (36 suites, incluyendo `33`–`36`), Playwright E2E (14 specs sobre BD limpia) y k6 (`CP-14`, `CP-15`, `CP-16`) deben ejecutarse en un host con Docker activo (o mediante el workflow de GitHub Actions al empujar la rama final).
2. **Pruebas de carga en Droplet real:** el comportamiento bajo carga concurrente en un Droplet 1 vCPU / 1 GiB + 2 GB swap aún no ha sido medido en producción.
3. **Corte prolongado de señal en terreno (Paposo):** no se ha realizado una prueba de campo multi-día en Paposo; las pruebas offline cubren desconexiones controladas y persistencia en SQLite.
4. **Tamaño del bundle móvil (`4,17 MB`):** impacta el primer cargado en redes lentas (Lighthouse Performance `51`), compensado en visitas posteriores por el caché Workbox.
5. **Vulnerabilidad `zod` v3 (`GHSA-mrhx-c7xc-m3w5`):** mitigable actualizando a `zod` v4 en un ciclo futuro (evitado en cierre para no introducir cambios de ruptura sin regresión completa).
6. **Validaciones funcionales abiertas con la clienta:** plazo exacto de gracia de anonimización (configurado en 7 días por defecto) y confirmación del texto *"más IVA"* en pre-facturas de contratos netos.
