# CAMBIO-02 — Conectar costos, consumo y stock

**Fecha:** 24/11/2026 · **Épica:** EP-04 · **HU afectadas:** HU-22 a HU-26
(sin cambio de alcance: ninguna HU nueva)

Registro de cambio posterior al congelamiento del 16/11/2026. Ninguna HU
nueva.

- **Fases 0 y 1** (sección 2): no agregan tablas. Corrigen fórmulas
  existentes y derivan datos nuevos de información que ya se sincroniza.
- **Fase 2** (sección 3): agrega la migración **0030**, con dos tablas
  nuevas (`movimiento_stock`, `conteo_insumo_config`), una columna de
  interruptor en `config_negocio` y una vista de reporte. Entra apagada
  y tiene script de reversa probado.

**Sin impacto en Ley 21.719:** no se agrega ni se mueve ningún dato
personal. `movimiento_stock` guarda cantidades y un `registrado_por`
que ya es una referencia a `usuario`, igual que el resto del esquema;
no entra en la purga de `trabajador`.

---

## 1. Idea central

El stock no se guarda como un número que se edita: se calcula sumando
movimientos. Las compras suman raciones, el libro de consumos las resta
y (en Fase 2) los conteos físicos corrigen la estimación. El consumo que
ya registra la Encargada pasa a alimentar el costo y el margen, y el
costo deja de depender solo de las compras del mes.

Esto evita el problema que PowerSync advierte para inventarios: dos
celulares sin conexión sobrescribiéndose una cantidad final. Acá nunca
hay un campo "cantidad en bodega": hay filas que se suman, cada una con
su `uuid_idempotente`, que es el modelo que el proyecto ya usaba.

---

## 2. Lo que se implementó (Fase 0 + Fase 1)

### Errores corregidos

| # | Error | Qué se hizo |
|---|---|---|
| a | Velocímetro con arcos en 20/35 y lógica en 15/30 | Constantes únicas en `umbralesMargen.ts`; los arcos se derivan de ellas. Los textos de referencia del dashboard también. |
| b | Ingresos y costos con cortes distintos | `diasActivosEnVentana()` prorratea cada contrato por sus días activos reales, con ventana del mes y ventana a la fecha. Se eliminó el `Math.max(1, …)` que daba un día a un contrato que aún no empieza. |
| c | Piso discontinuo de $8.000 → $12.000 | Eliminado. Cuando no hay compras con qué calcular, se usa el supuesto declarado y se informa con `costoDiarioEsEstimado`. |
| d | $15.000 por noche escrito en el código | Se lee `config_negocio.tarifa_base_noche` vía `useConfigPension()` (HU-39). |
| e | Consulta de consumos que no se usaba | Ahora cuenta raciones y camas-noche, y alimenta el costo real y la despensa estimada. |
| f | Unidades sin validar | `detectarConflictoUnidad()` avisa cuando un insumo que ya existe se compra en otra unidad. Avisa, no bloquea. |
| g | Cantidad que solo crece confundida con stock | Documentada en el tipo como "cantidad comprada acumulada" y re-rotulada en pantalla ("Comprado en total"). |
| h | Supuestos no validados | Juntos y nombrados en `umbralesMargen.ts`, con `TEXTO_SUPUESTOS_MARGEN` para pantalla e informe. |

### Capa A — stock y costo en raciones (sin tablas nuevas)

```
costo_por_racion   = Σ monto_total (compras con rendimiento) ÷ Σ rendimiento_estimado
stock_raciones     = Σ rendimiento_estimado (compras) − raciones servidas (ledger)
costo_servido      = raciones servidas × costo_por_racion
raciones_por_dia   = raciones servidas ÷ días transcurridos
cobertura_dias     = stock_raciones ÷ raciones_por_dia
```

### Los dos márgenes

```
MARGEN PROYECTADO (mes completo)
  ingresos_mes   = Σ (días activos del contrato en el mes × headcount × tarifa)
                 + noches de turista del mes × tarifa_base_noche
  costo_persona_dia = compras a la fecha ÷ persona-días a la fecha
  costo_mes      = costo_persona_dia × persona-días del mes
  margen %       = (ingresos_mes − costo_mes) ÷ ingresos_mes

MARGEN REAL A LA FECHA
  ingresos_devengados = Σ (días activos HASTA HOY × headcount × tarifa)
                      + noches de turista hasta hoy × tarifa_base_noche
  costo_real          = costo_servido + (compras a la fecha − compras con rendimiento)
  margen real %       = (ingresos_devengados − costo_real) ÷ ingresos_devengados
```

