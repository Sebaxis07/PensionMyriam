begin;
select plan(10);

insert into auth.users(id) values
  ('00000000-0000-0000-0000-00000000fc01'),
  ('00000000-0000-0000-0000-00000000fc02');

insert into public.usuario(id, auth_uid, rol, nombre, activa) values
  ('10000000-0000-0000-0000-00000000fc01', '00000000-0000-0000-0000-00000000fc01', 'administradora', 'Administradora prueba', true),
  ('10000000-0000-0000-0000-00000000fc02', '00000000-0000-0000-0000-00000000fc02', 'administradora', 'Cuenta desactivada prueba', false);

insert into public.empresa(id, razon_social, rut) values
  ('20000000-0000-0000-0000-00000000fc01', 'Minera Conciliación SpA', '77.993.001-2');

insert into public.contrato_empresa(id, empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida, creado_por) values
  ('21000000-0000-0000-0000-00000000fc01', '20000000-0000-0000-0000-00000000fc01', '2030-03-01', '2030-03-31', 5, 42000, '10000000-0000-0000-0000-00000000fc01');

insert into public.conciliacion_diaria(id, contrato_empresa_id, fecha, tipo, headcount_esperado, cantidad_esperada, cantidad_servida) values
  ('60000000-0000-0000-0000-00000000fc01', '21000000-0000-0000-0000-00000000fc01', '2030-03-10', 'almuerzo', 5, 5, 3);

insert into public.justificacion_descuadre(id, conciliacion_diaria_id, motivo, supervisor_nombre, registrado_por) values
  ('70000000-0000-0000-0000-00000000fc01', '60000000-0000-0000-0000-00000000fc01', 'ausencia_justificada', 'Supervisor Inicial', '10000000-0000-0000-0000-00000000fc01');

-- 1. Mantenimiento / pg_cron (superusuario sin JWT) puede ejecutar conciliar_dia()
select set_config('request.jwt.claims', '', true);
select lives_ok(
  $$select public.conciliar_dia('2030-03-10')$$,
  'pg_cron / superusuario sin JWT puede ejecutar conciliar_dia()'
);

-- 2. Cuenta desactivada NO ve, NO inserta, NO edita justificacion_descuadre y NO puede llamar conciliar_dia()
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000fc02"}', true);

select is(
  (select count(*)::int from public.justificacion_descuadre where id = '70000000-0000-0000-0000-00000000fc01'),
  0,
  'Cuenta desactivada no ve filas de justificacion_descuadre'
);

select throws_ok(
  $$insert into public.justificacion_descuadre(conciliacion_diaria_id, motivo, supervisor_nombre, registrado_por)
    values ('60000000-0000-0000-0000-00000000fc01', 'turno_extra', 'Supervisor Intruso', '10000000-0000-0000-0000-00000000fc02')$$,
  '42501',
  null,
  'Cuenta desactivada no puede insertar en justificacion_descuadre'
);

update public.justificacion_descuadre
   set supervisor_nombre = 'Alterado'
 where id = '70000000-0000-0000-0000-00000000fc01';

select throws_ok(
  $$select public.conciliar_dia('2030-03-10')$$,
  '42501',
  null,
  'Cuenta desactivada no puede ejecutar conciliar_dia()'
);

-- 3. Perfil Gestión (administradora) SÍ ve, inserta, edita justificacion_descuadre y ejecuta conciliar_dia()
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000fc01"}', true);

select is(
  (select supervisor_nombre from public.justificacion_descuadre where id = '70000000-0000-0000-0000-00000000fc01'),
  'Supervisor Inicial',
  'el UPDATE de Día a día no alteró justificacion_descuadre y Gestión sí la lee'
);

select lives_ok(
  $$update public.justificacion_descuadre set supervisor_nombre = 'Supervisor Confirmado' where id = '70000000-0000-0000-0000-00000000fc01'$$,
  'Gestión puede actualizar justificacion_descuadre'
);

select is(
  (select supervisor_nombre from public.justificacion_descuadre where id = '70000000-0000-0000-0000-00000000fc01'),
  'Supervisor Confirmado',
  'el cambio de Gestión queda persistido'
);

select lives_ok(
  $$insert into public.justificacion_descuadre(conciliacion_diaria_id, motivo, supervisor_nombre, registrado_por)
    values ('60000000-0000-0000-0000-00000000fc01', 'corte_ruta', 'Supervisor Ruta', '10000000-0000-0000-0000-00000000fc01')$$,
  'Gestión puede insertar en justificacion_descuadre'
);

select lives_ok(
  $$select public.conciliar_dia('2030-03-10')$$,
  'Gestión puede ejecutar conciliar_dia()'
);

-- 4. anon no puede ejecutar conciliar_dia()
reset role;
set local role anon;
select throws_ok(
  $$select public.conciliar_dia('2030-03-10')$$,
  '42501',
  null,
  'sin sesión (anon) no se puede ejecutar conciliar_dia()'
);

reset role;
select * from finish();
rollback;
