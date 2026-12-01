-- =====================================================================
-- Migración 0033 — Fase 3 (Consumo teórico, stock derivado y varianza):
--   1. Columna `momento` en `movimiento_stock` ('inicio_de_dia' o
--      'cierre_de_dia', default 'cierre_de_dia') para delimitar con
--      precisión qué compras, consumos y mermas entran en cada período.
--   2. Vistas de verificación SQL (esquema `app`, security_invoker=true,
--      heredan RLS solo-Administradora):
--        - app.v_consumo_teorico_diario
--        - app.v_varianza_insumo_receta
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1) Momento del conteo en movimiento_stock
-- ---------------------------------------------------------------------
alter table public.movimiento_stock
  add column if not exists momento text not null default 'cierre_de_dia'
    check (momento in ('inicio_de_dia', 'cierre_de_dia'));

comment on column public.movimiento_stock.momento is
  'Cuándo se contó: inicio_de_dia (antes del servicio -> incluye compras/consumos desde fecha inclusive) o cierre_de_dia (después del último servicio -> desde el día siguiente).';

-- ---------------------------------------------------------------------
-- 2) Vista app.v_consumo_teorico_diario (security_invoker = true)
--    Agrupa consumo vigente por fecha local America/Santiago y tipo de
--    comida (excluye cama_noche), resuelve plato efectivo (menu_dia ->
--    plato estándar) y versión de receta vigente a esa fecha.
-- ---------------------------------------------------------------------
create or replace view app.v_consumo_teorico_diario
with (security_invoker = true) as
with raciones_dia as (
  select app.fecha_santiago(c.fecha_hora) as fecha,
         c.tipo_consumo::text as tipo_comida,
         count(*)::int as raciones_servidas
    from public.v_consumo_vigente c
   where c.tipo_consumo <> 'cama_noche'
   group by app.fecha_santiago(c.fecha_hora), c.tipo_consumo::text
),
menu_ganador as (
  select distinct on (m.fecha, m.tipo_comida)
         m.fecha,
         m.tipo_comida,
         m.plato_id
    from public.menu_dia m
   order by m.fecha, m.tipo_comida, m.created_at desc, m.uuid_idempotente desc
),
plato_efectivo as (
  select r.fecha,
         r.tipo_comida,
         r.raciones_servidas,
         coalesce(mg.plato_id, pe.id) as plato_id
    from raciones_dia r
    left join menu_ganador mg
      on mg.fecha = r.fecha and mg.tipo_comida = r.tipo_comida
    left join public.plato pe
      on pe.tipo_comida = r.tipo_comida and pe.es_estandar = true and pe.activo = true
),
receta_aplicada as (
  select pe.fecha,
         pe.tipo_comida,
         pe.raciones_servidas,
         pe.plato_id,
         (
           select rv.id
             from public.receta_version rv
            where rv.plato_id = pe.plato_id
              and rv.vigente_desde <= pe.fecha
            order by rv.vigente_desde desc, rv.created_at desc, rv.uuid_idempotente desc
            limit 1
         ) as version_id
    from plato_efectivo pe
   where pe.plato_id is not null
)
select ra.fecha,
       ri.insumo_id,
       round(
         sum(
           ra.raciones_servidas * (ri.cantidad_neta / (1 - (ri.merma_pct / 100.0)))
         )::numeric,
         4
       ) as consumo_teorico_base
  from receta_aplicada ra
  join public.receta_item ri on ri.version_id = ra.version_id
 where ra.version_id is not null
 group by ra.fecha, ri.insumo_id;

grant select on app.v_consumo_teorico_diario to authenticated;

comment on view app.v_consumo_teorico_diario is
  'Verificación SQL: consumo teórico diario por insumo (en unidad_base) cruzando v_consumo_vigente + menu_dia/estándar + receta_version vigente. Hereda RLS solo-Administradora.';