**Desviación respecto de la propuesta original, a propósito:** la
propuesta definía el costo real solo como las raciones servidas. Eso
dejaba el gas, el aseo y los otros insumos fuera del margen y lo hacía
ver mejor de lo que es. Acá la comida se cobra según lo servido (lo que
queda en despensa no es gasto del mes, es mercadería que queda) y el
resto se cobra completo. Efecto útil: sin ningún rendimiento declarado,
el costo real termina siendo exactamente todas las compras del mes —
conservador y nunca absurdo, en vez del 100% de margen que daría
valorizar lo servido en cero.

### Varianza: lo que esta capa NO puede hacer

Sin conteo físico **no existe varianza real**. La diferencia entre lo
comprado y lo servido es, por construcción, el stock estimado
valorizado; un test lo deja escrito
(`costoServido + valorStockEstimado === montoComprasConRendimiento`).
Para separar "quedó en la despensa" de "se perdió" hace falta el conteo
de la Fase 2.

### Archivos

| Archivo | Rol |
|---|---|
| `features/costos/umbralesMargen.ts` | constantes y supuestos, única fuente |
| `features/costos/periodoMargen.ts` | cortes de tiempo y días activos (puro) |
| `features/costos/costoRaciones.ts` | Capa A + varianza de Fase 2 (puro) |
| `features/costos/calcularMargen.ts` | toda la aritmética del margen (puro) |
| `features/costos/useMargenProyectado.ts` | solo las consultas; ya no calcula |
| `features/costos/registrarCompraInsumo.ts` | + aviso de unidad |
| `docs/ui-contract/EP-04.md` | contrato de pantalla para la IA de diseño |

**Pruebas:** 66 tests en `src/features/costos` y
`src/screens/sprint4`, incluido un escenario completo de noviembre 2026
verificado contra cálculo manual (dos contratos, uno que parte el día
25, turistas, compras con y sin rendimiento). `tsc --noEmit` limpio y
los 346 tests del proyecto en verde.

### Lo que NO se tocó

- El trigger PMP de Postgres y el filtro del PATCH en `connector.ts`:
  intactos. El PMP sigue siendo referencia de precio por insumo.
- El esquema de la base: ninguna migración nueva.
- El ledger `consumo` y `compra_insumo`: solo se leen.
- La pantalla de la Encargada: no cambia nada de su flujo.

---

## 3. Fase 2 — conteo semanal y varianza real (IMPLEMENTADA, sin pantallas)

Base de datos, replicación, escritura offline y cálculos: hechos y
verificados. Las dos pantallas quedan para la IA de diseño, con el
contrato en `docs/ui-contract/EP-04.md` sección 10.

### 3.1 Modelo de datos (migración 0030)

`movimiento_stock`, de solo inserción: insumo, tipo (conteo | ajuste |
merma), cantidad, unidad, fecha de Santiago, quién registró, motivo,
`uuid_idempotente`. En un conteo la cantidad es **lo que hay**; en un
ajuste o merma es **la diferencia con signo**. Nunca un total
recalculado por el cliente: guardando filas que se suman, el orden de
llegada de dos celulares sin conexión deja de importar.

Append-only con tres barreras, igual que `consumo` y `aseo`: privilegios
de tabla sin UPDATE/DELETE, policies solo de select/insert, y trigger de
fila que levanta excepción. Las correcciones son un ajuste nuevo.

`conteo_insumo_config`: la lista corta de qué contar.

### 3.2 Cuatro desviaciones respecto de la propuesta, con su razón

**a) Tabla aparte en vez de una marca en `insumo`.** La propuesta dejaba
las dos opciones abiertas. Solo una funciona acá, por dos razones del
propio proyecto:

1. `insumo` se replica **solo a la Administradora** (bucket
   `costos_insumos`), porque lleva `costo_promedio`. Pero la Encargada
   tiene que ver la lista de qué contar. `conteo_insumo_config` no tiene
   ni un peso, así que se replica a los dos celulares; por eso **copia**
   `nombre_visible` y `unidad_medida`, que es la única forma de que su
   celular muestre "Carne de vacuno · kg" sin recibir la tabla de costos.
2. El conector **descarta todo PATCH a `insumo`** (es la barrera que
   evita contar dos veces una compra en el PMP, con pgTAP propio). Una
   marca `se_cuenta` dentro de `insumo` se editaría con un PATCH que
   nunca llegaría al servidor: quedaría encendida solo en el celular que
   la encendió.

**b) La vista no se replica; el cálculo de pantalla es del cliente.**
La propuesta pedía que los costos y la varianza se calcularan "en una
vista visible solo para la Administradora". `app.v_consumo_real_insumo`
existe y es la verificación en SQL del cálculo (pgTAP 8-11), pero
PowerSync replica **tablas, no vistas**, así que una vista no puede
alimentar una pantalla offline. La app calcula lo mismo desde su réplica
local (`consumoRealInsumo.ts`), y los dos caminos se prueban contra el
mismo ejemplo numérico para que no deriven.

