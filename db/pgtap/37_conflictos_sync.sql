-- Migración 0038: reglas de conflictos offline B05 ("gana el que ocurrió
-- primero" con aviso amarillo) y B06 (un trabajador no puede tener dos
-- camas vigentes en fechas que se cruzan).
begin;
select plan(12);

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-0000000000f2');

insert into public.usuario (id, auth_uid, rol, nombre) values
  ('10000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f1', 'administradora', 'María'),
  ('10000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f2', 'administradora', 'Myriam');

-- Habitaciones y camas aisladas para las pruebas
insert into public.habitacion (id, numero, capacidad) values
  ('30000000-0000-0000-0000-0000000000f1', 94, 1),
  ('30000000-0000-0000-0000-0000000000f2', 95, 1),
  ('30000000-0000-0000-0000-0000000000f3', 96, 2);

insert into public.cama (id, habitacion_id, numero) values
  ('40000000-0000-0000-0000-0000000000f1', '30000000-0000-0000-0000-0000000000f1', 1),
  ('40000000-0000-0000-0000-0000000000f2', '30000000-0000-0000-0000-0000000000f2', 1),
  ('40000000-0000-0000-0000-0000000000f3', '30000000-0000-0000-0000-0000000000f3', 1),
  ('40000000-0000-0000-0000-0000000000f4', '30000000-0000-0000-0000-0000000000f3', 2);

-- =====================================================================
-- B05-1: Poner en mantención una pieza con check-in activo -> rechazado
-- =====================================================================
insert into public.reserva (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, creado_por, uuid_idempotente) values
  ('50000000-0000-0000-0000-0000000000f1', 'turista', '40000000-0000-0000-0000-0000000000f1',
   'Huésped Activo', app.fecha_santiago(now()), '10000000-0000-0000-0000-0000000000f2', gen_random_uuid());

insert into public.checkin (id, reserva_id, realizado_por, uuid_idempotente) values
  ('60000000-0000-0000-0000-0000000000f1', '50000000-0000-0000-0000-0000000000f1',
   '10000000-0000-0000-0000-0000000000f2', gen_random_uuid());

select throws_ok(
  $$ update public.habitacion
        set estado = 'en_mantencion', motivo_mantencion = 'Gas',
            mantencion_desde = now(), mantencion_por = '10000000-0000-0000-0000-0000000000f1'
      where id = '30000000-0000-0000-0000-0000000000f1' $$,
  '23514',
  null,
  'B05: poner en mantención una habitación con check-in activo debe ser rechazado (23514)'
);

-- Tras check-out (pasa a en_aseo, ya sin check-in activo), sí se puede poner en mantención
insert into public.checkout (checkin_id, realizado_por, uuid_idempotente) values
  ('60000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f2', gen_random_uuid());

select lives_ok(
  $$ update public.habitacion
        set estado = 'en_mantencion', motivo_mantencion = 'Gas',
            mantencion_desde = now(), mantencion_por = '10000000-0000-0000-0000-0000000000f1'
      where id = '30000000-0000-0000-0000-0000000000f1' $$,
  'B05: poner en mantención una habitación sin check-in activo debe permitirse'
);

-- =====================================================================
-- B05-2: "Gana el que ocurrió primero" (mantención sincronizó primero)
-- =====================================================================
-- Pieza 95 puesta en mantención a T0 por María
update public.habitacion
   set estado = 'en_mantencion',
       motivo_mantencion = 'Baño',
       mantencion_desde = '2026-06-01T14:00:00Z'::timestamptz,
       mantencion_por = '10000000-0000-0000-0000-0000000000f1'
 where id = '30000000-0000-0000-0000-0000000000f2';

insert into public.reserva (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, creado_por, uuid_idempotente) values
  ('50000000-0000-0000-0000-0000000000f2', 'turista', '40000000-0000-0000-0000-0000000000f2',
   'Huésped Tardío', '2026-06-01', '10000000-0000-0000-0000-0000000000f2', gen_random_uuid());

-- Caso A: check-in ocurrió DESPUÉS de mantención (14:05 > 14:00) -> rechazado
select throws_ok(
  $$ insert into public.checkin (reserva_id, realizado_por, fecha_hora, uuid_idempotente)
     values ('50000000-0000-0000-0000-0000000000f2', '10000000-0000-0000-0000-0000000000f2',
             '2026-06-01T14:05:00Z'::timestamptz, gen_random_uuid()) $$,
  'P0001',
  null,
  'B05: check-in ocurrido DESPUÉS de mantención debe rechazarse'
);

select is(
  (select count(*)::int from public.aviso_conflicto where habitacion_id = '30000000-0000-0000-0000-0000000000f2'),
  0,
  'B05: un check-in rechazado no debe generar aviso amarillo'
);