-- ---------------------------------------------------------------------
-- 3) Vista app.v_varianza_insumo_receta (security_invoker = true)
--    Calcula varianza entre los dos conteos más recientes de cada insumo
--    usando `momento` para los bordes y restando mermas registradas.
-- ---------------------------------------------------------------------
create or replace view app.v_varianza_insumo_receta
with (security_invoker = true) as
with conteos as (
  select m.insumo_id,
         m.fecha,
         m.momento,
         m.cantidad,
         m.unidad,
         m.created_at,
         row_number() over (
           partition by m.insumo_id
           order by m.fecha desc,
                    case when m.momento = 'cierre_de_dia' then 1 else 0 end desc,
                    m.created_at desc,
                    m.uuid_idempotente desc
         ) as rn
    from public.movimiento_stock m
   where m.tipo = 'conteo'
),
pares as (
  select act.insumo_id,
         ant.fecha      as fecha_anterior,
         ant.momento    as momento_anterior,
         ant.cantidad   as cantidad_anterior,
         ant.created_at as created_at_anterior,
         act.fecha      as fecha_actual,
         act.momento    as momento_actual,
         act.cantidad   as cantidad_actual,
         act.created_at as created_at_actual
    from conteos act
    join conteos ant on ant.insumo_id = act.insumo_id and ant.rn = 2
   where act.rn = 1
),
bordes as (
  select p.*,
         case when p.momento_anterior = 'inicio_de_dia' then p.fecha_anterior else p.fecha_anterior + 1 end as fecha_desde,
         case when p.momento_actual   = 'inicio_de_dia' then p.fecha_actual - 1 else p.fecha_actual   end as fecha_hasta
    from pares p
)
select b.insumo_id,
       i.nombre,
       i.unidad_base,
       i.costo_promedio,
       b.fecha_anterior,
       b.momento_anterior,
       b.fecha_actual,
       b.momento_actual,
       b.fecha_desde,
       b.fecha_hasta,
       b.cantidad_anterior,
       b.cantidad_actual,
       coalesce(comp.total_compras, 0) as compras_periodo,
       coalesce(merm.total_mermas, 0) as mermas_registradas,
       coalesce(teo.total_teorico, 0) as consumo_teorico,
       (b.cantidad_anterior + coalesce(comp.total_compras, 0) - b.cantidad_actual) as consumo_real_bruto,
       ((b.cantidad_anterior + coalesce(comp.total_compras, 0) - b.cantidad_actual) - coalesce(merm.total_mermas, 0)) as consumo_real_neto,
       (((b.cantidad_anterior + coalesce(comp.total_compras, 0) - b.cantidad_actual) - coalesce(merm.total_mermas, 0)) - coalesce(teo.total_teorico, 0)) as varianza_cantidad,
       round(
         ((((b.cantidad_anterior + coalesce(comp.total_compras, 0) - b.cantidad_actual) - coalesce(merm.total_mermas, 0)) - coalesce(teo.total_teorico, 0)) * i.costo_promedio)::numeric,
         2
       ) as varianza_pesos,
       case
         when coalesce(teo.total_teorico, 0) > 0 then
           round(
             (((((b.cantidad_anterior + coalesce(comp.total_compras, 0) - b.cantidad_actual) - coalesce(merm.total_mermas, 0)) - coalesce(teo.total_teorico, 0)) / teo.total_teorico) * 100)::numeric,
             1
           )
         else null
       end as varianza_pct
  from bordes b
  join public.insumo i on i.id = b.insumo_id
  left join lateral (
    select sum(ci.cantidad) as total_compras
      from public.compra_insumo ci
     where ci.insumo_id = b.insumo_id
       and (
         ci.fecha > b.fecha_anterior
         or (ci.fecha = b.fecha_anterior and ci.created_at > b.created_at_anterior)
       )
       and (
         ci.fecha < b.fecha_actual
         or (ci.fecha = b.fecha_actual and ci.created_at <= b.created_at_actual)
       )
  ) comp on true
  left join lateral (
    select sum(abs(ms.cantidad)) as total_mermas
      from public.movimiento_stock ms
     where ms.insumo_id = b.insumo_id
       and ms.tipo = 'merma'
       and (
         ms.fecha > b.fecha_anterior
         or (ms.fecha = b.fecha_anterior and ms.created_at > b.created_at_anterior)
       )
       and (
         ms.fecha < b.fecha_actual
         or (ms.fecha = b.fecha_actual and ms.created_at <= b.created_at_actual)
       )
  ) merm on true
  left join lateral (
    select sum(vt.consumo_teorico_base) as total_teorico
      from app.v_consumo_teorico_diario vt
     where vt.insumo_id = b.insumo_id
       and vt.fecha >= b.fecha_desde
       and vt.fecha <= b.fecha_hasta
  ) teo on true;

grant select on app.v_varianza_insumo_receta to authenticated;

comment on view app.v_varianza_insumo_receta is
  'Verificación SQL: varianza por insumo entre los 2 conteos más recientes, respetando momento (inicio_de_dia/cierre_de_dia) y restando mermas registradas. Solo Administradora.';

commit;
