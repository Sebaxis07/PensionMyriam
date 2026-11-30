-- Migración 0029: el anti-join de `v_consumo_vigente` (la vista que
-- esconde la fila corregida) necesita un índice sobre
-- `consumo.consumo_corregido_id`. Sin él,
-- `public.recalcular_conciliacion` hace un Seq Scan de `consumo` por
-- cada fila candidata y, con el statement_timeout de 8s del rol
-- `authenticated`, el RPC muere con 57014 y la conciliación del día no
-- se recalcula.
--
-- Es un test de plan de ejecución, no de regla de negocio: lo que se
-- protege es que nadie borre el índice en un refactor futuro.
begin;
select plan(3);

select has_index('public', 'consumo', 'consumo_corregido_id_idx',
  'consumo debe tener indice sobre consumo_corregido_id');

-- Parcial: las correcciones son la excepción, el índice no debe
-- indexar las ~99,9% de filas originales.
select is(
  (select indpred is not null from pg_index
     where indexrelid = 'public.consumo_corregido_id_idx'::regclass),
  true,
  'El indice debe ser parcial (solo las filas de correccion)'
);

-- El índice que evita el doble-toque sigue en pie: 0029 no lo toca.
select has_index('public', 'consumo', 'consumo_unico_por_tipo_dia',
  'consumo_unico_por_tipo_dia debe seguir existiendo');

select * from finish();
rollback;
