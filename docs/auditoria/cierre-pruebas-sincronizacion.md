# Cierre de las pruebas pendientes de sincronización

**Fecha de ejecución:** 11 de diciembre de 2026 (16:58 a 19:16, hora de Chile).
**Rama:** `feat/rol-unico-administradora`.
**Commits de la sesión:** `53b0604`, `5c7a052`, `cae125c`, `8797770`, `8b6392b`, `8258442`, `c915442`, `bd5d140`, `29d4868`, `2ab5f89`, `a105088`, `5b71da9`, `9c1539b`, `6339724`.
**Entorno:** stack de `infra/docker-compose.yml` levantado en esta máquina en modo desarrollo (`SITE_DOMAIN=:8080`, sin TLS), app servida en `http://localhost:8080`, Postgres publicado en `127.0.0.1:5432`.
**Navegador de las E2E:** Chromium `156.0.8078.4` (build 1248 de Playwright 1.64.1).
**Build servido durante todas las E2E:** `app/dist` compilado el 11/12/2026 a las 17:03, hash `6ae0389ddfce459b`. Es posterior al último commit de código de la sesión (`8b6392b`, 16:58), así que lo que midieron las pruebas es el código de hoy. Al implementar CP-13 se recompiló `app/dist`: la tabla final de §9 corre sobre el hash `90af99507950a1fc`, que incluye la petición de persistencia y su aviso.
**Esquema de la base viva:** 47 migraciones aplicadas (`schema_migrations` = 47, máxima `0047_rol_unico_administradora.sql`). Rol único `administradora`.

> Este informe no declara aprobado nada que no se haya ejecutado. Cada fila de las tablas corresponde a una corrida real cuya salida completa quedó guardada; donde algo quedó pendiente, dice pendiente.

---

## 0. Resguardos tomados antes de ejecutar

**¿Había datos reales de la Administradora en el stack vivo?** No. La base contenía 6 cuentas de demostración y de prueba (`admin.demo@pension-local.test`, `encargada.demo@pension-local.test` y otras cuatro de fixtures), empresas de fixture y nombres de huésped de prueba. Ninguna corresponde a la operación real de la pensión. Aun así se tomó un respaldo antes de tocar nada:

- `pg_dump -Fc` completo, 1,5 MB, guardado fuera del repositorio antes de la primera corrida.
- Los datos creados por las pruebas nuevas llevan el prefijo `CIERRE-<hash>` en `huesped_nombre`, para distinguirlos de la semilla demo y de fixtures anteriores.
- La limpieza final borra **solo** tablas que permiten borrado (`reserva`, `habitacion`, `cama`, `aviso_conflicto`, `checkin`). **No se desactivó ningún trigger y no se tocó el ledger**: `consumo` y `aseo` son append-only y sus filas quedan donde están.
- No se borró la semilla demo (Constructora Atacama Norte) ni los fixtures anteriores.

**Lo que el ledger conserva de esta sesión.** La prueba de 270 operaciones escribe en `aseo`, que es append-only. Se corrió tres veces desde estado limpio y cada corrida sumó exactamente 270 filas:

| Momento | Filas en `aseo` |
|---|---|
| Antes de todo (conteo inicial) | 590 |
| Antes de la serie de 3 corridas | 1132 |
| Tras la corrida 1 | 1402 |
| Tras la corrida 2 | 1672 |
| Tras la corrida 3 | 1942 |

Esas 810 filas de aseo quedan en la base de desarrollo y **no se eliminan**. Son datos de prueba de esta sesión; si esta base se usara como punto de partida de algo real, hay que recrearla desde cero (`db/dev-run.sh` + semillas), no limpiarla a mano.

**Cabeceras de caché verificadas antes de las E2E.** Tras recargar Caddy, las cinco rutas del caparazón responden con `Cache-Control: no-cache, no-store, must-revalidate`: `/`, `/index.html`, `/sw.js`, `/registerSW.js`, `/manifest.webmanifest`. Los archivos de `assets/` siguen sin `Cache-Control` explícito y revalidan por ETag; llevan hash en el nombre, así que un build nuevo genera URLs nuevas.

---

## 1. Tarea 1 — Pruebas ya escritas, ejecutadas sin modificarlas

| Prueba | Resultado | Tiempo | Observaciones |
|---|---|---|---|
| Salud del stack Docker (7 contenedores) | **Verde** | — | `postgres`, `gotrue`, `postgrest`, `powersync`, `caddy`, `mailer`, `respaldo` arriba. Memoria en reposo: 380 MiB de 1114 MiB de límites declarados. |
| pgTAP completo (`bash db/dev-run.sh`) | **Verde** | ~6 min | 46 archivos, 46 verdes, 0 rojos, 0 abortados, **438 aserciones en verde**. Aplica las 47 migraciones dos veces desde cero (prueba de idempotencia). |
| Vitest completo (`npx vitest run` en `app/`) | **Verde** | 26,8 s | **73 archivos, 513 pruebas, 513 en verde.** Corrida a las 17:28 sobre `bd5d140`. |
| Paquete A — 4 casos, corrida 1 | **3 rojos / 1 verde** | 54,5 s | `connect ECONNREFUSED 127.0.0.1:55432`. Causa de entorno, no del código probado. Ver §2. |
| Paquete A — 4 casos, corrida 2 (`E2E_DB_PORT=5432`) | **Verde (4/4)** | 53,1 s | A2(3.1) 27,3 s · A1(3.2) 8,9 s · A2(3.3) 13,0 s · A1(3.4) 2,8 s. Ninguna prueba fue modificada: solo se usó la variable de entorno que el propio `entorno.ts` ya soportaba. |
| Paquete A — caso de 270 operaciones, ×3 desde estado limpio | **Verde (3/3)** | 24,4 s · 24,3 s · 24,7 s | 270 filas exactas en Postgres cada vez y **0 falsos rechazos**. Estable, no es intermitente. |
| `conflictos-offline-dos-celulares.spec.ts` (3 casos), corrida 1 | **3 rojos** | — | Buscaban `rol = 'encargada'`, que la migración 0047 eliminó. Repetida una vez: salida idéntica, falla determinista, no inestable. |
| `conflictos-offline-dos-celulares.spec.ts`, tras el `fix(e2e)` autorizado (`8258442`) | **2 verdes / 1 rojo** | 48,3 s | B05 15,4 s verde · B05 orden inverso 11,7 s verde · **B06+B03 rojo (18,5 s)**. Causa en §2.c. |
| `conflictos-offline-dos-celulares.spec.ts`, tras actualizar el texto esperado al de 0044 (opción 1 aprobada) | **Verde (3/3)** | 40,8 s | Corrida de 18:19. Ver §2.c. |
| `seguridad-datos-financieros.spec.ts` + `sprint5-cuentas-seguridad.spec.ts`, tal como estaban | **2 rojos / 13 sin correr** | — | `describe.serial`: el primer rojo de cada archivo salta el resto. Causas en §2.b. |
| Los mismos dos specs, actualizados al rol único | **Verde (16/16)** | 42,6 s | Corrida de 18:34. Ver §2.b. |
| `aviso-sin-conexion.spec.ts` (HU-29) | **Verde** | 2,6 s | El aviso "Sin red" aparece en menos de 15 s. |

