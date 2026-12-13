-- =====================================================================
-- Migración 0043 — Vigencia de costos, declaración de semana sin compras
-- y validación de fecha futura en compra_insumo:
--   1. Tabla append-only `public.declaracion_sin_compras` (solo Gestión):
--      permite confirmar explícitamente que no hubo compras en una semana
--      sin inventar compras en $0.
--   2. Trigger `app.validar_fecha_compra_insumo()` en `public.compra_insumo`:
--      rechaza compras nuevas con fecha futura en zona horaria
--      America/Santiago sin invalidar datos históricos ya cargados
--      (mismo efecto no retroactivo que NOT VALID; Postgres no permite
--      now() dentro de CHECK por ser función STABLE).
--   3. RLS exclusivo de Gestión y publicación lógica para PowerSync.
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

-- 1) Tabla append-only declaracion_sin_compras
create table if not exists public.declaracion_sin_compras (
  id                uuid primary key default gen_random_uuid(),
  fecha_desde       date not null,
  fecha_hasta       date not null,
  registrado_por    uuid not null references public.usuario(id),
  uuid_idempotente  uuid not null unique,
  created_at        timestamptz not null default now(),
  constraint declaracion_sin_compras_fechas_coherentes check (fecha_hasta >= fecha_desde)
);

create index if not exists idx_declaracion_sin_compras_hasta
  on public.declaracion_sin_compras (fecha_hasta desc);

comment on table public.declaracion_sin_compras is
  'Confirmación explícita e inmutable del perfil Gestión de que no hubo compras en un rango de fechas (evita falsos avisos de margen provisional sin inventar compras en $0).';

-- Validación de fecha no futura en declaracion_sin_compras
create or replace function app.validar_declaracion_sin_compras() returns trigger
language plpgsql
set search_path = pg_catalog, public, app
as $$
declare
  v_hoy date := (now() at time zone 'America/Santiago')::date;
begin
  if new.fecha_hasta > v_hoy then
    raise exception 'La fecha de la declaración no puede ser futura.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validar_declaracion_sin_compras on public.declaracion_sin_compras;
create trigger trg_validar_declaracion_sin_compras
  before insert on public.declaracion_sin_compras
  for each row execute function app.validar_declaracion_sin_compras();

-- Inmutabilidad (append-only): sin UPDATE ni DELETE
create or replace function app.declaracion_sin_compras_inmutable() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception 'Las declaraciones de semana sin compras son inmutables.'
    using errcode = '23514';
end;
$$;

drop trigger if exists trg_declaracion_sin_compras_inmutable on public.declaracion_sin_compras;
create trigger trg_declaracion_sin_compras_inmutable
  before update or delete on public.declaracion_sin_compras
  for each row execute function app.declaracion_sin_compras_inmutable();

-- RLS: solo Gestión (administradora)
alter table public.declaracion_sin_compras enable row level security;

drop policy if exists declaracion_sin_compras_admin_select on public.declaracion_sin_compras;
drop policy if exists declaracion_sin_compras_admin_insert on public.declaracion_sin_compras;

create policy declaracion_sin_compras_admin_select on public.declaracion_sin_compras
  for select using (app.es_administradora());

create policy declaracion_sin_compras_admin_insert on public.declaracion_sin_compras
  for insert with check (app.es_administradora());

revoke all on public.declaracion_sin_compras from public, anon;
grant select, insert on public.declaracion_sin_compras to authenticated;

-- Publicación lógica PowerSync (idempotente)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'powersync')
     and not exists (
       select 1
         from pg_publication_tables
        where pubname = 'powersync'
          and schemaname = 'public'
          and tablename = 'declaracion_sin_compras'
     ) then
    execute 'alter publication powersync add table public.declaracion_sin_compras';
  end if;
end;
$$;

-- 2) Bloquear fecha futura en nuevas filas de compra_insumo (no retroactivo)
create or replace function app.validar_fecha_compra_insumo() returns trigger
language plpgsql
set search_path = pg_catalog, public, app
as $$
declare
  v_hoy date := (now() at time zone 'America/Santiago')::date;
begin
  if new.fecha > v_hoy then
    raise exception 'La fecha de la compra no puede ser futura.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validar_fecha_compra_insumo on public.compra_insumo;
create trigger trg_validar_fecha_compra_insumo
  before insert on public.compra_insumo
  for each row execute function app.validar_fecha_compra_insumo();

notify pgrst, 'reload schema';
commit;
