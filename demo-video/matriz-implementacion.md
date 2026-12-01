# Matriz de implementación — verificada sobre la aplicación en ejecución

Todo lo de esta tabla se comprobó **usando la aplicación real** levantada en
`https://localhost` (Docker + PWA compilada), con Playwright sobre Microsoft Edge
en viewport de celular (430×932), y contrastando el resultado contra la base de
datos PostgreSQL. No se verificó leyendo documentación.

- Fecha de la verificación: **22-11-2026**
- Rama: `feature/consumo-faltantes-y-repeticion`
- Cuenta usada: `admin.demo@pension-local.test` (rol Administradora)
- Empresa de prueba: **Minera Demo SpA** (ficticia), contrato 16 cupos desde 2026-11-01

| # | Función | Estado | Nota |
|---|---------|--------|------|
| 1 | Empresa con tarifa propia por trabajador | **Funciona** | `contrato_empresa.tarifa_convenida`, un valor por contrato y por empresa. El formulario propone **$25.000** por persona y día y es editable. Se ve en la ficha de la empresa, en la estimación del contrato y en la pre-factura. |
| 2 | Dos nóminas distintas vinculadas a la misma empresa | **No existe** | La base de datos **prohíbe** dos contratos vigentes solapados para una misma empresa (`exclude using gist` en `db/migrations/0001_init.sql:142`), y la nómina (`trabajador`) cuelga del contrato, no de la empresa. Por lo tanto una empresa tiene **una sola nómina vigente**. Lo que sí funciona: cargar esa nómina en varias tandas (se cargaron 10 del Turno A y luego 6 del Turno B, en dos pegados distintos). Ver detalle y alternativas en `bugs-y-diferencias.md`, hallazgo 1. |
| 3 | Registro masivo de consumos | **Funciona** | Botón "Seleccionar toda la cuadrilla pendiente (N)", casillas individuales para desmarcar y "Registrar N almuerzo(s) en lote". En el video se marcan 14 de 16 y se registran de una vez. También existe pegar varios nombres a la vez al cargar la nómina. |
| 4 | Detección de diferencia esperados/servidos con justificación (motivo + supervisor) | **Funciona** | Al terminar el lote aparece "Quedaron 2 sin almuerzo" con motivo de **lista cerrada** (Turno Extra, Almuerzo en Mina, Corte de Ruta, Ausencia Justificada, Otro) y nombre del supervisor **obligatorio**. Comprobado en BD: `conciliacion_diaria` 14/16 con estado `con_diferencia_justificada` y `justificacion_descuadre` con motivo y supervisor. Matiz: el diálogo permite posponer con "Más tarde"; no es obligatorio en ese instante, pero **el mes no se puede cerrar** mientras quede sin justificar. |
| 5 | Corrección sin editar el original (libro inmutable) | **Parcial** | El mecanismo de datos funciona y es correcto: el original **no se borra** (triggers `consumo_sin_update` / `consumo_sin_delete` lo impiden a nivel de base de datos) y se inserta una fila nueva con `consumo_corregido_id` apuntando al original más `justificacion_correccion` obligatoria. Verificado en BD tras la grabación. **Lo que falta**: la aplicación no muestra en ninguna pantalla la fila de corrección ni el enlace al original, y tampoco sale en el PDF ni en el Excel. Además el botón dice "Confirmar anulación/corrección" pero no anula: el conteo de raciones servidas no baja. Ver `bugs-y-diferencias.md`, hallazgos 2 y 3. |
| 6 | Texto diario para WhatsApp | **Funciona** | Botón "Ver resumen del día": arma el texto con las raciones por servicio, el total, la dotación contratada y la nota de que las diferencias quedan justificadas. Botones "Copiar texto" y "Abrir WhatsApp" (enlace `wa.me`, no envía solo). |
| 7 | Cierre mensual bloqueado con la lista de días pendientes | **Funciona** | "Requiere revisión: hay días pendientes" con la lista fecha por fecha y qué servicio falta en cada una ("2026-11-18 — Falta: Noche de cama, Desayuno, Almuerzo, Cena"). Tras conciliar y justificar ese día pasa a "Listo para preparar los reportes". |
| 8 | PDF del cierre con detalle por trabajador y por día, con líneas de firma | **Parcial** | El PDF se genera (2 páginas) y trae: liquidación del contrato completo, auditoría de variaciones **con fecha**, motivo y supervisor, resumen **por trabajador** (noches, desayunos, almuerzos, cenas, colaciones), **líneas de firma** de la pensión y de la empresa, y cláusula de la Ley 21.719. **Lo que no trae**: el desglose día por día de cada trabajador — en el PDF los totales por persona son del período completo; el detalle diario está en la hoja 1 del Excel. Además imprime siempre "RUT: No especificado" aunque la empresa tenga RUT cargado (`bugs-y-diferencias.md`, hallazgo 4). |
| 9 | Excel con dos hojas (consumos y descuadres) | **Funciona** | Hoja "Libro de Consumos" (1.408 filas: fecha y hora, trabajador, tipo de servicio, producto, monto) y hoja "Auditoría de Descuadres" (fecha, dotación pactada, raciones servidas, diferencia, motivo tipificado, supervisor). Única observación: las fechas y horas salen en UTC y no en hora de Santiago (`bugs-y-diferencias.md`, hallazgo 5). |
| 10 | Panel administrativo con margen proyectado y semáforo | **Funciona** | Modo Administración: margen mensual estimado en %, semáforo/velocímetro de ganancia con umbral de referencia 35%, ingresos totales, tasa de conciliación y tarifa mínima sugerida. **Advertencia importante**: si no hay compras de mercadería anotadas, el sistema usa un costo estimado de $14.000 por trabajador y día, pero lo rotula "COMPRAS INSUMOS" y dice "compras registradas". En la demo ese número ($14.700.000) es una estimación, no un gasto real (`bugs-y-diferencias.md`, hallazgo 6). |
| 11 | Anonimización de trabajadores tras el cierre | **Parcial** | El trabajo programado existe y está activo: `cron.job` → `purga-datos-ley21719`, todos los días a las 03:00, ejecuta `app.purgar_datos_personales_facturados()` (verificado consultando `cron.job`). **Pero no hay ninguna pantalla** que lo muestre, lo dispare ni informe su resultado, y la función no está otorgada al rol `authenticated`, así que la aplicación no puede llamarla. Lo que sí tiene interfaz es otra cosa: la **supresión individual** a pedido del titular (`public.atender_derecho_supresion`, sí otorgada), dentro de Mi Perfil y Ajustes. Por eso esta escena **se omitió del video**, según la regla de mostrar solo lo que está en "Funciona". |

