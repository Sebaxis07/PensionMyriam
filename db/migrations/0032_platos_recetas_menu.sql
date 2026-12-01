-- =====================================================================
-- Migración 0032 — Fase 2 (Costos, Stock, Recetas y Márgenes v2):
--   1. Catálogo de platos (`plato`), con a lo sumo un plato estándar
--      activo por tipo de comida.
--   2. Recetas versionadas append-only (`receta_version`, `receta_item`),
--      exclusivas de la Administradora. `vigente_desde` acepta hoy o
--      fechas pasadas y rechaza fechas futuras.
--   3. Menú del día append-only (`menu_dia`), operable por ambos roles.
--      `fecha` y `created_at` se calculan en el celular al tocar para
--      convergencia offline determinista (desempate por uuid_idempotente).
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1) Catálogo de platos (sin precios: ambos roles leen; solo Admin escribe)
-- ---------------------------------------------------------------------
create table if not exists public.plato (
  id                uuid primary key default gen_random_uuid(),
  nombre            text not null check (btrim(nombre) <> ''),
  tipo_comida       text not null check (tipo_comida in ('desayuno', 'almuerzo', 'cena', 'colacion')),
  activo            boolean not null default true,
  es_estandar       boolean not null default false,
  creado_por        uuid not null references public.usuario(id),
  uuid_idempotente  uuid not null unique,
  created_at        timestamptz not null default now()
);

create unique index if not exists plato_estandar_unico_por_tipo
  on public.plato (tipo_comida)
  where (es_estandar and activo);

comment on table public.plato is
  'Catálogo de platos por tipo de comida. Sin precios: se replica a los dos celulares; solo la Administradora lo administra.';

alter table public.plato enable row level security;

drop policy if exists plato_select on public.plato;
create policy plato_select on public.plato for select
  using (app.rol() is not null);

drop policy if exists plato_admin_insert on public.plato;
create policy plato_admin_insert on public.plato for insert
  with check (app.es_administradora());

drop policy if exists plato_admin_update on public.plato;
create policy plato_admin_update on public.plato for update
  using (app.es_administradora()) with check (app.es_administradora());

grant select, insert, update on public.plato to authenticated;

-- ---------------------------------------------------------------------
-- 2) Recetas versionadas (append-only, SOLO Administradora)
-- ---------------------------------------------------------------------
create table if not exists public.receta_version (
  id                uuid primary key default gen_random_uuid(),
  plato_id          uuid not null references public.plato(id),
  vigente_desde     date not null default (now() at time zone 'America/Santiago')::date
                      check (vigente_desde <= (now() at time zone 'America/Santiago')::date),
  creado_por        uuid not null references public.usuario(id),
  uuid_idempotente  uuid not null unique,
  created_at        timestamptz not null default now()
);

create index if not exists receta_version_plato_vigencia_idx
  on public.receta_version (plato_id, vigente_desde desc, created_at desc);

comment on table public.receta_version is
  'Versiones inmutables (append-only) de la receta de un plato. Editar una receta crea una versión nueva sin alterar días pasados. Solo Administradora.';

create table if not exists public.receta_item (
  id                uuid primary key default gen_random_uuid(),
  version_id        uuid not null references public.receta_version(id),
  insumo_id         uuid not null references public.insumo(id),
  cantidad_neta     numeric(14, 4) not null check (cantidad_neta > 0),
  merma_pct         numeric(5, 2) not null default 0 check (merma_pct >= 0 and merma_pct < 100),
  uuid_idempotente  uuid not null unique,
  unique (version_id, insumo_id)
);

comment on table public.receta_item is
  'Ingredientes de una versión de receta (cantidad neta en insumo.unidad_base y merma % opcional). Inmutable y solo Administradora.';

-- Inmutabilidad (triggers sin_update / sin_delete)
create or replace function app.bloquear_edicion_receta() returns trigger
language plpgsql as $$
begin
  raise exception '% es inmutable (append-only): cree una nueva versión de receta en vez de %', tg_table_name, tg_op;
end;
$$;

drop trigger if exists receta_version_sin_update on public.receta_version;
create trigger receta_version_sin_update
  before update on public.receta_version
  for each row execute function app.bloquear_edicion_receta();