### Qué fue el `fix(e2e)` y qué no cambió

El commit `8258442` toca dos cosas y nada más: cómo se elige el puerto de Postgres y cómo se eligen las cuentas.

- `e2e/entorno.ts`: antes el puerto se **adivinaba** por la existencia de `infra/docker-compose.override.yml` (55432) y no por la realidad (el stack vivo publica 5432). Ahora respeta primero `E2E_DB_PORT`; si no está, prueba 5432 y 55432 y **verifica que es la base del proyecto** consultando `public.usuario` antes de usarla, para no engancharse con otro Postgres local ajeno.
- `e2e/conflictos-offline-dos-celulares.spec.ts`: las cuentas se eligen por correo (`EMAIL_ADMIN` / `EMAIL_SEGUNDA_ADMIN`) y se comprueba con `expect(...).toBeTruthy()` que ambas existen antes de usarlas.

Ninguna aserción se eliminó ni se volvió más permisiva. El diff de `e2e/` solo agrega tres `expect`, no quita ninguno.

---

## 2. Fallas reales, causa y arreglo propuesto (no aplicado donde corresponde)

### 2.a `ECONNREFUSED 127.0.0.1:55432` — resuelto

**Causa:** el puerto se inferia de un archivo, no del entorno real. **Arreglo:** aplicado en `8258442` con la autorización explícita del líder, con detección real y verificación de que la base es la del proyecto. Tras el arreglo, la suite de conflictos corre sin pasar `E2E_DB_PORT`.

### 2.b `rol = 'encargada'` en los specs — resuelto en los tres

**Causa:** la migración 0047 dejó `administradora` como único rol (con el CHECK `usuario_rol_unico`), y los specs seguían distinguiendo celulares por rol. **Arreglo:** aplicado solo en `conflictos-offline-dos-celulares.spec.ts`. Quedan **sin tocar** (es una decisión de alcance, no un error de selección):

| Spec | Líneas | Qué hace |
|---|---|---|
| `e2e/seguridad-datos-financieros.spec.ts` | 213, 267 | `update public.usuario set rol = 'encargada' ...` |
| `e2e/sprint5-cuentas-seguridad.spec.ts` | 115, 120, 202, 252 | crea una cuenta con `p_rol: "encargada"`, espera `rol = 'encargada'` y hace un `update` a ese rol |

**Decisión del líder (11/12/2026): actualizarlos al rol único, conservando los casos que siguen valiendo.** Hecho, con el detalle de cada aserción retirada en el mensaje del commit. Lo que cambió de fondo:

- **Ya no hay dos niveles de acceso que aislar entre las dos cuentas.** Todas las aserciones del tipo "la Encargada no debe recibir `tarifa_convenida` / `insumo` / el directorio" se retiraron: afirmaban un modelo que 0047 eliminó. En su lugar se fija el modelo actual (las dos administradoras ven lo mismo), para que la prueba se ponga roja si algún día una de las dos deja de recibirlo.
- **La frontera que queda es la cuenta desactivada.** `app.rol()` filtra por `usuario.activa` desde la migración 0037, y `app.es_administradora()` se apoya en ella. Los casos de denegación se reescribieron sobre esa frontera, con el token obtenido *antes* de desactivar: es el escenario real del celular perdido.
- **Y el CHECK `usuario_rol_unico`**, que ahora se prueba de frente: `update usuario set rol = 'encargada'` es rechazado por la base, y el dispositivo conserva sus datos.
- Una corrección propia: en un primer intento cambié a 200 la aserción de que la tabla cruda `contrato_empresa` devuelve 403 al leer `tarifa_convenida`. Estaba equivocado. El 403 sigue siendo correcto **para cualquier cuenta**, incluida una administradora: `authenticated` tiene `INSERT` y `UPDATE` sobre esa columna, pero no `SELECT`. El camino legítimo es la vista `contrato_empresa_rest`, que desenmascara la columna cuando `app.es_administradora()` es verdadero. La aserción quedó como estaba, con el motivo corregido.

**Un rojo adicional que apareció al correrlos, sin relación con el rol:** el Caso A no podía registrar una compra porque el formulario cambió con el trabajo de lenguaje simple (`8797770`). Hoy son tres pasos numerados, el marcador de posición dice "Ej. Pollo, Papas, Gas 45kg..." y el botón final "Guardar compra". Se actualizaron los selectores y se agregó algo que faltaba: esperar a que la compra llegue **de verdad a Postgres** antes de terminar el caso. Sin esa espera, la réplica local optimista hacía pasar el Caso A y el Caso B fallaba contra un servidor que todavía no tenía el dato. No había ningún defecto de sincronización: con la espera, la compra llega y los dos casos pasan.

**Confirmación pedida expresamente: ¿una cuenta desactivada conserva datos financieros en el celular?** No. Es lo que se exigió comprobar antes de aprobar el cambio, y se comprueba por los dos caminos:

| Caso | Mecanismo | Qué exige, con la cuenta desactivada y el token todavía vigente |
|---|---|---|
| Caso C (0037) | `__powersyncReconectar()` | 0 filas con `tarifa_convenida` no nula · 0 contratos · 0 insumos · 0 compras |
| Caso C-bis | corte de red **real** (`context.setOffline`), sin ningún hook de prueba | 0 filas con `tarifa_convenida` no nula · 0 contratos · 0 insumos |

Las dos pasan. No hubo hallazgo que describir: la revocación funciona.

Hay que decir con precisión qué prueba cada caso, porque los cuatro no llevan la misma precondición. **Los casos D y E no tienen la precondición de cuenta desactivada**: se reescribieron sobre otras propiedades, porque repetir ahí la desactivación sería duplicar C y C-bis. El Caso D comprueba que al cambiar de cuenta en el mismo celular la réplica se reconstruye y **no queda ninguna escritura pendiente en `ps_crud`** de la sesión anterior, que se subiría a nombre de la cuenta equivocada. El Caso E comprueba que sin señal la segunda administradora sigue operando y su réplica sigue respondiendo.

