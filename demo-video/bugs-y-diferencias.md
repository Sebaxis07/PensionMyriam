# Hallazgos: diferencias entre la documentación y la aplicación real

Todo lo de acá se encontró levantando el sistema y usándolo, no leyendo documentos.
No se modificó ni una línea de código fuente de la aplicación.

Orden: primero lo que afecta a la demo o a la factura, después lo cosmético.

---

## 1. Una empresa no puede tener dos nóminas vigentes (bloquea el Caso 1 tal como se pidió)

**Qué pasa.** La nómina (`trabajador`) cuelga de `contrato_empresa`, no de `empresa`.
Y la base de datos impide que una empresa tenga dos contratos vigentes a la vez:

```sql
-- db/migrations/0001_init.sql:142
exclude using gist (
  empresa_id with =,
  daterange(vigencia_desde, coalesce(vigencia_hasta, 'infinity'::date), '[]') with &&
)
```

Resultado: **una empresa = un contrato vigente = una nómina**. No existe el caso
"10 del turno A y 6 del turno B como dos nóminas separadas de la misma empresa".

**Qué se hizo en el video.** Un contrato con dotación 16 y la nómina cargada en dos
tandas (10 nombres del Turno A y después 6 del Turno B), con el turno escrito en el
nombre para que se distingan en pantalla. El mensaje de negocio se mantiene intacto:
16 contratados, 14 comen, se cobran 16.

**Qué sería lo correcto si la clienta efectivamente necesita turnos separados.** Hoy
hay tres caminos y ninguno está resuelto:
- agregar una columna de grupo/turno a `trabajador` y agrupar la nómina por ahí;
- permitir varios contratos vigentes por empresa (hay que levantar el `exclude`, y la
  conciliación pasaría a ser por contrato, es decir dos filas 10/x y 6/y por día en
  vez de una 16/14);
- dejarlo como está y documentar que el turno es parte del nombre.

Es una decisión de negocio, conviene preguntarla antes de tocar el esquema.

---

## 2. Ajustar la cantidad contratada deja la nómina huérfana

**Qué pasa.** `ajustarCantidadContrato()` (el botón "Ajustar cantidad contratada") no
modifica el contrato: llama a `crearContratoEmpresa()`, que **cierra la vigencia del
contrato actual y crea una fila nueva con otro `id`**. Los `trabajador` siguen
apuntando al contrato viejo.

**Consecuencia.** Si la Administradora sube la dotación de 10 a 16 porque llegaron 6
personas más, el contrato nuevo queda con dotación 16 y **nómina vacía**, y los
consumos de las 10 personas originales quedan colgando del contrato cerrado. La
conciliación del contrato nuevo daría 16 esperados contra 0 servidos todos los días.

**Dónde mirar.** `app/src/features/reservaEmpresa/ajustarCantidadContrato.ts` y
`app/src/features/reservaEmpresa/crearContratoEmpresa.ts`.

**Importancia:** alta. Es el camino natural para "llegaron más trabajadores" y hoy
rompe los datos. Por eso en la demo la dotación se dejó en 16 desde el inicio en vez
de ajustarla en vivo.

---

## 3. La corrección del libro de consumos existe, pero no se ve en ninguna parte

**Qué funciona bien.** El libro es realmente inmutable: los triggers
`consumo_sin_update` y `consumo_sin_delete` impiden editar o borrar, y la corrección
se guarda como fila nueva con `consumo_corregido_id` y `justificacion_correccion`.
Verificado en la base después de grabar:

```
nombre                         | tipo_consumo | justificacion_correccion
Cristián Soto Núñez · Turno B  | almuerzo     | Marcado por error en el mesón: ...
```

**Qué falla.**

a) **La corrección es invisible en la aplicación.** El historial del trabajador
consulta `... where c.consumo_corregido_id is null`, así que muestra el original y
esconde la corrección. Después de corregir, la pantalla se ve exactamente igual que
antes: la usuaria no tiene forma de saber que su corrección quedó guardada, más allá
del aviso momentáneo "Corrección guardada con éxito".

b) **Tampoco sale en los reportes.** `useCierreMensual` filtra igual
(`and c.consumo_corregido_id is null`), así que ni el PDF ni el Excel muestran la
traza de correcciones. El Excel se llama "LIBRO INMUTABLE DE CONSUMOS" pero omite
justamente las filas que prueban la inmutabilidad.

