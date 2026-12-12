-- Fase 3 (migración 0033): Golden Dataset de referencia (compartido con
-- stockInsumos.test.ts en Vitest) para garantizar cero divergencia entre
-- Postgres y TypeScript.
--
-- Caso de referencia verificable a mano:
--   - Insumo: Arroz (unidad_base = 'g', PMP = $2/g = $2.000/kg)
--   - Plato estándar almuerzo: Arroz con pollo, receta v1 (desde 2026-11-01): 150 g netos, 0% merma
--   - 20 almuerzos entre 2026-11-02 y 2026-11-05 (5 por día) + 1 consumo corregido + 1 cama_noche
--     => Consumo teórico = 20 * 150 g = 3.000 g (750 g/día)
--   - Conteo 1 (2026-11-01 cierre_de_dia): 10.000 g
--   - Compra (2026-11-03): 5.000 g
--   - Merma registrada (2026-11-04): -200 g
--   - Conteo 2 (2026-11-05 cierre_de_dia): 11.200 g
--   - Resultados esperados:
--       consumo_real_bruto = 10.000 + 5.000 - 11.200 = 3.800 g
--       consumo_real_neto  = 3.800 - 200 = 3.600 g
--       varianza_cantidad  = 3.600 - 3.000 = +600 g
--       varianza_pesos     = 600 * $2 = +$1.200
--       varianza_pct       = (600 / 3.000) * 100 = +20.0%
begin;
select plan(11);

insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000e301'),
  ('00000000-0000-0000-0000-00000000e302');

insert into public.usuario (id, auth_uid, rol, nombre, activa) values
  ('10000000-0000-0000-0000-00000000e301',
   '00000000-0000-0000-0000-00000000e301', 'administradora', 'María', true),
  ('10000000-0000-0000-0000-00000000e302',
   '00000000-0000-0000-0000-00000000e302', 'administradora', 'Cuenta desactivada', false);

insert into public.empresa (id, razon_social)
values ('20000000-0000-0000-0000-00000000e301', 'Minera Golden SpA');

insert into public.contrato_empresa (id, empresa_id, vigencia_desde, headcount, tarifa_convenida, creado_por)
values ('21000000-0000-0000-0000-00000000e301', '20000000-0000-0000-0000-00000000e301',
        date '2026-10-01', 10, 30000, '10000000-0000-0000-0000-00000000e301');

-- 5 trabajadores para 5 almuerzos diarios sin chocar con unicidad diaria por trabajador
insert into public.trabajador (id, contrato_empresa_id, nombre) values
  ('22000000-0000-0000-0000-00000000e301', '21000000-0000-0000-0000-00000000e301', 'Trab 1'),
  ('22000000-0000-0000-0000-00000000e302', '21000000-0000-0000-0000-00000000e301', 'Trab 2'),
  ('22000000-0000-0000-0000-00000000e303', '21000000-0000-0000-0000-00000000e301', 'Trab 3'),
  ('22000000-0000-0000-0000-00000000e304', '21000000-0000-0000-0000-00000000e301', 'Trab 4'),
  ('22000000-0000-0000-0000-00000000e305', '21000000-0000-0000-0000-00000000e301', 'Trab 5');

-- Insumo: Arroz en gramos con PMP = $2/g ($2.000/kg)
insert into public.insumo (id, nombre, categoria, unidad_medida, unidad_base, costo_promedio, cantidad_total)
values ('30000000-0000-0000-0000-00000000e301', 'Arroz Golden', 'abarrotes', 'g', 'g', 2, 10000);

-- Plato estándar de almuerzo y receta v1 (150 g netos, 0% merma)
insert into public.plato (id, nombre, tipo_comida, activo, es_estandar, creado_por, uuid_idempotente)
values ('40000000-0000-0000-0000-00000000e301', 'Arroz con pollo', 'almuerzo', true, true,
        '10000000-0000-0000-0000-00000000e301', gen_random_uuid());