**Un límite que conviene dejar anotado:** la revocación ocurre **al reconectar**, no en el momento de desactivar. Es exactamente lo que demuestra el Caso C-bis — la aserción solo pasa después de que vuelve la señal. Mientras el celular esté sin señal en Paposo, conserva lo que ya tenía replicado. No es un defecto corregible desde el servidor: un dispositivo sin red no puede enterarse de nada. Es la razón por la que desactivar una cuenta no sustituye a recuperar el teléfono.

**Resultado real tras la actualización, tres corridas seguidas** como se pidió:

| Corrida | Hora | Resultado | Tiempo |
|---|---|---|---|
| 1 de 3 | 18:39:04 | **16/16 verde** | 47,9 s |
| 2 de 3 | 18:39:53 | **16/16 verde** | 46,6 s |
| 3 de 3 | 18:40:41 | **16/16 verde** | 50,3 s |

Commit `a105088` más los cambios, dist `6ae0389ddfce459b`, Chromium 156.0.8078.4. Con esto el trabajo de extremo a extremo de CI ya no tiene specs que escriban un rol inexistente.

**Los arreglos del Caso A van en su propio commit** (`5b71da9`), separados del cambio de rol único (`9c1539b`), porque no tienen relación con el rol: son los selectores del formulario de compra de tres pasos y la espera de que la compra llegue a Postgres. Consecuencia de separarlos: en el commit `5b71da9` tomado aislado, esta suite todavía falla por las aserciones del rol viejo; queda verde en `9c1539b`.

### 2.c B06+B03 — era rojo por el texto esperado; **arreglado con tu OK**

**Salida real:**

```
Error: expect(locator).toBeVisible() failed
Expected: visible
Error: element(s) not found
  - waiting for getByText(/Esa cama ya estaba reservada en esas fechas/)
```

**Causa:** el rechazo se produce, la tarjeta aparece y la pieza queda bien en Postgres (todas las aserciones de datos pasan). Lo que no coincide es el **texto**. `RegistroRechazado.tsx` elige el mensaje según el motivo que devuelve el servidor y tiene dos ramas para el mismo choque de cama:

- la del trigger de ocupación de la migración 0044: *"La pieza N ya está reservada en esas fechas … (no se comparten habitaciones entre desconocidos)."* / *"Quedó la primera reserva confirmada. La tuya no se guardó."*;
- la genérica de la restricción de solapamiento `23P01`: *"Esa cama ya estaba reservada en esas fechas…"* / *"Quedó la otra reserva. La tuya no se guardó."*

El spec se escribió esperando la segunda, pero hoy gana la primera: el trigger de 0044 rechaza **antes** de que la restricción `23P01` llegue a dispararse. O sea, el sistema está haciendo lo correcto y con el texto más claro de los dos; la prueba quedó desactualizada respecto de 0044.

**Arreglo propuesto (requiere tu decisión, son dos caminos distintos):**

1. **Actualizar la expectativa de la prueba** al texto de 0044. Es el cambio mínimo, media hora, y deja la prueba midiendo el comportamiento que el equipo definió en 0044.
2. **Aceptar cualquiera de los dos textos** en la prueba (`/ya está reservada|ya estaba reservada/`) y agregar un caso aparte que fuerce el camino `23P01`. Más trabajo, pero deja cubiertas las dos ramas de `RegistroRechazado.tsx`, que hoy solo están probadas en Vitest.

**Decisión del líder (11/12/2026): opción 1.** Se actualizó solo el texto esperado, en su propio commit, y la aserción pasó de 2 a 3: se agregó la frase "no se comparten habitaciones entre desconocidos", que es la que distingue la rama de 0044 de la genérica. La app no se tocó. La rama genérica de `23P01` sigue cubierta en `RegistroRechazado.test.tsx` (Vitest).

**Resultado real tras el arreglo:** `conflictos-offline-dos-celulares.spec.ts` → **3 de 3 en verde, 40,8 s**, 18:19 del 11/12/2026, dist `6ae0389ddfce459b`, Chromium 156.0.8078.4.

---

## 3. Tarea 2 — E2E del aviso de "un solo celular"

Archivo nuevo: `e2e/aviso-un-solo-celular.spec.ts` (commit `c915442`). El aviso **se quedó montado en `Piezas.tsx`**, como pediste; no se movió a `App.tsx`.

**Corrida:** 11/12/2026 17:21:31–17:21:56 · commit `8258442` + el spec nuevo · dist `6ae0389ddfce459b` · Chromium `156.0.8078.4`.

| Caso | Qué comprueba | Resultado | Tiempo |
|---|---|---|---|
| 2.1 | Con red, el aviso no aparece | **Verde** | 3,2 s |
| 2.2 | Al cortarse la red aparece en < 15 s, dice *"usa un solo celular mientras dure el corte"* y acompaña al recorrer 3 pestañas (Consumos, Empresas, Piezas) | **Verde** | 2,7 s |
| 2.3 | Se puede ocultar y vuelve a aparecer en el siguiente corte | **Verde** | 2,5 s |
| 2.4 | Cuando vuelve la señal, desaparece solo | **Verde** | 2,4 s |
| 2.5 | Sin red la app sigue registrando y no muestra "error de red" | **Verde** | 4,1 s |
| 2.6 | Con la app ya cargada, cortar la red, **recargar** y comprobar que abre desde el service worker y sigue registrando | **Verde** | 6,7 s |

**6 de 6 en verde, 23,1 s en total, a la primera.** Tiempo medido del aviso en 2.2: apareció en **0,0 s** (es decir, en el mismo ciclo del evento `offline`, muy por debajo del límite de 15 s).

El caso 2.6 es la respuesta a la duda que planteaste: **el `no-store` de `index.html` no rompió el modo sin señal.** Con la red cortada, la recarga abre igual desde el service worker y la app sigue aceptando registros. `no-store` afecta a la caché HTTP del navegador, no al precache de Workbox, que es quien responde la navegación cuando no hay red.

Limpieza de la corrida: 2 reservas con prefijo `CIERRE-fa74a2ad` borradas al final. El ledger no se tocó.

---

## 4. Tarea 3 — El aviso de rechazo

Archivo nuevo: `e2e/rechazo-visible-solo-local.spec.ts` (commit `bd5d140`). No cambia nada del sistema: documenta el comportamiento actual.

**Corrida:** 11/12/2026 17:27:18–17:27:34 · commit `c915442` + el spec nuevo · dist `6ae0389ddfce459b` · Chromium `156.0.8078.4` · **1 de 1 en verde, 15,2 s, a la primera.**

