-- =====================================================================
-- Migración 0031 — Fase 1 (Costos, Stock, Recetas y Márgenes v2):
--   1. Interruptores en config_negocio (recetas_habilitado,
--      compras_encargada_habilitado — apagados por defecto).
--   2. Tabla singleton config_costos (umbrales financieros y supuestos,
--      exclusiva de la Administradora — bucket costos_insumos).
--   3. Tabla append-only auditoria_config_costos escrita por trigger.
--   4. Unidad base (g, ml, unidad) en insumo + tabla
--      insumo_unidad_conversion + trazabilidad de conversión en
--      compra_insumo, preservando cantidad_total * costo_promedio en
--      insumos ya existentes.
--
-- Idempotente: puede ejecutarse dos veces seguidas sobre la misma base
-- sin fallar ni volver a escalar insumos ya migrados.
-- Decisión E intacta: insumo, compra_insumo, insumo_unidad_conversion y
-- config_costos siguen siendo exclusivos de la Administradora.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1) Interruptores de funcionalidades nuevas en config_negocio
--    (ambos celulares los leen; solo la Administradora los edita).
-- ---------------------------------------------------------------------
alter table public.config_negocio
  add column if not exists recetas_habilitado            boolean not null default false,
  add column if not exists compras_encargada_habilitado  boolean not null default false;

comment on column public.config_negocio.recetas_habilitado is
  'Interruptor de platos, recetas versionadas, menú del día y stock teórico por insumo. Apagado por defecto.';
comment on column public.config_negocio.compras_encargada_habilitado is
  'Interruptor para fase opcional de compras rápidas por la Encargada. Apagado por defecto (Decisión E vigente).';

-- ---------------------------------------------------------------------
-- 2) Tabla singleton config_costos (SOLO Administradora)
--    Reemplaza los literales de umbralesMargen.ts sin exponer ningún
--    margen ni supuesto al celular de la Encargada.
-- ---------------------------------------------------------------------
create table if not exists public.config_costos (
  id                                text primary key default 'singleton'
                                      check (id = 'singleton'),
  margen_objetivo_pct               numeric(5, 2) not null default 30
                                      check (margen_objetivo_pct > 0 and margen_objetivo_pct < 100),
  margen_rojo_pct                   numeric(5, 2) not null default 15
                                      check (margen_rojo_pct >= 0 and margen_rojo_pct < 100),
  varianza_aceptable_pct            numeric(5, 2) not null default 5
                                      check (varianza_aceptable_pct >= 0 and varianza_aceptable_pct < 100),
  varianza_alerta_pct               numeric(5, 2) not null default 10
                                      check (varianza_alerta_pct > 0 and varianza_alerta_pct < 100),
  cobertura_minima_conteo_pct       numeric(5, 2) not null default 60
                                      check (cobertura_minima_conteo_pct > 0 and cobertura_minima_conteo_pct <= 100),
  supuesto_costo_diario             numeric(12, 2) not null default 14000
                                      check (supuesto_costo_diario > 0 and supuesto_costo_diario <= 500000),
  minimo_rendimiento_declarado_pct  numeric(5, 2) not null default 50
                                      check (minimo_rendimiento_declarado_pct > 0 and minimo_rendimiento_declarado_pct <= 100),
  actualizado_por                   uuid references public.usuario(id),
  updated_at                        timestamptz not null default now(),
  constraint config_costos_margen_orden check (margen_rojo_pct < margen_objetivo_pct),
  constraint config_costos_varianza_orden check (varianza_aceptable_pct < varianza_alerta_pct)
);

comment on table public.config_costos is
  'Umbrales financieros y supuestos de costeo (fila única). Exclusiva de la Administradora; nunca se replica a la Encargada.';

insert into public.config_costos (id)
select 'singleton'
where not exists (select 1 from public.config_costos where id = 'singleton');

alter table public.config_costos enable row level security;

drop policy if exists config_costos_select on public.config_costos;
create policy config_costos_select on public.config_costos for select
  using (app.es_administradora());

