-- =====================================================================
-- Migración 0049: referencia opcional del turista en `venta_particular`.
--
-- Permite anotar opcionalmente quién fue el turista (ej. "Pieza 3",
-- "Familia pieza 2" o nombre breve) sin hacerlo obligatorio ni exigir
-- RUT o nómina. Idempotente.
-- =====================================================================
begin;

alter table public.venta_particular
  add column if not exists referencia_cliente text
    check (referencia_cliente is null or length(btrim(referencia_cliente)) <= 80);

comment on column public.venta_particular.referencia_cliente is
  'Referencia breve opcional del turista o cliente al paso (ej. Pieza 3 o nombre).';

commit;