### 3.1 El perdedor ve la tarjeta, el otro celular no — **comprobado**

Dos celulares (las dos cuentas reales) se quedan sin señal y reservan la misma cama de la pieza #704 en fechas que se cruzan. Vuelve la señal al primero, que gana en el servidor; vuelve al segundo, que es rechazado. Resultado verificado:

- El celular que perdió: indicador *"Necesita atención"*, pantalla Revisión con *"Hay 1 cosa que revisar"*, tarjeta que dice que la cama ya estaba reservada y *"La tuya no se guardó."*, y **1 fila** en la tabla local `operacion_rechazada`.
- El celular que ganó: **0 filas** en `operacion_rechazada`, ninguna pantalla de Revisión, y al tocar el indicador se abre el estado normal *"Estado de tus registros"*.
- En Postgres: una sola reserva confirmada en esa cama, la del primero.

### 3.2 Al borrar IndexedDB la tarjeta desaparece — **comprobado, y es una pérdida definitiva**

En el celular que perdió se cerró la base local y se borró IndexedDB (base `pension-myriam.db`, la única del origen). Tras recargar: **0 filas** en `operacion_rechazada`, ninguna tarjeta, ninguna señal de que algo fue rechazado. El servidor sigue exactamente igual, con la reserva ganadora: **nunca supo del rechazo**.

Esto no es un defecto nuevo, es el diseño actual: `operacion_rechazada` es una tabla *local-only* de PowerSync (`app/src/lib/schema.ts`). El servidor rechaza la escritura, la transacción se revierte y es el connector del celular el que anota la tarjeta en su propio SQLite. Si ese celular pierde su base local — porque la usuaria borra los datos del navegador, porque el navegador desaloja el almacenamiento, o porque se cambia de teléfono —, el aviso se va con ella y nadie más lo tiene.

**Consecuencia operativa concreta:** si la señora Myriam pierde una reserva por un choque y limpia el navegador antes de leer la tarjeta, no queda rastro de que esa reserva existió ni del teléfono del turista al que había que avisar.

### 3.3 Propuesta (escrita, **no implementada**): guardar también el rechazo en el servidor

Requiere tu OK y la aprobación del equipo. Nada de esto está aplicado.

**El problema técnico de fondo.** Un trigger no puede dejar constancia del rechazo: si el trigger lanza la excepción, su propio `insert` se revierte con la transacción. Por eso el registro tiene que escribirlo **el cliente** después de recibir el rechazo, no el servidor al rechazar.

**Opción A (recomendada): tabla propia append-only + bucket por destinatario.** Es el mismo patrón que ya funciona para `aviso_conflicto` (migración 0038), así que no introduce un mecanismo nuevo.

```sql
-- db/migrations/0048_rechazo_sincronizacion.sql (PROPUESTA, no aplicada)
create table if not exists public.rechazo_sincronizacion (
  id                 uuid primary key,              -- el id lo genera el celular
  uuid_idempotente   uuid not null unique,          -- RNF-06: reenviar no duplica
  autor_id           uuid not null references public.usuario(id) on delete cascade,
  tabla              text not null,
  operacion          text not null check (operacion in ('PUT','PATCH','DELETE')),
  motivo             text not null,                 -- el que devolvió PostgREST
  datos_json         jsonb not null,                -- la fila que no se guardó
  fecha_hora         timestamptz not null default now(),
  revisado           boolean not null default false,
  revisado_en        timestamptz
);

create index if not exists rechazo_sincronizacion_autor_idx
  on public.rechazo_sincronizacion (autor_id, revisado, fecha_hora desc);

alter table public.rechazo_sincronizacion enable row level security;

-- Append-only, igual que consumo y aseo: se inserta y se marca revisado,
-- nunca se edita el contenido ni se borra la fila.
create policy rechazo_sync_select on public.rechazo_sincronizacion for select
  using (autor_id = (select u.id from public.usuario u where u.auth_uid = app.uid() and u.activa));

create policy rechazo_sync_insert on public.rechazo_sincronizacion for insert
  with check (autor_id = (select u.id from public.usuario u where u.auth_uid = app.uid() and u.activa));

create policy rechazo_sync_update on public.rechazo_sincronizacion for update
  using (autor_id = (select u.id from public.usuario u where u.auth_uid = app.uid() and u.activa))
  with check (autor_id = (select u.id from public.usuario u where u.auth_uid = app.uid() and u.activa));

grant select, insert, update on public.rechazo_sincronizacion to authenticated;
-- + grant select a powersync_replication y
--   alter publication powersync add table public.rechazo_sincronizacion
--   (exactamente como lo hace 0038 para aviso_conflicto)
```

**Regla de RLS en una línea:** cada administradora ve e inserta **solo sus propios** rechazos. No hay política de `delete`, y un trigger `rechazo_sin_delete` (copiado de `aseo_sin_delete`) la bloquearía también por la vía directa.

**Bucket de PowerSync (`infra/powersync/config.yaml`), siguiendo `avisos_conflicto_propios`:**

```yaml
rechazos_propios:
  parameters: SELECT usuario.id as usuario_id FROM usuario WHERE usuario.auth_uid = request.user_id() AND usuario.activa = true
  data:
    - SELECT * FROM rechazo_sincronizacion WHERE autor_id = bucket.usuario_id
```

**Cambio en el cliente:** en `app/src/lib/connector.ts`, donde hoy se anota la fila local, agregar un `insert` al servidor con el mismo `uuid_idempotente`. Como el rechazo ocurre justo cuando hay red (es la respuesta del servidor), el `insert` puede ir en la misma pasada; si falla, queda en la cola local y se reintenta. La tarjeta local se mantiene: es la que funciona sin señal.

**Prueba pgTAP necesaria (`db/pgtap/47_rechazo_sincronizacion.sql`, propuesta):** que una administradora no ve los rechazos de la otra; que el `insert` con `autor_id` ajeno es rechazado; que el `update` solo puede tocar `revisado`/`revisado_en`; que el `delete` está bloqueado; que insertar dos veces el mismo `uuid_idempotente` no duplica.

**Costo de memoria en el droplet (1 vCPU / 1 GiB + 2 GB de swap).** Medición real de hoy, en reposo:

| Contenedor | Uso | Límite |
|---|---|---|
| `postgrest` | 73,8 MiB | 100 MiB |
| `postgres` | 107,5 MiB | 420 MiB |
| `powersync` | 132,9 MiB | 300 MiB |
| `gotrue` | 10,3 MiB | 100 MiB |
| `caddy` | 30,7 MiB | 50 MiB |
| `mailer` | 23,8 MiB | 64 MiB |
| `respaldo` | 1,1 MiB | 80 MiB |
| **Total** | **380 MiB** | **1114 MiB** |

