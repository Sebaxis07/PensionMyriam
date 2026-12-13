begin;
select plan(8);

insert into auth.users(id) values
  ('00000000-0000-0000-0000-00000000de01'),
  ('00000000-0000-0000-0000-00000000de02');

insert into public.usuario(id, auth_uid, rol, nombre, activa) values
  ('10000000-0000-0000-0000-00000000de01', '00000000-0000-0000-0000-00000000de01', 'administradora', 'Administradora de prueba', true),
  ('10000000-0000-0000-0000-00000000de02', '00000000-0000-0000-0000-00000000de02', 'administradora', 'Cuenta desactivada de prueba', false);

insert into public.habitacion(id, numero, capacidad) values
  ('30000000-0000-0000-0000-00000000de01', 992, 2);

insert into public.cama(id, habitacion_id, numero) values
  ('40000000-0000-0000-0000-00000000de01', '30000000-0000-0000-0000-00000000de01', 1),
  ('40000000-0000-0000-0000-00000000de02', '30000000-0000-0000-0000-00000000de01', 2);

insert into public.empresa(id, razon_social, rut) values
  ('20000000-0000-0000-0000-00000000de01', 'Contratista Desasignación SpA', '77.992.001-1');

insert into public.contrato_empresa(id, empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida, creado_por) values
  ('21000000-0000-0000-0000-00000000de01', '20000000-0000-0000-0000-00000000de01', '2030-02-01', '2030-02-28', 2, 40000, '10000000-0000-0000-0000-00000000de01');

insert into public.trabajador(id, contrato_empresa_id, nombre, cama_id) values
  ('22000000-0000-0000-0000-00000000de01', '21000000-0000-0000-0000-00000000de01', 'Trabajador Uno', '40000000-0000-0000-0000-00000000de01'),
  ('22000000-0000-0000-0000-00000000de02', '21000000-0000-0000-0000-00000000de01', 'Trabajador Dos', '40000000-0000-0000-0000-00000000de02');

insert into public.reserva(id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente) values
  ('50000000-0000-0000-0000-00000000de01', 'empresa', '40000000-0000-0000-0000-00000000de01', '22000000-0000-0000-0000-00000000de01', '21000000-0000-0000-0000-00000000de01', '2030-02-01', '2030-02-28', '10000000-0000-0000-0000-00000000de01', gen_random_uuid()),
  ('50000000-0000-0000-0000-00000000de02', 'empresa', '40000000-0000-0000-0000-00000000de02', '22000000-0000-0000-0000-00000000de02', '21000000-0000-0000-0000-00000000de01', '2030-02-01', '2030-02-28', '10000000-0000-0000-0000-00000000de01', gen_random_uuid());

-- 1. Cuenta desactivada NO puede cancelar reserva de empresa (RLS filtra a 0 filas)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000de02"}', true);
select lives_ok(
  $$update public.reserva set estado = 'cancelada' where id = '50000000-0000-0000-0000-00000000de01'$$,
  'el UPDATE de una cuenta desactivada queda filtrado por RLS a 0 filas'
);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000de01"}', true);
select is(
  (select estado::text from public.reserva where id = '50000000-0000-0000-0000-00000000de01'),
  'confirmada',
  'la cuenta desactivada no pudo cancelar la reserva de empresa'
);

-- 2. Administradora (Gestión) sí puede desasignar / liberar reserva de empresa antes del check-in
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000de01"}', true);
select lives_ok(
  $$update public.reserva set estado = 'cancelada' where id = '50000000-0000-0000-0000-00000000de01'$$,
  'Gestión puede liberar la reserva de empresa al desasignar un trabajador'
);
select is(
  (select estado::text from public.reserva where id = '50000000-0000-0000-0000-00000000de01'),
  'cancelada',
  'la reserva de empresa queda en estado cancelada'
);

-- 3. Reenviar la misma actualización es idempotente
select lives_ok(
  $$update public.reserva set estado = 'cancelada' where id = '50000000-0000-0000-0000-00000000de01'$$,
  'reenviar la liberación de reserva de empresa es idempotente'
);

-- 4. No se puede reactivar una reserva de empresa ya cancelada
select throws_ok(
  $$update public.reserva set estado = 'confirmada' where id = '50000000-0000-0000-0000-00000000de01'$$,
  '23514',
  null,
  'no se puede reactivar una reserva de empresa cancelada'
);

-- 5. La cama queda libre para asignar a otro trabajador en las mismas fechas
select lives_ok(
  $$insert into public.reserva(id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
    values ('50000000-0000-0000-0000-00000000de03', 'empresa', '40000000-0000-0000-0000-00000000de01', '22000000-0000-0000-0000-00000000de01', '21000000-0000-0000-0000-00000000de01', '2030-02-01', '2030-02-28', '10000000-0000-0000-0000-00000000de01', gen_random_uuid())$$,
  'la cama liberada admite una nueva reserva en las mismas fechas'
);

-- 6. Si el trabajador ya hizo check-in, no se puede cancelar su reserva sin check-out
insert into public.checkin(reserva_id, realizado_por, uuid_idempotente)
values ('50000000-0000-0000-0000-00000000de02', '10000000-0000-0000-0000-00000000de01', gen_random_uuid());

select throws_ok(
  $$update public.reserva set estado = 'cancelada' where id = '50000000-0000-0000-0000-00000000de02'$$,
  '23514',
  null,
  'no se puede cancelar la reserva de empresa después del check-in'
);

reset role;
select * from finish();
rollback;
