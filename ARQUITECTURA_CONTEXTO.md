# Arquitectura y contexto actual del sistema

Estado real del repositorio al 9 de diciembre de 2026 (rama `feat/rol-unico-administradora`). Este documento reemplaza la foto antigua tomada en la migracion 0014.

## 1. Resumen del alcance

1. Alcance congelado en 42 historias de usuario (HU-01 a HU-42, epicas EP-01 a EP-10), cuya fuente oficial vigente es `docs/historia_v2/historias_usuario.csv`.
2. Capacidad real de la pension: 12 habitaciones (9 dobles y 3 individuales), gestionadas dinamicamente sin numeros ni limites fijos en la interfaz ni en la base de datos (`db/migrations/0028_habitaciones_crud.sql`, `app/src/features/habitaciones/HabitacionesTab.tsx`).
3. Un solo rol: `administradora`, con acceso total y modo doble Dia a Dia / Administracion sin PIN. Lo usan las dos personas de la pension: Maria, la administradora, y la senora Myriam, la duena del negocio. Tienen el mismo acceso y cada accion queda registrada a nombre de su propia cuenta. Hubo un segundo rol `encargada`, sin acceso a tarifas de empresas, compras, costos, margenes, cierres ni cuentas, pero nunca existio en la operacion real: lo definio el equipo en el diseno y se retiro (migracion `0047`).

## 2. Stack y contenedores (`infra/docker-compose.yml`)

1. Cliente PWA: React 18, TypeScript 5, Vite 5, Tailwind CSS 3, React Router 6, Zod, vite-plugin-pwa (Workbox), PowerSync Web SDK con SQLite WASM (`pension-myriam.db`), pdfmake, ExcelJS y driver.js.
2. Servicios permanentes:
   a) `postgres` (`supabase/postgres:15.8.1.049`): PostgreSQL 15 con `wal_level=logical` y `pg_cron`, solo en `127.0.0.1:5432`.
   b) `gotrue` (`supabase/gotrue:v2.163.0`): autenticacion con tokens de 7 dias y autorregistro desactivado, solo en `127.0.0.1:9999`.
   c) `postgrest` (`postgrest/postgrest:v12.2.3`): API REST sobre el esquema `public` con seguridad por fila (RLS), solo en `127.0.0.1:3000`.
   d) `powersync` (`journeyapps/powersync-service:latest`): replicacion logica hacia los celulares usando almacenamiento en el mismo Postgres, solo en `127.0.0.1:8081`.
   e) `caddy` (`caddy:2.8-alpine`): puerta unica HTTPS (puertos 80, 443 y 8080 de desarrollo) con cabeceras de seguridad (CSP, X-Frame-Options DENY, nosniff, HSTS fuera de localhost).
   f) `respaldo` (construido desde `infra/respaldo/Dockerfile` con `pg_dump`, `pg_restore`, `age` y `rclone`): respaldo diario cifrado por defecto a las 02:30 hora Santiago con bitacora en `public.respaldo_ejecucion`.
3. Servicios de un solo uso al arrancar: `migrate` (aplica las 47 migraciones) y `fijar-secretos` (fija contrasenas de roles internos desde `infra/.env`).

## 3. Base de datos: 47 migraciones y 46 pruebas pgTAP

1. Migraciones `db/migrations/0001_init.sql` hasta `0047_rol_unico_administradora.sql`.
2. Tablas y reglas clave agregadas despues de 0014:
   a) `config_negocio` y `cierre_facturacion` (`0018`): parametros editables replicados a ambos celulares y cierre mensual inmutable que inicia el plazo de gracia de anonimizacion.
   b) `tarifa_general` (`0025`), `contrato_empresa_ajuste` (`0026`), `habitacion_auditoria` (`0028`).
   c) Modulo de costos v2 (`0030` a `0033`): `conteo_insumo_config`, `movimiento_stock`, `config_costos`, `auditoria_config_costos`, `insumo_unidad_conversion`, `plato`, `receta_version`, `receta_item`, `menu_dia` y vistas de stock teorico y varianza.
   d) `contrasena_filtrada` (`0035`): lista de 255 claves prohibidas en `crear_cuenta_usuario`.
   e) `respaldo_ejecucion` (`0036`): bitacora inmutable de corridas de respaldo.
   f) `0037` a `0047`: desactivacion inmediata de cuentas (`0037`), conflictos offline y avisos (`0038`), purga de turistas (`0039`), desasignacion y RLS (`0040`–`0042`), declaracion sin compras (`0043`), ocupacion y prioridad empresa vs turista (`0044`–`0045`), cierre de funciones a `anon` (`0046`), y rol unico `administradora` mas cierre de `contrato_empresa_rest` a cuentas desactivadas (`0047`).