Estimación, **no medida** (hay que comprobarla antes de aprobar): los datos son despreciables — una fila ronda los 300–500 bytes con el `jsonb`, y con dos usuarias y choques ocasionales son decenas de filas al mes, menos de 1 MB al año con índice incluido. El costo real está en PowerSync: una tabla más en la publicación y un bucket más que evaluar por fila replicada. `powersync` ya usa 132,9 de sus 300 MiB. **Criterio de aceptación propuesto:** medir `docker stats` antes y después con el bucket activo, y no aprobar si el residente de `powersync` sube más de 30 MiB o si Postgres pasa de 150 MiB en reposo. Si sube más, la alternativa es la Opción B.

**Opción B (más barata, menos útil): reusar `aviso_conflicto` con un `tipo` nuevo.** No agrega tabla ni bucket, así que el costo de memoria es casi nulo. A cambio, `aviso_conflicto` no tiene dónde guardar `datos_json` ni `tabla`/`operacion`, así que el rechazo quedaría registrado pero sin la información suficiente para reintentarlo o para recuperar el teléfono del turista. Sirve como bitácora, no como respaldo del aviso.

**Recomendación:** Opción A, con la medición de memoria como condición previa.

**Decisión del líder (11/12/2026): la migración 0048 NO se implementa por ahora.** Queda como propuesta en este informe, sin tocar la base ni el cliente.

> **Pregunta abierta para María, a resolver antes de implementar nada:** ¿debe una administradora ver los rechazos de la otra? La propuesta de arriba dice que no — el bucket `rechazos_propios` filtra por autor, igual que `aviso_conflicto`. Si la respuesta es que sí, porque son dos personas que se cubren y cualquiera de las dos debe poder retomar una reserva que se perdió, entonces cambian el bucket y la política RLS, y hay que definirlo **antes** de escribir la migración. Es una decisión de negocio, no técnica.

---

## 5. Tarea 4 — Lo que no se puede cerrar solo con código

### Se puede automatizar y se automatizó hoy

- El aviso de "un solo celular" completo, incluida la recarga sin red desde el service worker (§3).
- Que la tarjeta de rechazo sea visible solo en el celular que perdió, y que se pierda al borrar IndexedDB (§4).
- La cola de 270 operaciones con corte de red a mitad de subida, tres veces desde estado limpio (§1).

### CP-13 — Persistencia del almacenamiento local: **autorizado e implementado el 11/12/2026**

**Cómo estaba:** `app/src/` nunca consultaba `navigator.storage.persisted()` ni llamaba a `navigator.storage.persist()` (verificado con `grep`: cero resultados). Mientras la app no pidiera persistencia, el navegador podía desalojar IndexedDB al quedarse sin espacio y nadie se enteraba, ni había forma de consultar el estado para dejarlo por escrito.

**Qué se hizo, con tu OK y sin tocar la base** (commit `6339724`):

- `app/src/lib/persistenciaAlmacenamiento.ts`: consulta `persisted()` y, si no está concedida, llama a `persist()`. Devuelve `"concedida"`, `"negada"` o `"no_soportada"`. Es idempotente (una sola petición por sesión), nunca lanza y nunca bloquea el arranque.
- Se pide **al quedar la sesión activa**: tanto al iniciar sesión como cuando la app arranca con una sesión ya abierta, que es el caso más frecuente en la pensión.
- `AvisoAlmacenamientoNoPersistente.tsx`: aviso corto, apilado **debajo** del aviso de un solo celular en `Piezas.tsx`, sin taparlo. Texto exacto: *"Este celular puede borrar lo anotado si se queda sin espacio. Instala la app en la pantalla de inicio y envía tus registros apenas tengas señal."* Solo aparece con `"negada"`; con `"no_soportada"` no se muestra nada, porque la usuaria no podría hacer nada al respecto. Ocultarlo dura la sesión.
- Sin SQL, sin migraciones, sin cambios de esquema.

**Resultados reales:**

| Prueba | Resultado | Observaciones |
|---|---|---|
| Vitest del módulo | **Verde (6/6)** | concedida de antes · concedida al pedirla · negada · sin API · el navegador lanza → `no_soportada` · una sola petición por sesión |
| Vitest del aviso | **Verde (5/5)** | no aparece con concedida ni sin API · aparece con negada · aparece si el resultado llega después de montarse · se oculta y no vuelve en la sesión |
| `e2e/persistencia-almacenamiento.spec.ts` | **Verde (6/6), 19,7 s** | 18:46 del 11/12/2026, dist `90af99507950a1fc`, Chromium 156.0.8078.4. Instrumenta `navigator.storage` **antes** de que cargue la app, así que comprueba la llamada real, no un doble dentro del componente. Incluye 13.5: recargar con la sesión abierta vuelve a pedirla, exactamente una vez. |

**Lo que sigue sin poder probarse, y por qué:** que el navegador **desaloje** el almacenamiento no se puede provocar desde una prueba — depende de la presión real de espacio del dispositivo. Y la pérdida por borrado manual de los datos del navegador se puede **demostrar** (es lo que hace el caso 3.2) pero no prevenir: ninguna API lo impide.

**Estado de CP-13:** la parte de "pedir persistencia y avisar si la niegan" pasa a **MITIGADA** con la evidencia de arriba. La parte de "qué pasa si el navegador desaloja de verdad" sigue **POR PROBAR** y solo se puede observar en el celular real de Paposo, junto con la prueba de campo de varios días.

### CP-23 — Usabilidad con la Administradora: **no automatizable**

Requiere a las usuarias. Se deja el guion listo para la sesión, sin marcar nada como aprobado.

**Guion de la sesión (ISO 9241-11, mide el KPI-03):**

1. Entregar el celular con la sesión abierta y la app en la pantalla de inicio. Sin explicar nada.
2. Pedir, una tarea a la vez, cronometrando cada una por separado: (a) anotar el aseo de una pieza; (b) anotar los consumos del día de una empresa; (c) registrar una reserva de turista para hoy; (d) registrar el ingreso de ese turista.
3. No ayudar. Anotar cada vez que la usuaria se detiene, pregunta o toca algo que no corresponde.
4. Repetir con la red cortada (modo avión) las tareas (a) y (b), y preguntarle qué entiende que pasó con lo que anotó.

**Criterio de aprobación:** cada tarea completada **en menos de 2 minutos**, sin ayuda y sin errores que la usuaria no detecte por sí misma. Si una tarea pasa de 2 minutos o necesita ayuda, el caso queda rojo y se anota qué pantalla la detuvo.

