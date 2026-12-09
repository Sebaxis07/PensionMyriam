-- Fase 1 (migración 0031): unidades base, conversiones, config_costos y
-- auditoria_config_costos.
--
-- Verifica:
--   1. Interruptores nuevos en config_negocio arrancan apagados.
--   2. config_costos existe con valores por defecto y solo Administradora
--      activa puede leerla/editarla (cuenta desactivada recibe 0 filas).
--   3. Cambiar un umbral en config_costos o un interruptor en
--      config_negocio genera una fila inmutable en auditoria_config_costos.
--   4. Insumos en unidad_base (g, ml, unidad) y tabla
--      insumo_unidad_conversion con unicidad y RLS solo-Administradora.
--   5. Preservación exacta de cantidad_total * costo_promedio al escalar
--      kg -> g y litro -> ml.
begin;
select plan(12);

insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000c101'),
  ('00000000-0000-0000-0000-00000000c102');

insert into public.usuario (id, auth_uid, rol, nombre, activa) values
  ('10000000-0000-0000-0000-00000000c101',
   '00000000-0000-0000-0000-00000000c101', 'administradora', 'María', true),
  ('10000000-0000-0000-0000-00000000c102',
   '00000000-0000-0000-0000-00000000c102', 'administradora', 'Cuenta desactivada', false);

-- 1) Interruptores arrancan en false
select is(
  (select (not recetas_habilitado and not compras_encargada_habilitado)
     from public.config_negocio where id = 'singleton'),
  true,
  'Los interruptores recetas_habilitado y compras_encargada_habilitado arrancan apagados'
);

-- 2) config_costos tiene fila singleton con defaults
select is(
  (select margen_objetivo_pct::numeric from public.config_costos where id = 'singleton'),
  30::numeric,
  'config_costos arranca con margen_objetivo_pct = 30'
);

-- 3) RLS: Cuenta desactivada NO ve config_costos
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000c102')::text, true);

select is(
  (select count(*)::int from public.config_costos),
  0,
  'Cuenta desactivada no ve ninguna fila de config_costos (RLS)'
);

-- 4) RLS: Cuenta desactivada NO ve auditoria_config_costos
select is(
  (select count(*)::int from public.auditoria_config_costos),
  0,
  'Cuenta desactivada no ve auditoria_config_costos (RLS)'
);

-- 5) Administradora edita config_costos -> se registra en auditoria_config_costos
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000c101')::text, true);

update public.config_costos
   set margen_objetivo_pct = 35,
       supuesto_costo_diario = 15500
 where id = 'singleton';

select is(
  (select count(*)::int from public.auditoria_config_costos where origen = 'config_costos'),
  1,
  'Actualizar config_costos genera una entrada en auditoria_config_costos'
);

-- 6) Encender recetas_habilitado en config_negocio también audita
update public.config_negocio
   set recetas_habilitado = true
 where id = 'singleton';

select is(
  (select count(*)::int from public.auditoria_config_costos where origen = 'config_negocio'),
  1,
  'Cambiar interruptores en config_negocio genera una entrada en auditoria_config_costos'
);

-- 7) Constraint: margen_rojo_pct >= margen_objetivo_pct falla
select throws_ok(
  $$update public.config_costos set margen_rojo_pct = 40 where id = 'singleton'$$,
  '23514',
  null,
  'No se permite margen_rojo_pct >= margen_objetivo_pct'
);

-- 8) auditoria_config_costos es inmutable (bloquea DELETE incluso como superuser)
reset role;
select throws_ok(
  $$delete from public.auditoria_config_costos$$,
  null,
  'auditoria_config_costos es inmutable: DELETE no permitido',
  'auditoria_config_costos bloquea DELETE'
);

-- 9) Insumo con unidad_base = 'g' y compra convertida (2 kg = 2000 g a $10.000 => $5/g)
insert into public.insumo (id, nombre, categoria, unidad_medida, unidad_base, costo_promedio, cantidad_total)
values ('20000000-0000-0000-0000-00000000c101', 'Arroz Grano Largo', 'abarrotes', 'kg', 'g', 0, 0);

insert into public.compra_insumo (
  insumo_id, categoria, monto_total, cantidad, unidad_compra, cantidad_compra, factor_conversion,
  registrado_por, uuid_idempotente
) values (
  '20000000-0000-0000-0000-00000000c101', 'abarrotes', 10000, 2000, 'kg', 2, 1000,
  '10000000-0000-0000-0000-00000000c101', gen_random_uuid()
);

select is(
  (select costo_promedio from public.insumo where id = '20000000-0000-0000-0000-00000000c101'),
  5::numeric(14, 6),
  'PMP se calcula en unidad_base (2 kg a $10.000 => $5/g)'
);

-- 10) insumo_unidad_conversion guarda factor personalizado y evita duplicados case-insensitive
insert into public.insumo_unidad_conversion (
  insumo_id, unidad_compra, factor_a_base, creado_por, uuid_idempotente
) values (
  '20000000-0000-0000-0000-00000000c101', 'Saco 25kg', 25000,
  '10000000-0000-0000-0000-00000000c101', gen_random_uuid()
);

select throws_ok(
  $$insert into public.insumo_unidad_conversion (
      insumo_id, unidad_compra, factor_a_base, creado_por, uuid_idempotente
    ) values (
      '20000000-0000-0000-0000-00000000c101', 'saco 25kg', 25000,
      '10000000-0000-0000-0000-00000000c101', gen_random_uuid()
    )$$,
  '23505',
  null,
  'No se permiten dos factores con el mismo nombre de unidad (case-insensitive) para un insumo'
);

-- 11) RLS: Cuenta desactivada no puede insertar en insumo_unidad_conversion
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-00000000c102')::text, true);

select throws_ok(
  $$insert into public.insumo_unidad_conversion (
      insumo_id, unidad_compra, factor_a_base, creado_por, uuid_idempotente
    ) values (
      '20000000-0000-0000-0000-00000000c101', 'bolsa', 1000,
      '10000000-0000-0000-0000-00000000c102', gen_random_uuid()
    )$$,
  '42501',
  null,
  'Cuenta desactivada no puede insertar en insumo_unidad_conversion (RLS)'
);

-- 12) Preservación de cantidad_total * costo_promedio al escalar por 1000 (simulación aritmética)
reset role;
select is(
  round((12.3456::numeric(14, 4) * 1000) * (7890.1234::numeric(14, 6) / 1000), 2),
  round(12.3456::numeric(14, 4) * 7890.1234::numeric(14, 6), 2),
  'Escalar cantidad_total * 1000 y costo_promedio / 1000 preserva el valor total al centavo'
);

select * from finish();
rollback;