c) **El botón promete algo que no hace.** Dice "Confirmar anulación/corrección", pero
la fila de corrección se graba con el **mismo** `tipo_consumo`, y la vista
`v_consumo_vigente` excluye el original e incluye la corrección: el conteo de
raciones servidas **no cambia**. No anula nada. Si la intención era anular, falta un
camino para registrar la corrección con otro tipo o con una marca de anulación.

d) **Corregir una colación falla.** `handleGuardarCorreccion` llama a
`corregirConsumo` sin `productoExtraId`, y el esquema Zod exige ese campo cuando el
tipo es `colacion`. Toda corrección de una colación o plato especial va a terminar en
error de validación. No se probó en vivo para no dejar un error en pantalla durante
la grabación, pero la ruta de código es clara
(`ConsumoScreen.tsx:366` contra `corregirConsumo.ts:14`).

---

## 4. La pre-factura imprime siempre "RUT: No especificado"

`ModuloEmpresas` monta `<CierreMensualModal>` pasándole `razonSocialEmpresa` pero
**nunca** `rutEmpresa`, aunque el componente y el generador del PDF soportan esa
propiedad. Resultado: la pre-factura sale con "RUT: No especificado" incluso cuando
la empresa tiene su RUT cargado (en la demo, Minera Demo SpA tiene RUT en la base y
el PDF igual lo omite).

Es un documento que va a la contadora y a la empresa: debería llevar el RUT.

**Dónde:** `app/src/screens/sprint2/ModuloEmpresas.tsx:254-260`.

---

## 5. El Excel muestra fechas y horas en UTC, no en hora de Santiago

La hoja "Libro de Consumos" imprime `2026-11-01 10:40:00Z`, `2026-11-23 02:30:00Z`.
Son marcas UTC sin convertir. `CLAUDE.md` es explícito en que todo corte de día debe
calcularse en `America/Santiago`.

El efecto práctico: una cama-noche del 22 de noviembre a las 23:30 de Paposo aparece
en la planilla como **23 de noviembre**. La contadora que sume por fecha sobre esa
columna va a obtener otro corte de día que el que usó la conciliación.

**Dónde:** `app/src/features/reportes/generarPlanillaExcel.ts` (se escribe
`c.fechaHora` tal cual).

---

## 6. El semáforo de ganancia llama "compras registradas" a una estimación

Con cero compras anotadas, el panel de Administración muestra:

```
MARGEN 44%  ·  Rentabilidad Saludable
TOTAL INGRESOS  $26.250.000
COMPRAS INSUMOS $14.700.000
"Los ingresos estimados superan las compras registradas."
```

Pero el módulo de Compras y Costos dice, al mismo tiempo, "GASTO ESTE MES $0 · 0
compras anotadas en el mes". Los $14.700.000 salen de multiplicar los trabajadores
esperados por **$14.000 diarios estimados**, un número que el propio código marca
como supuesto del equipo pendiente de validar con la Administradora
(`useMargenProyectado.ts`, comentario del costo diario).

El cálculo es razonable como piso de arranque; el problema es el rótulo. Mostrarle a
la clienta "44% de margen" respaldado por "compras registradas" que nadie registró es
arriesgado. Debería decir "costo estimado (sin compras anotadas)" y el semáforo
debería advertirlo.

---

## 7. La pre-factura de un mes en curso cobra el mes completo

Al cerrar noviembre el 22 de noviembre, el resumen dice "Días contratados: **30
días**" y liquida $12.000.000 (16 × 30 × $25.000), aunque solo hayan transcurrido 22
días. El mensaje de la pantalla además afirma "Todos los **30** días del período
están conciliados y justificados", cuando en realidad solo se evaluaron los 22 días
hasta hoy (`useCierreMensual` filtra `f <= hoyStr` para los pendientes, pero usa el
total de días del contrato para el monto).

Para un cierre a fin de mes el número es correcto. Para un cierre parcial, no.
Conviene definir con la Administradora si la pre-factura a mitad de mes debe prorratear.

---

## 8. El cierre exige los cuatro servicios aunque el contrato no los incluya

`useCierreMensual` tiene la lista escrita a mano:

```js
const tiposContrato = ["cama_noche", "desayuno", "almuerzo", "cena"];
```

No mira `contrato.incluye_desayuno / incluye_almuerzo / incluye_cena`. Un contrato
pactado sin cena quedaría igualmente bloqueado para cerrar hasta que alguien
concilie una cena que nadie debía servir.

---

