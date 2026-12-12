-- FASE 2 — conteo físico de insumos (0030_movimiento_stock.sql).
--
-- Cubre los cuatro mínimos exigidos en el punto 4.8(a) de la propuesta:
--   1-2) las administradoras activas pueden insertar un conteo y no
--        pueden suplantar a la otra usuaria;
--   3-4) UPDATE y DELETE rechazados (libro de solo inserción);
--   5-6) una cuenta desactivada no accede a costos (ni la tabla `insumo`
--        ni la vista de consumo real le devuelven nada);
--   7)   un `uuid_idempotente` repetido no duplica.
-- Más la verificación del cálculo que da sentido a todo esto:
--   8-11) la vista app.v_consumo_real_insumo contra cálculo manual;
--   12-14) los CHECK de coherencia y la validación de unidad.
begin;
select plan(14);

-- ---------------------------------------------------------------------
-- Datos base: dos administradoras activas, una desactivada, dos insumos.
-- ---------------------------------------------------------------------
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000bb01'),
  ('00000000-0000-0000-0000-00000000bb02'),
  ('00000000-0000-0000-0000-00000000bb03');

insert into public.usuario (id, auth_uid, rol, nombre, activa) values
  ('10000000-0000-0000-0000-00000000bb01',
   '00000000-0000-0000-0000-00000000bb01', 'administradora', 'María', true),
  ('10000000-0000-0000-0000-00000000bb02',
   '00000000-0000-0000-0000-00000000bb02', 'administradora', 'Myriam', true),
  ('10000000-0000-0000-0000-00000000bb03',
   '00000000-0000-0000-0000-00000000bb03', 'administradora', 'Cuenta desactivada', false);

insert into public.insumo (id, nombre, categoria, unidad_medida, costo_promedio, cantidad_total)
  values
  ('20000000-0000-0000-0000-00000000bb01', 'Carne de vacuno', 'carnes', 'kg', 6000, 50),
  ('20000000-0000-0000-0000-00000000bb02', 'Arroz', 'abarrotes', 'kg', 1200, 50);

insert into public.conteo_insumo_config
    (insumo_id, nombre_visible, unidad_medida, orden, creado_por)
  values
  ('20000000-0000-0000-0000-00000000bb01', 'Carne de vacuno', 'kg', 1,
   '10000000-0000-0000-0000-00000000bb01'),
  ('20000000-0000-0000-0000-00000000bb02', 'Arroz', 'kg', 2,
   '10000000-0000-0000-0000-00000000bb01');

-- ---------------------------------------------------------------------
-- 1) La segunda administradora puede registrar un conteo.
-- ---------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000bb02')::text, true);

select lives_ok(
  $$ insert into public.movimiento_stock
       (id, insumo_id, tipo, cantidad, unidad, fecha, registrado_por, uuid_idempotente)
     values ('30000000-0000-0000-0000-00000000bb01',
             '20000000-0000-0000-0000-00000000bb01', 'conteo', 10, 'kg',
             '2026-11-10', '10000000-0000-0000-0000-00000000bb02',
             '40000000-0000-0000-0000-00000000bb01') $$,
  'La segunda administradora puede registrar un conteo'
);

-- ---------------------------------------------------------------------
-- 2) Nadie puede registrar un conteo a nombre de otra persona: la
--    policy de insert exige que registrado_por sea quien está firmando.
-- ---------------------------------------------------------------------
select throws_ok(
  $$ insert into public.movimiento_stock
       (insumo_id, tipo, cantidad, unidad, registrado_por, uuid_idempotente)
     values ('20000000-0000-0000-0000-00000000bb01', 'conteo', 5, 'kg',
             '10000000-0000-0000-0000-00000000bb01', gen_random_uuid()) $$,
  '42501',
  null,
  'No se puede registrar un conteo a nombre de la otra administradora'
);

-- ---------------------------------------------------------------------
-- 3-4) Libro de solo inserción: ni UPDATE ni DELETE, ni siquiera para
--      la propia fila que acabó de insertar.
-- ---------------------------------------------------------------------
select throws_ok(
  $$ update public.movimiento_stock set cantidad = 99
      where id = '30000000-0000-0000-0000-00000000bb01' $$,
  '42501',
  null,
  'UPDATE sobre movimiento_stock rechazado (sin privilegio de tabla)'
);

select throws_ok(
  $$ delete from public.movimiento_stock
      where id = '30000000-0000-0000-0000-00000000bb01' $$,
  '42501',
  null,
  'DELETE sobre movimiento_stock rechazado (sin privilegio de tabla)'
);

-- ---------------------------------------------------------------------
-- 5-6) Una cuenta desactivada no accede a costos. Ni la tabla `insumo`
--      ni la vista que cruza conteos con el PMP (security_invoker) le
--      devuelven filas.
-- ---------------------------------------------------------------------
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000bb03')::text, true);

select is(
  (select count(*)::int from public.insumo),
  0,
  'Una cuenta desactivada no ve ninguna fila de insumo (RLS)'
);

select is(
  (select count(*)::int from app.v_consumo_real_insumo),
  0,
  'La vista de consumo real tampoco le devuelve nada a una cuenta desactivada'
);

reset role;

