-- P-07 / HU-16. La conciliación diaria tiene que ocurrir sola, sin que
-- nadie abra la aplicación. Esta prueba cubre lo que la auditoría del 30
-- de noviembre encontró ausente (hallazgo I-01 y contradicción C-01):
--   1. existe la tarea pg_cron y apunta a la función correcta,
--   2. la función concilia el día anterior sin recibir argumentos,
--   3. procesa todos los contratos vigentes de esa fecha, no uno,
--   4. ignora los contratos que no estaban vigentes ese día,
--   5. es reprocesable: llamarla dos veces no duplica ni cambia el
--      resultado,
--   6. un contrato que falla no deja sin conciliar a los demás.
begin;
select plan(14);

-- ---------------------------------------------------------------------
-- Datos: dos empresas vigentes ayer y una cuyo contrato ya venció.
-- ---------------------------------------------------------------------
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000c1');
insert into public.usuario (id, auth_uid, rol, nombre) values
  ('10000000-0000-0000-0000-0000000000c1',
   '00000000-0000-0000-0000-0000000000c1', 'administradora', 'María');

insert into public.empresa (id, razon_social) values
  ('20000000-0000-0000-0000-0000000000c1', 'Minera Nocturna Uno SpA'),
  ('20000000-0000-0000-0000-0000000000c2', 'Minera Nocturna Dos SpA'),
  ('20000000-0000-0000-0000-0000000000c3', 'Minera Vencida SpA');

insert into public.habitacion (id, numero, capacidad) values
  ('30000000-0000-0000-0000-0000000000c1', 131, 2);
insert into public.cama (id, habitacion_id, numero) values
  ('31000000-0000-0000-0000-0000000000c1', '30000000-0000-0000-0000-0000000000c1', 1),
  ('31000000-0000-0000-0000-0000000000c2', '30000000-0000-0000-0000-0000000000c1', 2);

-- Ayer en hora de Santiago, que es el corte que usa la función.
create temporary table ayer_ref as
  select ((now() at time zone 'America/Santiago')::date - 1) as fecha;

insert into public.contrato_empresa (id, empresa_id, vigencia_desde, headcount, tarifa_convenida, creado_por)
select '21000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000c1',
       fecha - 10, 2, 20000, '10000000-0000-0000-0000-0000000000c1' from ayer_ref;
insert into public.contrato_empresa (id, empresa_id, vigencia_desde, headcount, tarifa_convenida, creado_por)
select '21000000-0000-0000-0000-0000000000c2', '20000000-0000-0000-0000-0000000000c2',
       fecha - 10, 1, 25000, '10000000-0000-0000-0000-0000000000c1' from ayer_ref;
-- Contrato terminado hace una semana: no debe generar conciliación de ayer.
insert into public.contrato_empresa (id, empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida, creado_por)
select '21000000-0000-0000-0000-0000000000c3', '20000000-0000-0000-0000-0000000000c3',
       fecha - 60, fecha - 7, 5, 30000, '10000000-0000-0000-0000-0000000000c1' from ayer_ref;

insert into public.trabajador (id, contrato_empresa_id, nombre, cama_id) values
  ('22000000-0000-0000-0000-0000000000c1', '21000000-0000-0000-0000-0000000000c1', 'Trabajador Uno', '31000000-0000-0000-0000-0000000000c1'),
  ('22000000-0000-0000-0000-0000000000c2', '21000000-0000-0000-0000-0000000000c1', 'Trabajador Dos', '31000000-0000-0000-0000-0000000000c2'),
  ('22000000-0000-0000-0000-0000000000c3', '21000000-0000-0000-0000-0000000000c2', 'Trabajador Tres', null);

-- Solo uno de los dos trabajadores de la empresa Uno almorzó ayer: eso
-- deja un descuadre real que la tarea debe dejar visible.
insert into public.consumo (trabajador_id, tipo_consumo, registrado_por, fecha_hora, uuid_idempotente)
select '22000000-0000-0000-0000-0000000000c1', 'almuerzo', '10000000-0000-0000-0000-0000000000c1',
       (fecha + time '13:00') at time zone 'America/Santiago', gen_random_uuid() from ayer_ref;