drop trigger if exists receta_version_sin_delete on public.receta_version;
create trigger receta_version_sin_delete
  before delete on public.receta_version
  for each row execute function app.bloquear_edicion_receta();

drop trigger if exists receta_item_sin_update on public.receta_item;
create trigger receta_item_sin_update
  before update on public.receta_item
  for each row execute function app.bloquear_edicion_receta();

drop trigger if exists receta_item_sin_delete on public.receta_item;
create trigger receta_item_sin_delete
  before delete on public.receta_item
  for each row execute function app.bloquear_edicion_receta();

-- RLS + Grants (SOLO Administradora, sin UPDATE ni DELETE)
alter table public.receta_version enable row level security;
alter table public.receta_item enable row level security;

drop policy if exists receta_version_admin_select on public.receta_version;
create policy receta_version_admin_select on public.receta_version for select
  using (app.es_administradora());

drop policy if exists receta_version_admin_insert on public.receta_version;
create policy receta_version_admin_insert on public.receta_version for insert
  with check (app.es_administradora());

drop policy if exists receta_item_admin_select on public.receta_item;
create policy receta_item_admin_select on public.receta_item for select
  using (app.es_administradora());

drop policy if exists receta_item_admin_insert on public.receta_item;
create policy receta_item_admin_insert on public.receta_item for insert
  with check (app.es_administradora());

grant select, insert on public.receta_version to authenticated;
grant select, insert on public.receta_item to authenticated;

-- ---------------------------------------------------------------------
-- 3) Menú del día (append-only, ambos roles leen e insertan)
--    `fecha` y `created_at` los manda el celular al momento del toque
--    para que dos celulares offline converjan por hora real del toque
--    y desempate por `uuid_idempotente`, no por orden de llegada.
-- ---------------------------------------------------------------------
create table if not exists public.menu_dia (
  id                uuid primary key default gen_random_uuid(),
  fecha             date not null,
  tipo_comida       text not null check (tipo_comida in ('desayuno', 'almuerzo', 'cena', 'colacion')),
  plato_id          uuid not null references public.plato(id),
  registrado_por    uuid not null references public.usuario(id),
  uuid_idempotente  uuid not null unique,
  created_at        timestamptz not null
);

create index if not exists menu_dia_fecha_tipo_idx
  on public.menu_dia (fecha desc, tipo_comida, created_at desc, uuid_idempotente desc);

comment on table public.menu_dia is
  'Registro append-only del plato servido cada día y tipo de comida. Vale la última fila por (created_at desc, uuid_idempotente desc).';

create or replace function app.bloquear_edicion_menu_dia() returns trigger
language plpgsql as $$
begin
  raise exception 'menu_dia es inmutable (append-only): registre una nueva elección en vez de %', tg_op;
end;
$$;

drop trigger if exists menu_dia_sin_update on public.menu_dia;
create trigger menu_dia_sin_update
  before update on public.menu_dia
  for each row execute function app.bloquear_edicion_menu_dia();

drop trigger if exists menu_dia_sin_delete on public.menu_dia;
create trigger menu_dia_sin_delete
  before delete on public.menu_dia
  for each row execute function app.bloquear_edicion_menu_dia();

alter table public.menu_dia enable row level security;

drop policy if exists menu_dia_select on public.menu_dia;
create policy menu_dia_select on public.menu_dia for select
  using (app.rol() is not null);

drop policy if exists menu_dia_insert on public.menu_dia;
create policy menu_dia_insert on public.menu_dia for insert
  with check (
    app.rol() is not null
    and registrado_por in (
      select u.id from public.usuario u where u.auth_uid = app.uid()
    )
  );

grant select, insert on public.menu_dia to authenticated;

-- ---------------------------------------------------------------------
-- 4) Replicación lógica para PowerSync (idempotente)
-- ---------------------------------------------------------------------
do $$
begin
  alter publication powersync add table public.plato;
exception when duplicate_object then
  null;
end $$;

do $$
begin
  alter publication powersync add table public.menu_dia;
exception when duplicate_object then
  null;
end $$;

do $$
begin
  alter publication powersync add table public.receta_version;
exception when duplicate_object then
  null;
end $$;

do $$
begin
  alter publication powersync add table public.receta_item;
exception when duplicate_object then
  null;
end $$;

commit;
