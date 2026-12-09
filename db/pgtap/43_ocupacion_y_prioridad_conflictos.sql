-- Migración 0044: Reglas oficiales de ocupación y resolución de conflictos
-- offline (Sección 8 de AGENTS.md):
--   1. Prohibición de habitaciones compartidas entre desconocidos.
--   2. Prioridad comercial Empresa vs. Turista sin check-in activo (+ aviso rojo con contacto).
--   3. Inviolabilidad de huésped turista con check-in activo.
--   4. First-Write-Wins entre reservas de igual jerarquía (Turista vs. Turista).
begin;
select plan(11);

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000e1'),
  ('00000000-0000-0000-0000-0000000000e2');

insert into public.usuario (id, auth_uid, rol, nombre) values
  ('10000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e1', 'administradora', 'María'),
  ('10000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e2', 'administradora', 'Myriam');

-- Habitaciones dobles aisladas para las pruebas
insert into public.habitacion (id, numero, capacidad) values
  ('30000000-0000-0000-0000-0000000000e1', 81, 2),
  ('30000000-0000-0000-0000-0000000000e2', 82, 2),
  ('30000000-0000-0000-0000-0000000000e3', 83, 2);

insert into public.cama (id, habitacion_id, numero) values
  ('40000000-0000-0000-0000-0000000000e1', '30000000-0000-0000-0000-0000000000e1', 1),
  ('40000000-0000-0000-0000-0000000000e2', '30000000-0000-0000-0000-0000000000e1', 2),
  ('40000000-0000-0000-0000-0000000000e3', '30000000-0000-0000-0000-0000000000e2', 1),
  ('40000000-0000-0000-0000-0000000000e4', '30000000-0000-0000-0000-0000000000e2', 2),
  ('40000000-0000-0000-0000-0000000000e5', '30000000-0000-0000-0000-0000000000e3', 1),
  ('40000000-0000-0000-0000-0000000000e6', '30000000-0000-0000-0000-0000000000e3', 2);

-- Dos empresas distintas con contratos vigentes
insert into public.empresa (id, razon_social, rut) values
  ('20000000-0000-0000-0000-0000000000e1', 'Minera Norte SpA', '77.111.222-3'),
  ('20000000-0000-0000-0000-0000000000e2', 'Constructora Sur Ltda', '77.333.444-5');

insert into public.contrato_empresa (id, empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida, creado_por) values
  ('21000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-0000000000e1', '2026-08-01', '2026-08-31', 10, 45000, '10000000-0000-0000-0000-0000000000e1'),
  ('21000000-0000-0000-0000-0000000000e2', '20000000-0000-0000-0000-0000000000e2', '2026-08-01', '2026-08-31', 10, 45000, '10000000-0000-0000-0000-0000000000e1');

insert into public.trabajador (id, contrato_empresa_id, nombre) values
  ('22000000-0000-0000-0000-0000000000e1', '21000000-0000-0000-0000-0000000000e1', 'Pedro Minero 1'),
  ('22000000-0000-0000-0000-0000000000e2', '21000000-0000-0000-0000-0000000000e1', 'Juan Minero 2'),
  ('22000000-0000-0000-0000-0000000000e3', '21000000-0000-0000-0000-0000000000e2', 'Luis Otra Empresa');

-- =====================================================================
-- 1. Prohibición de habitaciones compartidas + First-Write-Wins (Turista vs Turista)
-- =====================================================================
insert into public.reserva (id, tipo_cliente, cama_id, huesped_nombre, huesped_telefono, fecha_inicio, fecha_fin, creado_por, uuid_idempotente) values
  ('50000000-0000-0000-0000-0000000000e1', 'turista', '40000000-0000-0000-0000-0000000000e1',
   'Turista Uno', '+56911112222', '2026-08-10', '2026-08-12', '10000000-0000-0000-0000-0000000000e2', gen_random_uuid());