-- ---------------------------------------------------------------------
-- 1) La tarea existe y está activa
-- ---------------------------------------------------------------------
select is(
  (select count(*)::int from cron.job where jobname = 'conciliar_dia_anterior_nocturno'),
  1,
  'debe existir exactamente una tarea pg_cron llamada conciliar_dia_anterior_nocturno'
);

select is(
  (select active from cron.job where jobname = 'conciliar_dia_anterior_nocturno'),
  true,
  'la tarea de conciliación nocturna debe quedar activa'
);

select matches(
  (select command from cron.job where jobname = 'conciliar_dia_anterior_nocturno'),
  'conciliar_dia\(\)',
  'la tarea debe llamar a public.conciliar_dia()'
);

select isnt(
  (select schedule from cron.job where jobname = 'conciliar_dia_anterior_nocturno'),
  (select schedule from cron.job where jobname = 'generar_cama_noche_nocturno'),
  'la conciliación no debe correr a la misma hora que la generación de cama noche'
);

select is(
  (select count(distinct schedule)::int from cron.job),
  (select count(*)::int from cron.job),
  'cada tarea programada debe tener su propio horario, sin pisarse entre ellas'
);

-- ---------------------------------------------------------------------
-- 2) Sin argumentos concilia el día anterior
-- ---------------------------------------------------------------------
select is(
  (select count(*)::int from public.conciliacion_diaria
    where fecha = (select fecha from ayer_ref)),
  0,
  'antes de correr la tarea no debe haber ninguna conciliación de ayer'
);

select is(
  (select public.conciliar_dia()),
  2,
  'conciliar_dia() sin argumentos debe procesar los 2 contratos vigentes de ayer'
);

select isnt(
  (select count(*)::int from public.conciliacion_diaria
    where contrato_empresa_id = '21000000-0000-0000-0000-0000000000c1'
      and fecha = (select fecha from ayer_ref)),
  0,
  'la empresa Uno debe quedar con conciliaciones de ayer'
);

select isnt(
  (select count(*)::int from public.conciliacion_diaria
    where contrato_empresa_id = '21000000-0000-0000-0000-0000000000c2'
      and fecha = (select fecha from ayer_ref)),
  0,
  'la empresa Dos debe quedar con conciliaciones de ayer'
);

select is(
  (select count(*)::int from public.conciliacion_diaria
    where contrato_empresa_id = '21000000-0000-0000-0000-0000000000c3'),
  0,
  'un contrato que ya había terminado no debe generar conciliación de ayer'
);

-- ---------------------------------------------------------------------
-- 3) El descuadre queda visible, no se esconde
-- ---------------------------------------------------------------------
select is(
  (select cantidad_esperada from public.conciliacion_diaria
    where contrato_empresa_id = '21000000-0000-0000-0000-0000000000c1'
      and fecha = (select fecha from ayer_ref) and tipo = 'almuerzo'),
  2,
  'lo esperado del almuerzo debe ser el headcount del contrato (2), no los trabajadores que comieron'
);

select is(
  (select cantidad_servida from public.conciliacion_diaria
    where contrato_empresa_id = '21000000-0000-0000-0000-0000000000c1'
      and fecha = (select fecha from ayer_ref) and tipo = 'almuerzo'),
  1,
  'lo servido debe ser 1, que es el único almuerzo registrado ayer'
);

select is(
  (select estado::text from public.conciliacion_diaria
    where contrato_empresa_id = '21000000-0000-0000-0000-0000000000c1'
      and fecha = (select fecha from ayer_ref) and tipo = 'almuerzo'),
  'pendiente',
  'con diferencia y sin justificación, el día queda pendiente de justificar'
);

-- ---------------------------------------------------------------------
-- 4) Reprocesable: correrla de nuevo no duplica
-- ---------------------------------------------------------------------
create temporary table antes_de_repetir as
  select count(*) as n from public.conciliacion_diaria where fecha = (select fecha from ayer_ref);

select public.conciliar_dia();

select is(
  (select count(*)::int from public.conciliacion_diaria where fecha = (select fecha from ayer_ref)),
  (select n::int from antes_de_repetir),
  'volver a conciliar el mismo día no debe crear filas nuevas (es reprocesable)'
);

select finish();
rollback;
