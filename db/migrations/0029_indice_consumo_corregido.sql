-- =====================================================================
-- Migración 0029: índice de las correcciones del ledger.
--
-- QUÉ HABÍA ANTES
--
-- `v_consumo_vigente` (0005/0008) esconde la fila corregida con un
-- anti-join sobre la MISMA tabla:
--
--   where not exists (select 1 from public.consumo c2
--                      where c2.consumo_corregido_id = c.id)
--
-- y `consumo.consumo_corregido_id` no tenía ningún índice. Los únicos
-- índices de `consumo` son el pkey, el de uuid_idempotente, el de
-- (trabajador_id, fecha_hora) y el único parcial por tipo/día.
--
-- EL PROBLEMA
--
-- `public.recalcular_conciliacion` cuenta raciones servidas leyendo
-- `v_consumo_vigente`, una vez por cada tipo que factura por contrato
-- completo (4 tipos). Sin índice, y con las policies de RLS aplicadas
-- (la función es SECURITY INVOKER y la vista es security_invoker), el
-- planner resuelve el anti-join con un Seq Scan de `consumo` POR CADA
-- fila candidata. Medido en la base de desarrollo con 7.522 filas de
-- consumo y el rol `authenticated`:
--
--   Nested Loop Anti Join ... Seq Scan on consumo c2 (loops=14)
--   Rows Removed by Join Filter: 105308
--   Execution Time: 1117 ms    -> por tipo
--   recalcular_conciliacion()  -> 4.539 ms en total
--
-- El rol `authenticated` corre con statement_timeout = 8s, así que el
-- RPC quedaba al borde: con la PWA sincronizando en paralelo reventaba
-- con 57014 "canceling statement due to statement timeout" y la
-- conciliación del día se quedaba sin recalcular (el almuerzo seguía
-- mostrando 0/16 aunque las raciones ya estaban en el ledger).
--
-- Y el costo crece con el ledger: son ~1.400 filas por empresa y mes,
-- así que en producción empeora todos los meses.
--
-- LA SOLUCIÓN
--
-- Un índice parcial sobre `consumo_corregido_id`. Es parcial porque las
-- correcciones son la rarísima excepción (4 de 7.522 filas en la base
-- de desarrollo): el índice queda diminuto y el anti-join pasa a ser
-- una búsqueda por índice en vez de un Seq Scan completo.
--
-- No cambia ninguna regla de negocio: el ledger sigue siendo
-- append-only, la vista sigue devolviendo exactamente lo mismo y
-- `consumo_unico_por_tipo_dia` sigue siendo el que evita el doble
-- toque. Esto es solo el plan de ejecución.
-- =====================================================================
begin;

create index if not exists consumo_corregido_id_idx
  on public.consumo (consumo_corregido_id)
  where consumo_corregido_id is not null;

commit;

-- Fuera de la transacción: deja al planner con estadísticas frescas
-- para que use el índice nuevo sin esperar al autovacuum.
analyze public.consumo;
