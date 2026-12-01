# Diccionario de Datos — Módulo Costos, Stock, Recetas y Márgenes (v2)

Actualizado hasta la migración `0033_vistas_stock_teorico.sql`. Todas las tablas tienen RLS habilitado. Las fechas de negocio y cortes de día se calculan en zona horaria `America/Santiago`.

---

## 1. Tablas modificadas

### `public.config_negocio` (migración `0031`)
| Columna nueva | Tipo | Default | Descripción |
|---|---|---|---|
| `recetas_habilitado` | `boolean` | `false` | Activa platos, recetas, menú del día, stock teórico y jerarquía por receta. |
| `compras_encargada_habilitado` | `boolean` | `false` | Reservado para futura fase opcional; permanece apagado (Decisión E vigente). |

### `public.insumo` (migración `0031`)
| Columna nueva / ajustada | Tipo | Descripción |
|---|---|---|
| `unidad_base` | `text` (`g` \| `ml` \| `unidad`) | Unidad canónica en que se almacenan `cantidad_total` y `costo_promedio`. |
| `cantidad_total` | `numeric(14,4)` | Precisión ampliada para soportar gramos/mililitros sin pérdida de valor. |
| `costo_promedio` | `numeric(14,6)` | PMP por unidad base (`$/g`, `$/ml`, `$/unidad`). Calculado por trigger sobre `compra_insumo`. |

### `public.compra_insumo` (migración `0031`)
| Columna nueva | Tipo | Descripción |
|---|---|---|
| `unidad_compra` | `text` | Unidad en que se compró (ej. `kg`, `L`, `saco`, `caja`, `unidad`). |
| `cantidad_compra` | `numeric(14,4)` | Cantidad en la unidad de compra original. |
| `factor_conversion` | `numeric(14,4)` | Factor aplicado para convertir `cantidad_compra` a `cantidad` en `unidad_base`. |

### `public.movimiento_stock` (migración `0033`)
| Columna nueva | Tipo | Default | Descripción |
|---|---|---|---|
| `momento` | `text` (`inicio_de_dia` \| `cierre_de_dia`) | `'cierre_de_dia'` | Indica si el conteo físico se realizó antes de empezar el servicio o al terminar el día. |

---

## 2. Tablas nuevas

### `public.config_costos` (migración `0031`, singleton, solo Administradora)
| Columna | Tipo | Default | Descripción |
|---|---|---|---|
| `id` | `text` PK | `'singleton'` | Fila única protegida por trigger contra INSERT extra o DELETE. |
| `margen_objetivo_pct` | `numeric(5,2)` | `30.00` | Margen objetivo usado para semáforo verde y tarifa mínima sugerida. |
| `margen_rojo_pct` | `numeric(5,2)` | `15.00` | Umbral bajo el cual el semáforo pasa a rojo. |
| `supuesto_costo_diario` | `numeric(12,2)` | `6000.00` | Costo diario de respaldo cuando no hay receta ni rendimiento declarado. |
| `varianza_amarilla_pct` | `numeric(5,2)` | `10.00` | Umbral amarillo de varianza entre consumo real y teórico. |
| `varianza_roja_pct` | `numeric(5,2)` | `20.00` | Umbral rojo de varianza (2 períodos rojos disparan *"Revisar la receta"*). |
| `dias_cobertura_alerta` | `integer` | `3` | Días de cobertura bajo los cuales se levanta alerta de reposición. |
| `updated_by` / `updated_at` | `uuid` / `timestamptz` | — | Última usuaria que modificó los umbrales y marca temporal. |

### `public.auditoria_config_costos` (migración `0031`, append-only, solo Administradora)
Registra automáticamente por trigger cada cambio en `config_costos` (`campo`, `valor_anterior`, `valor_nuevo`, `cambiado_por`, `created_at`). Bloquea `UPDATE` y `DELETE`.

### `public.insumo_unidad_conversion` (migración `0031`, solo Administradora)
Guarda equivalencias reutilizables por insumo (ej. `saco` de Arroz = `25000 g`), evitando que la Administradora deba reingresar el peso de un saco o caja en cada compra.

