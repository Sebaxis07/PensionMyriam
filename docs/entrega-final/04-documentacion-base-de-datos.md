# 04 — Documentación de Base de Datos

**Sistema de Gestión — Pensión Señora Myriam (Paposo)**  
**Versión:** `v1.0.0`  
**Motor:** PostgreSQL `15.8.1.049` (`supabase/postgres:15.8.1.049`)  
**Alcance verificado:** **51 archivos de migración SQL** (`db/migrations/0001_init.sql` a `0050_quitar_referencia_venta_particular.sql`, con prefijo `0029` compartido), **37 tablas de negocio** en `public` (todas con RLS habilitada, incluye `venta_particular`), **6 vistas vigentes**, **13 tablas append-only**, **3 tareas `pg_cron`** y **49 suites pgTAP** (469 aserciones).

---

## Índice

1. [Visión general, esquemas, extensiones y roles](#1-visión-general-esquemas-extensiones-y-roles)
2. [Modelo Entidad-Relación (por dominios)](#2-modelo-entidad-relación-por-dominios)
3. [Catálogo completo de tablas (37 tablas)](#3-catálogo-completo-de-tablas-37-tablas)
4. [Restricciones de integridad, máquina de estados y vistas](#4-restricciones-de-integridad-máquina-de-estados-y-vistas)
5. [Ledger inmutable y tablas append-only](#5-ledger-inmutable-y-tablas-append-only)
6. [Matriz de Row Level Security (RLS) y privilegios mínimos](#6-matriz-de-row-level-security-rls-y-privilegios-mínimos)
7. [Tareas programadas (`pg_cron`) y zona horaria](#7-tareas-programadas-pg_cron-y-zona-horaria)
8. [Índice de las 51 migraciones](#8-índice-de-las-51-migraciones)

---

## 1. Visión general, esquemas, extensiones y roles

- **Zona horaria operativa:** todos los cortes de día (ledger, conciliación, check-out, purga) se calculan en **`America/Santiago`** mediante `app.fecha_santiago()`, independientemente de la zona horaria UTC del servidor.
- **Extensiones activas:** `pg_cron` (tareas programadas), `btree_gist` (restricciones `EXCLUDE USING gist` para rangos de fechas sin solape), `pgcrypto` (hashing de contraseñas y UUIDs) y `pgtap` (entorno de pruebas).
- **Esquemas:**
  - `public`: 37 tablas de negocio (incluye `venta_particular`, creada en `0048` y sin `referencia_cliente` desde `0050`), 2 vistas (`v_consumo_vigente`, `contrato_empresa_rest`), funciones RPC expuestas solo a `authenticated` (`0046`) y tabla de control `schema_migrations`.
  - `app`: 4 vistas analíticas y de apoyo (`v_consumo_real_insumo`, `v_consumo_teorico_diario`, `v_varianza_insumo_receta` y `v_venta_particular_vigente`) y funciones internas de triggers, helpers de seguridad (`app.uid()`, `app.rol()`, `app.es_administradora()`) y purga.
  - `auth`: gestionado por GoTrue (`auth.users`, `auth.sessions`, `auth.refresh_tokens`).
- **Roles internos de PostgreSQL:**
  - `supabase_admin` / `postgres`: administración y ejecución de migraciones.
  - `authenticator`: rol de conexión de PostgREST (cambia a `anon` o `authenticated` según JWT).
  - `authenticated`: único rol con permisos granulares sobre `public` (privilegios mínimos aplicados en `0021_privilegios_minimos.sql`).
  - `anon`: sin acceso a datos de negocio ni permiso `EXECUTE` sobre funciones propias en `public` (`0046`).
  - `supabase_auth_admin`: rol exclusivo de GoTrue.
  - `powersync_replication`: rol de replicación lógica con `REPLICATION` y `BYPASSRLS`, cuyas reglas de sincronización viven en los 6 buckets de [`infra/powersync/config.yaml`](../../infra/powersync/config.yaml).

---

## 2. Modelo Entidad-Relación (por dominios)

### 2.1 Dominio Operación Hotelera, Aseo y Tarifas

```mermaid
erDiagram
    USUARIO ||--o{ RESERVA : crea
    USUARIO ||--o{ CHECKIN : realiza
    USUARIO ||--o{ CHECKOUT : realiza
    USUARIO ||--o{ ASEO : ejecuta
    HABITACION ||--|{ CAMA : tiene
    HABITACION ||--o{ ASEO : registra
    HABITACION ||--o{ HABITACION_AUDITORIA : audita
    HABITACION ||--o{ AVISO_CONFLICTO : genera_aviso
    USUARIO ||--o{ AVISO_CONFLICTO : recibe
    CAMA ||--o{ RESERVA : asigna
    RESERVA ||--o| CHECKIN : concreta
    CHECKIN ||--o| CHECKOUT : cierra
    EMPRESA ||--o{ RESERVA : solicita
    CONTRATO_EMPRESA ||--o{ RESERVA : respalda
```

### 2.2 Dominio Empresas B2B, Ledger de Consumos y Conciliación

```mermaid
erDiagram
    EMPRESA ||--o{ CONTRATO_EMPRESA : suscribe
    CONTRATO_EMPRESA ||--o{ CONTRATO_EMPRESA_AJUSTE : ajusta_cupos
    CONTRATO_EMPRESA ||--o{ TRABAJADOR : incorpora
    CONTRATO_EMPRESA ||--o{ CONCILIACION_DIARIA : evalua
    CONTRATO_EMPRESA ||--o{ CIERRE_FACTURACION : factura
    CONCILIACION_DIARIA ||--o{ JUSTIFICACION_DESCUADRE : justifica
    TRABAJADOR ||--o{ CONSUMO : registra
    PRODUCTO_EXTRA ||--o{ CONSUMO : agrega_extra
    CONSUMO ||--o| CONSUMO : corrige_via_consumo_corregido_id
    TIPO_CONSUMO_CONFIG ||--o{ CONSUMO : parametriza
```

### 2.3 Dominio Costos, Insumos, Stock y Recetas

```mermaid
erDiagram
    INSUMO ||--o{ COMPRA_INSUMO : recalcula_pmp
    INSUMO ||--o{ INSUMO_UNIDAD_CONVERSION : convierte_unidad
    INSUMO ||--o{ MOVIMIENTO_STOCK : registra_conteo
    INSUMO ||--o| CONTEO_INSUMO_CONFIG : configura_conteo
    INSUMO ||--o{ RECETA_ITEM : ingresa_en
    PLATO ||--o{ RECETA_VERSION : versiona
    RECETA_VERSION ||--|{ RECETA_ITEM : detalla
    PLATO ||--o{ MENU_DIA : programa
    CONFIG_COSTOS ||--o{ AUDITORIA_CONFIG_COSTOS : audita
    USUARIO ||--o{ DECLARACION_SIN_COMPRAS : declara
```

---

## 3. Catálogo completo de tablas (37 tablas)

### 3.1 Operación hotelera y habitaciones (7 tablas)

| Tabla | Descripción | Columnas y restricciones clave |
|---|---|---|
| `public.habitacion` | Inventario dinámico de piezas (12 por defecto, sin límite fijo). | `id` (PK), `numero`, `estado` (`disponible`/`ocupada`/`en_aseo`/`en_mantencion`), `capacidad`, `motivo_mantencion`, `activa`. Triggers de máquina de estados y auditoría. |
| `public.cama` | Camas individuales pertenecientes a cada habitación. | `id` (PK), `habitacion_id` (FK), `numero`. |
| `public.habitacion_auditoria` | Bitácora inmutable de alta, edición y desactivación de habitaciones (`0028`). | `id`, `habitacion_id`, `accion`, `realizado_por`, `detalle`. Append-only. |
| `public.reserva` | Reservas de turistas y empresas sin abono. | `id`, `cama_id` (FK), `empresa_id` (FK nullable), `contrato_empresa_id` (FK nullable), `estado` (`confirmada`/`cancelada`/`finalizada`), `fecha_inicio`, `fecha_fin`, `uuid_idempotente`. `EXCLUDE USING gist` evita solape en `cama_id` para reservas activas. |
| `public.checkin` | Ingreso efectivo del huésped a la cama. | `id`, `reserva_id` (FK), `realizado_por` (FK `usuario`), `fecha_hora`, `uuid_idempotente`. Dispara cambio de `habitacion` a `ocupada`. |
| `public.checkout` | Salida del huésped (1:1 con `checkin`). | `checkin_id` (PK/FK), `realizado_por`, `fecha_hora`, `uuid_idempotente`. Dispara transición automática a `en_aseo`. |
| `public.aseo` | Registro diario y de salida de limpieza por habitación (`0027` detallado). | `id`, `habitacion_id`, `responsable`, `fecha_hora`, `detalle`, `uuid_idempotente` (UNIQUE). Append-only; al completarse libera `en_aseo` → `disponible`. |

### 3.2 Empresas contratistas, Ledger y conciliación (10 tablas)

| Tabla | Descripción | Columnas y restricciones clave |
|---|---|---|
| `public.empresa` | Empresas contratistas mineras. | `id`, `razon_social`, `rut`, `contacto`. Nunca almacena `headcount` ni tarifa viva. |
| `public.contrato_empresa` | Contratos versionados por vigencia (`0005`, `0026`). | `id`, `empresa_id`, `vigencia_desde`, `vigencia_hasta`, `headcount`, `tarifa_convenida`, `incluye_desayuno/almuerzo/cena`, `condicion_tributaria`. `EXCLUDE USING gist` impide solape de vigencias por empresa. |
| `public.contrato_empresa_ajuste` | Auditoría de ajustes de cupos/headcount (`0026`). | `id`, `contrato_empresa_id`, `headcount_anterior`, `headcount_nuevo`, `motivo`, `creado_por`. |
| `public.trabajador` | Nómina de trabajadores asignados a contrato y cama (`0023` cupos). | `id`, `contrato_empresa_id`, `cama_id`, `nombre`, `rut` (nullable), `anonimizado_en`. Anonimizados tras cierre + plazo de gracia. |
| `public.consumo` | **Ledger contable inmutable (append-only).** | `id`, `trabajador_id`, `tipo_consumo` (`cama_noche`/`desayuno`/`almuerzo`/`cena`/`colacion`), `producto_extra_id` (solo si `colacion`), `fecha_hora`, `registrado_por` (nullable solo para `cama_noche`), `consumo_corregido_id` (FK recursiva), `justificacion`, `uuid_idempotente` (UNIQUE). |
| `public.producto_extra` | Catálogo de colaciones y platos especiales (`0010`, `0020`). | `id`, `nombre`, `precio_unitario`, `activo`. |
| `public.tipo_consumo_config` | Reglas de facturación por tipo de consumo (`0008`). | `tipo_consumo` (PK), `factura_por_contrato_completo` (boolean). |
| `public.conciliacion_diaria` | Resultado diario idempotente esperado (`headcount`) vs. servido por tipo (`0006`, `0009`). | `id`, `contrato_empresa_id`, `fecha`, `tipo_consumo`, `esperado`, `servido`, `estado` (`conciliado`/`con_diferencia`/`facturable`). |
| `public.justificacion_descuadre` | Justificación tipificada de diferencias diarias (`0006`, `0011`). | `id`, `conciliacion_id`, `motivo` (`Turno Extra`, `Almuerzo en Mina`, `Corte de Ruta`, `Ausencia Justificada`, `Otro`), `supervisor` (anonimizable). Trigger actualiza estado a `facturable`. |
| `public.cierre_facturacion` | Cierre mensual inmutable por contrato (`0018`). | `id`, `contrato_empresa_id`, `periodo`, `total_facturado`, `cerrado_por`, `cerrado_en`. Inicia el reloj de anonimización Ley 21.719. Append-only. |

### 3.3 Costos, stock, recetas, menú del día y vigencia (12 tablas)

| Tabla | Descripción | Columnas y restricciones clave |
|---|---|---|
| `public.insumo` | Catálogo de insumos con costo promedio móvil ponderado (PMP). | `id`, `nombre`, `unidad_base`, `costo_promedio` (derivado por trigger desde `compra_insumo`). |
| `public.compra_insumo` | Histórico de compras de mercadería (`0001`, `0024`, `0043`). | `id`, `insumo_id`, `categoria`, `monto`, `cantidad`, `rendimiento`, `medio_pago`, `fecha_compra`. Dispara `app.recalcular_costo_promedio()` y rechaza fechas futuras en `America/Santiago`. |
| `public.insumo_unidad_conversion` | Factores de conversión hacia unidad base (`0031`). | `id`, `insumo_id`, `unidad_origen`, `factor_a_base`. |
| `public.conteo_insumo_config` | Lista de insumos habilitados para conteo físico periódico (`0030`). | `insumo_id` (PK/FK), `nombre_visible`, `unidad_conteo`, `activo`. |
| `public.movimiento_stock` | Registros append-only de conteo, ajuste y merma (`0030`). | `id`, `insumo_id`, `tipo`, `cantidad`, `motivo`, `registrado_por`, `fecha_hora`, `uuid_idempotente`. |
| `public.config_costos` | Parámetros de umbrales de margen y alertas (fila única, `0031`). | `id`, umbrales verde/amarillo/rojo y supuesto provisional sin compras (\$14.000/día). |
| `public.auditoria_config_costos` | Bitácora inmutable de cambios en `config_costos` (`0031`). | `id`, `cambios`, `realizado_por`, `fecha_hora`. Append-only. |
| `public.plato` | Catálogo de platos del comedor (`0032`). | `id`, `nombre`, `tipo_comida`, `es_estandar`, `activo`. Índice único parcial para plato estándar por tipo. |
| `public.receta_version` | Versiones inmutables de recetas por plato (`0032`). | `id`, `plato_id`, `version`, `vigente_desde`. Append-only. |
| `public.receta_item` | Ingredientes y gramos/unidades por porción (`0032`). | `id`, `receta_version_id`, `insumo_id`, `cantidad_porcion`, `merma_pct`. Append-only. |
| `public.menu_dia` | Selección diaria de platos servidos (`0032`). | `id`, `fecha`, `tipo_comida`, `plato_id`. Append-only. |
| `public.declaracion_sin_compras` | Confirmación explícita e inmutable de período sin compras para vigencia de costos (`0043`). | `id`, `fecha_desde`, `fecha_hasta`, `registrado_por`, `uuid_idempotente` (UNIQUE). Append-only; valida `fecha_hasta <= hoy` en `America/Santiago`. |

### 3.4 Seguridad, configuración, conflictos, privacidad y operación (7 tablas)

| Tabla | Descripción | Columnas y restricciones clave |
|---|---|---|
| `public.usuario` | Directorio de usuarias y estado de cuenta (`0001`, `0017`, `0037`, `0047`). | `id` (PK), `auth_uid` (UNIQUE FK `auth.users`), `nombre`, `email`, `rol` (`CHECK usuario_rol_unico: rol = 'administradora'`), `activa` (boolean, default `true`), `desactivada_en`, `desactivada_por`. |
| `public.aviso_conflicto` | Avisos de conflictos offline sincronizados hacia el celular afectado (`0038`, `0044`). | `id`, `destinatario_id` (FK `usuario`), `tipo`, `severidad` (`amarillo`/`rojo`), `habitacion_id`, `habitacion_numero`, `fecha_hora`, `resuelto`, `resuelto_en`. |
| `public.config_negocio` | Parámetros del negocio replicados a ambos celulares (fila única, `0018`). | Nombre pensión, teléfono, tarifa base (\$15.000 por defecto), datos de transferencia, días de gracia Ley 21.719 (`7`). |
| `public.tarifa_general` | Histórico versionado de tarifas particulares (`0025`). | `id`, `tipo`, `vigencia_desde`, `vigencia_hasta`, `monto`. `EXCLUDE USING gist` sin solape. |
| `public.bitacora_acceso_datos_personales` | Registro inmutable de purgas Ley 21.719 y supresiones ARCO (`0013`, `0019`, `0039`). | `id`, `tipo_evento`, `detalle`, `ejecutado_por`, `fecha_hora`. Append-only. |
| `public.contrasena_filtrada` | Lista local de 255 contraseñas comunes prohibidas (`0035`). | Consultada por `app.contrasena_es_filtrada()`. |
| `public.respaldo_ejecucion` | Bitácora inmutable de ejecuciones del contenedor `respaldo` (`0036`). | `id`, `iniciado_en`, `estado`, `archivo`, `tamano_bytes`, `cifrado`, `copia_externa`, `mensaje_error`. Append-only. |

*(Suma de tablas de negocio en `public`: 7 + 10 + 12 + 7 = **36 tablas**. Adicionalmente, el contenedor `migrate` mantiene `public.schema_migrations(version text primary key, applied_at timestamptz)` para garantizar idempotencia).*

---

## 4. Restricciones de integridad, máquina de estados y vistas

### 4.1 Restricciones `EXCLUDE USING gist` (4)
1. **`reserva(cama_id)` (`0001`, `0003`):** impide dos reservas confirmadas solapadas en fechas sobre la misma cama.
2. **`reserva(trabajador_id)` (`0038`):** impide que un mismo trabajador tenga dos reservas confirmadas solapadas en fechas.
3. **`contrato_empresa(empresa_id)` (`0005`):** impide dos contratos solapados en vigencia para la misma empresa.
4. **`tarifa_general(tipo)` (`0025`):** impide vigencias solapadas para el mismo tipo de tarifa particular.

### 4.2 Máquina de estados de `habitacion`
Reforzada por `app.impedir_salto_estado_habitacion()`, `app.checkin_ocupa_habitacion()`, `app.checkout_dispara_aseo()`, `app.aseo_completado_libera_habitacion()` y `0038_conflictos_sync.sql`:
- `disponible` → `ocupada` (vía `checkin`) o `en_mantencion` (con motivo obligatorio).
- `ocupada` → `en_aseo` (automático vía `checkout`). **Prohibido pasar directo a `disponible` o a `en_mantencion` con huésped activo.**
- `en_aseo` → `disponible` (automático vía `aseo` con `tipo = 'post_checkout'`) o `en_mantencion`. **Prohibido saltar de `en_aseo` directo a `ocupada`.**
- `en_mantencion` → `disponible` (liberación manual, limpiando motivo).

### 4.3 Vistas (5 vistas)
| Vista | Esquema | Propósito |
|---|---|---|
| `v_consumo_vigente` | `public` | Excluye filas de `consumo` anuladas por una corrección posterior; base de reportes y conciliación. |
| `contrato_empresa_rest` | `public` | Proyección segura de `contrato_empresa` para acceso REST, cerrada a cuentas desactivadas (`WHERE app.rol() is not null`, `0047`). |
| `v_consumo_real_insumo` | `app` | Consumo real medido desde `movimiento_stock` y `compra_insumo` (`security_invoker`, `0033`). |
| `v_consumo_teorico_diario` | `app` | Consumo teórico calculado desde `menu_dia`, `receta_item` y consumos servidos (`0033`). |
| `v_varianza_insumo_receta` | `app` | Comparación de consumo real vs. teórico para detección de mermas (`0033`). |

---

## 5. Ledger inmutable y tablas append-only

Doce tablas cuentan con triggers `BEFORE UPDATE OR DELETE` que impiden alteración o borrado histórico:

1. `public.consumo` (`app.bloquear_edicion_consumo`) — **Ledger contable principal (RNF-03)**.
2. `public.aseo` (`app.bloquear_edicion_aseo`).
3. `public.cierre_facturacion` (`app.bloquear_edicion_cierre`).
4. `public.bitacora_acceso_datos_personales` (`app.bloquear_edicion_bitacora`).
5. `public.habitacion_auditoria` (`app.bloquear_edicion_habitacion_auditoria`).
6. `public.movimiento_stock` (`app.bloquear_edicion_movimiento_stock`).
7. `public.auditoria_config_costos` (`app.bloquear_edicion_auditoria_costos`).
8. `public.receta_version` (`app.bloquear_edicion_receta`).
9. `public.receta_item` (`app.bloquear_edicion_receta`).
10. `public.menu_dia` (`app.bloquear_edicion_menu_dia`).
11. `public.respaldo_ejecucion` (`app.bloquear_edicion_respaldo`).
12. `public.declaracion_sin_compras` (`app.declaracion_sin_compras_inmutable`, `0043`).

---

## 6. Matriz de Row Level Security (RLS) y privilegios mínimos

La compuerta central es `app.rol()` (`0037` + `0047`): devuelve `'administradora'` **solo si la cuenta existe en `usuario` con `activa = true`**; en caso contrario retorna `NULL` y todas las políticas RLS deniegan acceso de inmediato. No existe un segundo rol operativo.

| Grupo de tablas | `administradora` (activa) | Cuenta desactivada (`activa = false`) / `anon` | Sincronización PowerSync (6 buckets) |
|---|---|---|---|
| `habitacion`, `cama`, `reserva`, `checkin`, `checkout`, `aseo`, `aviso_conflicto` | Lectura y operación completa | Sin acceso (0 filas en `SELECT`/`UPDATE`, `42501` en `INSERT`) | Bucket `operacion` (`activa = 1`) |
| `consumo`, `producto_extra`, `tipo_consumo_config` | Lectura e `INSERT` (nunca `UPDATE`/`DELETE` en `consumo`) | Sin acceso | Bucket `operacion` (`activa = 1`) |
| `empresa`, `trabajador`, `conciliacion_diaria`, `justificacion_descuadre`, `contrato_empresa_ajuste` | Lectura y escritura operativa | Sin acceso | Bucket `operacion` (`activa = 1`) |
| `contrato_empresa` | Completo (incluye `tarifa_convenida` y condiciones tributarias) | Sin acceso (también cerrado en `contrato_empresa_rest`) | Bucket `contrato_empresa_administradora` |
| `cierre_facturacion` | Lectura e `INSERT` (append-only) | Sin acceso | Bucket `cierre_facturacion_administradora` |
| `insumo`, `compra_insumo`, `insumo_unidad_conversion`, `config_costos`, `auditoria_config_costos`, `receta_version`, `receta_item`, `declaracion_sin_compras` | Lectura y escritura según inmutabilidad | Sin acceso | Bucket `costos_insumos` |
| `movimiento_stock`, `conteo_insumo_config`, `plato`, `menu_dia` | Lectura y escritura según inmutabilidad | Sin acceso | Bucket `operacion` (`activa = 1`) |
| `usuario` | Directorio completo + RPC `crear`/`desactivar`/`reactivar` | Sin acceso | Bucket `usuario_directorio_administradora` |
| `config_negocio`, `tarifa_general` | Lectura y edición | Sin acceso | Bucket `operacion` / `tarifas` |
| `bitacora_acceso_datos_personales`, `respaldo_ejecucion`, `contrasena_filtrada`, `habitacion_auditoria` | Lectura auditoría (escritura vía RPC/sistema) | Sin acceso | No replicadas a móviles |

---

## 7. Tareas programadas (`pg_cron`) y zona horaria

| Nombre de tarea | Expresión cron (UTC) | Hora aprox. Santiago | Función ejecutada | Migración |
|---|---|---|---|---|
| `purga-datos-ley21719` | `0 3 * * *` | 23:00–00:00 CLT/CLST | `app.purgar_datos_personales_facturados()` | `0013`, `0018` |
| `generar_cama_noche_nocturno` | `0 4 * * *` | 00:00–01:00 CLT/CLST | `public.generar_cama_noche()` | `0009` |
| `conciliar_dia_anterior_nocturno` | `30 4 * * *` | 00:30–01:30 CLT/CLST | `public.conciliar_dia()` | `0034` |

---

## 8. Índice de las 47 migraciones

Todas se ubican en [`db/migrations/`](../../db/migrations/) y son idempotentes (verificadas con doble ejecución desde cero en `db/dev-run.sh`):

- `0001_init.sql` – `0004_sync_usuario.sql`: Esquema base hotelero, roles, RLS inicial, publicación PowerSync y sincronización Sprint 1.
- `0005_empresas_consumo.sql` – `0012_conciliar_periodo.sql`: Empresas, contratos versionados, Ledger `consumo`, productos extra, conciliación por tipo, justificaciones y `generar_cama_noche`.
- `0013_purga_ley21719.sql` – `0021_privilegios_minimos.sql`: Purga Ley 21.719, creación de usuarios, seguridad de tarifas, cierre de facturación, configuración de negocio, supresión ARCO y privilegios mínimos.
- `0022_cancelacion_reserva.sql` – `0029_indice_consumo_corregido.sql`: Cancelación de reservas, cupos empresa sin nómina previa, detalle de compras, tarifa general versionada, condiciones económicas de contrato, aseo detallado, CRUD dinámico de habitaciones e índice de correcciones.
- `0030_movimiento_stock.sql` – `0033_vistas_stock_teorico.sql`: Módulo de costos v2 (conteo semanal, unidades base, umbrales, platos, recetas versionadas, menú del día y vistas de stock teórico/varianza).
- `0034_conciliacion_nocturna.sql`: Tarea `pg_cron` nocturna de conciliación diaria.
- `0035_contrasenas_filtradas.sql`: Bloqueo de 255 contraseñas comunes en `crear_cuenta_usuario`.
- `0036_respaldo_ejecucion.sql`: Bitácora inmutable de ejecuciones de respaldo.
- `0037_desactivar_cuenta.sql`: Desactivación/reactivación inmediata de cuentas (`usuario.activa`, `app.rol()`, bloqueo en GoTrue y purga de sesiones).
- `0038_conflictos_sync.sql` – `0043_declaracion_sin_compras.sql`: Conflictos offline y avisos (`aviso_conflicto`), purga de turistas Ley 21.719, desasignación de trabajadores, refuerzo RLS (`justificacion_descuadre`, `conciliar_dia`, `reserva` empresa y `cama`) y `declaracion_sin_compras` append-only.
- `0044_ocupacion_y_prioridad_conflictos.sql` – `0045_arreglos_regla_8.sql`: Reglas de ocupación (pieza completa para turista, prioridad comercial empresa vs turista, inviolabilidad de check-in activo) y sus correcciones de seguridad.
- `0046_anon_sin_ejecutar_funciones.sql`: Revocación de `EXECUTE` a `anon` sobre todas las funciones propias en `public` y cierre de `conciliar_periodo`.
- `0047_rol_unico_administradora.sql`: Retiro del rol `encargada` (`CHECK usuario_rol_unico`), actualización de `crear_cuenta_usuario` y cierre de `contrato_empresa_rest` para cuentas desactivadas.
