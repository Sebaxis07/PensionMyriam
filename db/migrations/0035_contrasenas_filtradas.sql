-- =====================================================================
-- Migración 0035 — P-08 (cierre de entrega). Contraseñas filtradas.
--
-- Por qué existe: la auditoría del 30 de noviembre probó
-- crear_cuenta_usuario contra el servidor real y comprobó que rechaza
-- bien las contraseñas de menos de 12 caracteres, pero acepta
-- "password1234", que tiene 12 y es de las más filtradas del mundo
-- (hallazgo I-02). El escenario del caso CP-17 pide rechazar también las
-- contraseñas muy comunes, y el control C-01 del Anexo 2 cita el
-- requisito V6.2.12 de OWASP ASVS 5.0 nivel 2, que es exactamente esto.
--
-- Qué NO hace: no agrega reglas de composición (mayúsculas, símbolos,
-- dígitos obligatorios). ASVS 5.0 las desaconseja expresamente en V6.2.5
-- porque empujan a la gente a contraseñas peores y más difíciles de
-- recordar. La política del proyecto sigue siendo largo mínimo de 12 más
-- revisión contra lista.
--
-- Alcance de la lista: 255 contraseñas conocidas, las que se repiten en
-- los volcados públicos de credenciales, más las variantes locales
-- previsibles para esta pensión. NO es la lista completa de las 10.000
-- más filtradas: para cargar una lista más larga está
-- db/seguridad/cargar-contrasenas-filtradas.sh, que inserta en esta
-- misma tabla sin tocar la migración.
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1) Catálogo de contraseñas prohibidas
--
-- Guarda el valor en minúsculas. No guarda contraseñas de nadie: son
-- palabras públicas de una lista de bloqueo, igual que un diccionario.
-- ---------------------------------------------------------------------
create table if not exists public.contrasena_filtrada (
  valor text primary key,
  cargada_en timestamptz not null default now()
);

comment on table public.contrasena_filtrada is
  'P-08: lista de bloqueo de contraseñas conocidas (ASVS 5.0 V6.2.12). No contiene credenciales de ninguna cuenta: son palabras públicas de listas de filtraciones.';

-- Nadie la lee desde la aplicación: la consulta app.contrasena_es_filtrada,
-- que es security definer. Sin GRANT para los roles de la API.
alter table public.contrasena_filtrada enable row level security;
revoke all on table public.contrasena_filtrada from anon, authenticated;