### `public.plato` (migración `0032`, lectura: Admin y Encargada; escritura: solo Admin)
| Columna | Tipo | Descripción |
|---|---|---|
| `id` | `uuid` PK | Identificador del plato. |
| `nombre` | `text` | Nombre visible (ej. *"Arroz con pollo"*). |
| `tipo_comida` | `text` (`desayuno` \| `almuerzo` \| `cena` \| `colacion`) | Comida en la que se sirve. |
| `es_estandar` | `boolean` | Si es `true`, actúa como respaldo cuando no se eligió menú del día. Índice único parcial por `tipo_comida`. |
| `activo` | `boolean` | Permite archivar platos sin romper historial. |
| `creado_por` / `uuid_idempotente` | `uuid` | Trazabilidad e idempotencia offline. |

### `public.receta_version` (migración `0032`, append-only, solo Administradora)
| Columna | Tipo | Descripción |
|---|---|---|
| `id` | `uuid` PK | Identificador de la versión de receta. |
| `plato_id` | `uuid` FK → `plato` | Plato al que pertenece la receta. |
| `vigente_desde` | `date` | Fecha desde la cual aplica (`CHECK vigente_desde <= fecha_hoy_santiago`). |
| `creado_por` / `uuid_idempotente` | `uuid` | Trazabilidad e idempotencia. Bloquea `UPDATE` y `DELETE`. |

### `public.receta_item` (migración `0032`, append-only, solo Administradora)
| Columna | Tipo | Descripción |
|---|---|---|
| `version_id` | `uuid` FK → `receta_version` | Versión de receta padre. |
| `insumo_id` | `uuid` FK → `insumo` | Insumo utilizado. |
| `cantidad_neta` | `numeric(12,3)` | Cantidad neta por ración en `insumo.unidad_base`. |
| `merma_pct` | `numeric(5,2)` | Porcentaje de merma (`>= 0` y `< 100`). Cantidad bruta = `cantidad_neta / (1 - merma_pct / 100)`. |

### `public.menu_dia` (migración `0032`, append-only, Admin y Encargada)
| Columna | Tipo | Descripción |
|---|---|---|
| `fecha` | `date` | Fecha local `America/Santiago` calculada en el celular al tocar. |
| `tipo_comida` | `text` | Comida elegida (`desayuno` \| `almuerzo` \| `cena` \| `colacion`). |
| `plato_id` | `uuid` FK → `plato` | Plato servido ese día. |
| `registrado_por` | `uuid` FK → `usuario` | Usuaria que lo eligió. |
| `created_at` | `timestamptz` | Hora exacta del toque en el celular; decide el ganador en convergencia offline (desempate por `uuid_idempotente`). |

---

## 3. Vistas analíticas (migración `0033`, `security_invoker = true`, solo Administradora)
- **`app.v_consumo_teorico_diario`**: agrupa consumos válidos por fecha `America/Santiago`, tipo de comida e insumo, resolviendo el plato efectivo (`menu_dia` → `plato.es_estandar`) y la versión de receta vigente a esa fecha. Excluye `cama_noche` y filas corregidas.
- **`app.v_varianza_insumo_receta`**: compara consumo real entre los 2 conteos más recientes (restando mermas registradas y respetando `created_at` para compras/mermas del mismo día) contra `v_consumo_teorico_diario`, entregando varianza en cantidad base, pesos y porcentaje.

---

## 4. Aislamiento en PowerSync (`infra/powersync/config.yaml`)
- **Bucket global (Administradora y Encargada)**: `plato` (solo nombres/tipo/activo), `menu_dia`, `config_negocio`.
- **Bucket `costos_insumos` (solo `rol = 'administradora'`)**: `config_costos`, `insumo`, `compra_insumo`, `insumo_unidad_conversion`, `receta_version`, `receta_item`, `conteo_insumo_config`, `movimiento_stock`.