insert into public.receta_version (id, plato_id, vigente_desde, creado_por, uuid_idempotente)
values ('41000000-0000-0000-0000-00000000e301', '40000000-0000-0000-0000-00000000e301',
        date '2026-11-01', '10000000-0000-0000-0000-00000000e301', gen_random_uuid());

insert into public.receta_item (version_id, insumo_id, cantidad_neta, merma_pct, uuid_idempotente)
values ('41000000-0000-0000-0000-00000000e301', '30000000-0000-0000-0000-00000000e301',
        150, 0, gen_random_uuid());

-- 20 almuerzos (5 por día entre 2026-11-02 y 2026-11-05)
insert into public.consumo (trabajador_id, tipo_consumo, fecha_hora, registrado_por, uuid_idempotente)
select t.id,
       'almuerzo',
       (d::date + time '13:00:00') at time zone 'America/Santiago',
       '10000000-0000-0000-0000-00000000e302',
       gen_random_uuid()
  from generate_series(date '2026-11-02', date '2026-11-05', interval '1 day') d
 cross join (
   select id from public.trabajador where contrato_empresa_id = '21000000-0000-0000-0000-00000000e301'
 ) t;

-- 1 cama_noche (NO debe descontar arroz)
insert into public.consumo (trabajador_id, tipo_consumo, fecha_hora, registrado_por, uuid_idempotente)
values ('22000000-0000-0000-0000-00000000e301', 'cama_noche',
        (date '2026-11-03' + time '12:00:00') at time zone 'America/Santiago', null, gen_random_uuid());

-- 1 consumo original en 2026-11-04 corregido a cena (sin receta de cena -> no debe sumar arroz)
insert into public.consumo (id, trabajador_id, tipo_consumo, fecha_hora, registrado_por, uuid_idempotente)
values ('50000000-0000-0000-0000-00000000e301', '22000000-0000-0000-0000-00000000e301', 'desayuno',
        (date '2026-11-04' + time '08:00:00') at time zone 'America/Santiago',
        '10000000-0000-0000-0000-00000000e302', gen_random_uuid());
insert into public.consumo (trabajador_id, tipo_consumo, fecha_hora, registrado_por, uuid_idempotente,
                            consumo_corregido_id, justificacion_correccion)
values ('22000000-0000-0000-0000-00000000e301', 'cena',
        (date '2026-11-04' + time '20:00:00') at time zone 'America/Santiago',
        '10000000-0000-0000-0000-00000000e302', gen_random_uuid(),
        '50000000-0000-0000-0000-00000000e301', 'Era cena, no desayuno');

-- Conteo 1 (2026-11-01 cierre_de_dia): 10.000 g
insert into public.movimiento_stock (insumo_id, tipo, cantidad, unidad, fecha, momento, registrado_por, uuid_idempotente)
values ('30000000-0000-0000-0000-00000000e301', 'conteo', 10000, 'g', date '2026-11-01',
        'cierre_de_dia', '10000000-0000-0000-0000-00000000e301', gen_random_uuid());

-- Compra (2026-11-03): 5.000 g a $10.000 ($2/g, mantiene PMP = $2/g)
insert into public.compra_insumo (insumo_id, categoria, monto_total, cantidad, unidad_compra, cantidad_compra, factor_conversion, fecha, registrado_por, uuid_idempotente)
values ('30000000-0000-0000-0000-00000000e301', 'abarrotes', 10000, 5000, 'kg', 5, 1000,
        date '2026-11-03', '10000000-0000-0000-0000-00000000e301', gen_random_uuid());

-- Merma registrada (2026-11-04): -200 g
insert into public.movimiento_stock (insumo_id, tipo, cantidad, unidad, fecha, momento, motivo, registrado_por, uuid_idempotente)
values ('30000000-0000-0000-0000-00000000e301', 'merma', -200, 'g', date '2026-11-04',
        'cierre_de_dia', 'Bolsa rota', '10000000-0000-0000-0000-00000000e301', gen_random_uuid());