## La pregunta de la tarifa: $15.000 contra $13.000

La documentación tiene las dos cifras y **el sistema no usa ninguna de las dos para
empresas**. Lo que realmente ocurre en el código y en los datos:

| Dónde | Valor | Para qué se usa de verdad |
|---|---|---|
| Formulario de contrato de empresa (`ContratoScreen.tsx:31`) | **$25.000** por persona y día | Valor que la aplicación **propone por omisión** al crear un contrato B2B. Es editable y queda guardado en `contrato_empresa.tarifa_convenida`. Es el que manda en la estimación del contrato, en la conciliación y en la pre-factura. |
| `config_negocio.tarifa_base_noche` (en la base de datos) | **$15.000** | Tarifa de **turista**, no de empresa. Se usa para estimar el ingreso de turistas en el panel de margen (`useMargenProyectado.ts`: `nochesTuristas * 15000`, con el 15.000 además escrito a mano en el código). |
| `ev/precios.txt` | Cama **$13.000** + desayuno $4.500 | Es la fuente de la reunión con la clienta. **Ningún cálculo del sistema la lee.** La tabla `tarifa_general`, que debería contener este catálogo, está **vacía** en esta instalación (el seed de referencia nunca se corrió). |

**La tarifa que quedó en la demo: $25.000 por trabajador y día**, que es la que la
aplicación propuso sola. Con 16 trabajadores por 30 días da $12.000.000 netos y
$14.280.000 con IVA, que es lo que sale en la pre-factura del video.

Conviene cerrar esta inconsistencia con la Administradora antes de la marcha blanca:
hoy conviven tres cifras (25.000 propuesta, 15.000 configurada, 13.000+comidas
documentada) y ninguna se deriva de la otra.
