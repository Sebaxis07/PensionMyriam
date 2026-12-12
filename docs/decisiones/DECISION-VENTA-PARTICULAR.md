# Decisión de alcance: venta particular en comedor

**Fecha:** 2026-12-12  
**Migraciones relacionadas:** `0048_venta_particular.sql`, `0049_venta_particular_referencia.sql`, `0050_quitar_referencia_venta_particular.sql`

## Contexto

La pensión vende platos al paso a público general y turistas que no pertenecen a una empresa contratista ni tienen nómina asociada. La migración `0048` creó la tabla inmutable (`append-only`) `public.venta_particular` para evitar fugas contables y de consumo teórico de ingredientes. Posteriormente, la migración `0049` añadió la columna opcional `referencia_cliente` para anotar una referencia libre del comensal.

## Decisión

La venta particular (público general y turistas al paso) no pide ni guarda ningún dato del cliente. Se elimina la columna `referencia_cliente` mediante la migración `0050_quitar_referencia_venta_particular.sql`, descartando cualquier contenido previo de esa columna.

Al no estar el sistema en producción al momento de esta decisión, no existen datos reales de clientas o clientes con ese campo. En el cliente PowerSync (`connector.ts`) se mantiene un saneamiento transitorio para descartar `referencia_cliente` si llegara en una operación previamente encolada en SQLite local (por ejemplo en pruebas de persistencia).

## Qué queda dentro de alcance

- Registro rápido e inmutable (`append-only`) de cada comida vendida al paso: tipo de comida (`desayuno`, `almuerzo`, `cena` o `colacion`), cantidad, precio unitario, fecha y hora (`America/Santiago`), usuaria del sistema que registró la venta (`registrado_por`), producto extra cuando corresponde a colación (`producto_extra_id`) y `uuid_idempotente`.
- Corrección exclusiva mediante anulación compensatoria (`venta_corregida_id` y `justificacion_correccion`), manteniendo bloqueados `UPDATE` y `DELETE` por triggers y permisos.
- Precios rápidos configurables en `public.config_negocio` (desayuno, almuerzo, cena y cena especial).
- Integración con el consumo teórico diario de ingredientes (`app.v_consumo_teorico_diario`) y con el cálculo de margen en el módulo de costos.
- Privacidad (Ley 21.719): `venta_particular` no requiere purga ni anonimización porque no almacena datos personales ni identificadores de clientes.

## Qué queda fuera de alcance

- Cualquier campo de nombre, RUT, teléfono, número de habitación o texto libre del cliente en `venta_particular`.
- Asociación de ventas particulares con reservas de alojamiento o cuentas por cobrar.
- Registro de medios de pago o pasarelas de pago (conforme a RNF-05).

## Limitaciones aceptadas

- **Sin boleta electrónica:** el sistema no emite boletas ni facturas electrónicas ante el SII. El documento tributario, si corresponde, se gestiona fuera de la aplicación.
- **Sin cuadratura de caja:** el registro refleja platos vendidos y sus precios unitarios de referencia, pero no reemplaza un arqueo o cuadratura de caja (efectivo, transferencias, vueltos ni propinas).
- **Descuento sobre consumo teórico y no sobre inventario físico:** las raciones de `venta_particular` alimentan el consumo teórico diario de insumos a partir de las recetas vigentes (`app.v_consumo_teorico_diario`), no descuentan existencias físicas directamente en `movimiento_stock`. El stock real sigue basándose en los conteos físicos periódicos.
