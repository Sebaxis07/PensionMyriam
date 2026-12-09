begin;
select plan(11);

insert into auth.users(id) values
  ('00000000-0000-0000-0000-00000000dc01'),
  ('00000000-0000-0000-0000-00000000dc02');

insert into public.usuario(id, auth_uid, rol, nombre, activa) values
  ('10000000-0000-0000-0000-00000000dc01', '00000000-0000-0000-0000-00000000dc01', 'administradora', 'Administradora prueba', true),
  ('10000000-0000-0000-0000-00000000dc02', '00000000-0000-0000-0000-00000000dc02', 'administradora', 'Cuenta desactivada prueba', false);

insert into public.insumo(id, nombre, categoria, unidad_medida, unidad_base) values
  ('80000000-0000-0000-0000-00000000dc01', 'Arroz Prueba Tardía', 'abarrotes', 'g', 'g');

-- 1. Gestión puede registrar una declaración de semana sin compras
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000dc01"}', true);

select lives_ok(
  $$insert into public.declaracion_sin_compras(id, fecha_desde, fecha_hasta, registrado_por, uuid_idempotente)
    values (
      '90000000-0000-0000-0000-00000000dc01',
      (now() at time zone 'America/Santiago')::date - 6,
      (now() at time zone 'America/Santiago')::date,
      '10000000-0000-0000-0000-00000000dc01',
      '91000000-0000-0000-0000-00000000dc01'
    )$$,
  'Gestión puede registrar una declaración de semana sin compras'
);

-- 2. Idempotencia: repetir uuid_idempotente falla con 23505
select throws_ok(
  $$insert into public.declaracion_sin_compras(fecha_desde, fecha_hasta, registrado_por, uuid_idempotente)
    values (
      (now() at time zone 'America/Santiago')::date - 6,
      (now() at time zone 'America/Santiago')::date,
      '10000000-0000-0000-0000-00000000dc01',
      '91000000-0000-0000-0000-00000000dc01'
    )$$,
  '23505',
  null,
  'uuid_idempotente evita duplicar declaraciones sin compras'
);

-- 3. Rango invertido (fecha_hasta < fecha_desde) falla con 23514
select throws_ok(
  $$insert into public.declaracion_sin_compras(fecha_desde, fecha_hasta, registrado_por, uuid_idempotente)
    values (
      (now() at time zone 'America/Santiago')::date,
      (now() at time zone 'America/Santiago')::date - 2,
      '10000000-0000-0000-0000-00000000dc01',
      gen_random_uuid()
    )$$,
  '23514',
  null,
  'no se acepta fecha_hasta menor que fecha_desde'
);

-- 4. Fecha futura en declaracion_sin_compras falla con 23514
select throws_ok(
  $$insert into public.declaracion_sin_compras(fecha_desde, fecha_hasta, registrado_por, uuid_idempotente)
    values (
      (now() at time zone 'America/Santiago')::date,
      (now() at time zone 'America/Santiago')::date + 2,
      '10000000-0000-0000-0000-00000000dc01',
      gen_random_uuid()
    )$$,
  '23514',
  null,
  'no se acepta una declaración con fecha futura'
);

-- 5. Inmutable: no se permite UPDATE ni DELETE (even as superuser)
reset role;
select throws_ok(
  $$update public.declaracion_sin_compras set fecha_hasta = fecha_hasta where id = '90000000-0000-0000-0000-00000000dc01'$$,
  '23514',
  null,
  'declaracion_sin_compras no permite UPDATE'
);

select throws_ok(
  $$delete from public.declaracion_sin_compras where id = '90000000-0000-0000-0000-00000000dc01'$$,
  '23514',
  null,
  'declaracion_sin_compras no permite DELETE'
);

-- 6. Cuenta desactivada no lee ni inserta declaracion_sin_compras
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000dc02"}', true);

select is(
  (select count(*)::int from public.declaracion_sin_compras where id = '90000000-0000-0000-0000-00000000dc01'),
  0,
  'Cuenta desactivada no ve declaraciones de semana sin compras'
);

select throws_ok(
  $$insert into public.declaracion_sin_compras(fecha_desde, fecha_hasta, registrado_por, uuid_idempotente)
    values (
      (now() at time zone 'America/Santiago')::date - 6,
      (now() at time zone 'America/Santiago')::date,
      '10000000-0000-0000-0000-00000000dc02',
      gen_random_uuid()
    )$$,
  '42501',
  null,
  'Cuenta desactivada no puede insertar en declaracion_sin_compras'
);

-- 7. Compra en compra_insumo: fecha futura rechazada (23514) y compra tardía aceptada con PMP
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000dc01"}', true);

select throws_ok(
  $$insert into public.compra_insumo(insumo_id, categoria, monto_total, cantidad, fecha, registrado_por, uuid_idempotente)
    values (
      '80000000-0000-0000-0000-00000000dc01',
      'abarrotes',
      10000,
      5000,
      (now() at time zone 'America/Santiago')::date + 1,
      '10000000-0000-0000-0000-00000000dc01',
      gen_random_uuid()
    )$$,
  '23514',
  null,
  'compra_insumo rechaza compras nuevas con fecha futura'
);

select lives_ok(
  $$insert into public.compra_insumo(insumo_id, categoria, monto_total, cantidad, fecha, registrado_por, uuid_idempotente)
    values (
      '80000000-0000-0000-0000-00000000dc01',
      'abarrotes',
      12000,
      6000,
      (now() at time zone 'America/Santiago')::date - 10,
      '10000000-0000-0000-0000-00000000dc01',
      gen_random_uuid()
    )$$,
  'compra tardía con fecha anterior se registra normalmente en el histórico'
);

select is(
  round((select costo_promedio from public.insumo where id = '80000000-0000-0000-0000-00000000dc01'), 2),
  2.00::numeric,
  'el PMP del insumo se recalcula desde la compra tardía (12000 / 6000 = 2.00 por gramo)'
);

reset role;
select * from finish();
rollback;