**Estado:** PENDIENTE. **No se puede declarar aprobado sin la sesión con la señora Myriam y María.**

### Carga (k6) y restauración del respaldo: **solo cuentan en el servidor real**

- **k6 no está instalado en esta máquina** (verificado hoy). Los guiones están versionados y listos: `pruebas-carga/cp14-carga-30-vus.js`, `pruebas-carga/cp15-rafaga-270-filas.js`, `pruebas-carga/cp16-memoria-bajo-carga.sh`.
- Medir carga contra Docker Desktop en Windows no sirve para decidir nada sobre un droplet de 1 vCPU / 1 GiB: no comparten ni CPU, ni límites de memoria, ni latencia de red. **Estado: PENDIENTE, a ejecutar en el droplet.**

Comandos listos para correr en el servidor, por SSH:

```bash
# CP-14: 30 usuarios virtuales
k6 run pruebas-carga/cp14-carga-30-vus.js
# CP-15: ráfaga de 270 filas
k6 run pruebas-carga/cp15-rafaga-270-filas.js
# CP-16: memoria bajo carga (medir en paralelo, en otra sesión SSH)
bash pruebas-carga/cp16-memoria-bajo-carga.sh
docker stats --no-stream --format "{{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}"
```

- **Restauración del respaldo (CP-22):** el procedimiento existe (`infra/respaldo/respaldo-diario.sh`, `instalacion/scripts/restaurar.sh`) y la auditoría del 30/11 restauró un volcado en un contenedor limpio en 2 segundos, pero **nunca se probó el ciclo completo en un servidor limpio ni con el volcado cifrado con `age`**. Eso es lo que falta y solo cuenta en el servidor real:

```bash
# En el droplet, sobre un respaldo cifrado real:
bash /opt/respaldo-diario.sh --probar-copia-externa          # verifica rclone
bash instalacion/scripts/restaurar.sh instalacion/respaldos/<archivo.dump.age>
```

**Estado: PENDIENTE.**

### Prueba de varios días sin señal en Paposo: **no se simula**

No se automatizó y no se debe automatizar: lo que hay que medir es el comportamiento del token de GoTrue, del service worker y del desalojo de almacenamiento del navegador a lo largo de días reales, con el celular real y la señal real de Paposo. Playwright con `setOffline(true)` prueba el corte, no el paso del tiempo. **Estado: PENDIENTE, prueba de campo.** Lo que sí conviene dejar instrumentado antes de ir a Paposo es el aviso de persistencia de CP-13, para que la usuaria vea si el navegador desalojó algo.

---

## 6. Qué resultados de E2E anteriores a hoy podrían haber medido código en caché

Esta sección responde a lo que pediste, con lo que se encontró en el historial.

**El riesgo era real y está documentado en el propio repositorio.** Hasta el commit `8b6392b` de hoy, Caddy servía `/`, `/index.html`, `/sw.js`, `/registerSW.js` y `/manifest.webmanifest` sin `Cache-Control` alguno. Sin esa cabecera, el navegador aplica caché heurística: puede servir `index.html` y `sw.js` desde su caché local sin revalidar. Como `vite-plugin-pwa` está en `registerType: "autoUpdate"`, el service worker nuevo solo toma el control cuando el navegador alcanza a **descargar un `sw.js` distinto** — y si `sw.js` venía de la caché heurística, el caparazón viejo seguía activo y respondiendo las navegaciones desde el precache de Workbox.

**Cuáles corridas pudieron verse afectadas, concretamente:**

- **Cualquier corrida local anterior al 11/12/2026.** El `app/dist` que Caddy monta (`../app/dist:/srv/app:ro`) tenía como build anterior el del **9/12/2026 a las 18:27**. Todo el trabajo del Paquete A (`53b0604`) y los otros cuatro temas estaban en el árbol **sin compilar** hasta el build de hoy a las 17:03. Es decir: una E2E corrida el 10 de diciembre en esta máquina no estaba midiendo código viejo *por caché del navegador* — estaba midiendo un `dist` del 9 de diciembre, que es peor. Las dos cosas se suman.
- **La auditoría del 30/11/2026** (`auditoria/HALLAZGOS.txt`, hallazgos B-01 y B-02) dejó registrado que las E2E del proyecto **no se podían ejecutar** (`Cannot find module '@playwright/test'`) y que apuntaban a una interfaz y a cuentas que ya no existían. O sea: para los casos CP-05 a CP-13 y CP-25 a CP-32 no hay un resultado anterior que pudiera estar contaminado, porque **no hay resultado anterior**. Eso es más tranquilizador que lo contrario: no hay "aprobados" viejos que haya que invalidar por caché.
- **El trabajo de CI nunca estuvo afectado.** `.github/workflows/verificacion.yml` compila la PWA desde cero (`npm ci` + `npm run build`) antes de levantar el stack, en un runner nuevo y con un navegador recién instalado en cada corrida. No hay caché de navegador que arrastrar.

**Conclusión:** el único escenario con riesgo de código en caché era la ejecución local en la máquina de desarrollo, y en ese escenario el problema dominante no era la caché del navegador sino un `dist` sin recompilar. Ambos quedan cerrados: `8b6392b` quita el cacheo del caparazón (verificado con `curl -I` en las cinco rutas) y todas las corridas de hoy se hicieron sobre un `dist` compilado a las 17:03, posterior al último commit de código. **De aquí en adelante, cualquier corrida debe anotar el hash del `dist` servido**, como se hizo en este informe.

---

## 7. Actualización de CLAUDE.md — **aprobada y aplicada el 11/12/2026**

Los cuatro cambios quedaron aplicados tal como se habían redactado:

1. **Sección "Alcance funcional"**, donde dice *"Esquema vigente: 42 migraciones (`db/migrations/0001_init.sql` a `0042_rls_reserva_empresa_y_cama.sql`) y 41 archivos pgTAP"*, reemplazar por:
   > Esquema vigente: **47 migraciones** (`db/migrations/0001_init.sql` a `0047_rol_unico_administradora.sql`) y **46 archivos pgTAP** (`db/pgtap/`), 438 aserciones en verde al 11/12/2026.
2. **Sección "Modelo de datos"**, donde dice *"usuario (auth_uid, rol: administradora — único rol del sistema, ver migración 0045)"*, corregir la referencia: el rol único lo fija la **migración 0047** (`0047_rol_unico_administradora.sql`), con el CHECK `usuario_rol_unico`.
3. **Sección "Contexto de negocio"**: donde ya se explica que no existe rol de Encargada, agregar la consecuencia práctica para quien escriba pruebas:
   > Ninguna prueba debe distinguir celulares por rol ni escribir `rol = 'encargada'`: el CHECK `usuario_rol_unico` lo rechaza. Las dos cuentas se distinguen por correo.
