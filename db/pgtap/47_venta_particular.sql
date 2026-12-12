-- =====================================================================
-- pgTAP 47: venta_particular (append-only, idempotencia, anulación,
--           precios por defecto en config_negocio y consumo teórico).
-- =====================================================================
begin;
select plan(9);

-- Fixture: usuaria administradora activa
insert into auth.users (id, email)
values ('47000000-0000-0000-0000-000000000001', 'vp_admin@test.local')
on conflict (id) do nothing;

insert into public.usuario (id, auth_uid, rol, nombre, email, activa)
values (
  '47000000-0000-0000-0000-000000000011',
  '47000000-0000-0000-0000-000000000001',
  'administradora',
  'María Prueba VP',
  'vp_admin@test.local',
  true
)
on conflict (id) do nothing;

-- 1. Precios por defecto en config_negocio
select is(
  (select array[precio_desayuno_particular, precio_almuerzo_particular, precio_cena_particular, precio_cena_especial_particular]
     from public.config_negocio where id = 'singleton'),
  array[4500::numeric, 7000::numeric, 7000::numeric, 15000::numeric],
  'config_negocio trae los precios por defecto de ventas particulares ($4.500, $7.000, $7.000, $15.000)'
);

-- Simular sesión autenticada de administradora
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '47000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text,
  true
);
set local role authenticated;

-- 2. Inserción válida de venta particular (2 almuerzos a $7.000)
select lives_ok(
  $$insert into public.venta_particular
      (id, tipo_comida, cantidad, monto_unitario, fecha_hora, registrado_por, uuid_idempotente)
    values (
      '47000000-0000-0000-0000-000000000101',
      'almuerzo',
      2,
      7000,
      '2026-08-15 13:30:00-04',
      '47000000-0000-0000-0000-000000000011',
      '47000000-0000-0000-0000-000000000201'
    )$$,
  'Administradora puede insertar venta particular válida'
);

-- 3. Idempotencia por uuid_idempotente
select throws_ok(
  $$insert into public.venta_particular
      (tipo_comida, cantidad, monto_unitario, fecha_hora, registrado_por, uuid_idempotente)
    values (
      'almuerzo',
      2,
      7000,
      '2026-08-15 13:30:00-04',
      '47000000-0000-0000-0000-000000000011',
      '47000000-0000-0000-0000-000000000201'
    )$$,
  '23505',
  null,
  'uuid_idempotente duplicado es rechazado con 23505'
);

-- 4. Colación sin producto_extra_id rechazada por CHECK
select throws_ok(
  $$insert into public.venta_particular
      (tipo_comida, cantidad, monto_unitario, fecha_hora, registrado_por, uuid_idempotente)
    values (
      'colacion',
      1,
      3500,
      '2026-08-15 16:00:00-04',
      '47000000-0000-0000-0000-000000000011',
      '47000000-0000-0000-0000-000000000202'
    )$$,
  '23514',
  null,
  'Colación particular exige producto_extra_id'
);

-- 5. UPDATE bloqueado (inmutable)
select throws_ok(
  $$update public.venta_particular set cantidad = 5 where id = '47000000-0000-0000-0000-000000000101'$$,
  '42501',
  null,
  'UPDATE sobre venta_particular está bloqueado'
);

-- 6. DELETE bloqueado (inmutable)
select throws_ok(
  $$delete from public.venta_particular where id = '47000000-0000-0000-0000-000000000101'$$,
  '42501',
  null,
  'DELETE sobre venta_particular está bloqueado'
);

-- 7. Consumo teórico diario incluye las 2 raciones particulares del 2026-08-15
--    Creamos insumo + plato estándar de almuerzo + receta de 100g sin merma
reset role;
insert into public.insumo (id, nombre, categoria, unidad_medida, unidad_base, costo_promedio)
values ('47000000-0000-0000-0000-000000000301', 'Arroz VP Test', 'abarrotes', 'g', 'g', 2)
on conflict (id) do nothing;

insert into public.plato (id, nombre, tipo_comida, es_estandar, activo, creado_por, uuid_idempotente)
values (
  '47000000-0000-0000-0000-000000000302',
  'Almuerzo Estándar VP',
  'almuerzo',
  false,
  true,
  '47000000-0000-0000-0000-000000000011',
  '47000000-0000-0000-0000-000000000309'
)
on conflict (id) do nothing;

insert into public.menu_dia (id, fecha, tipo_comida, plato_id, registrado_por, uuid_idempotente, created_at)
values (
  '47000000-0000-0000-0000-000000000303',
  '2026-08-15',
  'almuerzo',
  '47000000-0000-0000-0000-000000000302',
  '47000000-0000-0000-0000-000000000011',
  '47000000-0000-0000-0000-000000000304',
  now()
);

insert into public.receta_version (id, plato_id, vigente_desde, creado_por, uuid_idempotente)
values (
  '47000000-0000-0000-0000-000000000305',
  '47000000-0000-0000-0000-000000000302',
  '2026-08-01',
  '47000000-0000-0000-0000-000000000011',
  '47000000-0000-0000-0000-000000000306'
);

insert into public.receta_item (id, version_id, insumo_id, cantidad_neta, merma_pct, uuid_idempotente)
values (
  '47000000-0000-0000-0000-000000000307',
  '47000000-0000-0000-0000-000000000305',
  '47000000-0000-0000-0000-000000000301',
  100,
  0,
  '47000000-0000-0000-0000-000000000308'
);

set local role authenticated;

select is(
  (select consumo_teorico_base
     from app.v_consumo_teorico_diario
    where fecha = '2026-08-15'
      and insumo_id = '47000000-0000-0000-0000-000000000301'),
  200.0000::numeric,
  'v_consumo_teorico_diario suma las 2 raciones particulares (2 x 100g = 200g)'
);

-- 8. Anulación inmutable excluye la fila de v_venta_particular_vigente y del consumo teórico
select lives_ok(
  $$insert into public.venta_particular
      (tipo_comida, cantidad, monto_unitario, fecha_hora, registrado_por, uuid_idempotente, venta_corregida_id, justificacion_correccion)
    values (
      'almuerzo',
      2,
      7000,
      '2026-08-15 13:35:00-04',
      '47000000-0000-0000-0000-000000000011',
      '47000000-0000-0000-0000-000000000203',
      '47000000-0000-0000-0000-000000000101',
      'Toque accidental'
    )$$,
  'Anulación inmutable con venta_corregida_id y justificación se inserta correctamente'
);

select is(
  (select count(*)::int from app.v_venta_particular_vigente where id = '47000000-0000-0000-0000-000000000101'),
  0,
  'Venta anulada desaparece de app.v_venta_particular_vigente'
);

select * from finish();
rollback;
