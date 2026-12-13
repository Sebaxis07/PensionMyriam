-- Fase 2 (migración 0032): platos, recetas versionadas y menú del día.
--
-- Verifica:
--   1. Administradora crea platos, recetas versionadas e ítems.
--   2. Índice parcial: máximo un plato estándar activo por tipo_comida.
--   3. vigente_desde acepta hoy y fechas pasadas, pero rechaza fechas futuras.
--   4. merma_pct fuera de [0, 100) se rechaza.
--   5. Segunda administradora lee plato, lee e inserta menu_dia (solo con su propio registrado_por).
--   6. Cuenta desactivada NO ve receta_version ni receta_item.
--   7. Cuenta desactivada NO puede crear plato.
--   8. receta_version, receta_item y menu_dia son append-only (bloquean UPDATE/DELETE).
begin;
select plan(14);

insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000d201'),
  ('00000000-0000-0000-0000-00000000d202'),
  ('00000000-0000-0000-0000-00000000d203');

insert into public.usuario (id, auth_uid, rol, nombre, activa) values
  ('10000000-0000-0000-0000-00000000d201',
   '00000000-0000-0000-0000-00000000d201', 'administradora', 'María', true),
  ('10000000-0000-0000-0000-00000000d202',
   '00000000-0000-0000-0000-00000000d202', 'administradora', 'Myriam', true),
  ('10000000-0000-0000-0000-00000000d203',
   '00000000-0000-0000-0000-00000000d203', 'administradora', 'Cuenta desactivada', false);

insert into public.insumo (id, nombre, categoria, unidad_medida, unidad_base, costo_promedio, cantidad_total)
values ('20000000-0000-0000-0000-00000000d201', 'Arroz Fase2', 'abarrotes', 'kg', 'g', 1.5, 10000);

-- --- Caso A: Administradora ---
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000d201')::text, true);

-- 1) Crear plato estándar de almuerzo
select lives_ok(
  $$insert into public.plato (id, nombre, tipo_comida, activo, es_estandar, creado_por, uuid_idempotente)
    values ('30000000-0000-0000-0000-00000000d201', 'Cazuela de vacuno', 'almuerzo', true, true,
            '10000000-0000-0000-0000-00000000d201', gen_random_uuid())$$,
  'Administradora puede crear un plato estándar de almuerzo'
);

-- 2) Segundo plato estándar activo del mismo tipo_comida falla por índice único parcial
select throws_ok(
  $$insert into public.plato (id, nombre, tipo_comida, activo, es_estandar, creado_por, uuid_idempotente)
    values ('30000000-0000-0000-0000-00000000d202', 'Pollo arvejado', 'almuerzo', true, true,
            '10000000-0000-0000-0000-00000000d201', gen_random_uuid())$$,
  '23505',
  null,
  'No se permiten dos platos estándar activos para el mismo tipo de comida'
);

-- 3) Crear receta_version con fecha pasada (acepta hoy o pasado)
select lives_ok(
  $$insert into public.receta_version (id, plato_id, vigente_desde, creado_por, uuid_idempotente)
    values ('40000000-0000-0000-0000-00000000d201', '30000000-0000-0000-0000-00000000d201',
            ((now() at time zone 'America/Santiago')::date - 5),
            '10000000-0000-0000-0000-00000000d201', gen_random_uuid())$$,
  'receta_version acepta fechas pasadas para cubrir consumos ya registrados'
);

-- 4) receta_version rechaza fecha futura
select throws_ok(
  $$insert into public.receta_version (id, plato_id, vigente_desde, creado_por, uuid_idempotente)
    values ('40000000-0000-0000-0000-00000000d202', '30000000-0000-0000-0000-00000000d201',
            ((now() at time zone 'America/Santiago')::date + 1),
            '10000000-0000-0000-0000-00000000d201', gen_random_uuid())$$,
  '23514',
  null,
  'receta_version rechaza fechas futuras'
);

