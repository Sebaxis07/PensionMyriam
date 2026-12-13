-- =====================================================================
-- Migración 0050: quitar columna `referencia_cliente` de `venta_particular`.
--
-- Decisión de alcance: la venta particular (público general y turistas
-- al paso) no pide ni conserva datos del cliente. Solo registra la
-- comida: tipo de comida, cantidad, precio unitario, fecha y hora,
-- usuaria que la registró, producto extra si es colación, idempotencia
-- y anulación compensatoria.
--
-- Al eliminar `referencia_cliente` se descarta el contenido previo de
-- esa columna y `venta_particular` queda sin datos del cliente.
--
-- Idempotente: puede ejecutarse dos veces seguidas sin error y no
-- dispara los triggers de inmutabilidad (`BEFORE UPDATE`/`BEFORE DELETE`).
-- =====================================================================
begin;

alter table public.venta_particular
  drop column if exists referencia_cliente;

comment on table public.venta_particular is
  'Registro operativo inmutable (append-only) de platos vendidos al paso a público general o turistas. No guarda ni conserva datos del cliente. Alimenta consumo teórico de insumos y margen real.';

commit;