drop policy if exists config_costos_update on public.config_costos;
create policy config_costos_update on public.config_costos for update
  using (app.es_administradora()) with check (app.es_administradora());

grant select, update on public.config_costos to authenticated;

create or replace function app.config_costos_fila_unica() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.config_costos) then
      raise exception 'config_costos es una fila única de parámetros: ya existe y solo se actualiza';
    end if;
    return new;
  end if;
  raise exception 'config_costos es una fila única de parámetros: % no permitido', tg_op;
end;
$$;

drop trigger if exists config_costos_sin_insert_extra on public.config_costos;
create trigger config_costos_sin_insert_extra
  before insert on public.config_costos
  for each row execute function app.config_costos_fila_unica();

drop trigger if exists config_costos_sin_delete on public.config_costos;
create trigger config_costos_sin_delete
  before delete on public.config_costos
  for each row execute function app.config_costos_fila_unica();

create or replace function app.config_costos_sellar_auditoria() returns trigger
language plpgsql as $$
begin
  new.id := old.id;
  new.updated_at := now();
  new.actualizado_por := coalesce(
    (select u.id from public.usuario u where u.auth_uid = app.uid()),
    old.actualizado_por
  );
  return new;
end;
$$;

drop trigger if exists config_costos_sella_auditoria on public.config_costos;
create trigger config_costos_sella_auditoria
  before update on public.config_costos
  for each row execute function app.config_costos_sellar_auditoria();

-- ---------------------------------------------------------------------
-- 3) Auditoría append-only de cambios en configuración de costos e
--    interruptores de funcionalidades.
-- ---------------------------------------------------------------------
create table if not exists public.auditoria_config_costos (
  id            uuid primary key default gen_random_uuid(),
  origen        text not null check (origen in ('config_costos', 'config_negocio')),
  usuario_id    uuid references public.usuario(id),
  cambios_json  jsonb not null,
  created_at    timestamptz not null default now()
);

comment on table public.auditoria_config_costos is
  'Bitácora append-only de cambios en umbrales de config_costos e interruptores de módulos en config_negocio. Solo lectura Administradora.';

alter table public.auditoria_config_costos enable row level security;

drop policy if exists auditoria_config_costos_select on public.auditoria_config_costos;
create policy auditoria_config_costos_select on public.auditoria_config_costos for select
  using (app.es_administradora());

grant select on public.auditoria_config_costos to authenticated;

create or replace function app.bloquear_edicion_auditoria_costos() returns trigger
language plpgsql as $$
begin
  raise exception 'auditoria_config_costos es inmutable: % no permitido', tg_op;
end;
$$;

drop trigger if exists auditoria_config_costos_sin_update on public.auditoria_config_costos;
create trigger auditoria_config_costos_sin_update
  before update on public.auditoria_config_costos
  for each row execute function app.bloquear_edicion_auditoria_costos();

drop trigger if exists auditoria_config_costos_sin_delete on public.auditoria_config_costos;
create trigger auditoria_config_costos_sin_delete
  before delete on public.auditoria_config_costos
  for each row execute function app.bloquear_edicion_auditoria_costos();