-- Caso B: check-in ocurrió ANTES de mantención (13:50 < 14:00) -> aceptado + aviso amarillo a María
select lives_ok(
  $$ insert into public.checkin (id, reserva_id, realizado_por, fecha_hora, uuid_idempotente)
     values ('60000000-0000-0000-0000-0000000000f2', '50000000-0000-0000-0000-0000000000f2',
             '10000000-0000-0000-0000-0000000000f2', '2026-06-01T13:50:00Z'::timestamptz, gen_random_uuid()) $$,
  'B05: check-in ocurrido ANTES de mantención debe aceptarse'
);

select is(
  (select estado::text from public.habitacion where id = '30000000-0000-0000-0000-0000000000f2'),
  'ocupada',
  'B05: la pieza debe quedar ocupada cuando el ingreso ocurrió antes'
);

select is(
  (select motivo_mantencion from public.habitacion where id = '30000000-0000-0000-0000-0000000000f2'),
  null,
  'B05: al pasar a ocupada se limpia motivo_mantencion'
);

select is(
  (select count(*)::int
     from public.aviso_conflicto
    where destinatario_id = '10000000-0000-0000-0000-0000000000f1'
      and tipo = 'mantencion_desplazada_por_checkin'
      and severidad = 'amarillo'
      and habitacion_numero = 95
      and resuelto = false),
  1,
  'B05: debe crearse un aviso amarillo para María con el número de la pieza'
);

-- =====================================================================
-- B06: Un trabajador no puede tener dos camas vigentes que se cruzan
-- =====================================================================
insert into public.empresa (id, razon_social) values
  ('70000000-0000-0000-0000-0000000000f1', 'Contratista B06');

insert into public.contrato_empresa (id, empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida, creado_por) values
  ('71000000-0000-0000-0000-0000000000f1', '70000000-0000-0000-0000-0000000000f1',
   '2026-07-01', '2026-07-31', 10, 45000, '10000000-0000-0000-0000-0000000000f1');

insert into public.trabajador (id, contrato_empresa_id, nombre) values
  ('72000000-0000-0000-0000-0000000000f1', '71000000-0000-0000-0000-0000000000f1', 'Juan Operario');

-- Primera cama del 1 al 15 de julio
select lives_ok(
  $$ insert into public.reserva
       (tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
     values ('empresa', '40000000-0000-0000-0000-0000000000f3', '72000000-0000-0000-0000-0000000000f1',
             '71000000-0000-0000-0000-0000000000f1', '2026-07-01', '2026-07-15',
             '10000000-0000-0000-0000-0000000000f1', gen_random_uuid()) $$,
  'B06: primera asignación de cama del trabajador debe aceptarse'
);

-- Segunda cama distinta, fechas solapadas (10 al 20 de julio) -> rechazada con 23P01
select throws_ok(
  $$ insert into public.reserva
       (tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
     values ('empresa', '40000000-0000-0000-0000-0000000000f4', '72000000-0000-0000-0000-0000000000f1',
             '71000000-0000-0000-0000-0000000000f1', '2026-07-10', '2026-07-20',
             '10000000-0000-0000-0000-0000000000f2', gen_random_uuid()) $$,
  '23P01',
  null,
  'B06: segunda cama activa del mismo trabajador en fechas que se cruzan debe rechazarse (23P01)'
);

-- Segunda cama distinta en fechas que NO se cruzan (16 al 31 de julio) -> permitida
select lives_ok(
  $$ insert into public.reserva
       (tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
     values ('empresa', '40000000-0000-0000-0000-0000000000f4', '72000000-0000-0000-0000-0000000000f1',
             '71000000-0000-0000-0000-0000000000f1', '2026-07-16', '2026-07-31',
             '10000000-0000-0000-0000-0000000000f2', gen_random_uuid()) $$,
  'B06: cambio de cama en fechas que no se cruzan debe permitirse'
);

-- Reservas de turistas (trabajador_id is null) siguen sin verse afectadas.
--
-- La turista va en una pieza propia desde la migración 0044 (Regla 8):
-- la pieza 96 quedó asignada a la empresa contratista, y una reserva de
-- turista que choque ahí se rechaza por prioridad comercial. Eso es otra
-- regla y esta prueba no es sobre ella: lo que verifica es que el
-- EXCLUDE `reserva_no_solapa_trabajador` no alcance a las reservas sin
-- trabajador. Con pieza propia, la intención queda intacta.
insert into public.habitacion (id, numero, capacidad) values
  ('30000000-0000-0000-0000-0000000000f4', 196, 1);
insert into public.cama (id, habitacion_id, numero) values
  ('40000000-0000-0000-0000-0000000000f5', '30000000-0000-0000-0000-0000000000f4', 1);

select lives_ok(
  $$ insert into public.reserva
       (tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
     values ('turista', '40000000-0000-0000-0000-0000000000f5', 'Turista Libre',
             '2026-07-01', '2026-07-05', '10000000-0000-0000-0000-0000000000f2', gen_random_uuid()) $$,
  'B06: reservas de turista no deben verse bloqueadas por reserva_no_solapa_trabajador'
);

select * from finish();
rollback;
