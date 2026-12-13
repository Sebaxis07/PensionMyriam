-- Migración 0037: desactivar y reactivar cuentas (celular perdido o robado).
--
-- Qué se prueba acá: todo lo que ocurre ANTES de tocar `auth.users`,
-- `auth.sessions` y `auth.refresh_tokens`. Esas tablas las crea GoTrue al
-- arrancar, no la imagen de Postgres (mismo límite que 16_seguridad_cuentas),
-- así que el camino completo (la cuenta bloqueada no puede iniciar sesión ni
-- renovar el token) se verifica contra el stack real en
-- e2e/desactivar-cuenta.spec.ts.
--
-- Lo central: una cuenta inactiva NO tiene rol (`app.rol()` es NULL), y
-- como toda la RLS pregunta por el rol, el corte es inmediato aunque su
-- token siga vigente 7 días.
begin;
select plan(15);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000e001', 'maria37@pension-myriam.local'),
  ('00000000-0000-0000-0000-00000000e002', 'myriam37@pension-myriam.local'),
  ('00000000-0000-0000-0000-00000000e003', 'desactivada37@pension-myriam.local');

insert into public.usuario (id, auth_uid, rol, nombre, email, activa) values
  ('10000000-0000-0000-0000-00000000e001',
   '00000000-0000-0000-0000-00000000e001', 'administradora', 'María',
   'maria37@pension-myriam.local', true),
  ('10000000-0000-0000-0000-00000000e002',
   '00000000-0000-0000-0000-00000000e002', 'administradora', 'Myriam',
   'myriam37@pension-myriam.local', true),
  ('10000000-0000-0000-0000-00000000e003',
   '00000000-0000-0000-0000-00000000e003', 'administradora', 'Cuenta desactivada',
   'desactivada37@pension-myriam.local', false);

-- =====================================================================
-- Estado de la cuenta
-- =====================================================================
select has_column('public', 'usuario', 'activa',
  'usuario debe tener la columna activa');

select is(
  (select activa from public.usuario where id = '10000000-0000-0000-0000-00000000e002'),
  true,
  'las cuentas nacen activas (las que ya existían siguen funcionando sin tocarlas)'
);

-- =====================================================================
-- app.rol(): la compuerta de toda la RLS
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000e002')::text, true);

select is(app.rol(), 'administradora', 'una cuenta activa conserva su rol');

reset role;
update public.usuario set activa = false
 where id = '10000000-0000-0000-0000-00000000e002';

set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000e002')::text, true);

select is(app.rol(), null,
  'REGRESIÓN CENTRAL: una cuenta inactiva no tiene rol, aunque su token siga vigente');

reset role;
update public.usuario set activa = false
 where id = '10000000-0000-0000-0000-00000000e001';

set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000e001')::text, true);

select is(coalesce(app.es_administradora(), false), false,
  'una Administradora inactiva deja de serlo para la RLS');

select throws_ok(
  $$ select public.desactivar_cuenta_usuario('10000000-0000-0000-0000-00000000e002') $$,
  '42501', null,
  'una Administradora inactiva no puede desactivar a nadie'
);

reset role;
update public.usuario set activa = true
 where id in ('10000000-0000-0000-0000-00000000e001', '10000000-0000-0000-0000-00000000e002');

-- =====================================================================
-- Autorización: una cuenta desactivada no puede desactivar ni reactivar
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000e003')::text, true);

select throws_ok(
  $$ select public.desactivar_cuenta_usuario('10000000-0000-0000-0000-00000000e001') $$,
  '42501', null,
  'una cuenta desactivada NO puede desactivar cuentas'
);

select throws_ok(
  $$ select public.reactivar_cuenta_usuario('10000000-0000-0000-0000-00000000e001') $$,
  '42501', null,
  'una cuenta desactivada NO puede reactivar cuentas'
);

-- =====================================================================
-- Reglas de la Administradora
-- =====================================================================
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000e001')::text, true);

select throws_ok(
  $$ select public.desactivar_cuenta_usuario('10000000-0000-0000-0000-00000000e001') $$,
  '22023', null,
  'no puede desactivar su propia cuenta'
);

select throws_ok(
  $$ select public.desactivar_cuenta_usuario('10000000-0000-0000-0000-00000000ffff') $$,
  '22023', null,
  'una cuenta inexistente se rechaza con un mensaje claro'
);

select is(
  (public.reactivar_cuenta_usuario('10000000-0000-0000-0000-00000000e002') ->> 'ya_estaba_activa'),
  'true',
  'reactivar una cuenta que ya está activa no es un error (idempotente)'
);

reset role;
update public.usuario set activa = false
 where id = '10000000-0000-0000-0000-00000000e002';

set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000e001')::text, true);

select is(
  (public.desactivar_cuenta_usuario('10000000-0000-0000-0000-00000000e002') ->> 'ya_estaba_inactiva'),
  'true',
  'desactivar una cuenta que ya está inactiva no es un error (idempotente)'
);

reset role;

-- =====================================================================
-- Mantenimiento (sin JWT, sesión de superusuario): nunca deja el sistema
-- sin Administradora.
-- =====================================================================
select set_config('request.jwt.claims', '', true);

select throws_ok(
  $$ select public.desactivar_cuenta_usuario('10000000-0000-0000-0000-00000000e001') $$,
  '22023', null,
  'no se puede desactivar a la última Administradora activa'
);

-- =====================================================================
-- Permisos de ejecución
-- =====================================================================
select is(
  has_function_privilege('anon', 'public.desactivar_cuenta_usuario(uuid)', 'execute'),
  false,
  'un request sin sesión (anon) no puede ejecutar la función'
);

select is(
  has_function_privilege('authenticated', 'public.desactivar_cuenta_usuario(uuid)', 'execute'),
  true,
  'las cuentas con sesión pueden llamarla (la función revisa por dentro que sea la Administradora)'
);

select * from finish();
rollback;