4. **Sección "Reglas de negocio"**, donde dice *"Ley 21.719 (datos personales, vigente desde diciembre)"*, precisar la fecha:
   > Ley 21.719 (datos personales, **vigente desde el 15 de octubre de 2027**).

La frase de la regla 4 ("Cada flujo offline lleva test Playwright que simula pérdida de red") **no se tocó**, por indicación del líder, hasta cerrar el punto de §2.b. Ese punto ya quedó cerrado con los dos specs actualizados y verdes, así que la frase ya es exacta y no necesita cambio.

---

## 8. Resumen para el Word de limitaciones (10 líneas)

1. **Cola de sincronización sin pérdidas (270 operaciones con corte de red): MITIGADA.** Evidencia: 3 corridas desde estado limpio el 11/12/2026, 270 filas exactas cada vez y 0 falsos rechazos; commit `8b6392b`, Chromium 156.0.8078.4.
2. **Sesión vencida descartaba la cola: MITIGADA.** Evidencia: Paquete A 4/4 verde (commit `53b0604`, caso A1 3.2).
3. **Aviso de "un solo celular" sin cobertura: MITIGADA.** Evidencia: `e2e/aviso-un-solo-celular.spec.ts`, 6/6 verde, aviso en 0,0 s; commit `c915442`.
4. **Modo sin señal roto por el `no-store` de `index.html`: descartada.** Evidencia: caso 2.6 verde, la app recarga desde el service worker sin red.
5. **E2E anteriores midiendo código en caché: MITIGADA.** Evidencia: `8b6392b` + `curl -I` en las 5 rutas del caparazón; todas las corridas de hoy sobre `dist` hash `6ae0389ddfce459b` compilado a las 17:03.
6. **El aviso de rechazo vive solo en el celular que perdió y se pierde al borrar el navegador: ABIERTA.** Evidencia: `e2e/rechazo-visible-solo-local.spec.ts` verde, que lo demuestra. La migración 0048 propuesta en §4.3 queda sin implementar por decisión del líder; pendiente la respuesta de María sobre si una administradora debe ver los rechazos de la otra.
7. **Texto de la tarjeta de rechazo en B06/B03: CERRADA.** Era una prueba desactualizada, no un defecto. Evidencia: la expectativa se actualizó al texto de la migración 0044 y la suite de conflictos quedó 3 de 3 en verde (18:19 del 11/12/2026).
8. **Specs E2E con el rol retirado `encargada`: CERRADA.** `seguridad-datos-financieros` y `sprint5-cuentas-seguridad` se actualizaron al rol único conservando los casos vigentes; 16 de 16 en verde (18:34 del 11/12/2026). Nota de alcance: con rol único **ya no existe aislamiento de datos financieros entre las dos cuentas**; la única frontera es la cuenta desactivada.
9. **CP-13 (persistencia del almacenamiento): MITIGADA en la parte que depende de la app, POR PROBAR en el resto.** Evidencia: la app ahora pide `navigator.storage.persist()` una vez por sesión y avisa si el navegador la niega; 11 pruebas Vitest y 6 E2E en verde (commit `6339724`, dist `90af99507950a1fc`). Que el navegador desaloje de verdad solo se puede observar en el celular real.
10. **CP-23 (usabilidad), k6 (CP-14 a CP-16), restauración del respaldo (CP-22) y los días sin señal en Paposo: POR PROBAR.** Guion, criterio (<2 min por tarea) y comandos listos en §5; ninguno se puede aprobar desde esta máquina.

---

## 9. Tabla final de verificación (commit `6339724`, dist `90af99507950a1fc`)

Las tres suites, corridas de nuevo al terminar CP-13. Hora de Chile, 11/12/2026. Chromium `156.0.8078.4`, un solo worker, `retries: 0`.

| Suite | Comando | Resultado | Tiempo | Hora |
| --- | --- | --- | --- | --- |
| pgTAP | `bash db/dev-run.sh` | **Verde: 46 archivos (46 verdes, 0 rojos, 0 abortados), 438 aserciones** | ~6 min | 18:48 |
| Vitest | `npx vitest run` (en `app/`) | **Verde: 75 archivos, 524 pruebas, 524 en verde** | 24,9 s | 18:48 |
| Carpeta `e2e/` completa | `npx playwright test -c playwright.config.ts` | **52 verdes, 14 rojas, 1 omitida, 3 sin correr** (70 casos, 21 archivos) | 12,6 min | 19:03 a 19:16 |

**Nota de método, para que la cifra sea honesta.** La primera corrida de la carpeta completa quedó inservible y se descartó: el proceso que se creía detenido siguió vivo y escribió en el mismo archivo de salida, así que hubo **dos corridas simultáneas** contra el mismo stack, la misma base y las mismas dos cuentas. Se volvió a correr una sola vez, con un único proceso, y es esa la corrida de la tabla. Las tres corridas (las dos cruzadas y la limpia) dieron la **misma lista de 14 rojas**, así que las fallas son deterministas, no intermitentes ni producto de la interferencia.

**La omitida y las que no corrieron** no son fallas: `sprint5-configuracion-negocio.spec.ts:336` se omite sola si no se pasa `E2E_CORTE_REAL=1`, porque detiene el contenedor de PowerSync y dejaría sin sincronización a cualquier otra prueba; y las 3 "sin correr" son hermanas de un `describe.serial` cuyo primer caso falló (HU-19 y HU-20 de `cierre-y-reportes`, y "02 a 06" de `capturas-demo-costos`).

### Las 14 rojas, con su causa y la evidencia que la respalda

Ninguna se modificó. Las tres causas son de prueba o de entorno; ninguna es un defecto de sincronización.

