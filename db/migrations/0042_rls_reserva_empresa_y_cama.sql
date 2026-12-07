-- =====================================================================
-- Migración 0042 — Fase 3 (puntos A y B):
--   A. Restringir INSERT y UPDATE en `public.reserva` con
--      `tipo_cliente = 'empresa'` al perfil Gestión (`app.es_administradora()`),
--      manteniendo lectura para ambos perfiles y escritura de reservas
--      de turistas para Día a día.
--      - `reserva_update` usa `using (app.rol() is not null)` y
--        `with check (app.es_administradora() or (app.rol() is not null and tipo_cliente = 'turista'))`
--        para que cualquier intento de Día a día de editar una reserva
--        de empresa falle explícitamente con 42501 (en vez de UPDATE 0)
--        y para que `SELECT ... FOR UPDATE` en check-in funcione.
--      - `app.validar_reserva_antes_checkin()` y `app.checkout_dispara_aseo()`
--        se ejecutan como `security definer` para que Día a día pueda
--        registrar check-in y check-out de trabajadores de empresa.
--   B. Restringir INSERT y UPDATE en `public.cama` al perfil Gestión,
--      manteniendo SELECT para ambos perfiles.
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

-- A1) RLS en public.reserva
drop policy if exists reserva_rw on public.reserva;
drop policy if exists reserva_select on public.reserva;
drop policy if exists reserva_insert on public.reserva;
drop policy if exists reserva_update on public.reserva;

create policy reserva_select on public.reserva
  for select using (app.rol() is not null);

create policy reserva_insert on public.reserva
  for insert with check (
    app.es_administradora()
    or (app.rol() is not null and tipo_cliente = 'turista')
  );

create policy reserva_update on public.reserva
  for update using (app.rol() is not null)
  with check (
    app.es_administradora()
    or (app.rol() is not null and tipo_cliente = 'turista')
  );

-- A2) Triggers de check-in y check-out: security definer para que Día a día
-- pueda operar llegada y salida de trabajadores de empresa sin permiso de
-- escritura directa sobre reservas de empresa.
create or replace function app.validar_reserva_antes_checkin() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, app
as $$
declare v_estado public.estado_reserva;
begin
  select estado into v_estado from public.reserva where id = new.reserva_id for update;
  if v_estado is distinct from 'confirmada'::public.estado_reserva then
    raise exception 'Esta reserva no está confirmada. Revisa si fue cancelada.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function app.checkout_dispara_aseo() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, app
as $$
declare
  v_habitacion_id uuid;
begin
  select h.id into v_habitacion_id
  from public.checkin ci
  join public.reserva r on r.id = ci.reserva_id
  join public.cama c on c.id = r.cama_id
  join public.habitacion h on h.id = c.habitacion_id
  where ci.id = new.checkin_id;

  update public.habitacion
     set estado = 'en_aseo', updated_at = now()
   where id = v_habitacion_id;

  update public.reserva
     set estado = 'finalizada', fecha_fin = (new.fecha_hora at time zone 'America/Santiago')::date
   where id = (select reserva_id from public.checkin where id = new.checkin_id);

  return new;
end;
$$;

-- B) RLS en public.cama
drop policy if exists cama_rw on public.cama;
drop policy if exists cama_select on public.cama;
drop policy if exists cama_admin_insert on public.cama;
drop policy if exists cama_admin_update on public.cama;

create policy cama_select on public.cama
  for select using (app.rol() is not null);

create policy cama_admin_insert on public.cama
  for insert with check (app.es_administradora());

create policy cama_admin_update on public.cama
  for update using (app.es_administradora())
  with check (app.es_administradora());

notify pgrst, 'reload schema';
commit;