3. Tareas programadas `pg_cron`:
   a) `purga-datos-ley21719` (`0 3 * * *` UTC, `0013`, `0018` y `0039`): anonimiza supervisores, trabajadores y turistas vencidos tras cierre/finalizacion y plazo de gracia, sin tocar `consumo`.
   b) `generar_cama_noche_nocturno` (`0 4 * * *` UTC, `0009`): genera filas de `cama_noche`.
   c) `conciliar_dia_anterior_nocturno` (`30 4 * * *` UTC, `0034`): ejecuta `public.conciliar_dia()` para el dia anterior en `America/Santiago`.
4. Seguridad: privilegios minimos (`0021`), funciones cerradas a `anon` (`0046`), inmutabilidad por triggers en `consumo`, `aseo`, `cierre_facturacion`, `bitacora_acceso_datos_personales`, `habitacion_auditoria`, `movimiento_stock`, `auditoria_config_costos`, `receta_version`, `receta_item`, `menu_dia`, `respaldo_ejecucion` y `declaracion_sin_compras`, mas supresion ARCO en `public.atender_derecho_supresion` (`0019`).

## 4. Aislamiento en PowerSync (`infra/powersync/config.yaml`)

PowerSync replica con 6 buckets parametrizados por cuenta activa (`usuario.activa = true`) y, para datos financieros y cuentas, por `usuario.rol = 'administradora'` (los 2 buckets del rol retirado `encargada` se eliminaron):
1. `operacion` (cuentas activas): tablas operativas sin montos ni costos (`habitacion`, `cama`, `reserva`, `checkin`, `checkout`, `aseo`, `empresa`, `trabajador`, `consumo`, `conciliacion_diaria`, `producto_extra`, `tipo_consumo_config`, `contrato_empresa_ajuste`, `config_negocio`, `movimiento_stock`, `conteo_insumo_config`, `plato`, `menu_dia`).
2. `contrato_empresa_administradora`: `contrato_empresa` completo (tarifa y condiciones economicas).
3. `usuario_directorio_administradora`: directorio completo de `usuario`.
4. `cierre_facturacion_administradora`: cierres mensuales (`cierre_facturacion`) y `justificacion_descuadre`.
5. `costos_insumos`: `insumo`, `compra_insumo`, `insumo_unidad_conversion`, `config_costos`, `receta_version`, `receta_item` y `declaracion_sin_compras`.
6. `avisos_conflicto_propios`: filas de `aviso_conflicto` filtradas por destinatario.

## 5. Pruebas, CI, respaldos, cortafuegos y carga

1. Vitest (cliente): `cd app && npm run test` (69 archivos, 481 pruebas).
2. pgTAP (base de datos): `bash db/dev-run.sh` (47 migraciones aplicadas dos veces desde cero y 46 archivos `db/pgtap/*.sql`, 438 aserciones).
3. Playwright (E2E): una sola forma desde la raiz del repositorio (`npm run test:e2e`, configuracion en `playwright.config.ts`, credenciales centralizadas en `e2e/entorno.ts`).
4. Integracion continua: `.github/workflows/verificacion.yml` con tres trabajos (`cliente`, `base-de-datos` y `extremo-a-extremo`), listo para ejecutarse al subir la rama y abrir Pull Request en GitHub.
5. Respaldos y restauracion: `infra/respaldo/` (`Dockerfile` con `age` y `rclone`, `respaldo-diario.sh` cifrado por defecto, `README.md`) e `instalacion/scripts/restaurar.sh` con `reparar-propietarios.sql`. Pendiente configurar clave `age` y credencial `rclone.conf` en produccion.
6. Cortafuegos: scripts preparados en `infra/firewall/` (`aplicar-cloud-firewall.sh` con `doctl` y `configurar-ufw.sh` con `ufw`), pendientes de aplicar en el Droplet con la cuenta del equipo.
7. Pruebas de carga: scripts k6 (`cp14-carga-30-vus.js`, `cp15-rafaga-270-filas.js`, `cp16-memoria-bajo-carga.sh`) y coleccion Postman en `pruebas-carga/`.