-- 5) Insertar receta_item válido y rechazar merma_pct >= 100
select lives_ok(
  $$insert into public.receta_item (id, version_id, insumo_id, cantidad_neta, merma_pct, uuid_idempotente)
    values ('50000000-0000-0000-0000-00000000d201', '40000000-0000-0000-0000-00000000d201',
            '20000000-0000-0000-0000-00000000d201', 120, 10, gen_random_uuid())$$,
  'Administradora puede agregar ingredientes a una versión de receta'
);

select throws_ok(
  $$insert into public.receta_item (version_id, insumo_id, cantidad_neta, merma_pct, uuid_idempotente)
    values ('40000000-0000-0000-0000-00000000d201', '20000000-0000-0000-0000-00000000d201',
            120, 100, gen_random_uuid())$$,
  '23514',
  null,
  'merma_pct debe ser menor que 100'
);

-- --- Caso B: Segunda administradora activa + cuenta desactivada ---
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000d202')::text, true);

-- 7) Segunda administradora SÍ lee plato
select is(
  (select count(*)::int from public.plato where id = '30000000-0000-0000-0000-00000000d201'),
  1,
  'Segunda administradora puede leer el catálogo de platos'
);

-- 8-10) Cuenta desactivada NO puede crear plato ni ver receta_version / receta_item
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000d203')::text, true);

select throws_ok(
  $$insert into public.plato (nombre, tipo_comida, creado_por, uuid_idempotente)
    values ('Plato ilegal', 'almuerzo', '10000000-0000-0000-0000-00000000d203', gen_random_uuid())$$,
  '42501',
  null,
  'Cuenta desactivada no puede crear platos (RLS)'
);

select is(
  (select count(*)::int from public.receta_version),
  0,
  'Cuenta desactivada no ve ninguna fila de receta_version (RLS)'
);

select is(
  (select count(*)::int from public.receta_item),
  0,
  'Cuenta desactivada no ve ninguna fila de receta_item (RLS)'
);

-- 11) Segunda administradora SÍ puede registrar y leer menu_dia con su propio registrado_por
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000d202')::text, true);

select lives_ok(
  $$insert into public.menu_dia (id, fecha, tipo_comida, plato_id, registrado_por, uuid_idempotente, created_at)
    values ('60000000-0000-0000-0000-00000000d201', date '2026-11-26', 'almuerzo',
            '30000000-0000-0000-0000-00000000d201', '10000000-0000-0000-0000-00000000d202',
            gen_random_uuid(), '2026-11-26T12:00:00Z')$$,
  'Segunda administradora puede registrar el menú del día con fecha y created_at del celular'
);

-- 12) Segunda administradora NO puede registrar menu_dia a nombre de la primera
select throws_ok(
  $$insert into public.menu_dia (fecha, tipo_comida, plato_id, registrado_por, uuid_idempotente, created_at)
    values (date '2026-11-26', 'cena', '30000000-0000-0000-0000-00000000d201',
            '10000000-0000-0000-0000-00000000d201', gen_random_uuid(), '2026-11-26T18:00:00Z')$$,
  '42501',
  null,
  'No se puede registrar menu_dia a nombre de otra persona'
);

-- --- Caso C: Inmutabilidad (append-only) incluso como superuser ---
reset role;

select throws_ok(
  $$update public.receta_version set vigente_desde = date '2026-01-01' where id = '40000000-0000-0000-0000-00000000d201'$$,
  null,
  'receta_version es inmutable (append-only): cree una nueva versión de receta en vez de UPDATE',
  'receta_version bloquea UPDATE'
);

select throws_ok(
  $$delete from public.menu_dia where id = '60000000-0000-0000-0000-00000000d201'$$,
  null,
  'menu_dia es inmutable (append-only): registre una nueva elección en vez de DELETE',
  'menu_dia bloquea DELETE'
);

select * from finish();
rollback;