-- Conteo 2 (2026-11-05 cierre_de_dia): 11.200 g
insert into public.movimiento_stock (insumo_id, tipo, cantidad, unidad, fecha, momento, registrado_por, uuid_idempotente)
values ('30000000-0000-0000-0000-00000000e301', 'conteo', 11200, 'g', date '2026-11-05',
        'cierre_de_dia', '10000000-0000-0000-0000-00000000e301', gen_random_uuid());

-- --- Verificaciones como Administradora ---
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000e301')::text, true);

select is(
  (select sum(consumo_teorico_base)::numeric from app.v_consumo_teorico_diario where insumo_id = '30000000-0000-0000-0000-00000000e301'),
  3000::numeric,
  'Golden: consumo teórico total = 3.000 g (20 almuerzos x 150 g)'
);

select is(
  (select consumo_teorico_base::numeric from app.v_consumo_teorico_diario where insumo_id = '30000000-0000-0000-0000-00000000e301' and fecha = date '2026-11-03'),
  750::numeric,
  'Golden: consumo teórico diario (2026-11-03) = 750 g (5 almuerzos x 150 g, cama_noche excluida)'
);

select is(
  (select consumo_real_bruto::numeric from app.v_varianza_insumo_receta where insumo_id = '30000000-0000-0000-0000-00000000e301'),
  3800::numeric,
  'Golden: consumo real bruto = 10.000 + 5.000 - 11.200 = 3.800 g'
);

select is(
  (select mermas_registradas::numeric from app.v_varianza_insumo_receta where insumo_id = '30000000-0000-0000-0000-00000000e301'),
  200::numeric,
  'Golden: mermas registradas en el período = 200 g'
);

select is(
  (select consumo_real_neto::numeric from app.v_varianza_insumo_receta where insumo_id = '30000000-0000-0000-0000-00000000e301'),
  3600::numeric,
  'Golden: consumo real neto de mermas = 3.800 - 200 = 3.600 g'
);

select is(
  (select varianza_cantidad::numeric from app.v_varianza_insumo_receta where insumo_id = '30000000-0000-0000-0000-00000000e301'),
  600::numeric,
  'Golden: varianza sin explicar = 3.600 - 3.000 = +600 g'
);

select is(
  (select varianza_pesos::numeric from app.v_varianza_insumo_receta where insumo_id = '30000000-0000-0000-0000-00000000e301'),
  1200::numeric,
  'Golden: varianza en pesos = 600 g x $2/g = +$1.200'
);

select is(
  (select varianza_pct::numeric from app.v_varianza_insumo_receta where insumo_id = '30000000-0000-0000-0000-00000000e301'),
  20.0::numeric,
  'Golden: varianza en porcentaje = +20.0%'
);

-- Verificar momento inválido rechazado por CHECK
select throws_ok(
  $$insert into public.movimiento_stock (insumo_id, tipo, cantidad, unidad, fecha, momento, registrado_por, uuid_idempotente)
    values ('30000000-0000-0000-0000-00000000e301', 'conteo', 1000, 'g', date '2026-11-06',
            'mediodia', '10000000-0000-0000-0000-00000000e301', gen_random_uuid())$$,
  '23514',
  null,
  'momento solo acepta inicio_de_dia o cierre_de_dia'
);

-- --- RLS: Cuenta desactivada recibe 0 filas en vistas de consumo teórico y varianza ---
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000e302')::text, true);

select is(
  (select count(*)::int from app.v_consumo_teorico_diario),
  0,
  'Cuenta desactivada no ve filas en app.v_consumo_teorico_diario (RLS via security_invoker)'
);

select is(
  (select count(*)::int from app.v_varianza_insumo_receta),
  0,
  'Cuenta desactivada no ve filas en app.v_varianza_insumo_receta (RLS via security_invoker)'
);

select * from finish();
rollback;
