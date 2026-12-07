-- Migración 0039: purga automática de nombres de turistas (Ley 21.719).
begin;
select plan(8);

insert into auth.users (id) values ('00000000-0000-0000-0000-00000000f901');
insert into public.usuario (id, auth_uid, rol, nombre) values
  ('10000000-0000-0000-0000-00000000f901', '00000000-0000-0000-0000-00000000f901', 'administradora', 'María');

insert into public.habitacion (id, numero, capacidad) values
  ('30000000-0000-0000-0000-00000000f901', 97, 2);
insert into public.cama (id, habitacion_id, numero) values
  ('40000000-0000-0000-0000-00000000f901', '30000000-0000-0000-0000-00000000f901', 1),
  ('40000000-0000-0000-0000-00000000f902', '30000000-0000-0000-0000-00000000f901', 2);

-- 1) Turista con estadía finalizada hace 15 días -> DEBE anonimizarse
insert into public.reserva
  (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente)
values
  ('50000000-0000-0000-0000-00000000f901', 'turista', '40000000-0000-0000-0000-00000000f901',
   'Turista Antiguo', app.fecha_santiago(now()) - 20, app.fecha_santiago(now()) - 15,
   'finalizada', '10000000-0000-0000-0000-00000000f901', gen_random_uuid());

-- 2) Turista con estadía finalizada hace 2 días (dentro del plazo de 7 días) -> NO debe tocarse
insert into public.reserva
  (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente)
values
  ('50000000-0000-0000-0000-00000000f902', 'turista', '40000000-0000-0000-0000-00000000f901',
   'Turista Reciente', app.fecha_santiago(now()) - 4, app.fecha_santiago(now()) - 2,
   'finalizada', '10000000-0000-0000-0000-00000000f901', gen_random_uuid());

-- 3) Turista con reserva confirmada (activa/futura) -> NO debe tocarse
insert into public.reserva
  (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente)
values
  ('50000000-0000-0000-0000-00000000f903', 'turista', '40000000-0000-0000-0000-00000000f902',
   'Turista Activo', app.fecha_santiago(now()), app.fecha_santiago(now()) + 3,
   'confirmada', '10000000-0000-0000-0000-00000000f901', gen_random_uuid());

-- 4) Turista con reserva cancelada hace 15 días -> DEBE anonimizarse
insert into public.reserva
  (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente)
values
  ('50000000-0000-0000-0000-00000000f904', 'turista', '40000000-0000-0000-0000-00000000f901',
   'Turista Cancelado', app.fecha_santiago(now()) - 18, app.fecha_santiago(now()) - 16,
   'confirmada', '10000000-0000-0000-0000-00000000f901', gen_random_uuid());

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000f901","role":"authenticated"}', true);
update public.reserva
   set estado = 'cancelada',
       motivo_cancelacion = 'Cambio de planes de viaje',
       cancelada_por = '10000000-0000-0000-0000-00000000f901',
       cancelada_en = now() - interval '15 days',
       uuid_cancelacion = gen_random_uuid()
 where id = '50000000-0000-0000-0000-00000000f904';
reset all;

select lives_ok(
  $$ select app.purgar_datos_personales_facturados() $$,
  'la purga automática con turistas debe ejecutarse sin errores'
);

select is(
  (select huesped_nombre from public.reserva where id = '50000000-0000-0000-0000-00000000f901'),
  'TURISTA ANONIMIZADO (LEY 21.719)',
  'turista con estadía finalizada hace > 7 días debe quedar anonimizado'
);

select isnt(
  (select huesped_anonimizado_at from public.reserva where id = '50000000-0000-0000-0000-00000000f901'),
  null,
  'debe sellarse huesped_anonimizado_at en la reserva purgada'
);

select is(
  (select huesped_nombre from public.reserva where id = '50000000-0000-0000-0000-00000000f904'),
  'TURISTA ANONIMIZADO (LEY 21.719)',
  'turista con reserva cancelada hace > 7 días debe quedar anonimizado'
);

select is(
  (select huesped_nombre from public.reserva where id = '50000000-0000-0000-0000-00000000f902'),
  'Turista Reciente',
  'turista finalizado dentro del plazo de gracia NO debe anonimizarse'
);

select is(
  (select huesped_nombre from public.reserva where id = '50000000-0000-0000-0000-00000000f903'),
  'Turista Activo',
  'turista con reserva confirmada activa NO debe anonimizarse'
);

select is(
  (select (detalle->>'turistas_anonimizados')::int
     from public.bitacora_acceso_datos_personales
    where accion = 'purga_automatica'
    order by fecha_hora desc limit 1),
  2,
  'la bitácora debe registrar exactamente 2 turistas anonimizados'
);

-- Idempotencia: segunda corrida inmediata no debe volver a purgar turistas
select is(
  ((app.purgar_datos_personales_facturados())->>'turistas_purgados')::int,
  0,
  'segunda corrida inmediata es idempotente y reporta 0 turistas purgados'
);

select * from finish();
rollback;