create or replace function app.registrar_auditoria_config_costos() returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if row(
    old.margen_objetivo_pct,
    old.margen_rojo_pct,
    old.varianza_aceptable_pct,
    old.varianza_alerta_pct,
    old.cobertura_minima_conteo_pct,
    old.supuesto_costo_diario,
    old.minimo_rendimiento_declarado_pct
  ) is distinct from row(
    new.margen_objetivo_pct,
    new.margen_rojo_pct,
    new.varianza_aceptable_pct,
    new.varianza_alerta_pct,
    new.cobertura_minima_conteo_pct,
    new.supuesto_costo_diario,
    new.minimo_rendimiento_declarado_pct
  ) then
    insert into public.auditoria_config_costos (origen, usuario_id, cambios_json)
    values (
      'config_costos',
      new.actualizado_por,
      jsonb_build_object(
        'antes', jsonb_build_object(
          'margen_objetivo_pct', old.margen_objetivo_pct,
          'margen_rojo_pct', old.margen_rojo_pct,
          'varianza_aceptable_pct', old.varianza_aceptable_pct,
          'varianza_alerta_pct', old.varianza_alerta_pct,
          'cobertura_minima_conteo_pct', old.cobertura_minima_conteo_pct,
          'supuesto_costo_diario', old.supuesto_costo_diario,
          'minimo_rendimiento_declarado_pct', old.minimo_rendimiento_declarado_pct
        ),
        'despues', jsonb_build_object(
          'margen_objetivo_pct', new.margen_objetivo_pct,
          'margen_rojo_pct', new.margen_rojo_pct,
          'varianza_aceptable_pct', new.varianza_aceptable_pct,
          'varianza_alerta_pct', new.varianza_alerta_pct,
          'cobertura_minima_conteo_pct', new.cobertura_minima_conteo_pct,
          'supuesto_costo_diario', new.supuesto_costo_diario,
          'minimo_rendimiento_declarado_pct', new.minimo_rendimiento_declarado_pct
        )
      )
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_auditoria_config_costos on public.config_costos;
create trigger trg_auditoria_config_costos
  after update on public.config_costos
  for each row execute function app.registrar_auditoria_config_costos();

create or replace function app.registrar_auditoria_flags_negocio() returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if row(
    old.conteo_stock_habilitado,
    old.recetas_habilitado,
    old.compras_encargada_habilitado
  ) is distinct from row(
    new.conteo_stock_habilitado,
    new.recetas_habilitado,
    new.compras_encargada_habilitado
  ) then
    insert into public.auditoria_config_costos (origen, usuario_id, cambios_json)
    values (
      'config_negocio',
      new.actualizado_por,
      jsonb_build_object(
        'antes', jsonb_build_object(
          'conteo_stock_habilitado', old.conteo_stock_habilitado,
          'recetas_habilitado', old.recetas_habilitado,
          'compras_encargada_habilitado', old.compras_encargada_habilitado
        ),
        'despues', jsonb_build_object(
          'conteo_stock_habilitado', new.conteo_stock_habilitado,
          'recetas_habilitado', new.recetas_habilitado,
          'compras_encargada_habilitado', new.compras_encargada_habilitado
        )
      )
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_auditoria_flags_negocio on public.config_negocio;
create trigger trg_auditoria_flags_negocio
  after update on public.config_negocio
  for each row execute function app.registrar_auditoria_flags_negocio();

-- ---------------------------------------------------------------------
-- 4) Unidad base en insumo (g, ml, unidad) y tabla de conversiones
-- ---------------------------------------------------------------------
-- La vista app.v_consumo_real_insumo (creada en 0030) depende de
-- insumo.costo_promedio y compra_insumo.cantidad; Postgres exige
-- soltarla antes de ampliar su precisión y recrearla enseguida.
drop view if exists app.v_consumo_real_insumo;

-- Ampliar precisión antes de escalar por 1000: evita redondeo al dividir
-- costo_promedio por 1000 (preserva cantidad_total * costo_promedio).
alter table public.insumo
  alter column costo_promedio type numeric(14, 6),
  alter column cantidad_total type numeric(14, 4);

alter table public.insumo
  add column if not exists unidad_base text not null default 'unidad'
    check (unidad_base in ('g', 'ml', 'unidad'));

comment on column public.insumo.unidad_base is
  'Unidad base del insumo para PMP, recetas y stock derivado: g, ml o unidad.';

alter table public.compra_insumo
  alter column cantidad type numeric(14, 4),
  add column if not exists unidad_compra      text,
  add column if not exists cantidad_compra    numeric(12, 4) check (cantidad_compra is null or cantidad_compra > 0),
  add column if not exists factor_conversion  numeric(12, 4) check (factor_conversion is null or factor_conversion > 0);

comment on column public.compra_insumo.cantidad is
  'Cantidad comprada expresada en insumo.unidad_base (es la cantidad que usa el trigger PMP).';
comment on column public.compra_insumo.unidad_compra is
  'Unidad en que se compró originalmente (ej. kg, caja, saco, litro).';
comment on column public.compra_insumo.cantidad_compra is
  'Cantidad en unidad_compra antes de aplicar factor_conversion.';
comment on column public.compra_insumo.factor_conversion is
  'Factor aplicado: cantidad = cantidad_compra * factor_conversion.';

-- Actualizar trigger PMP para usar la precisión ampliada numeric(14, 6) / numeric(14, 4)
create or replace function app.recalcular_costo_promedio() returns trigger
language plpgsql as $$
declare
  v_cantidad_previa numeric(14, 4);
  v_costo_previo    numeric(14, 6);
  v_nueva_cantidad  numeric(14, 4);
  v_nuevo_costo     numeric(14, 6);
begin
  select cantidad_total, costo_promedio into v_cantidad_previa, v_costo_previo
  from public.insumo where id = new.insumo_id
  for update;

  v_nueva_cantidad := v_cantidad_previa + new.cantidad;
  v_nuevo_costo := case
    when v_nueva_cantidad = 0 then 0
    else ((v_cantidad_previa * v_costo_previo) + new.monto_total) / v_nueva_cantidad
  end;

  update public.insumo
     set cantidad_total = v_nueva_cantidad,
         costo_promedio = v_nuevo_costo
   where id = new.insumo_id;

  return new;
end;
$$;

-- Migración de datos existentes IDEMPOTENTE, preservando cantidad_total * costo_promedio:
-- Solo escala insumos cuya `unidad_base` aún es `'unidad'` (no migrados todavía).
-- 4a) Insumos en kg -> unidad_base = 'g' (factor 1000)
update public.compra_insumo ci
   set unidad_compra     = coalesce(ci.unidad_compra, i.unidad_medida),
       cantidad_compra   = coalesce(ci.cantidad_compra, ci.cantidad),
       factor_conversion = coalesce(ci.factor_conversion, 1000),
       cantidad          = ci.cantidad * 1000
  from public.insumo i
 where ci.insumo_id = i.id
   and i.unidad_base = 'unidad'
   and ci.factor_conversion is null
   and lower(btrim(i.unidad_medida)) in ('kg', 'kilo', 'kilos', 'kilogramo', 'kilogramos');

