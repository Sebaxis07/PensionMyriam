-- =====================================================================
-- Migración 0047: rol único `administradora` (retiro del rol `encargada`).
--
-- En la Pensión Señora Myriam trabajan dos personas y las dos son
-- administradoras: María (la Administradora) y la señora Myriam (la
-- dueña del negocio). El rol `encargada` lo definió el equipo en el
-- diseño inicial, nunca existió en la operación real, y se retira.
--
-- Decisión de esquema: NO se recrea el tipo enum `public.rol_usuario`.
-- PostgreSQL no permite eliminar un valor de un enum existente (`ALTER
-- TYPE ... DROP VALUE` no existe) y recrearlo exigiría reescribir
-- todas las columnas, funciones y policies que dependen de él con
-- riesgo alto sobre una base con ledger inmutable. Por eso el valor
-- `'encargada'` permanece como valor muerto dentro del enum, y el
-- constraint CHECK `usuario_rol_unico (rol = 'administradora')` junto
-- con la validación de `public.crear_cuenta_usuario` impiden usarlo
-- en cualquier fila nueva o actualizada.
-- =====================================================================
begin;

-- 1. Promover cualquier fila preexistente (ej. bases de desarrollo o
--    instalaciones demo previas a esta migración) al rol único.
update public.usuario
   set rol = 'administradora'
 where rol = 'encargada';

-- 2. Impedir el uso del valor muerto `'encargada'` en la tabla `usuario`.
alter table public.usuario
  drop constraint if exists usuario_rol_unico;

alter table public.usuario
  add constraint usuario_rol_unico
  check (rol = 'administradora');

-- 3. Actualizar `public.crear_cuenta_usuario` conservando intactas la
--    autorización (0017) y la revisión de contraseñas filtradas (0035),
--    aceptando únicamente el rol `'administradora'`.
create or replace function public.crear_cuenta_usuario(
  p_email text,
  p_password text,
  p_nombre text,
  p_rol text
)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'auth', 'extensions', 'app'
as $function$
declare
  v_auth_uid uuid;
  v_usuario_id uuid;
  v_rol_enum rol_usuario;
  v_email_limpio text;
  v_nombre_limpio text;
  v_es_mantenimiento boolean :=
    coalesce(nullif(current_setting('request.jwt.claims', true), ''), '') = ''
    and session_user in ('postgres', 'supabase_admin');