select throws_ok(
  $$ insert into public.reserva (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
     values (gen_random_uuid(), 'turista', '40000000-0000-0000-0000-0000000000e2',
             'Turista Dos', '2026-08-11', '2026-08-13', '10000000-0000-0000-0000-0000000000e1', gen_random_uuid()) $$,
  '23P01',
  null,
  'Regla 8.1/8.4: no se puede reservar la segunda cama de una pieza doble ya ocupada por otro turista'
);

-- =====================================================================
-- 2. Prioridad comercial (Empresa desplaza Turista SIN check-in activo)
-- =====================================================================
select lives_ok(
  $$ insert into public.reserva (id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
     values ('50000000-0000-0000-0000-0000000000e2', 'empresa', '40000000-0000-0000-0000-0000000000e1',
             '22000000-0000-0000-0000-0000000000e1', '21000000-0000-0000-0000-0000000000e1',
             '2026-08-01', '2026-08-31', '10000000-0000-0000-0000-0000000000e1', gen_random_uuid()) $$,
  'Regla 8.2: asignación de empresa desplaza reserva de turista sin check-in activo'
);

select is(
  (select estado::text from public.reserva where id = '50000000-0000-0000-0000-0000000000e1'),
  'cancelada',
  'Regla 8.2: la reserva de turista desplazada pasa a estado cancelada'
);

select is(
  (select count(*)::int from public.aviso_conflicto
    where tipo = 'turista_desplazado_por_empresa'
      and severidad = 'rojo'
      and habitacion_id = '30000000-0000-0000-0000-0000000000e1'
      and destinatario_id = '10000000-0000-0000-0000-0000000000e2'),
  1,
  'Regla 8.2: se genera alerta prioritaria roja en aviso_conflicto para quien registró al turista'
);

select is(
  (select detalle_json->>'huesped_telefono' from public.aviso_conflicto
    where tipo = 'turista_desplazado_por_empresa'
      and destinatario_id = '10000000-0000-0000-0000-0000000000e2'
    limit 1),
  '+56911112222',
  'Regla 8.2: el aviso prioritario conserva el teléfono del turista desplazado'
);

-- Compañero de la MISMA empresa SÍ puede usar la segunda cama de la pieza 81
select lives_ok(
  $$ insert into public.reserva (id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
     values ('50000000-0000-0000-0000-0000000000e3', 'empresa', '40000000-0000-0000-0000-0000000000e2',
             '22000000-0000-0000-0000-0000000000e2', '21000000-0000-0000-0000-0000000000e1',
             '2026-08-01', '2026-08-31', '10000000-0000-0000-0000-0000000000e1', gen_random_uuid()) $$,
  'Regla 8.1: dos trabajadores del mismo contrato de empresa sí pueden compartir habitación doble'
);

-- =====================================================================
-- 3. Empresa primero, luego llega Turista -> rechazado por prioridad comercial
-- =====================================================================
insert into public.reserva (id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente) values
  ('50000000-0000-0000-0000-0000000000e4', 'empresa', '40000000-0000-0000-0000-0000000000e3',
   '22000000-0000-0000-0000-0000000000e3', '21000000-0000-0000-0000-0000000000e2',
   '2026-08-01', '2026-08-31', '10000000-0000-0000-0000-0000000000e1', gen_random_uuid());

select throws_ok(
  $$ insert into public.reserva (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
     values (gen_random_uuid(), 'turista', '40000000-0000-0000-0000-0000000000e4',
             'Turista Tardío', '2026-08-05', '2026-08-07', '10000000-0000-0000-0000-0000000000e2', gen_random_uuid()) $$,
  '23P01',
  null,
  'Regla 8.1/8.2: turista no puede ocupar segunda cama de pieza asignada a empresa'
);

-- Otra empresa distinta tampoco puede compartir la pieza 82 con Constructora Sur
select throws_ok(
  $$ insert into public.reserva (id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
     values (gen_random_uuid(), 'empresa', '40000000-0000-0000-0000-0000000000e4',
             '22000000-0000-0000-0000-0000000000e1', '21000000-0000-0000-0000-0000000000e1',
             '2026-08-01', '2026-08-31', '10000000-0000-0000-0000-0000000000e1', gen_random_uuid()) $$,
  '23P01',
  null,
  'Regla 8.1: dos empresas contratistas distintas no pueden compartir la misma habitación'
);

-- =====================================================================
-- 4. Inviolabilidad de huésped con check-in activo (Pieza 83)
-- =====================================================================
insert into public.reserva (id, tipo_cliente, cama_id, huesped_nombre, huesped_telefono, fecha_inicio, fecha_fin, creado_por, uuid_idempotente) values
  ('50000000-0000-0000-0000-0000000000e5', 'turista', '40000000-0000-0000-0000-0000000000e5',
   'Turista En Pieza', '+56988887777', app.fecha_santiago(now()), app.fecha_santiago(now()) + 3, '10000000-0000-0000-0000-0000000000e2', gen_random_uuid());

insert into public.checkin (id, reserva_id, realizado_por, uuid_idempotente) values
  ('60000000-0000-0000-0000-0000000000e5', '50000000-0000-0000-0000-0000000000e5',
   '10000000-0000-0000-0000-0000000000e2', gen_random_uuid());

select throws_ok(
  $$ insert into public.reserva (id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
     values (gen_random_uuid(), 'empresa', '40000000-0000-0000-0000-0000000000e6',
             '22000000-0000-0000-0000-0000000000e1', '21000000-0000-0000-0000-0000000000e1',
             app.fecha_santiago(now()), app.fecha_santiago(now()) + 10, '10000000-0000-0000-0000-0000000000e1', gen_random_uuid()) $$,
  '23P01',
  null,
  'Regla 8.3: asignación de empresa no puede desplazar a un turista con check-in físico activo'
);

select is(
  (select estado::text from public.reserva where id = '50000000-0000-0000-0000-0000000000e5'),
  'confirmada',
  'Regla 8.3: la reserva del turista con check-in activo permanece confirmada'
);

select is(
  (select count(*)::int from public.aviso_conflicto where habitacion_id = '30000000-0000-0000-0000-0000000000e3'),
  0,
  'Regla 8.3: el bloqueo de empresa no genera aviso de turista desplazado'
);

select * from finish();
rollback;
