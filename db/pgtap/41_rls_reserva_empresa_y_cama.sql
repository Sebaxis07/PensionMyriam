begin;
select plan(12);

insert into auth.users(id) values
  ('00000000-0000-0000-0000-00000000ab01'),
  ('00000000-0000-0000-0000-00000000ab02'),
  ('00000000-0000-0000-0000-00000000ab03');

insert into public.usuario(id, auth_uid, rol, nombre, activa) values
  ('10000000-0000-0000-0000-00000000ab01', '00000000-0000-0000-0000-00000000ab01', 'administradora', 'Administradora 1 prueba', true),
  ('10000000-0000-0000-0000-00000000ab02', '00000000-0000-0000-0000-00000000ab02', 'administradora', 'Administradora 2 prueba', true),
  ('10000000-0000-0000-0000-00000000ab03', '00000000-0000-0000-0000-00000000ab03', 'administradora', 'Cuenta desactivada prueba', false);

insert into public.habitacion(id, numero, capacidad) values
  ('30000000-0000-0000-0000-00000000ab01', 994, 2);

insert into public.cama(id, habitacion_id, numero) values
  ('40000000-0000-0000-0000-00000000ab01', '30000000-0000-0000-0000-00000000ab01', 1);

insert into public.empresa(id, razon_social, rut) values
  ('20000000-0000-0000-0000-00000000ab01', 'Contratista AB SpA', '77.994.001-3');

insert into public.contrato_empresa(id, empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida, creado_por) values
  ('21000000-0000-0000-0000-00000000ab01', '20000000-0000-0000-0000-00000000ab01', '2030-04-01', '2030-04-30', 2, 41000, '10000000-0000-0000-0000-00000000ab01');

insert into public.trabajador(id, contrato_empresa_id, nombre, cama_id) values
  ('22000000-0000-0000-0000-00000000ab01', '21000000-0000-0000-0000-00000000ab01', 'Trabajador AB', '40000000-0000-0000-0000-00000000ab01');

insert into public.reserva(id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente) values
  ('50000000-0000-0000-0000-00000000ab01', 'empresa', '40000000-0000-0000-0000-00000000ab01', '22000000-0000-0000-0000-00000000ab01', '21000000-0000-0000-0000-00000000ab01', '2030-04-01', '2030-04-10', '10000000-0000-0000-0000-00000000ab01', gen_random_uuid());

-- 1. Segunda administradora activa y cuenta desactivada
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000ab02"}', true);

-- Puede crear reserva turista
select lives_ok(
  $$insert into public.reserva(id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
    values ('50000000-0000-0000-0000-00000000ab02', 'turista', '40000000-0000-0000-0000-00000000ab01', 'Turista AB', '2030-05-01', '2030-05-03', '10000000-0000-0000-0000-00000000ab02', gen_random_uuid())$$,
  'Segunda administradora puede crear reservas de turista'
);

-- Cuenta desactivada NO puede crear ni editar reserva empresa
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000ab03"}', true);

select throws_ok(
  $$insert into public.reserva(id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
    values ('50000000-0000-0000-0000-00000000ab03', 'empresa', '40000000-0000-0000-0000-00000000ab01', '22000000-0000-0000-0000-00000000ab01', '21000000-0000-0000-0000-00000000ab01', '2030-04-15', '2030-04-20', '10000000-0000-0000-0000-00000000ab03', gen_random_uuid())$$,
  '42501',
  null,
  'Cuenta desactivada no puede crear reservas de empresa'
);

-- UPDATE de cuenta desactivada sobre reserva empresa queda en 0 filas por RLS
update public.reserva set fecha_fin = '2030-04-25' where id = '50000000-0000-0000-0000-00000000ab01';

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000ab02"}', true);

select is(
  (select fecha_fin::text from public.reserva where id = '50000000-0000-0000-0000-00000000ab01'),
  '2030-04-10',
  'Cuenta desactivada no puede editar directamente una reserva de empresa'
);

-- Segunda administradora SÍ puede hacer check-in y check-out de una reserva de empresa
select lives_ok(
  $$insert into public.checkin(id, reserva_id, realizado_por, uuid_idempotente)
    values ('51000000-0000-0000-0000-00000000ab01', '50000000-0000-0000-0000-00000000ab01', '10000000-0000-0000-0000-00000000ab02', gen_random_uuid())$$,
  'Segunda administradora puede registrar check-in de reserva de empresa'
);

select lives_ok(
  $$insert into public.checkout(checkin_id, realizado_por, fecha_hora, uuid_idempotente)
    values ('51000000-0000-0000-0000-00000000ab01', '10000000-0000-0000-0000-00000000ab02', '2030-04-05T15:00:00Z', gen_random_uuid())$$,
  'Segunda administradora puede registrar check-out de reserva de empresa'
);

select is(
  (select estado::text from public.reserva where id = '50000000-0000-0000-0000-00000000ab01'),
  'finalizada',
  'el check-out finaliza la reserva de empresa'
);

select is(
  (select estado::text from public.habitacion where id = '30000000-0000-0000-0000-00000000ab01'),
  'en_aseo',
  'el check-out pasa la habitación a en_aseo'
);

-- Cama: segunda administradora lee; cuenta desactivada NO inserta ni actualiza
select is(
  (select count(*)::int from public.cama where habitacion_id = '30000000-0000-0000-0000-00000000ab01'),
  1,
  'Segunda administradora puede leer camas'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000ab03"}', true);

select throws_ok(
  $$insert into public.cama(id, habitacion_id, numero)
    values ('40000000-0000-0000-0000-00000000ab02', '30000000-0000-0000-0000-00000000ab01', 2)$$,
  '42501',
  null,
  'Cuenta desactivada no puede insertar camas'
);

update public.cama set numero = 9 where id = '40000000-0000-0000-0000-00000000ab01';

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000ab01"}', true);
select is(
  (select numero from public.cama where id = '40000000-0000-0000-0000-00000000ab01'),
  1,
  'Cuenta desactivada no puede actualizar camas'
);

-- 2. Perfil Gestión (administradora) SÍ puede insertar camas y crear reservas de empresa
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000ab01"}', true);

select lives_ok(
  $$insert into public.cama(id, habitacion_id, numero)
    values ('40000000-0000-0000-0000-00000000ab02', '30000000-0000-0000-0000-00000000ab01', 2)$$,
  'Gestión puede insertar camas'
);

select lives_ok(
  $$insert into public.reserva(id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
    values ('50000000-0000-0000-0000-00000000ab04', 'empresa', '40000000-0000-0000-0000-00000000ab02', '22000000-0000-0000-0000-00000000ab01', '21000000-0000-0000-0000-00000000ab01', '2030-04-15', '2030-04-20', '10000000-0000-0000-0000-00000000ab01', gen_random_uuid())$$,
  'Gestión puede crear reservas de empresa'
);

reset role;
select * from finish();
rollback;