begin
  -- 1. Autorización: facultad exclusiva de una administradora activa.
  if not v_es_mantenimiento and not coalesce(app.es_administradora(), false) then
    raise exception 'Solo la Administradora tiene autorización para crear nuevas cuentas.'
      using errcode = '42501';
  end if;

  -- 2. Limpieza y validación de parámetros
  v_email_limpio := lower(trim(p_email));
  v_nombre_limpio := trim(p_nombre);

  if v_email_limpio is null or v_email_limpio = '' or v_email_limpio not like '%@%.%' then
    raise exception 'Debe ingresar un correo electrónico válido.'
      using errcode = '22023';
  end if;

  -- HU-35: 12 caracteres, política propia del proyecto por sobre el
  -- mínimo de 8 de OWASP ASVS 5.0.
  if p_password is null or length(p_password) < 12 or btrim(p_password) = '' then
    raise exception 'La contraseña debe tener al menos 12 caracteres.'
      using errcode = '22023';
  end if;

  -- P-07 del Anexo 2 (control C-01) y caso CP-17 (migración 0035).
  if app.contrasena_es_filtrada(p_password) then
    raise exception 'Esa contraseña es demasiado conocida y aparece en listas de contraseñas filtradas. Elige otra, por ejemplo tres palabras que recuerdes seguidas.'
      using errcode = '22023';
  end if;

  if v_nombre_limpio is null or v_nombre_limpio = '' then
    raise exception 'Debe ingresar el nombre de la persona.'
      using errcode = '22023';
  end if;

  if p_rol is null or p_rol not in ('administradora') then
    raise exception 'Rol inválido. El único rol permitido es "administradora".'
      using errcode = '22023';
  end if;

  v_rol_enum := p_rol::rol_usuario;

  -- 3. Verificar si el correo ya existe
  select id into v_auth_uid from auth.users where email = v_email_limpio;
  if v_auth_uid is not null then
    raise exception 'Ya existe una cuenta registrada con el correo %', v_email_limpio
      using errcode = '23505';
  end if;

  -- 4. Insertar nuevo usuario en auth.users con hash bcrypt.
  v_auth_uid := gen_random_uuid();
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, confirmation_sent_at, confirmation_token,
    recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token,
    reauthentication_token, raw_app_meta_data, raw_user_meta_data,
    is_sso_user, is_anonymous, created_at, updated_at
  ) values (
    '00000000-0000-0000-0000-000000000000',
    v_auth_uid,
    'authenticated',
    'authenticated',
    v_email_limpio,
    extensions.crypt(p_password, extensions.gen_salt('bf')),
    now(), now(), '', '', '', '', '', '', '', '',
    jsonb_build_object('provider', 'email', 'providers', array['email']),
    jsonb_build_object('nombre', v_nombre_limpio),
    false, false, now(), now()
  );

  -- 5. Identidad para inicio de sesión por email (requerido por GoTrue)
  insert into auth.identities (
    provider_id, user_id, identity_data, provider,
    last_sign_in_at, created_at, updated_at
  ) values (
    v_auth_uid::text,
    v_auth_uid,
    jsonb_build_object('sub', v_auth_uid::text, 'email', v_email_limpio,
                       'email_verified', true, 'phone_verified', false),
    'email',
    now(), now(), now()
  );

  -- 6. Fila de aplicación (la que se replica a los celulares)
  v_usuario_id := gen_random_uuid();
  insert into public.usuario (id, auth_uid, rol, nombre, email)
  values (v_usuario_id, v_auth_uid, v_rol_enum, v_nombre_limpio, v_email_limpio);

  -- 7. Confirmación. Nunca devuelve la contraseña ni su hash.
  return jsonb_build_object(
    'ok', true,
    'id', v_usuario_id,
    'auth_uid', v_auth_uid,
    'nombre', v_nombre_limpio,
    'rol', p_rol,
    'email', v_email_limpio
  );
end;
$function$;

revoke all on function public.crear_cuenta_usuario(text, text, text, text) from public;
grant execute on function public.crear_cuenta_usuario(text, text, text, text) to authenticated;

-- 4. Cerrar la vista `public.contrato_empresa_rest` a cuentas desactivadas.
--    La vista corre sin `security_invoker` para poder desenmascarar las
--    columnas económicas cuando `app.es_administradora()` es true, pero
--    no filtraba por `app.rol() is not null`: una cuenta desactivada
--    (celular perdido, migración 0037) seguía leyendo `id`, `empresa_id`,
--    vigencias y `headcount`. Con este filtro devuelve 0 filas para
--    cuentas inactivas o sin rol, conservando acceso a cuentas activas y
--    al mantenimiento por superusuario sin JWT.
create or replace view public.contrato_empresa_rest as
select
  id,
  empresa_id,
  vigencia_desde,
  vigencia_hasta,
  headcount,
  case when coalesce(app.es_administradora(), false) then tarifa_convenida else null end as tarifa_convenida,
  case when coalesce(app.es_administradora(), false) then incluye_desayuno else null end as incluye_desayuno,
  case when coalesce(app.es_administradora(), false) then incluye_almuerzo else null end as incluye_almuerzo,
  case when coalesce(app.es_administradora(), false) then incluye_cena else null end as incluye_cena,
  case when coalesce(app.es_administradora(), false) then condicion_tributaria else null end as condicion_tributaria,
  creado_por,
  created_at
from public.contrato_empresa
where app.rol() is not null
   or (
     coalesce(nullif(current_setting('request.jwt.claims', true), ''), '') = ''
     and session_user in ('postgres', 'supabase_admin')
   );

revoke all on public.contrato_empresa_rest from public;
revoke all on public.contrato_empresa_rest from anon;
grant select on public.contrato_empresa_rest to authenticated;

commit;
