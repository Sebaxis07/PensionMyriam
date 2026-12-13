-- Migración 0047: rol único `administradora`.
--
-- Verifica que:
--   1. Existe el CHECK constraint `usuario_rol_unico` en `public.usuario`.
--   2. No se puede insertar ni actualizar una fila con rol `'encargada'`
--      (aunque el valor muerto siga existiendo en el enum `rol_usuario`).
--   3. Insertar una cuenta con rol `'administradora'` sigue funcionando.
--   4. `public.crear_cuenta_usuario` rechaza `'encargada'` con 22023.
--   5. `public.crear_cuenta_usuario` sigue bloqueando cuentas desactivadas
--      con 42501 y `anon` sigue sin permiso EXECUTE.
begin;
select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000046001', 'admin1.46@pension-local.test'),
  ('00000000-0000-0000-0000-000000046002', 'admin2.46@pension-local.test'),
  ('00000000-0000-0000-0000-000000046003', 'bloqueada.46@pension-local.test');

-- 1) Existe el CHECK constraint usuario_rol_unico
select ok(
  exists (
    select 1 from pg_constraint
     where conrelid = 'public.usuario'::regclass
       and conname = 'usuario_rol_unico'
       and contype = 'c'
  ),
  'public.usuario debe tener el CHECK constraint usuario_rol_unico'
);

-- 2) INSERT con rol administradora funciona
select lives_ok(
  $$insert into public.usuario (id, auth_uid, rol, nombre, email, activa) values
      ('10000000-0000-0000-0000-000000046001', '00000000-0000-0000-0000-000000046001',
       'administradora', 'María de prueba', 'admin1.46@pension-local.test', true),
      ('10000000-0000-0000-0000-000000046003', '00000000-0000-0000-0000-000000046003',
       'administradora', 'Cuenta desactivada', 'bloqueada.46@pension-local.test', false)$$,
  'se pueden insertar cuentas con rol administradora'
);

-- 3) INSERT con rol encargada falla por CHECK (23514)
select throws_ok(
  $$insert into public.usuario (id, auth_uid, rol, nombre, email)
    values ('10000000-0000-0000-0000-000000046002', '00000000-0000-0000-0000-000000046002',
            'encargada', 'Rol retirado', 'admin2.46@pension-local.test')$$,
  '23514',
  null,
  'no se puede insertar una cuenta con el rol retirado encargada (CHECK usuario_rol_unico)'
);

-- 4) UPDATE intentando pasar a rol encargada falla por CHECK (23514)
select throws_ok(
  $$update public.usuario
       set rol = 'encargada'
     where id = '10000000-0000-0000-0000-000000046001'$$,
  '23514',
  null,
  'no se puede actualizar una cuenta al rol retirado encargada'
);

-- 5) crear_cuenta_usuario rechaza 'encargada' con 22023
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000046001')::text, true);

select throws_ok(
  $$select public.crear_cuenta_usuario(
      'nueva.46@pension-local.test', 'ClaveLargaSegura2026!', 'Nueva Persona', 'encargada')$$,
  '22023',
  null,
  'crear_cuenta_usuario rechaza el rol retirado encargada con 22023'
);

-- 6) crear_cuenta_usuario sigue bloqueando cuenta desactivada con 42501
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000046003')::text, true);

select throws_ok(
  $$select public.crear_cuenta_usuario(
      'intrusa.46@pension-local.test', 'ClaveLargaSegura2026!', 'Intrusa', 'administradora')$$,
  '42501',
  null,
  'una cuenta desactivada no puede crear cuentas nuevas (42501)'
);

reset role;

-- 7) anon sigue sin permiso EXECUTE sobre crear_cuenta_usuario
select is(
  has_function_privilege('anon', 'public.crear_cuenta_usuario(text,text,text,text)', 'execute'),
  false,
  'anon sigue sin permiso EXECUTE sobre crear_cuenta_usuario tras 0047'
);

select * from finish();
rollback;
