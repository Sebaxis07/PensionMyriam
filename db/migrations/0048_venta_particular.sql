-- =====================================================================
-- Migración 0048: venta particular / al paso en comedor (append-only).
--
-- Resuelve la fuga contable y de stock cuando salen platos de la cocina
-- para público general o turistas al paso que pagan en el momento:
--   1. Tabla inmutable `public.venta_particular` (sin datos personales,
--      sin UPDATE ni DELETE, corrección por anulación compensatoria con
--      `venta_corregida_id` + `justificacion_correccion`, idempotente
--      por `uuid_idempotente`).
--   2. Precios rápidos configurables en `public.config_negocio`
--      (desayuno $4.500, almuerzo $7.000, cena $7.000, cena especial
--      $15.000) editables en Ajustes y replicados a ambos celulares.
--   3. Actualización de `app.v_consumo_teorico_diario` para sumar las
--      raciones particulares al consumo teórico de ingredientes, de modo
--      que `app.v_varianza_insumo_receta` no reporte falsas fugas.
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1) Tabla append-only `public.venta_particular`
-- ---------------------------------------------------------------------
create table if not exists public.venta_particular (
  id                       uuid primary key default gen_random_uuid(),
  tipo_comida              text not null
                             check (tipo_comida in ('desayuno', 'almuerzo', 'cena', 'colacion')),
  cantidad                 integer not null default 1
                             check (cantidad > 0 and cantidad <= 50),
  monto_unitario           numeric(12, 2) not null
                             check (monto_unitario >= 0 and monto_unitario <= 500000),
  producto_extra_id        uuid references public.producto_extra(id),
  fecha_hora               timestamptz not null default now(),
  registrado_por           uuid not null references public.usuario(id),
  uuid_idempotente         uuid not null unique,
  venta_corregida_id       uuid references public.venta_particular(id),
  justificacion_correccion text,
  created_at               timestamptz not null default now(),
  constraint vp_colacion_requiere_producto
    check (
      (tipo_comida = 'colacion' and producto_extra_id is not null)
      or (tipo_comida <> 'colacion' and producto_extra_id is null)
    ),
  constraint vp_anulacion_requiere_justificacion
    check (
      venta_corregida_id is null
      or (justificacion_correccion is not null and btrim(justificacion_correccion) <> '')
    )
);

create index if not exists venta_particular_fecha_hora_idx
  on public.venta_particular (fecha_hora);

create index if not exists venta_particular_corregida_id_idx
  on public.venta_particular (venta_corregida_id)
  where venta_corregida_id is not null;

comment on table public.venta_particular is
  'Registro operativo inmutable (append-only) de platos vendidos al paso a público general o turistas. Sin datos personales. Alimenta consumo teórico de insumos y margen real.';

-- ---------------------------------------------------------------------
-- 2) Inmutabilidad (sin UPDATE ni DELETE, igual que public.consumo)
-- ---------------------------------------------------------------------
create or replace function app.bloquear_edicion_venta_particular()
returns trigger
language plpgsql
as $$
begin
  raise exception 'venta_particular es un registro inmutable (append-only): no se permite %; anula insertando una fila con venta_corregida_id.', tg_op
    using errcode = '42501';
end;
$$;

drop trigger if exists venta_particular_sin_update on public.venta_particular;
create trigger venta_particular_sin_update
  before update on public.venta_particular
  for each row execute function app.bloquear_edicion_venta_particular();

drop trigger if exists venta_particular_sin_delete on public.venta_particular;
create trigger venta_particular_sin_delete
  before delete on public.venta_particular
  for each row execute function app.bloquear_edicion_venta_particular();

-- ---------------------------------------------------------------------
-- 3) RLS y privilegios mínimos (solo rol administradora activo)
-- ---------------------------------------------------------------------
alter table public.venta_particular enable row level security;

drop policy if exists venta_particular_select on public.venta_particular;
create policy venta_particular_select on public.venta_particular
  for select using (app.rol() is not null);

drop policy if exists venta_particular_insert on public.venta_particular;
create policy venta_particular_insert on public.venta_particular
  for insert with check (app.rol() is not null);

revoke all on public.venta_particular from anon;
revoke update, delete, truncate on public.venta_particular from authenticated;
grant select, insert on public.venta_particular to authenticated;

-- ---------------------------------------------------------------------
-- 4) Vista interna de ventas particulares vigentes (excluye anuladas y
--    las propias filas compensatorias de anulación)
-- ---------------------------------------------------------------------
create or replace view app.v_venta_particular_vigente
with (security_invoker = true) as
select vp.*
  from public.venta_particular vp
 where vp.venta_corregida_id is null
   and not exists (
     select 1
       from public.venta_particular an
      where an.venta_corregida_id = vp.id
   );

revoke all on app.v_venta_particular_vigente from anon;
grant select on app.v_venta_particular_vigente to authenticated;

comment on view app.v_venta_particular_vigente is
  'Ventas particulares vigentes (excluye filas anuladas por venta_corregida_id y las filas compensatorias). Hereda RLS.';

-- ---------------------------------------------------------------------
-- 5) Actualizar app.v_consumo_teorico_diario para incluir raciones
--    vendidas al paso (público general / turistas)
-- ---------------------------------------------------------------------
create or replace view app.v_consumo_teorico_diario
with (security_invoker = true) as
with raciones_empresas as (
  select app.fecha_santiago(c.fecha_hora) as fecha,
         c.tipo_consumo::text as tipo_comida,
         count(*)::int as raciones_servidas
    from public.v_consumo_vigente c
   where c.tipo_consumo <> 'cama_noche'
   group by app.fecha_santiago(c.fecha_hora), c.tipo_consumo::text
),
raciones_particulares as (
  select app.fecha_santiago(vp.fecha_hora) as fecha,
         vp.tipo_comida,
         coalesce(sum(vp.cantidad), 0)::int as raciones_servidas
    from app.v_venta_particular_vigente vp
   group by app.fecha_santiago(vp.fecha_hora), vp.tipo_comida
),
raciones_dia as (
  select fecha,
         tipo_comida,
         sum(raciones_servidas)::int as raciones_servidas
    from (
      select fecha, tipo_comida, raciones_servidas from raciones_empresas
      union all
      select fecha, tipo_comida, raciones_servidas from raciones_particulares
    ) todas
   group by fecha, tipo_comida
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

-- ---------------------------------------------------------------------
-- 6) Precios rápidos configurables en public.config_negocio
-- ---------------------------------------------------------------------
alter table public.config_negocio
  add column if not exists precio_desayuno_particular numeric(12, 2) not null default 4500
    check (precio_desayuno_particular > 0 and precio_desayuno_particular <= 500000);

alter table public.config_negocio
  add column if not exists precio_almuerzo_particular numeric(12, 2) not null default 7000
    check (precio_almuerzo_particular > 0 and precio_almuerzo_particular <= 500000);

alter table public.config_negocio
  add column if not exists precio_cena_particular numeric(12, 2) not null default 7000
    check (precio_cena_particular > 0 and precio_cena_particular <= 500000);

alter table public.config_negocio
  add column if not exists precio_cena_especial_particular numeric(12, 2) not null default 15000
    check (precio_cena_especial_particular > 0 and precio_cena_especial_particular <= 500000);

-- ---------------------------------------------------------------------
-- 7) Publicación PowerSync (replicación lógica a ambos celulares)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'powersync')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'powersync'
          and schemaname = 'public'
          and tablename = 'venta_particular'
     ) then
    alter publication powersync add table public.venta_particular;
  end if;
end $$;

commit;
