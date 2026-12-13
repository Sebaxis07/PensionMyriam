-- =====================================================================
-- pgTAP 35: bitacora de respaldos (migracion 0036_respaldo_ejecucion.sql)
-- Verifica inmutabilidad (sin UPDATE ni DELETE), aislamiento por rol
-- (solo Administradora lee) y restricciones de estado.
-- =====================================================================
begin;
select plan(7);

-- 1) Preparar dos usuarias (administradora activa y cuenta desactivada)
insert into auth.users (id, email) values
  ('aaaaaaaa-0035-0035-0035-000000000001', 'admin35@test.local'),
  ('aaaaaaaa-0035-0035-0035-000000000002', 'desactivada35@test.local')
on conflict (id) do nothing;

insert into public.usuario (id, auth_uid, rol, nombre, activa) values
  ('bbbbbbbb-0035-0035-0035-000000000001', 'aaaaaaaa-0035-0035-0035-000000000001', 'administradora', 'Admin 35', true),
  ('bbbbbbbb-0035-0035-0035-000000000002', 'aaaaaaaa-0035-0035-0035-000000000002', 'administradora', 'Cuenta desactivada 35', false)
on conflict (id) do nothing;

-- 2) Insertar una corrida valida como superusuario (como hace el contenedor respaldo)
insert into public.respaldo_ejecucion
  (id, fecha, archivo, tamano_bytes, resultado, verificado, cifrado, copia_externa, detalle)
values
  ('cccccccc-0035-0035-0035-000000000001', '2026-11-30', '/respaldos/test.dump.age', 2048, 'ok', true, true, false, 'prueba');

select ok(
  exists (
    select 1 from public.respaldo_ejecucion
    where id = 'cccccccc-0035-0035-0035-000000000001'
      and verificado = true
      and cifrado = true
      and copia_externa = false
  ),
  'la bitacora guarda verificado, cifrado y copia_externa correctamente'
);

-- 3) Resultado invalido debe ser rechazado por CHECK
select throws_ok(
  $$insert into public.respaldo_ejecucion (fecha, resultado) values ('2026-11-30', 'parcial')$$,
  '23514',
  null,
  'resultado fuera de ok o fallido es rechazado por CHECK'
);

-- 4) Inmutabilidad: UPDATE y DELETE bloqueados incluso como dueno
select throws_ok(
  $$update public.respaldo_ejecucion set copia_externa = true where id = 'cccccccc-0035-0035-0035-000000000001'$$,
  '42501',
  null,
  'UPDATE en respaldo_ejecucion esta bloqueado por trigger'
);

select throws_ok(
  $$delete from public.respaldo_ejecucion where id = 'cccccccc-0035-0035-0035-000000000001'$$,
  '42501',
  null,
  'DELETE en respaldo_ejecucion esta bloqueado por trigger'
);

-- 5) RLS: Administradora puede leer, pero no insertar desde la API
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0035-0035-0035-000000000001","role":"authenticated"}', true);

select is(
  (select count(*)::int from public.respaldo_ejecucion where id = 'cccccccc-0035-0035-0035-000000000001'),
  1,
  'la Administradora puede consultar respaldo_ejecucion'
);

select throws_ok(
  $$insert into public.respaldo_ejecucion (fecha, resultado) values ('2026-11-30', 'ok')$$,
  '42501',
  null,
  'la Administradora no puede insertar corridas falsas desde la API'
);

-- 6) RLS: Cuenta desactivada no ve ninguna fila
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0035-0035-0035-000000000002","role":"authenticated"}', true);

select is(
  (select count(*)::int from public.respaldo_ejecucion),
  0,
  'una cuenta desactivada no ve registros en respaldo_ejecucion'
);

select * from finish();
rollback;