update public.insumo
   set unidad_base    = 'g',
       cantidad_total = cantidad_total * 1000,
       costo_promedio = costo_promedio / 1000
 where unidad_base = 'unidad'
   and lower(btrim(unidad_medida)) in ('kg', 'kilo', 'kilos', 'kilogramo', 'kilogramos');

-- 4b) Insumos en litros -> unidad_base = 'ml' (factor 1000)
update public.compra_insumo ci
   set unidad_compra     = coalesce(ci.unidad_compra, i.unidad_medida),
       cantidad_compra   = coalesce(ci.cantidad_compra, ci.cantidad),
       factor_conversion = coalesce(ci.factor_conversion, 1000),
       cantidad          = ci.cantidad * 1000
  from public.insumo i
 where ci.insumo_id = i.id
   and i.unidad_base = 'unidad'
   and ci.factor_conversion is null
   and lower(btrim(i.unidad_medida)) in ('l', 'lt', 'lts', 'litro', 'litros');

update public.insumo
   set unidad_base    = 'ml',
       cantidad_total = cantidad_total * 1000,
       costo_promedio = costo_promedio / 1000
 where unidad_base = 'unidad'
   and lower(btrim(unidad_medida)) in ('l', 'lt', 'lts', 'litro', 'litros');

-- 4c) Insumos ya en gramos o mililitros (factor 1)
update public.insumo
   set unidad_base = 'g'
 where unidad_base = 'unidad'
   and lower(btrim(unidad_medida)) in ('g', 'gr', 'grs', 'gramo', 'gramos');

update public.insumo
   set unidad_base = 'ml'
 where unidad_base = 'unidad'
   and lower(btrim(unidad_medida)) in ('ml', 'cc', 'mililitro', 'mililitros');

