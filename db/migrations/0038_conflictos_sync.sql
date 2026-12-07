-- =====================================================================
-- Migración 0038: Fase 1 de Revisión de Conflictos al Volver la Conexión
-- (reglas B05 y B06 — mejora propuesta por el equipo).
--
-- 1. Regla B05 ("gana el que ocurrió primero"):
--    - `habitacion` registra `mantencion_desde` y `mantencion_por` al
--      pasar a `en_mantencion`.
--    - Nunca se puede pasar a `en_mantencion` una pieza que ya está
--      `ocupada` o tiene un `checkin` activo (sin `checkout`) → rechazo
--      permanente (`23514`).
--    - Si la mantención sincronizó primero, pero llega un `checkin`
--      cuya `fecha_hora` es estrictamente anterior a `mantencion_desde`,
--      el ingreso ocurrió antes: se acepta el check-in, la pieza pasa a
--      `ocupada` y se genera un aviso amarillo en `aviso_conflicto` para
--      quien marcó la mantención (`mantencion_por`).
--    - Si el `checkin` ocurrió al mismo tiempo o después de la
--      mantención, se rechaza igual que antes (`P0001`, compatible con
--      06_maquina_estados_habitacion.sql).
--
-- 2. Regla B06:
--    - Restricción de exclusión `reserva_no_solapa_trabajador` sobre
--      `reserva`: un mismo trabajador no puede tener dos reservas
--      confirmadas con fechas solapadas (`23P01`).
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Columnas de trazabilidad de mantención en `habitacion`
-- ---------------------------------------------------------------------
alter table public.habitacion
  add column if not exists mantencion_desde timestamptz,
  add column if not exists mantencion_por uuid references public.usuario(id);

create or replace function app.habitacion_sellar_mantencion() returns trigger
language plpgsql
set search_path = pg_catalog, public, app
as $$
begin
  if new.estado = 'en_mantencion' then
    new.mantencion_desde := coalesce(new.mantencion_desde, now());
    new.mantencion_por := coalesce(
      new.mantencion_por,
      (select u.id from public.usuario u where u.auth_uid = app.uid())
    );
  else
    new.mantencion_desde := null;
    new.mantencion_por := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_habitacion_sellar_mantencion on public.habitacion;
create trigger trg_habitacion_sellar_mantencion
  before insert or update on public.habitacion
  for each row execute function app.habitacion_sellar_mantencion();

-- ---------------------------------------------------------------------
-- 2. Tabla sincronizada `aviso_conflicto` (avisos amarillos del servidor)
-- ---------------------------------------------------------------------
create table if not exists public.aviso_conflicto (
  id                 uuid primary key default gen_random_uuid(),
  destinatario_id    uuid not null references public.usuario(id) on delete cascade,
  tipo               text not null,
  severidad          text not null default 'amarillo' check (severidad in ('amarillo', 'rojo')),
  habitacion_id      uuid references public.habitacion(id) on delete set null,
  habitacion_numero  int,
  fecha_hora         timestamptz not null default now(),
  resuelto           boolean not null default false,
  resuelto_en        timestamptz
);

create index if not exists aviso_conflicto_destinatario_idx
  on public.aviso_conflicto (destinatario_id, resuelto, fecha_hora desc);

alter table public.aviso_conflicto enable row level security;

drop policy if exists aviso_conflicto_select on public.aviso_conflicto;
create policy aviso_conflicto_select on public.aviso_conflicto for select
  using (
    destinatario_id = (
      select u.id from public.usuario u where u.auth_uid = app.uid() and u.activa
    )
  );

drop policy if exists aviso_conflicto_update on public.aviso_conflicto;
create policy aviso_conflicto_update on public.aviso_conflicto for update
  using (
    destinatario_id = (
      select u.id from public.usuario u where u.auth_uid = app.uid() and u.activa
    )
  )
  with check (
    destinatario_id = (
      select u.id from public.usuario u where u.auth_uid = app.uid() and u.activa
    )
  );

grant select, update on public.aviso_conflicto to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'powersync_replication') then
    grant select on public.aviso_conflicto to powersync_replication;
  end if;
end $$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'powersync')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'powersync'
         and schemaname = 'public'
         and tablename = 'aviso_conflicto'
     ) then
    execute 'alter publication powersync add table public.aviso_conflicto';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. Regla B05: proteger pieza con huésped activo y comparar horas
-- ---------------------------------------------------------------------
create or replace function app.impedir_salto_estado_habitacion() returns trigger
language plpgsql
set search_path = pg_catalog, public, app
as $$
begin
  if old.estado = 'ocupada' and new.estado = 'disponible' then
    raise exception 'una habitación Ocupada no puede pasar a Disponible sin Check-out y Aseo completado';
  end if;

  if new.estado = 'en_mantencion' and (
    old.estado = 'ocupada'
    or exists (
      select 1
      from public.checkin ci
      join public.reserva r on r.id = ci.reserva_id
      join public.cama c on c.id = r.cama_id
      where c.habitacion_id = new.id
        and not exists (
          select 1 from public.checkout co where co.checkin_id = ci.id
        )
    )
  ) then
    raise exception 'La pieza % tiene un huésped adentro y no se puede poner en mantención.', new.numero
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function app.checkin_ocupa_habitacion() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, app
as $$
declare
  v_habitacion_id     uuid;
  v_habitacion_numero int;
  v_estado            public.estado_habitacion;
  v_mantencion_desde  timestamptz;
  v_mantencion_por    uuid;
begin
  select h.id, h.numero, h.estado, h.mantencion_desde, h.mantencion_por
    into v_habitacion_id, v_habitacion_numero, v_estado, v_mantencion_desde, v_mantencion_por
  from public.cama c
  join public.habitacion h on h.id = c.habitacion_id
  join public.reserva r on r.cama_id = c.id
  where r.id = new.reserva_id
  for update of h;

  if v_estado = 'disponible' then
    update public.habitacion
       set estado = 'ocupada',
           updated_at = now()
     where id = v_habitacion_id;
    return new;
  end if;

  -- B05: "gana el que ocurrió primero". Si el ingreso se registró
  -- estrictamente antes de marcar mantención, el huésped ya estaba
  -- adentro: se acepta el check-in y se avisa en amarillo a quien
  -- marcó la mantención.
  if v_estado = 'en_mantencion'
     and v_mantencion_desde is not null
     and new.fecha_hora < v_mantencion_desde then
    update public.habitacion
       set estado = 'ocupada',
           motivo_mantencion = null,
           mantencion_desde = null,
           mantencion_por = null,
           updated_at = now()
     where id = v_habitacion_id;

    if v_mantencion_por is not null then
      insert into public.aviso_conflicto
        (destinatario_id, tipo, severidad, habitacion_id, habitacion_numero, fecha_hora)
      values
        (v_mantencion_por, 'mantencion_desplazada_por_checkin', 'amarillo', v_habitacion_id, v_habitacion_numero, now());
    end if;

    return new;
  end if;

  raise exception 'no se puede hacer check-in: la habitación no está Disponible (estado actual: %)', v_estado;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Regla B06: un trabajador no puede tener dos camas vigentes solapadas
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'reserva_no_solapa_trabajador'
      and conrelid = 'public.reserva'::regclass
  ) then
    alter table public.reserva
      add constraint reserva_no_solapa_trabajador
      exclude using gist (
        trabajador_id with =,
        daterange(fecha_inicio, coalesce(fecha_fin, 'infinity'::date), '[]') with &&
      ) where (estado = 'confirmada' and trabajador_id is not null);
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