## 9. El selector de empresas confunde contratos con empresas

En Consumos, la lista se arma con un `select` sobre `contrato_empresa` sin filtrar por
vigencia, y el rótulo dice "(N empresas vigentes)" contando contratos. Con historial
de contratos, la misma empresa va a aparecer varias veces en la lista de "cambio
rápido" y el conteo va a estar inflado.

**Dónde:** `app/src/screens/sprint2/ModuloConsumos.tsx`.

---

## 10. Registrar uno por uno no avisa del faltante ni recalcula la conciliación

**Qué pasa.** El aviso "Quedaron N sin \<servicio\>" vive **solo** dentro de
`handleMarcarLote`, el botón "Registrar N en lote":

```js
// ConsumoScreen.tsx:255
const quedanSinRegistrar = pendientes.length - exitosos;
if (quedanSinRegistrar > 0 && headcount && TIPOS_CON_CONCILIACION.includes(tipoRacion)) {
  setFaltantesPendientes(quedanSinRegistrar);
```

`handleMarcarIndividual` (el botón "Servir cena" de cada fila) **no toca nada de
eso**: no muestra el aviso y tampoco llama a `recalcularConciliacion`.

**Consecuencias.**

a) Si la encargada sirve a 2 de 3 tocando nombre por nombre, nunca ve el aviso y
nunca se le pide el motivo. La diferencia no se pierde —aparece igual en
Conciliación y bloquea el cierre del mes—, pero se entera mucho después, que es
justamente lo que el sistema quiere evitar.

b) Peor: **la fila de `conciliacion_diaria` de ese día no se crea**. Y el
comentario del código dice que no importa porque "el cron de la noche lo
recalculará igual" (`recalcularSilencioso`, ConsumoScreen.tsx:275). **Ese cron no
existe.** Los únicos trabajos programados en la base son:

```
generar_cama_noche_nocturno | 0 4 * * * | select public.generar_cama_noche()
purga-datos-ley21719        | 0 3 * * * | select app.purgar_datos_personales_facturados();
```

No hay ninguno que recalcule conciliaciones. Hoy el recálculo ocurre solo cuando
alguien toca "Actualizar raciones de este día", "Actualizar mes completo",
"Conciliar días del mes automáticamente" o cierra un lote. Mientras nadie lo
haga, el día queda sin fila y sale como pendiente en el cierre.

c) **La colación nunca dispara el aviso**, y eso sí es correcto a propósito:
`TIPOS_CON_CONCILIACION` deja fuera a `colacion` porque se factura por consumo
real y no tiene un "esperado" de nómina contra el cual cuadrar
(`tipo_consumo_config.factura_por_contrato_completo = false`). Conviene saberlo
para no esperar el modal ahí.

**Qué haría falta:** llamar al mismo bloque de faltantes (o al menos a
`recalcularSilencioso`) también desde el registro individual, y crear el cron
nocturno de conciliación que el comentario ya da por existente.

---

## 11. Cosas del entorno (no de la aplicación)

- **No había navegadores de Playwright instalados** en este equipo
  (`%LOCALAPPDATA%\ms-playwright` vacío), pese a lo indicado. Se grabó con
  **Microsoft Edge** vía `channel: 'msedge'`, que es Chromium y funcionó sin problemas.
- **No había ffmpeg.** Se instaló ffmpeg del sistema (winget, Gyan.FFmpeg) y el códec
  que Playwright necesita para `recordVideo` (`npx playwright install ffmpeg`,
  ~0,1 MB, sin descargar navegadores). Ambas instalaciones fueron autorizadas.
- **Docker Desktop estaba apagado**; se levantó desde `E:\Docekr\Docker Desktop.exe`.
  El resto del stack subió solo con los contenedores que ya existían.
- **La contraseña de `admin@pension-local.test` se había cambiado a mano** y no estaba
  disponible. En vez de tocarla, se **creó una cuenta nueva** de Administradora con la
  función propia del sistema (`public.crear_cuenta_usuario`, la misma que usa HU-35):
  `admin.demo@pension-local.test` / `DemoPension2026!`. La cuenta original quedó intacta.
- **La pestaña del navegador se cayó una vez** ("Page crashed") justo después de
  guardar una justificación, durante un ensayo. El dato ya había quedado bien grabado
  en la base. No volvió a ocurrir en las dos tomas finales ni en los demás ensayos, y
  no quedó ningún error en la consola del navegador. Queda anotado por si reaparece.