-- 4d) Rellenar trazabilidad en compras que quedaron sin unidad_compra (factor 1)
update public.compra_insumo ci
   set unidad_compra     = i.unidad_medida,
       cantidad_compra   = ci.cantidad,
       factor_conversion = 1
  from public.insumo i
 where ci.insumo_id = i.id
   and ci.unidad_compra is null;

-- Tabla de factores de conversión por insumo (ej. saco -> 25000 g, caja -> 12000 ml)
create table if not exists public.insumo_unidad_conversion (
  id                uuid primary key default gen_random_uuid(),
  insumo_id         uuid not null references public.insumo(id) on delete cascade,
  unidad_compra     text not null check (btrim(unidad_compra) <> ''),
  factor_a_base     numeric(12, 4) not null check (factor_a_base > 0),
  creado_por        uuid not null references public.usuario(id),
  uuid_idempotente  uuid not null unique,
  created_at        timestamptz not null default now()
);

create unique index if not exists insumo_unidad_conversion_unica
  on public.insumo_unidad_conversion (insumo_id, lower(btrim(unidad_compra)));

comment on table public.insumo_unidad_conversion is
  'Factores de conversión definidos por insumo (unidad_compra -> insumo.unidad_base). Exclusiva de Administradora por Decisión E.';

alter table public.insumo_unidad_conversion enable row level security;

drop policy if exists insumo_unidad_conversion_admin_only on public.insumo_unidad_conversion;
create policy insumo_unidad_conversion_admin_only on public.insumo_unidad_conversion for all
  using (app.es_administradora()) with check (app.es_administradora());

grant select, insert, update on public.insumo_unidad_conversion to authenticated;

-- Recrear vista app.v_consumo_real_insumo (definición de 0030) sobre las
-- columnas ya ampliadas.
create or replace view app.v_consumo_real_insumo
with (security_invoker = true) as
with conteos as (
  select m.insumo_id,
         m.fecha,
         m.cantidad,
         row_number() over (
           partition by m.insumo_id
           order by m.fecha desc, m.created_at desc
         ) as rn
  from public.movimiento_stock m
  where m.tipo = 'conteo'
),
pares as (
  select actual.insumo_id,
         anterior.fecha    as fecha_anterior,
         anterior.cantidad as cantidad_anterior,
         actual.fecha      as fecha_actual,
         actual.cantidad   as cantidad_actual
  from conteos actual
  join conteos anterior
    on anterior.insumo_id = actual.insumo_id
   and anterior.rn = 2
  where actual.rn = 1
)
select p.insumo_id,
       i.nombre,
       i.unidad_medida,
       i.costo_promedio,
       p.fecha_anterior,
       p.fecha_actual,
       p.cantidad_anterior,
       p.cantidad_actual,
       coalesce(c.compras, 0) as compras_periodo,
       (p.cantidad_anterior + coalesce(c.compras, 0) - p.cantidad_actual) as consumo_real,
       round(
         (p.cantidad_anterior + coalesce(c.compras, 0) - p.cantidad_actual) * i.costo_promedio,
         2
       ) as costo_real_medido
  from pares p
  join public.insumo i on i.id = p.insumo_id
  left join lateral (
    select sum(ci.cantidad) as compras
      from public.compra_insumo ci
     where ci.insumo_id = p.insumo_id
       and ci.fecha >  p.fecha_anterior
       and ci.fecha <= p.fecha_actual
  ) c on true;

grant select on app.v_consumo_real_insumo to authenticated;

comment on view app.v_consumo_real_insumo is
  'Reporte/verificación: consumo real por insumo entre sus dos conteos más recientes. No se replica a los celulares; la app calcula lo mismo desde la réplica local para funcionar sin señal.';

-- ---------------------------------------------------------------------
-- 5) Replicación lógica para PowerSync (idempotente)
-- ---------------------------------------------------------------------
alter table public.config_costos replica identity full;

do $$
begin
  alter publication powersync add table public.config_costos;
exception when duplicate_object then
  null;
end $$;

do $$
begin
  alter publication powersync add table public.insumo_unidad_conversion;
exception when duplicate_object then
  null;
end $$;

commit;