insert into public.contrasena_filtrada (valor) values
  ('000000'),
  ('0000000000'),
  ('111111'),
  ('11111111'),
  ('1111111111'),
  ('111222'),
  ('121212'),
  ('123123'),
  ('123321'),
  ('1234'),
  ('12345'),
  ('123456'),
  ('1234567'),
  ('12345678'),
  ('123456789'),
  ('1234567890'),
  ('123456a'),
  ('1234qwer'),
  ('123654'),
  ('123abc'),
  ('123qwe'),
  ('159753'),
  ('1q2w3e'),
  ('1q2w3e4r'),
  ('1q2w3e4r5t'),
  ('1qaz2wsx'),
  ('1qaz2wsx3edc'),
  ('27653'),
  ('55555555'),
  ('654321'),
  ('666666'),
  ('7777777'),
  ('789456123'),
  ('88888888'),
  ('987654321'),
  ('99999999'),
  ('a123456'),
  ('aaaaaaaa'),
  ('abc123'),
  ('abcd1234'),
  ('abcdef'),
  ('access'),
  ('admin'),
  ('admin123'),
  ('admin1234'),
  ('administrador'),
  ('administradora'),
  ('administrator'),
  ('amanda'),
  ('amorcito'),
  ('andrew'),
  ('anthony'),
  ('antofagasta'),
  ('arsenal'),
  ('asd123'),
  ('asdasd'),
  ('asdasd123'),
  ('asdfghjkl'),
  ('ashley'),
  ('austin'),
  ('bailey'),
  ('bandit'),
  ('baseball'),
  ('baseball1'),
  ('batman'),
  ('batman123'),
  ('biteme'),
  ('blahblah'),
  ('buenasuerte'),
  ('buenosdias'),
  ('buster'),
  ('changeme'),
  ('changeme123'),
  ('charlie'),
  ('cheese'),
  ('chelsea'),
  ('chicago'),
  ('chicken'),
  ('chile123'),
  ('chilenos'),
  ('clave'),
  ('clave123'),
  ('claveclave'),
  ('colocolo'),
  ('compaq'),
  ('computer'),
  ('contrasena'),
  ('contraseña'),
  ('cookie'),
  ('corvette'),
  ('cumpleanos'),
  ('daniel'),
  ('default'),
  ('default123'),
  ('demo'),
  ('demo1234'),
  ('demo123456'),
  ('diamond'),
  ('dragon'),
  ('dragon123'),
  ('edward'),
  ('encargada'),
  ('familia123'),
  ('felizcumple'),
  ('ferrari'),
  ('flower'),
  ('football'),
  ('football1'),
  ('freedom'),
  ('george'),
  ('ginger'),
  ('golfer'),
  ('guest'),
  ('hannah'),
  ('harley'),
  ('hello'),
  ('hockey'),
  ('hola1234'),
  ('holahola'),
  ('hunter'),
  ('iloveyou'),
  ('iloveyou1'),
  ('iloveyou123'),
  ('internet'),
  ('invierno2024'),
  ('invitado'),
  ('invitado123'),
  ('jennifer'),
  ('jessica'),
  ('jordan'),
  ('jordan23'),
  ('killer'),
  ('letmein'),
  ('letmein1'),
  ('letmein123'),
  ('love'),
  ('maggie'),
  ('master'),
  ('master123'),
  ('matrix'),
  ('matthew'),
  ('maverick'),
  ('maximus'),
  ('mercedes'),
  ('merlin'),
  ('micasa123'),
  ('micasaessucasa'),
  ('michael'),
  ('michelle'),
  ('micontraseña'),
  ('mifamilia'),
  ('miriam'),
  ('mivida'),
  ('monkey'),
  ('monkey123'),
  ('morgan'),
  ('mustang'),
  ('navidad2024'),
  ('nicole'),
  ('nothing'),
  ('oliver'),
  ('p4ssw0rd'),
  ('p@ssw0rd'),
  ('paposo'),
  ('passw0rd'),
  ('passw0rd123'),
  ('password'),
  ('password1'),
  ('password12'),
  ('password123'),
  ('password1234'),
  ('passwordpassword'),
  ('pension'),
  ('pensionmiriam'),
  ('pepper'),
  ('phoenix'),
  ('pokemon'),
  ('primavera2024'),
  ('princess'),
  ('princess1'),
  ('prueba123'),
  ('pruebaprueba'),
  ('purple'),
  ('qazwsx'),
  ('qwe123'),
  ('qweasd'),
  ('qweqwe'),
  ('qwerty'),
  ('qwerty1'),
  ('qwerty123'),
  ('qwerty12345'),
  ('qwertyui'),
  ('qwertyuiop'),
  ('ranger'),
  ('rangers'),
  ('richard'),
  ('robert'),
  ('root'),
  ('root1234'),
  ('samantha'),
  ('samsung'),
  ('santiago2024'),
  ('santiago2025'),
  ('santiago2026'),
  ('scooter'),
  ('secret'),
  ('secret123'),
  ('sexy'),
  ('shadow'),
  ('shadow123'),
  ('silver'),
  ('sistema123'),
  ('soccer'),
  ('soccer123'),
  ('soporte'),
  ('soporte123'),
  ('starwars'),
  ('summer'),
  ('sunshine'),
  ('sunshine1'),
  ('superman'),
  ('superman1'),
  ('teamo'),
  ('temp'),
  ('temporal'),
  ('temporal123'),
  ('tequiero'),
  ('test'),
  ('test1234'),
  ('test123456'),
  ('testing'),
  ('testing123'),
  ('thomas'),
  ('thunder'),
  ('tigger'),
  ('toor'),
  ('toor1234'),
  ('trustno1'),
  ('trustno1234'),
  ('universidaddechile'),
  ('usuario'),
  ('usuario123'),
  ('usuariousuario'),
  ('vacaciones'),
  ('verano2024'),
  ('verano2025'),
  ('welcome'),
  ('welcome1'),
  ('welcome123'),
  ('welcome1234'),
  ('whatever'),
  ('yankees'),
  ('zaq12wsx'),
  ('zxcvbnm'),
  ('zxczxc')
on conflict (valor) do nothing;

-- ---------------------------------------------------------------------
-- 2) ¿Es una contraseña conocida?
--
-- Dos revisiones, no una:
--   a) el valor exacto en minúsculas, y
--   b) el valor sin la cola de caracteres que no son letras.
--
-- La segunda es la que importa en la práctica: casi nadie escribe
-- "password" a secas cuando el sistema le pide 12 caracteres, escribe
-- "password1234" o "password2026!". Quitando la cola, las tres caen en
-- la misma palabra de la lista. Una contraseña real como
-- "pension2026myriam" no se toca, porque su cola son letras.
-- ---------------------------------------------------------------------
create or replace function app.contrasena_es_filtrada(p_password text)
returns boolean
language sql
stable
security definer
set search_path = public, app
as $$
  select exists (
    select 1
      from public.contrasena_filtrada f
     where f.valor = lower(coalesce(p_password, ''))
        or f.valor = regexp_replace(lower(coalesce(p_password, '')), '[^a-záéíóúñü]+$', '')
  );
