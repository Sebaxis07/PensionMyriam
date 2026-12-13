-- =====================================================================
-- Migración 0037: desactivar y reactivar cuentas (plan ante pérdida o
-- robo del celular).
--
-- Problema que resuelve: hasta ahora la única forma de cortar el acceso
-- de una cuenta era entrar por SSH al servidor. Después de la entrega el
-- equipo de desarrollo no estará, así que la clienta no podía resolver
-- sola el robo de un celular.
--
-- Por qué NO basta con bloquear al usuario en GoTrue: el token de acceso
-- dura 7 días (GOTRUE_JWT_EXP) y PostgREST y PowerSync solo validan su
-- firma, no consultan la sesión. Un celular robado seguiría leyendo y
-- escribiendo hasta una semana. Además el bucket `operacion` de
-- PowerSync era global (cualquier token válido recibía la nómina con
-- nombre y RUT). Por eso el corte vive en NUESTRA base de datos:
--
--   1. `usuario.activa`: `app.rol()` devuelve NULL para una cuenta
--      inactiva, y toda la RLS (97 usos) niega al instante, aunque el
--      token siga vigente.
--   2. Las reglas de PowerSync filtran por cuenta activa
--      (infra/powersync/config.yaml), así que deja de recibir datos.
--   3. Además se bloquea la cuenta en GoTrue y se borran sus sesiones,
--      para que no pueda renovar el token ni volver a iniciar sesión.
--
-- Límite que NO se puede resolver desde el servidor: los datos que el
-- celular ya tenía guardados siguen ahí hasta que vuelva a tener señal.
-- La app lo cubre borrando la base local al detectar la desactivación
-- (app/src/features/usuarios/useCuentaActiva.ts).
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Estado de la cuenta
-- ---------------------------------------------------------------------
alter table public.usuario add column if not exists activa boolean not null default true;
alter table public.usuario add column if not exists desactivada_en timestamptz;
alter table public.usuario add column if not exists desactivada_por uuid references public.usuario(id);

-- ---------------------------------------------------------------------
-- 2. app.rol(): una cuenta inactiva no tiene rol
--    Es la compuerta central de la RLS: toda policy que pregunta por
--    app.rol() / app.es_administradora() deja de dar acceso.
-- ---------------------------------------------------------------------
create or replace function app.rol() returns text
language sql stable as $$
  select u.rol::text
  from public.usuario u
  where u.auth_uid = app.uid()
    and u.activa
$$;

-- ---------------------------------------------------------------------
-- 3. Desactivar una cuenta
-- ---------------------------------------------------------------------
create or replace function public.desactivar_cuenta_usuario(p_usuario_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, extensions, app
as $fn$
declare
  v_obj public.usuario%rowtype;
  v_yo uuid;
  -- Mismo criterio que crear_cuenta_usuario (0017): mantenimiento = sin
  -- JWT en vuelo y sesión abierta con un rol de superusuario. Cubre el
  -- caso en que la Administradora misma perdió el celular y alguien con
  -- acceso al servidor tiene que actuar.
  v_es_mantenimiento boolean :=
    coalesce(nullif(current_setting('request.jwt.claims', true), ''), '') = ''
    and session_user in ('postgres', 'supabase_admin');
begin
  if not v_es_mantenimiento and not coalesce(app.es_administradora(), false) then
    raise exception 'Solo la Administradora tiene autorización para desactivar cuentas.'
      using errcode = '42501';
  end if;

  select * into v_obj from public.usuario where id = p_usuario_id for update;
  if not found then
    raise exception 'No existe la cuenta indicada.' using errcode = '22023';
  end if;

  v_yo := (select u.id from public.usuario u where u.auth_uid = app.uid());

  if not v_es_mantenimiento and v_obj.id = v_yo then
    raise exception 'No puedes desactivar tu propia cuenta.' using errcode = '22023';
  end if;

  -- Idempotente: pedirlo dos veces no es un error.
  if not v_obj.activa then
    return jsonb_build_object('usuario_id', v_obj.id, 'ya_estaba_inactiva', true);
  end if;

  if v_obj.rol = 'administradora'
     and not exists (
       select 1 from public.usuario u
        where u.rol = 'administradora' and u.activa and u.id <> v_obj.id
     ) then
    raise exception 'No se puede desactivar a la última Administradora activa.'
      using errcode = '22023';
  end if;

  update public.usuario
     set activa = false,
         desactivada_en = now(),
         desactivada_por = v_yo
   where id = v_obj.id;

  -- GoTrue: bloquear el inicio de sesión y la renovación del token.
  -- Fecha lejana en vez de 'infinity', que el cliente Go de GoTrue puede
  -- no saber leer.
  update auth.users
     set banned_until = now() + interval '100 years'
   where id = v_obj.auth_uid;

  -- Cerrar lo que ya estaba abierto. `user_id` se compara como texto
  -- porque su tipo varía entre versiones de GoTrue.
  delete from auth.refresh_tokens where user_id::text = v_obj.auth_uid::text;
  delete from auth.sessions where user_id = v_obj.auth_uid;

  return jsonb_build_object('usuario_id', v_obj.id, 'ya_estaba_inactiva', false);
end;
$fn$;

-- ---------------------------------------------------------------------
-- 4. Reactivar una cuenta (por si fue un error o apareció el celular)
-- ---------------------------------------------------------------------
create or replace function public.reactivar_cuenta_usuario(p_usuario_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, extensions, app
as $fn$
declare
  v_obj public.usuario%rowtype;
  v_es_mantenimiento boolean :=
    coalesce(nullif(current_setting('request.jwt.claims', true), ''), '') = ''
    and session_user in ('postgres', 'supabase_admin');
begin
  if not v_es_mantenimiento and not coalesce(app.es_administradora(), false) then
    raise exception 'Solo la Administradora tiene autorización para reactivar cuentas.'
      using errcode = '42501';
  end if;

  select * into v_obj from public.usuario where id = p_usuario_id for update;
  if not found then
    raise exception 'No existe la cuenta indicada.' using errcode = '22023';
  end if;

  if v_obj.activa then
    return jsonb_build_object('usuario_id', v_obj.id, 'ya_estaba_activa', true);
  end if;

  update public.usuario
     set activa = true, desactivada_en = null, desactivada_por = null
   where id = v_obj.id;

  update auth.users set banned_until = null where id = v_obj.auth_uid;

  return jsonb_build_object('usuario_id', v_obj.id, 'ya_estaba_activa', false);
end;
$fn$;

-- `public` (el pseudo-rol "todos") nunca debe poder ejecutarlas.
revoke all on function public.desactivar_cuenta_usuario(uuid) from public;
revoke all on function public.reactivar_cuenta_usuario(uuid) from public;
grant execute on function public.desactivar_cuenta_usuario(uuid) to authenticated;
grant execute on function public.reactivar_cuenta_usuario(uuid) to authenticated;

commit;