-- ---------------------------------------------------------------------
-- 7) Reintento: el mismo uuid_idempotente no duplica. Es lo que hace
--    que reenviar la cola tras un corte de señal sea seguro (RNF-06).
-- ---------------------------------------------------------------------
select throws_ok(
  $$ insert into public.movimiento_stock
       (insumo_id, tipo, cantidad, unidad, registrado_por, uuid_idempotente)
     values ('20000000-0000-0000-0000-00000000bb01', 'conteo', 10, 'kg',
             '10000000-0000-0000-0000-00000000bb02',
             '40000000-0000-0000-0000-00000000bb01') $$,
  '23505',
  null,
  'Un uuid_idempotente repetido no crea un segundo movimiento'
);

-- ---------------------------------------------------------------------
-- 8-11) El cálculo, contra cálculo manual.
--
-- Carne: conteo 10 kg el 10/11, compras 40 kg el 12/11, conteo 8 kg el
-- 17/11. Consumo real = 10 + 40 − 8 = 42 kg. Al PMP de $6.000 = $252.000.
--
-- Se agrega a propósito una compra el MISMO DÍA del conteo anterior
-- (10/11): no debe entrar, porque lo de ese día ya está incluido en lo
-- que esa persona contó. Si entrara, el consumo saldría 47 y no 42.
-- ---------------------------------------------------------------------
insert into public.compra_insumo
    (insumo_id, categoria, monto_total, cantidad, fecha, registrado_por, uuid_idempotente)
  values
  ('20000000-0000-0000-0000-00000000bb01', 'carnes', 30000, 5, '2026-11-10',
   '10000000-0000-0000-0000-00000000bb01', gen_random_uuid()),
  ('20000000-0000-0000-0000-00000000bb01', 'carnes', 240000, 40, '2026-11-12',
   '10000000-0000-0000-0000-00000000bb01', gen_random_uuid());

-- El PMP se movió con esas compras (trigger de 0001). Para comparar el
-- costo medido contra un número calculado a mano se fija el precio.
update public.insumo set costo_promedio = 6000
  where id = '20000000-0000-0000-0000-00000000bb01';

insert into public.movimiento_stock
    (insumo_id, tipo, cantidad, unidad, fecha, registrado_por, uuid_idempotente)
  values ('20000000-0000-0000-0000-00000000bb01', 'conteo', 8, 'kg', '2026-11-17',
          '10000000-0000-0000-0000-00000000bb01', gen_random_uuid());

select is(
  (select compras_periodo from app.v_consumo_real_insumo
    where insumo_id = '20000000-0000-0000-0000-00000000bb01'),
  40::numeric,
  'Las compras del período excluyen la del mismo día del conteo anterior (40, no 45)'
);

select is(
  (select consumo_real from app.v_consumo_real_insumo
    where insumo_id = '20000000-0000-0000-0000-00000000bb01'),
  42::numeric,
  'Consumo real = conteo anterior + compras del período − conteo actual (42 kg)'
);

select is(
  (select costo_real_medido from app.v_consumo_real_insumo
    where insumo_id = '20000000-0000-0000-0000-00000000bb01'),
  252000::numeric,
  'Costo real medido = consumo real × PMP ($252.000)'
);

-- Un insumo con un solo conteo no aparece: no hay con qué comparar.
insert into public.movimiento_stock
    (insumo_id, tipo, cantidad, unidad, fecha, registrado_por, uuid_idempotente)
  values ('20000000-0000-0000-0000-00000000bb02', 'conteo', 20, 'kg', '2026-11-17',
          '10000000-0000-0000-0000-00000000bb01', gen_random_uuid());

select is(
  (select count(*)::int from app.v_consumo_real_insumo
    where insumo_id = '20000000-0000-0000-0000-00000000bb02'),
  0,
  'Un insumo con un solo conteo no entra en la vista (falta el segundo)'
);

-- ---------------------------------------------------------------------
-- 12-14) Coherencia de los datos que se aceptan.
-- ---------------------------------------------------------------------
select throws_ok(
  $$ insert into public.movimiento_stock
       (insumo_id, tipo, cantidad, unidad, registrado_por, uuid_idempotente)
     values ('20000000-0000-0000-0000-00000000bb01', 'conteo', -5, 'kg',
             '10000000-0000-0000-0000-00000000bb01', gen_random_uuid()) $$,
  '23514',
  null,
  'Un conteo no puede ser negativo'
);

select throws_ok(
  $$ insert into public.movimiento_stock
       (insumo_id, tipo, cantidad, unidad, registrado_por, uuid_idempotente)
     values ('20000000-0000-0000-0000-00000000bb01', 'merma', -2, 'kg',
             '10000000-0000-0000-0000-00000000bb01', gen_random_uuid()) $$,
  '23514',
  null,
  'Una merma exige motivo'
);

select throws_ok(
  $$ insert into public.movimiento_stock
       (insumo_id, tipo, cantidad, unidad, registrado_por, uuid_idempotente)
     values ('20000000-0000-0000-0000-00000000bb01', 'conteo', 10, 'litros',
             '10000000-0000-0000-0000-00000000bb01', gen_random_uuid()) $$,
  'P0001',
  null,
  'No se puede contar en una unidad distinta a la del insumo (restaría peras de manzanas)'
);

select * from finish();
rollback;