$$;

comment on function app.contrasena_es_filtrada(text) is
  'P-08: true si la contraseña aparece en la lista de bloqueo, sea tal cual o quitándole la cola de dígitos y símbolos.';

revoke all on function app.contrasena_es_filtrada(text) from public;
grant execute on function app.contrasena_es_filtrada(text) to authenticated;

-- ---------------------------------------------------------------------
-- 3) crear_cuenta_usuario con la revisión nueva
--
-- Es el mismo cuerpo que ya estaba, con un solo bloque agregado después
-- de la revisión de largo. El resto no cambia.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crear_cuenta_usuario(p_email text, p_password text, p_nombre text, p_rol text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'extensions', 'app'
AS $function$
declare
  v_auth_uid uuid;
  v_usuario_id uuid;
  v_rol_enum rol_usuario;
  v_email_limpio text;
  v_nombre_limpio text;
  -- Mantenimiento = una persona del equipo entrando por psql/SSH para el
  -- procedimiento manual de recuperación de acceso (no hay SMTP ni
  -- autorregistro, ver CLAUDE.md). Se reconoce por DOS condiciones
  -- juntas, no por una:
  --   * no hay ningún JWT en vuelo (`request.jwt.claims` vacío): un
  --     request de PostgREST SIEMPRE trae uno, así que esto por sí solo
  --     ya descarta cualquier llamada desde la app; y
  --   * la sesión se abrió con un rol de superusuario.
  -- Exigir la ausencia de JWT es lo que hace que el `SET ROLE` no sirva
  -- de atajo: `session_user` no cambia con SET ROLE, de modo que una
  -- sesión abierta como `postgres` que se hiciera pasar por
  -- `authenticated` seguiría viéndose como mantenimiento si solo se
  -- mirara el rol.
  v_es_mantenimiento boolean :=
    coalesce(nullif(current_setting('request.jwt.claims', true), ''), '') = ''
    and session_user in ('postgres', 'supabase_admin');
begin
  -- 1. Autorización: facultad exclusiva de la Administradora.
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
  -- mínimo de 8 de OWASP ASVS 5.0. Se cuenta sobre el valor SIN recortar
  -- (una contraseña puede empezar o terminar con espacio a propósito);
  -- solo se rechaza la que es únicamente espacios.
  if p_password is null or length(p_password) < 12 or btrim(p_password) = '' then
    raise exception 'La contraseña debe tener al menos 12 caracteres.'
      using errcode = '22023';
  end if;

  -- P-07 del Anexo 2 (control C-01) y caso CP-17: el largo no basta.
  -- "password1234" tiene 12 caracteres y es de las contraseñas más
  -- filtradas del mundo. OWASP ASVS 5.0 nivel 2 pide revisar contra una
  -- lista de contraseñas conocidas (V6.2.12) justamente por esto.
  if app.contrasena_es_filtrada(p_password) then
    raise exception 'Esa contraseña es demasiado conocida y aparece en listas de contraseñas filtradas. Elige otra, por ejemplo tres palabras que recuerdes seguidas.'
      using errcode = '22023';
  end if;

  if v_nombre_limpio is null or v_nombre_limpio = '' then
    raise exception 'Debe ingresar el nombre de la persona.'
      using errcode = '22023';
  end if;

  if p_rol not in ('administradora', 'encargada') then
    raise exception 'Rol inválido. Los roles permitidos son "administradora" o "encargada".'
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
  --
  -- ACOPLE CONOCIDO: estas columnas (email_confirmed_at, is_sso_user,
  -- phone_change, …) y la tabla auth.identities NO las crea la imagen de
  -- Postgres: las agrega GoTrue al aplicar SUS migraciones cuando el
  -- contenedor arranca. Por eso esta rama solo se puede verificar contra
  -- el stack real (ver e2e/sprint5-cuentas-seguridad.spec.ts) y no en el
  -- Postgres desechable de db/dev-run.sh, cuyo schema `auth` es el
  -- inicial de la imagen. Si algún día se sube la versión de GoTrue hay
  -- que revisar esta lista junto con ella.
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
    -- El rol vive en public.usuario (lo lee app.rol() para RLS). No se
    -- duplica en el metadata del JWT: un claim que el propio usuario
    -- pudiera llegar a influir no debe decidir permisos.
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

commit;