**c) La comparación se escala por cobertura.** Se cuentan 5 a 8 insumos,
no toda la despensa. Comparar el costo medido de ese puñado contra el
costo estimado de TODA la comida daría una varianza negativa enorme por
construcción. El estimado se escala a la misma porción del gasto:

```
costo_estimado_comparable = raciones servidas × costo estimado por ración × cobertura
```

Con cobertura 1,0 queda la comparación completa. Bajo el umbral mínimo
no se muestra varianza: se dice "conteo parcial", como pedía 4.7(e).

**d) El conector manda INSERT plano, no upsert.** Como pedía 4.5. Tiene
una consecuencia buena en la base: `movimiento_stock` **no necesita
privilegio de UPDATE**. `consumo` y `aseo` sí lo tienen concedido,
porque el upsert genera `ON CONFLICT (id) DO UPDATE` y Postgres exige
ese privilegio para la sentencia. Con un INSERT plano, el reintento de
un envío cortado choca contra el unique de `uuid_idempotente`, que es la
señal que `clasificarErrorSync` ya reconoce como "esto ya se aplicó".

### 3.3 Un hallazgo que solo apareció al correr el pgTAP

El trigger que valida la unidad del conteo lee `insumo`. Sin
`security definer`, corre con los permisos de quien inserta: para la
Encargada, la RLS esconde la tabla entera, el trigger no encontraba el
insumo y **rechazaba todos sus conteos** con "el insumo no existe". O
sea, la validación dejaba fuera justamente al rol que hace el conteo.
Con `security definer` y `search_path` fijo valida contra el catálogo
real sin devolverle ningún dato de esa tabla: lo único que ella puede
observar es un error si se equivocó de unidad.

Esto no se habría visto sin la prueba de rol: el camino de la
Administradora funcionaba perfecto.

### 3.4 Limitación conocida: ventanas desalineadas

Cada insumo tiene su propia ventana entre conteos, pero las raciones
servidas se cuentan en UNA ventana común. Si la Encargada no cuenta todo
el mismo día, el rendimiento real de algunos insumos sale
sobreestimado. Por eso existe `ventanasDesalineadas`: la pantalla avisa
que conviene contar todo el mismo día, en vez de mostrar un número que
parece exacto. No se "arregla" con más cálculo — se arregla con el
hábito.

### 3.5 Despliegue y reversa (4.9)

Orden que recomienda PowerSync y que se siguió: la tabla existe en
Postgres y en la publicación (migración 0030), después en las reglas de
sincronización (`infra/powersync/config.yaml`) y solo al final se
publica la PWA con el esquema nuevo. Un celular con la versión anterior
ignora las tablas que su esquema local no describe.

- **Interruptor:** `config_negocio.conteo_stock_habilitado`, arranca
  **apagado**. Apagarlo oculta la pantalla sin borrar ningún conteo.
- **Reversa:** `db/reversa/0030_movimiento_stock_reversa.sql`. Vive
  fuera de `db/migrations/` a propósito, porque `db/dev-run.sh` aplica
  todo lo que esté en esa carpeta. Verificada: aplicar → revertir →
  reaplicar, con `insumo` y `usuario` intactos después de la reversa.
  Incluye el comando para exportar los conteos antes de borrarlos y
  recomienda primero el camino sin pérdida (apagar el interruptor).

### 3.6 Pruebas

- **pgTAP (`db/pgtap/29_movimiento_stock.sql`): 14/14.** Cubre los
  cuatro mínimos de 4.8(a) — ambos roles insertan, UPDATE y DELETE
  rechazados, la Encargada no accede a costos (ni la tabla ni la vista),
  `uuid_idempotente` repetido no duplica — más el cálculo de la vista
  contra cálculo manual y los CHECK de coherencia.
- **Unitarias (`consumoRealInsumo.test.ts`): 19/19.** Consumo real,
  costo medido, rendimiento real, varianza, conteo parcial, un solo
  conteo, conteo inconsistente, ventanas desalineadas y el caso del
  celular de la Encargada (sin PMP: costos en cero pero cantidades
  correctas).
- **Migraciones:** corren limpias dos veces desde cero (`db/dev-run.sh`).

### 3.7 Lo que queda pendiente, y es parte de 4.10

1. **Las dos pantallas** (4.6). Contrato en
   `docs/ui-contract/EP-04.md` sección 10.
