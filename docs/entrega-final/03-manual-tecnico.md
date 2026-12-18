# 03 — Manual Técnico

**Sistema de Gestión — Pensión Señora Myriam (Paposo)**  
**Versión:** `v1.0.0`  
**Dirigido a:** Desarrolladores, arquitectos de software y comisión evaluadora  
**Referencia de código:** Rama de entrega final (`v1.0.0`), 51 archivos de migración SQL (`0001` a `0050`), 37 tablas de negocio, 7 servicios Docker permanentes (suma de límites: 1.114 MiB).

---

## Índice

1. [Diagrama de arquitectura](#1-diagrama-de-arquitectura)
2. [Tecnologías utilizadas y versiones fijadas](#2-tecnologías-utilizadas-y-versiones-fijadas)
3. [Estructura del repositorio](#3-estructura-del-repositorio)
4. [Descripción de los módulos](#4-descripción-de-los-módulos)
5. [Modelo entidad-relación resumido](#5-modelo-entidad-relación-resumido)
6. [Funcionamiento del Ledger inmutable](#6-funcionamiento-del-ledger-inmutable)
7. [Sincronización offline-first mediante PowerSync](#7-sincronización-offline-first-mediante-powersync)
8. [Roles, permisos y seguridad](#8-roles-permisos-y-seguridad)

---

## 1. Diagrama de arquitectura

El sistema sigue una arquitectura **offline-first autoalojada** con puerta de enlace HTTPS única (Caddy), replicación lógica desde PostgreSQL hacia SQLite WASM en cada dispositivo móvil mediante PowerSync, y separación estricta de datos por rol en cuatro capas.

```mermaid
flowchart TB
    subgraph Celulares["Dispositivos Móviles / Navegadores (PWA)"]
        UI["React 18 + Tailwind + React Router 6"]
        SW["Workbox Service Worker (Cache Offline)"]
        PS_SDK["PowerSync Web SDK (@powersync/web)"]
        SQLITE[("SQLite Local WASM\npension-myriam.db\n+ cola ps_crud")]
        PDF["pdfmake / ExcelJS / enlaces wa.me"]
        UI --> PS_SDK
        UI --> PDF
        PS_SDK <--> SQLITE
        UI --- SW
    end

    subgraph Server["Servidor Linux (Docker Compose — infra/docker-compose.yml)"]
        CADDY["Caddy 2.8 (HTTPS 80/443)\nCSP + HSTS + Reverse Proxy"]

        subgraph Internos["Red Interna Docker (solo 127.0.0.1)"]
            GOTRUE["GoTrue v2.163.0\n(/auth/v1 — JWT HS256 7d)"]
            POSTGREST["PostgREST v12.2.3\n(/rest/v1 — API REST + RLS)"]
            POWERSYNC["PowerSync Service 1.26.1\n(/sync — 6 buckets por cuenta activa/rol)"]
            MAILER["Mailer Node 22\n(/api/auth-correo — Resend)"]
            RESPALDO["Respaldo Diario 02:30\n(pg_dump + age + rclone)"]
            PG[("PostgreSQL 15.8\nwal_level=logical + pg_cron\n37 tablas + RLS + Triggers")]
        end

        CADDY -->|"/srv/app"| UI
        CADDY -->|"/auth/v1/*"| GOTRUE
        CADDY -->|"/rest/v1/*"| POSTGREST
        CADDY -->|"/sync/*"| POWERSYNC
        CADDY -->|"/api/auth-correo/*"| MAILER

        GOTRUE --> PG
        POSTGREST --> PG
        POWERSYNC <-->|"Replicación lógica WAL"| PG
        MAILER --> GOTRUE
        RESPALDO --> PG
    end

    subgraph Externos["Servicios Externos Opcionales"]
        RESEND["Resend HTTP API\n(Reset contraseña)"]
        GDRIVE["Google Drive / Remoto\n(Copia cifrada .dump.age)"]
    end

    PS_SDK <-->|"WSS / HTTPS"| CADDY
    UI <-->|"HTTPS REST/Auth"| CADDY
    MAILER -.->|"HTTPS"| RESEND
    RESPALDO -.->|"rclone copy"| GDRIVE
```

---

## 2. Tecnologías utilizadas y versiones fijadas

Todas las versiones de producción fueron verificadas directamente en [`app/package.json`](../../app/package.json), [`package.json`](../../package.json), [`infra/docker-compose.yml`](../../infra/docker-compose.yml) e [`infra/respaldo/Dockerfile`](../../infra/respaldo/Dockerfile), eliminando etiquetas flotantes como `latest`.

### 2.1 Cliente PWA (`app/`)

| Componente | Tecnología | Versión fijada / declarada | Propósito |
|---|---|---|---|
| Framework UI | `react` / `react-dom` | `18.3.1` | Interfaz declarativa mobile-first |
| Lenguaje | `typescript` | `5.5.4` | Tipado estricto (`tsc --noEmit`) |
| Empaquetador | `vite` | `5.4.3` | Build de producción y dev server |
| PWA / Offline | `vite-plugin-pwa` (Workbox) | `0.20.5` | Manifiesto instalable y caché de assets |
| Estilos | `tailwindcss` | `3.4.10` | Diseño responsivo con tokens propios |
| Enrutamiento | `react-router-dom` | `6.26.2` | Navegación SPA y manejo de 404 |
| Validación | `zod` | `3.23.8` | Validación de formularios y contratos |
| Sync Offline | `@powersync/web` / `@powersync/react` | `1.16.2` / `1.4.4` | SQLite WASM (`wa-sqlite 1.7.2`) y sincronización |
| Cliente Auth/API | `@supabase/supabase-js` | `2.45.4` | Autenticación GoTrue y llamadas PostgREST/RPC |
| Reportes PDF | `pdfmake` | `0.3.11` | Voucher de turista y pre-factura B2B en cliente |
| Reportes Excel | `exceljs` | `4.4.0` | Planilla contable de 2 hojas en cliente |
| Tour guiado | `driver.js` | `1.8.0` | Recorrido interactivo contextual (HU-40) |
| Pruebas cliente | `vitest` / `@testing-library/react` | `2.0.5` / `16.3.3` | Pruebas unitarias y de componentes |

### 2.2 Backend e Infraestructura (`infra/`)

| Servicio | Imagen / Herramienta | Versión fijada | Límite RAM | Puerto interno |
|---|---|---|---|---|
| Base de datos | `supabase/postgres` | `15.8.1.049` | `420m` | `127.0.0.1:5432` |
| Autenticación | `supabase/gotrue` | `v2.163.0` | `100m` | `127.0.0.1:9999` |
| API REST | `postgrest/postgrest` | `v12.2.3` | `100m` | `127.0.0.1:3000` |
| Sincronización | `journeyapps/powersync-service` | `1.26.1` | `300m` | `127.0.0.1:8081` |
| Correo reset | `node` | `22-alpine` | `64m` | Red interna `3005` |
| Proxy HTTPS | `caddy` | `2.8-alpine` | `50m` | `80`, `443` (`8080` dev) |
| Respaldos | `supabase/postgres:15.8.1.049` + `age` + `rclone` | `age v1.2.1` | `80m` | Sin puertos |
| Init one-shot | `migrate`, `fijar-secretos` | `supabase/postgres:15.8.1.049` | — | Efímeros (`restart: "no"`) |

### 2.3 Calidad y CI/CD

| Capa | Herramienta | Ubicación |
|---|---|---|
| E2E y Offline | `@playwright/test` `1.64.1` | [`e2e/`](../../e2e/), [`playwright.config.ts`](../../playwright.config.ts) |
| Base de datos | `pgTAP` + `db/dev-run.sh` | [`db/pgtap/`](../../db/pgtap/) (46 suites) |
| Carga / Estrés | `k6` + Postman | [`pruebas-carga/`](../../pruebas-carga/) |
| Integración Continua | GitHub Actions (`ubuntu-24.04`, Node 20) | [`.github/workflows/verificacion.yml`](../../.github/workflows/verificacion.yml) |

---

## 3. Estructura del repositorio

```text
PensionMyriam/
├── .github/workflows/
│   └── verificacion.yml          # Pipeline CI: cliente, base-de-datos y extremo-a-extremo
├── app/                          # Cliente PWA (React + Vite + TypeScript)
│   ├── src/
│   │   ├── components/           # UI reutilizable (Header, RoomCard, RoomSheet, SyncStatusBadge, RegistroRechazado)
│   │   ├── features/             # Lógica de dominio desacoplada + tests unitarios Vitest
│   │   │   ├── aseo/             # Prioridad, registro, corrección e historial de aseo
│   │   │   ├── cierre/           # Cierre mensual de facturación y validaciones
│   │   │   ├── conciliacion/     # Cálculo y justificación tipificada de descuadres
│   │   │   ├── consumo/          # Registro rápido, masivo, productos extra y resumen WhatsApp
│   │   │   ├── costos/           # Compras PMP, stock, conteo semanal, platos/recetas y margen
│   │   │   ├── empresas/         # Alta y gestión de empresas contratistas
│   │   │   ├── habitaciones/     # CRUD dinámico de habitaciones (sin límite fijo)
│   │   │   ├── nomina/           # Trabajadores y cupos de empresa
│   │   │   ├── perfil/           # Configuración de negocio y parámetros Ley 21.719
│   │   │   ├── privacidad/       # Derecho de supresión ARCO
│   │   │   ├── reportes/         # Generadores PDF (voucher, pre-factura) y Excel (2 hojas)
│   │   │   ├── reservaEmpresa/   # Contratos versionados, ajustes de cupos y estimación
│   │   │   ├── reservas/         # Cancelación, validación de solape y enlace WhatsApp
│   │   │   ├── sync/             # Manejo de operaciones rechazadas en sincronización
│   │   │   ├── tour/             # Recorrido guiado interactivo (driver.js)
│   │   │   └── usuarios/         # Alta, listado, desactivación/reactivación y hook useCuentaActiva
│   │   ├── lib/                  # Infraestructura cliente: powersync.ts, connector.ts, schema.ts, supabase.ts, env.ts, fechaSantiago.ts
│   │   └── screens/              # Pantallas principales (Piezas, RackHotelero, Reservar, AseoHoy, Login, RestablecerClave, sprint2/, sprint4/)
│   ├── .env.example
│   └── package.json              # v1.0.0
├── db/
│   ├── migrations/               # 51 archivos SQL idempotentes (0001_init.sql a 0050_quitar_referencia_venta_particular.sql, prefijo 0029 repetido)
│   ├── pgtap/                    # 49 pruebas automatizadas de integridad, triggers y RLS (469 aserciones)
│   ├── reversa/                  # Script de reversa controlada (0030)
│   ├── seguridad/                # Carga de contraseñas filtradas
│   └── dev-run.sh                # Runner de migraciones (doble pasada) + pgTAP
├── infra/
│   ├── docker-compose.yml        # Stack completo con versiones fijadas
│   ├── Caddyfile                 # Proxy HTTPS, CSP, HSTS, CORS dev y rutas /auth/v1, /rest/v1, /sync, /api/auth-correo
│   ├── .env.example              # Plantilla de secretos y variables
│   ├── firewall/                 # Scripts DigitalOcean Cloud Firewall (doctl) y UFW
│   ├── mailer/                   # Servicio Node 22 para reset de contraseña vía Resend + tests
│   ├── powersync/config.yaml     # Reglas de sincronización (6 buckets por cuenta activa y rol administradora)
│   └── respaldo/                 # Dockerfile (age 1.2.1 + rclone), respaldo-diario.sh y guía
├── instalacion/                  # Instaladores locales (.bat, .ps1, .sh), respaldo/restauración y empaquetador ZIP
├── e2e/                          # 23 suites Playwright contra stack real (75 pruebas)
├── pruebas-carga/                # Scripts k6 (CP-14, CP-15, CP-14w, CP-15w), monitor CP-16, ejecutar-todo.sh y colección Postman
├── auditoria/                    # Logs y capturas de auditoría histórica (30/11/2026)
└── docs/entrega-final/           # Este paquete documental (7 documentos + README)
```

---

## 4. Descripción de los módulos

1. **Módulo de Habitaciones y Reservas (`Piezas`, `RackHotelero`, `Reservar`, `features/reservas`, `features/habitaciones`):**
   - Gestiona dinámicamente el inventario de piezas y camas (`habitacion`, `cama`) sin cantidad fija en código.
   - Implementa la máquina de estados (`disponible`, `ocupada`, `en_aseo`, `en_mantencion`) reforzada por triggers en PostgreSQL.
   - Impide solapamiento de reservas sobre una misma cama mediante `EXCLUDE USING gist` y valida conflictos localmente antes de enviar.
2. **Módulo de Aseo Diario (`AseoHoy`, `features/aseo`):**
   - Prioriza salidas recientes y habitaciones ocupadas con aseo diario obligatorio.
   - Cada registro lleva `uuid_idempotente` para evitar duplicados ante reintentos offline.
3. **Módulo de Empresas, Consumos y Conciliación (`screens/sprint2/`, `features/consumo`, `features/conciliacion`, `features/cierre`, `features/reportes`):**
   - Administra empresas, contratos versionados (`contrato_empresa` con vigencia no solapable), ajustes de cupo y nómina.
   - Registra consumos en lote y productos extra sobre el Ledger inmutable.
   - Ejecuta conciliación diaria comparando `headcount` contratado vs. raciones servidas, exigiendo justificación tipificada + supervisor sin alterar el monto facturable.
   - Genera cierre mensual inmutable, pre-factura PDF (`pdfmake`) y planilla Excel de 2 hojas (`ExcelJS`) completamente en el cliente.
4. **Módulo de Costos, Recetas y Dashboard Ejecutivo (`screens/sprint4/`, `features/costos`):**
   - Calcula el costo promedio móvil ponderado (PMP) por insumo desde `compra_insumo`.
   - Permite conteo semanal físico (`movimiento_stock`, `conteo_insumo_config`) accesible desde el modo Día a Día para las dos cuentas con rol único `administradora`, cruzando el costo en el modo Gestión.
   - Incluye catálogo de platos, recetas versionadas, menú del día, varianza teórico vs. real y semáforo de margen proyectado.
5. **Módulo de Usuarios, Privacidad y Configuración (`features/usuarios`, `features/perfil`, `features/privacidad`, `infra/mailer`):**
   - Alta atómica de cuentas (`crear_cuenta_usuario`) con política de >= 12 caracteres y bloqueo de 255 contraseñas comunes.
   - Desactivación y reactivación inmediata de cuentas (`0037`) con borrado local al reconectar (`useCuentaActiva.ts`).
   - Cumplimiento Ley N.º 21.719: anonimización nocturna automática tras cierre + plazo de gracia y función de supresión individual ARCO (`atender_derecho_supresion`).
   - Servicio `infra/mailer` para recuperación de contraseña vía Resend HTTP API (sin SMTP y con respuesta anti-enumeración).

---

## 5. Modelo entidad-relación resumido

> El diccionario completo de las **37 tablas**, **6 vistas**, restricciones y matriz RLS se encuentra en [`04-documentacion-base-de-datos.md`](./04-documentacion-base-de-datos.md).

```mermaid
erDiagram
    USUARIO ||--o{ RESERVA : crea
    USUARIO ||--o{ CONSUMO : registra
    HABITACION ||--|{ CAMA : contiene
    CAMA ||--o{ RESERVA : bloquea
    RESERVA ||--o| CHECKIN : origina
    CHECKIN ||--o| CHECKOUT : finaliza
    HABITACION ||--o{ ASEO : recibe
    EMPRESA ||--o{ CONTRATO_EMPRESA : pacta
    CONTRATO_EMPRESA ||--o{ TRABAJADOR : agrupa
    CONTRATO_EMPRESA ||--o{ CONCILIACION_DIARIA : evalua
    CONCILIACION_DIARIA ||--o{ JUSTIFICACION_DESCUADRE : respalda
    CONTRATO_EMPRESA ||--o{ CIERRE_FACTURACION : cierra
    TRABAJADOR ||--o{ CONSUMO : genera
    PRODUCTO_EXTRA ||--o{ CONSUMO : detalla
    INSUMO ||--o{ COMPRA_INSUMO : actualiza_pmp
    INSUMO ||--o{ MOVIMIENTO_STOCK : mide
    PLATO ||--o{ RECETA_VERSION : versiona
    RECETA_VERSION ||--o{ RECETA_ITEM : compone
```

---

## 6. Funcionamiento del Ledger inmutable

La tabla `public.consumo` implementa el patrón **Ledger Accounting (append-only)** exigido por RNF-03:

1. **Prohibición estricta de modificación o borrado:** el trigger `app.bloquear_edicion_consumo()` intercepta cualquier `UPDATE` o `DELETE` sobre `public.consumo` (para ambos roles) y lanza una excepción SQL (`42501`), además de que la migración `0021_privilegios_minimos.sql` revoca dichos privilegios al rol `authenticated`.
2. **Correcciones auditables:** para anular o enmendar un consumo erróneo, se inserta una nueva fila que referencia a la original mediante `consumo_corregido_id` con justificación obligatoria. La vista `public.v_consumo_vigente` filtra las filas anuladas y expone el saldo vigente para reportes y conciliación.
3. **Idempotencia (RNF-06):** cada fila lleva `uuid_idempotente` único generado en el cliente antes del primer envío (`app/src/lib/idempotencia.ts`), impidiendo duplicados ante cortes de red a mitad de transmisión.
4. **Cama-noche automática y corte diario en `America/Santiago`:** la tarea `pg_cron` `generar_cama_noche_nocturno` inserta los consumos `cama_noche` (`registrado_por` nullable únicamente para este tipo), y `conciliar_dia_anterior_nocturno` calcula la conciliación del día anterior usando `app.fecha_santiago()`, evitando desfases con UTC.
5. **Preservación ante anonimización Ley 21.719:** la purga nocturna anonimiza únicamente `trabajador` y `justificacion_descuadre`, **sin tocar jamás `consumo`**, preservando intacta la integridad contable.

---

## 7. Sincronización offline-first mediante PowerSync

El flujo de datos bidireccional funciona así:

```mermaid
sequenceDiagram
    participant U as Usuaria (Celular)
    participant DB as SQLite WASM (Local)
    participant CON as SupabaseConnector (connector.ts)
    participant API as PostgREST / RPC
    participant PG as PostgreSQL (WAL)
    participant PS as PowerSync Service (6 Buckets)

    U->>DB: Acción (check-in, consumo, aseo)
    DB-->>U: Actualización optimista (< 1s)
    Note over DB: Se guarda en tabla local + cola ps_crud
    alt Con conexión (o al reconectar)
        CON->>API: PUT/PATCH/DELETE con uuid_idempotente
        alt Aceptado por RLS y restricciones
            API->>PG: COMMIT
            PG-->>PS: Replicación lógica WAL
            PS-->>DB: Delta filtrado por bucket de rol
        else Rechazo permanente (23P01, 23505 o 0 filas RLS)
            API-->>CON: Error o conteo 0 filas
            CON->>DB: Revierte dato local y guarda en operacion_rechazada
            DB-->>U: Aviso visible "Operación rechazada" (HU-42)
        end
    end
```

### Decisiones técnicas críticas de sincronización
- **6 buckets parametrizados por cuenta activa y rol ([`infra/powersync/config.yaml`](../../infra/powersync/config.yaml)):** como el rol de replicación de PowerSync posee `BYPASSRLS`, el aislamiento financiero se refuerza en las reglas de buckets. Todas las tablas financieras (`tarifa_convenida`, `insumo`, `compra_insumo`, `cierre_facturacion`, `receta_version`, `config_costos`) y el directorio de cuentas se entregan solo a cuentas activas con `usuario.rol = 'administradora'`.
- **Detección de rechazo silencioso de RLS (`app/src/lib/connector.ts`):** PostgREST devuelve `204` con 0 filas cuando RLS rechaza un `PATCH`/`DELETE`; el conector solicita conteo/representación exacta y trata 0 filas afectadas como rechazo permanente, registrándolo en la tabla local `operacion_rechazada` (que sobrevive al reinicio de la app y nunca se sincroniza en `ps_crud`).
- **Tolerancia a sesiones vencidas offline:** GoTrue emite JWT de 7 días (`GOTRUE_JWT_EXP: 604800`). Si el token caduca durante un corte prolongado, la PWA sigue operando sobre SQLite local sin bloquear ni borrar la cola pendiente.
- **Corte inmediato por cuenta desactivada (`0037`):** todos los buckets de PowerSync exigen `usuario.activa = 1`. Al desactivar una cuenta, el dispositivo deja de recibir deltas al instante y, en cuanto recupera conexión, `useCuentaActiva.ts` confirma la revocación explícita (`403`/`400` de GoTrue) y ejecuta `desconectarYBorrarLocal()`.

---

## 8. Roles, permisos y seguridad

El sistema aplica **defensa en profundidad en cuatro capas** alineada con OWASP ASVS Nivel 2 y Ley N.º 21.719:

1. **Capa de red y transporte (`infra/Caddyfile`, `infra/firewall/`):**
   - Único punto de entrada HTTPS en puertos `80/443`; servicios internos escuchando solo en `127.0.0.1`.
   - Cabeceras `Strict-Transport-Security`, `Content-Security-Policy` (con `'wasm-unsafe-eval'` y `worker-src blob:` requeridos por SQLite WASM), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` y eliminación de cabecera `Server`.
2. **Capa de autenticación (`GoTrue` + `0017` + `0035` + `0037`):**
   - `GOTRUE_DISABLE_SIGNUP=true` (sin autorregistro público).
   - Contraseñas de mínimo 12 caracteres verificadas contra una lista local de 255 contraseñas filtradas (`public.contrasena_filtrada`).
   - Desactivación inmediata de cuentas en `public.usuario.activa`, `auth.users.banned_until` y purga de `auth.sessions`/`auth.refresh_tokens`.
3. **Capa de sincronización (`infra/powersync/config.yaml`):**
   - 6 buckets parametrizados por `request.user_id()`, `usuario.activa = true` y, para datos financieros/cuentas, `usuario.rol = 'administradora'`.
4. **Capa de base de datos (`PostgreSQL`):**
   - RLS habilitada en todas las tablas de `public` usando `app.rol()` (que retorna `NULL` si `usuario.activa = false`).
   - Principio de privilegios mínimos (`0021_privilegios_minimos.sql`), funciones críticas `SECURITY DEFINER` con `search_path` fijo, 11 tablas protegidas por triggers de inmutabilidad, anonimización automática post-cierre y supresión individual ARCO con bitácora inmutable.
