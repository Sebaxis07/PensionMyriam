-- =====================================================================
-- pgTAP 48: eliminación de `referencia_cliente` en `venta_particular`.
--           Verifica que la columna no existe, que se puede insertar
--           sin ella, que UPDATE y DELETE siguen bloqueados y que la
--           anulación compensatoria sigue funcionando.
-- =====================================================================
begin;
select plan(6);

-- Fixture: usuaria administradora activa
insert into auth.users (id, email)
values ('48000000-0000-0000-0000-000000000001', 'vp48_admin@test.local')
on conflict (id) do nothing;

insert into public.usuario (id, auth_uid, rol, nombre, email, activa)
values (
  '48000000-0000-0000-0000-000000000011',
  '48000000-0000-0000-0000-000000000001',
  'administradora',
  'María Prueba VP48',
  'vp48_admin@test.local',
  true
)
on conflict (id) do nothing;

-- 1. La columna referencia_cliente ya no existe en public.venta_particular
select hasnt_column(
  'public',
  'venta_particular',
  'referencia_cliente',
  'public.venta_particular ya no tiene la columna referencia_cliente'
);

-- Simular sesión autenticada de administradora
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '48000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text,
  true
);
set local role authenticated;

-- 2. Inserción válida sin referencia_cliente
select lives_ok(
  $$insert into public.venta_particular
      (id, tipo_comida, cantidad, monto_unitario, fecha_hora, registrado_por, uuid_idempotente)
    values (
      '48000000-0000-0000-0000-000000000101',
      'desayuno',
      1,
      4500,
      '2026-08-16 09:00:00-04',
      '48000000-0000-0000-0000-000000000011',
      '48000000-0000-0000-0000-000000000201'
    )$$,
  'Se puede insertar una venta particular sin referencia_cliente'
);

-- 3. UPDATE sigue bloqueado por inmutabilidad
select throws_ok(
  $$update public.venta_particular set cantidad = 3 where id = '48000000-0000-0000-0000-000000000101'$$,
  '42501',
  null,
  'UPDATE sobre venta_particular sigue bloqueado tras 0050'
);

-- 4. DELETE sigue bloqueado por inmutabilidad
select throws_ok(
  $$delete from public.venta_particular where id = '48000000-0000-0000-0000-000000000101'$$,
  '42501',
  null,
  'DELETE sobre venta_particular sigue bloqueado tras 0050'
);

-- 5. Anulación compensatoria sigue funcionando
select lives_ok(
  $$insert into public.venta_particular
      (tipo_comida, cantidad, monto_unitario, fecha_hora, registrado_por, uuid_idempotente, venta_corregida_id, justificacion_correccion)
    values (
      'desayuno',
      1,
      4500,
      '2026-08-16 09:05:00-04',
      '48000000-0000-0000-0000-000000000011',
      '48000000-0000-0000-0000-000000000202',
      '48000000-0000-0000-0000-000000000101',
      'Error de registro'
    )$$,
  'La anulación compensatoria con venta_corregida_id sigue funcionando tras 0050'
);

-- 6. La venta anulada desaparece de app.v_venta_particular_vigente
select is(
  (select count(*)::int from app.v_venta_particular_vigente where id = '48000000-0000-0000-0000-000000000101'),
  0,
  'La venta anulada queda excluida de app.v_venta_particular_vigente tras 0050'
);

select * from finish();
rollback;