2. **Playwright de dos celulares reconectando en orden inverso**
   (4.8c). No se puede escribir sin las pantallas. El modelo de datos
   está hecho para pasarla —se guardan filas que se suman, no un total
   que se sobrescribe— pero **no está verificada**.
3. **Ensayo de restauración del respaldo** antes de aplicar la
   migración en el servidor (4.8e). Sigue pendiente en el plan de
   pruebas y no lo cubre nada de lo hecho acá.
4. **`db/pgtap/25_condiciones_economicas_contrato.sql` falla, y es
   anterior a este cambio.** Verificado: falla igual sin la migración
   0030. En su línea 92 inserta un segundo `contrato_empresa` para la
   misma empresa con `vigencia_desde = current_date + 10` y sin
   `vigencia_hasta`, que se solapa con el contrato abierto que creó
   antes, y choca contra `contrato_empresa_empresa_id_daterange_excl`.
   El arreglo probable es darle `vigencia_hasta` al primer contrato,
   pero decidirlo es del equipo que escribió ese test. **Mientras no se
   arregle, el criterio "todos los tests en verde, pgTAP incluido" de
   4.10 no se cumple por esta razón ajena.**

## 4. Fase 3 — recetas por ingrediente

**No recomendada para esta clienta.** Exigiría que alguien cargue una
receta por plato y mantenga gramajes; nada en las reuniones sugiere que
la pensión trabaje así. Queda declarado como trabajo futuro.

---

## 5. Riesgos

| Riesgo | Mitigación |
|---|---|
| El rendimiento de cada compra es una estimación y puede estar mal | El conteo semanal de Fase 2 lo corrige. Mientras tanto, `confiabilidadCostoRacion` dice en pantalla cuán creíble es. |
| El conteo semanal agrega un hábito nuevo a la Encargada | Partir con 5 a 8 insumos de mayor gasto. Validar con ella antes. El aviso de "pasaron N días" es el recordatorio. |
| Que simplemente no hagan el conteo | La Fase 1 sigue funcionando sin ningún conteo: la Fase 2 solo calibra, no es un requisito para que el módulo sirva. |
| Unidades inconsistentes al contar | El servidor rechaza un conteo en otra unidad (trigger), y la pantalla no ofrece cambiarla. En las compras, el aviso del error (f). |
| Si no hay tiempo de probar las pantallas de Fase 2, no entran | El interruptor `conteo_stock_habilitado` arranca apagado: la migración puede estar en producción con la funcionalidad invisible. |
| El margen real puede verse mejor que el proyectado y confundir | El contrato de UI obliga a mostrarlos rotulados y nunca a mezclar cortes. |
| La varianza puede leerse como "gané/perdí plata" | Una varianza negativa suele ser error de conteo. Los mensajes ya están redactados con ese cuidado y el contrato de UI lo prohíbe explícitamente. |

---

## 6. Pendientes de validar con la Administradora

1. Umbrales del semáforo: 30% (bien) y 15% (crítico).
2. Costo de referencia de $14.000 por persona al día.
3. Si tiene sentido pedirle el rendimiento en raciones en **toda** compra
   de comida (hoy es opcional y de ahí depende todo el costo por ración).
4. Si quiere el conteo semanal de despensa (Fase 2) y con cuáles insumos
   (la lista arranca vacía: nadie eligió todavía).
5. Cobertura mínima del gasto para mostrar varianza. La propuesta dice
   explícitamente que este porcentaje "se define con la clienta"; el
   código parte en 60% (`UMBRAL_COBERTURA_CONTEO`).
6. Qué varianza le parece aceptable. El código parte en 5% normal y 10%
   alerta, que es referencia de control de costos en cocina, no un
   número que ella haya dado.

---

## 7. Limitación conocida que se dejó intacta

En la consulta de noches de turista, el filtro `fecha_fin >= ?` descarta
una reserva sin fecha de salida (`fecha_fin` null), porque en SQL
`null >= '2026-11-01'` no es verdadero. Hoy el alta de turista siempre
pide la salida, así que no afecta ningún número real. Queda anotado y
**no se cambió**: tocarlo mueve los ingresos del mes y eso merece
revisarse con el equipo antes, no colarse dentro de este cambio.

---

## 8. Cómo explicarlo en la defensa

> "El consumo ya quedaba registrado. La propuesta es que cada ración
> servida alimente el costo y descuente el stock estimado, y que un
> conteo semanal corrija la estimación. Así pasamos de ver las compras a
> ver el costo real y la diferencia con lo esperado."

Si preguntan por el PMP: sigue siendo la referencia de precio por
insumo, y ahora se dice explícitamente en pantalla que no es lo que
mueve el margen — el margen lo mueve el costo por ración, que viene del
rendimiento declarado y del libro de consumos.