| # | Prueba | Causa | Evidencia |
| --- | --- | --- | --- |
| 1 | `aseo-detallado.spec.ts:29` | **Falta la semilla.** El archivo declara en su cabecera que necesita `bash db/seed-demo.sh` y espera la pieza #5 *Disponible*. | En la base viva las piezas 1 a 10 están `ocupada` y solo 11 y 12 `disponible`. |
| 2 | `aseo-detallado.spec.ts:46` | **Localizador ambiguo por copy nuevo.** `getByText("Ocupada").first()` también calza con los contadores "Ocupadas" de `Piezas.tsx` (líneas 403, 430 y 630), y el primero del DOM está oculto en viewport de celular. | `Received: hidden`; "13 × locator resolved to 1 element". El copy de los contadores es del 30/11 (`271dc2a`), anterior a esta sesión. |
| 3 | `aseo-detallado.spec.ts:94` | **Residuo acumulado en tabla append-only.** Espera 1 registro de aseo para la pieza #1 y encuentra 2. | `Expected: 1 / Received: 2`; `aseo` tiene 2.760 filas acumuladas de todas las corridas (ver §0: no se borran por decisión del líder). |
| 4 | `capturas-demo-costos.spec.ts:42` | **Falta la semilla.** La cabecera pide `scripts/cargar-seed-demo-costos.ps1`. | `getByText(/Menú del día/i)` nunca aparece. |
| 5 | `cierre-y-reportes.spec.ts:51` | **Falta la semilla.** Usa la empresa `Minera Paposo Demo Ltda.` de `db/seed-demo-empresa.sh`. | Esa empresa no existe en la base: `select razon_social from empresa` devuelve `Constructora Atacama Norte SpA` y 12 empresas de prueba, ninguna de ellas. |
| 6 | `conciliacion-cierre-offline.spec.ts:36` | **Interacción desactualizada.** Abre la empresa haciendo clic en su nombre; la lista ahora tiene un botón explícito **"Abrir empresa"**, así que el detalle no se abre y "Cobro del mes" nunca se muestra. | Instantánea de la página: cada fila expone `button "Abrir empresa"` y `button "+ Contrato"`. "Cobro del mes" sí existe (`ModuloEmpresas.tsx:304`), pero dentro del detalle. |
| 7 | `consumo-masivo-offline.spec.ts:27` | **Falta la semilla.** Espera el trabajador `Pedro Almonte` de `db/seed-demo-empresa.sh`. | `select count(*) from trabajador where nombre ilike '%almonte%'` = 0 (hay 37 trabajadores, ninguno del seed demo). |
| 8 | `conteo-semanal-offline.spec.ts:27` | **Selector frágil.** `locator("#tour-nav-conteo-mobile, #tour-nav-conteo").first()` toma el del menú de escritorio (`Piezas.tsx:255`), que está oculto en celular, en vez del móvil (`Piezas.tsx:815`). | "locator resolved to `<button id="tour-nav-conteo">`… element is not visible", 166 reintentos hasta el timeout. |
| 9 | `dashboard-ejecutivo.spec.ts:28` | **Copy desactualizado.** Busca el botón "Modo Administración"; el interruptor dice **"Modo Gestión"** desde `cae125c`. | `grep -r "Modo Administración" app/src` no devuelve nada; `Header.tsx` tiene "Modo Gestión". |
| 10 | `dashboard-ejecutivo.spec.ts:94` | **Rol único 0047.** Exige que la "Encargada" no vea el botón "Compras". Ese rol ya no existe y la segunda cuenta es administradora, con el mismo acceso por diseño. | `Expected: 0 / Received: 1` sobre `getByRole('button', { name: 'Compras' })`. Es el mismo caso que los dos specs ya actualizados en §2.b. |
| 11 | `offline-write-syncs.spec.ts:46` | **Falta la semilla.** Espera la reserva de `Carla Fuentes` (`db/seed-demo.sh`). | `select … from reserva where huesped_nombre in ('Carla Fuentes','Rosa Soto')` no devuelve filas. |
| 12 | `offline-write-syncs.spec.ts:190` | **Falta la semilla.** Espera la reserva de `Rosa Soto` (`db/seed-demo.sh`). | Misma consulta que la anterior: ninguna de las dos existe. |
| 13 | `registro-compra-costos.spec.ts:16` | **Copy desactualizado.** Busca el campo `Ej. Pollo entero, Papas, Gas 45kg...`; hoy dice `Ej. Pollo, Papas, Gas 45kg...` y el formulario tiene tres pasos. | Cambió en `d0b9658` (07/12). Es exactamente la misma causa que el Caso A arreglado en `5b71da9`. |
| 14 | `vigencia-costos-offline.spec.ts:32` | **Rol único 0047, con un hallazgo de interfaz.** Exige que el segundo celular, en modo Día a día, no vea el recordatorio de compras. | `Expected: 0 / Received: 1`. Ver el hallazgo justo abajo. |

### Hallazgo de interfaz que deja a la vista la prueba 14 (no se arregló)

En `app/src/screens/Piezas.tsx:71` el gesto que decide si se muestran los avisos de costos es **el rol, no el modo**:

```ts
const esGestion = usuario?.rol === "administradora";
```

Con dos roles, la Encargada quedaba fuera y el recordatorio de compras (`Piezas.tsx:452`) y el modal de compra del inicio (`Piezas.tsx:882`) nunca le aparecían. Con el rol único de la migración 0047, `esGestion` es **verdadero para las dos cuentas**, así que esos dos elementos aparecen también en modo Día a día, aunque el comentario del código diga *"solo para Gestión (nunca para Día a día)"*. El panel de costos propiamente tal sigue bien protegido, porque su condición sí mira el modo (`Piezas.tsx:329`: `modo === "admin" && usuario.rol === "administradora"`).

No cambia nada de seguridad: CLAUDE.md ya deja dicho que el ocultamiento de Día a día es de interfaz y no de seguridad, y que el interruptor a Gestión no pide PIN. Lo que queda abierto es una decisión de diseño, no un defecto de sincronización: **si el modo Día a día debe seguir escondiendo los recordatorios de compras ahora que ambas cuentas son administradoras**, hay que cambiar la condición de `rol` a `modo` en esas dos líneas. Queda sin tocar, a la espera de esa decisión.

### Qué no se ve afectado por las 14 rojas

Los 32 casos que cubren el trabajo de esta sesión están **todos en verde** dentro de esa misma corrida: `aviso-un-solo-celular` (6), `rechazo-visible-solo-local` (1), `conflictos-offline-dos-celulares` (3), `seguridad-datos-financieros` + `sprint5-cuentas-seguridad` (16) y `persistencia-almacenamiento` (6). Las 14 rojas viven en archivos que esta sesión no tocó.

### Observación de higiene de datos de prueba

La lista de empresas de la base viva arrastra 12 empresas de corridas anteriores (`Empresa Test Idempotencia …`, `Empresa Cupo Test …`, `Empresa Offline Cierre …`) más la demo `Constructora Atacama Norte SpA`. Los specs que las crean no las limpian al terminar. No rompe nada, pero ensucia la pantalla de Empresas y hace más lentas las pruebas que recorren esa lista. Se deja anotado, sin borrar nada: el líder pidió no eliminar fixtures anteriores.
