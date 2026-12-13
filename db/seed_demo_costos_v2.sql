-- =====================================================================
-- SEED DEMO — MÓDULO COSTOS, STOCK, RECETAS Y MÁRGENES (v2)
-- =====================================================================
-- ADVERTENCIA: SOLO PARA DESARROLLO Y DEMOSTRACIÓN.
-- NUNCA EJECUTAR CONTRA LA BASE DE DATOS REAL / PRODUCCIÓN.
--
-- Protección integrada:
--   1. Exige `SET LOCAL app.entorno_demo = 'SI_SOLO_DESARROLLO'`.
--   2. Rechaza si el nombre de la base contiene 'prod' o 'real'.
--   3. Rechaza si el servidor escucha en una IP pública (solo local/Docker).
--
-- Contenido (todos datos ficticios marcados con "(Demo)"):
--   - Activa `recetas_habilitado = true` y `conteo_stock_habilitado = true`.
--   - 8 insumos con unidad_base (g, ml, unidad), compras y PMP realista.
--   - Compras indirectas (gas + aseo = $120.000).
--   - 5 platos con receta versionada (vigente_desde = hoy - 20 días).
--   - Menú de 2 semanas (14 días), dejando 1 día (hoy - 2) sin menú
--     en almuerzo y cena para mostrar la advertencia de cobertura.
--   - 1 contrato B2B ("Minera Paposo Demo SpA") con 10 trabajadores,
--     donde 8 consumen durante 14 días y 2 no consumen.
--   - 3 conteos de Arroz (con 2 períodos consecutivos en varianza roja)
--     para disparar la sugerencia "Revisar la receta".
--
-- Uso recomendado (Windows PowerShell):
--   .\scripts\cargar-seed-demo-costos.ps1
-- =====================================================================
begin;

set local timezone to 'America/Santiago';

do $$
declare
  v_flag            text := coalesce(current_setting('app.entorno_demo', true), '');
  v_db              text := lower(current_database());
  v_ip              text := coalesce(host(inet_server_addr()), '127.0.0.1');
  v_admin           uuid;
  v_encargada       uuid;
  v_hoy             date := (now() at time zone 'America/Santiago')::date;
  v_inicio_14       date := ((now() at time zone 'America/Santiago')::date - 13);
  v_empresa_id      uuid;
  v_contrato_id     uuid;
  v_trabajadores    uuid[] := array[]::uuid[];
  v_trab_id         uuid;

  -- 8 insumos
  v_ins_arroz       uuid;
  v_ins_pollo       uuid;
  v_ins_fideos      uuid;
  v_ins_carne       uuid;
  v_ins_aceite      uuid;
  v_ins_pan         uuid;
  v_ins_huevos      uuid;
  v_ins_leche       uuid;
  -- 2 insumos indirectos
  v_ins_gas         uuid;
  v_ins_aseo        uuid;

  -- 5 platos + versiones
  v_plato_des       uuid;
  v_plato_alm1      uuid;
  v_plato_alm2      uuid;
  v_plato_cen1      uuid;
  v_plato_cen2      uuid;
  v_ver_des         uuid;
  v_ver_alm1        uuid;
  v_ver_alm2        uuid;
  v_ver_cen1        uuid;
  v_ver_cen2        uuid;

  v_dia             date;
  v_idx             int;
  v_t               int;
  v_hab_num         int;
  v_hab_id          uuid;
begin
  -- ===================================================================
  -- PROTECCIÓN ANTI-PRODUCCIÓN
  -- ===================================================================
  if v_flag <> 'SI_SOLO_DESARROLLO' then
    raise exception 'BLOQUEADO: seed_demo_costos_v2.sql es SOLO para desarrollo. Ejecuta via scripts/cargar-seed-demo-costos.ps1 o define SET LOCAL app.entorno_demo = ''SI_SOLO_DESARROLLO''.';
  end if;

  if v_db like '%prod%' or v_db like '%real%' then
    raise exception 'BLOQUEADO: el nombre de la base (%) parece de producción. Abortando seed demo.', v_db;
  end if;

  if not (v_ip in ('127.0.0.1', '::1') or v_ip like '172.%' or v_ip like '10.%' or v_ip like '192.168.%') then
    raise exception 'BLOQUEADO: IP de servidor (%) no es red local/Docker. Abortando seed demo.', v_ip;
  end if;

  -- ===================================================================
  -- USUARIOS EXISTENTES (dos cuentas administradoras)
  -- ===================================================================
  select id into v_admin from public.usuario where rol = 'administradora' order by created_at asc limit 1;
  if v_admin is null then
    raise exception 'No existe una cuenta Administradora en public.usuario. Crea la cuenta inicial primero.';
  end if;

  select id into v_encargada from public.usuario where rol = 'administradora' and id <> v_admin order by created_at asc limit 1;
  if v_encargada is null then
    v_encargada := v_admin;
  end if;

  -- Idempotencia: si ya está cargada la empresa demo de Costos v2, salir sin duplicar
  if exists (select 1 from public.empresa where rut = '76.999.888-7') then
    raise notice 'Los datos demo de Costos v2 (Minera Paposo Demo SpA) ya están cargados. No se duplicó nada.';
    return;
  end if;

  -- Activar interruptores del módulo en desarrollo
  update public.config_negocio
     set recetas_habilitado = true,
         conteo_stock_habilitado = true
   where id = 'singleton';

  -- ===================================================================
  -- 0. ASEGURAR 8 HABITACIONES CON CAMAS (regla de negocio: 8 piezas)
  -- ===================================================================
  for v_hab_num in 1..8 loop
    if not exists (select 1 from public.habitacion where numero = v_hab_num) then
      insert into public.habitacion (numero, capacidad, estado, motivo_mantencion)
      values (v_hab_num, 2, 'disponible', null)
      returning id into v_hab_id;

      insert into public.cama (habitacion_id, numero) values
        (v_hab_id, 1),
        (v_hab_id, 2);
    end if;
  end loop;

  -- ===================================================================
  -- 1. 8 INSUMOS DE ALIMENTACIÓN + 2 INDIRECTOS (con compras y PMP)
  -- ===================================================================
  insert into public.insumo (nombre, categoria, unidad_medida, unidad_base)
  values ('Arroz grado 1 (Demo)', 'abarrotes', 'g', 'g')
  returning id into v_ins_arroz;

  insert into public.insumo (nombre, categoria, unidad_medida, unidad_base)
  values ('Pechuga de pollo (Demo)', 'carnes', 'g', 'g')
  returning id into v_ins_pollo;

  insert into public.insumo (nombre, categoria, unidad_medida, unidad_base)
  values ('Fideos tallarines (Demo)', 'abarrotes', 'g', 'g')
  returning id into v_ins_fideos;

  insert into public.insumo (nombre, categoria, unidad_medida, unidad_base)
  values ('Carne molida (Demo)', 'carnes', 'g', 'g')
  returning id into v_ins_carne;

  insert into public.insumo (nombre, categoria, unidad_medida, unidad_base)
  values ('Aceite vegetal (Demo)', 'abarrotes', 'ml', 'ml')
  returning id into v_ins_aceite;

  insert into public.insumo (nombre, categoria, unidad_medida, unidad_base)
  values ('Pan hallulla (Demo)', 'abarrotes', 'unidad', 'unidad')
  returning id into v_ins_pan;

  insert into public.insumo (nombre, categoria, unidad_medida, unidad_base)
  values ('Huevos (Demo)', 'abarrotes', 'unidad', 'unidad')
  returning id into v_ins_huevos;

  insert into public.insumo (nombre, categoria, unidad_medida, unidad_base)
  values ('Leche entera (Demo)', 'abarrotes', 'ml', 'ml')
  returning id into v_ins_leche;

  insert into public.insumo (nombre, categoria, unidad_medida, unidad_base)
  values ('Gas licuado 45 kg (Demo)', 'gas_combustible', 'unidad', 'unidad')
  returning id into v_ins_gas;

  insert into public.insumo (nombre, categoria, unidad_medida, unidad_base)
  values ('Insumos de aseo (Demo)', 'aseo', 'unidad', 'unidad')
  returning id into v_ins_aseo;

  -- Marcar insumos clave en conteo semanal
  insert into public.conteo_insumo_config (insumo_id, nombre_visible, unidad_medida, orden, activo, creado_por) values
    (v_ins_arroz,  'Arroz grado 1 (Demo)',    'kg', 1, true, v_admin),
    (v_ins_pollo,  'Pechuga de pollo (Demo)', 'kg', 2, true, v_admin),
    (v_ins_fideos, 'Fideos tallarines (Demo)','kg', 3, true, v_admin),
    (v_ins_aceite, 'Aceite vegetal (Demo)',   'L',  4, true, v_admin)
  on conflict (insumo_id) do update set activo = true;

  -- Compras iniciales coherentes con el consumo demo (fecha = hoy - 15, antes del Conteo 1)
  -- Todas las cantidades en unidad_base (g, ml, unidad) y con rendimiento_estimado para Capa A
  insert into public.compra_insumo (
    insumo_id, fecha, cantidad, monto_total, categoria, unidad_compra, cantidad_compra,
    factor_conversion, rendimiento_estimado, registrado_por, uuid_idempotente, created_at
  ) values
    (v_ins_arroz,  v_hoy - 15, 40000, 64000,  'abarrotes',       'kg',     40,  1000, 120,  v_admin, gen_random_uuid(), (v_hoy - 15) + time '09:00'),
    (v_ins_pollo,  v_hoy - 15, 35000, 175000, 'carnes',          'kg',     35,  1000, 120,  v_admin, gen_random_uuid(), (v_hoy - 15) + time '09:05'),
    (v_ins_fideos, v_hoy - 15, 25000, 50000,  'abarrotes',       'kg',     25,  1000, 80,   v_admin, gen_random_uuid(), (v_hoy - 15) + time '09:10'),
    (v_ins_carne,  v_hoy - 15, 20000, 160000, 'carnes',          'kg',     20,  1000, 80,   v_admin, gen_random_uuid(), (v_hoy - 15) + time '09:15'),
    (v_ins_aceite, v_hoy - 15, 10000, 22000,  'abarrotes',       'L',      10,  1000, null, v_admin, gen_random_uuid(), (v_hoy - 15) + time '09:20'),
    (v_ins_pan,    v_hoy - 15, 300,   75000,  'abarrotes',       'unidad', 300, 1,    120,  v_admin, gen_random_uuid(), (v_hoy - 15) + time '09:25'),
    (v_ins_huevos, v_hoy - 15, 300,   84000,  'abarrotes',       'unidad', 300, 1,    null, v_admin, gen_random_uuid(), (v_hoy - 15) + time '09:30'),
    (v_ins_leche,  v_hoy - 15, 40000, 48000,  'abarrotes',       'L',      40,  1000, null, v_admin, gen_random_uuid(), (v_hoy - 15) + time '09:35'),
    -- Compra intermedia de Arroz durante el período 1 (hoy - 10)
    (v_ins_arroz,  v_hoy - 10, 10000, 16000,  'abarrotes',       'kg',     10,  1000, 40,   v_admin, gen_random_uuid(), (v_hoy - 10) + time '11:00'),
    -- Compras indirectas del mes actual (gas + aseo = $120.000)
    (v_ins_gas,    v_hoy - 5,  2,     90000,  'gas_combustible', 'unidad', 2,   1,    null, v_admin, gen_random_uuid(), (v_hoy - 5) + time '10:00'),
    (v_ins_aseo,   v_hoy - 4,  1,     30000,  'aseo',            'unidad', 1,   1,    null, v_admin, gen_random_uuid(), (v_hoy - 4) + time '10:00');

  -- ===================================================================
  -- 2. 5 PLATOS CON RECETAS VERSIONADAS (vigente_desde = hoy - 20)
  -- ===================================================================
  -- Solo Desayuno tiene plato estándar, para que el día sin menú en
  -- almuerzo/cena (hoy - 2) muestre la advertencia de cobertura real.
  insert into public.plato (nombre, tipo_comida, es_estandar, activo, creado_por, uuid_idempotente)
  values ('Desayuno completo (Demo)', 'desayuno', false, true, v_admin, gen_random_uuid())
  returning id into v_plato_des;

  insert into public.plato (nombre, tipo_comida, es_estandar, activo, creado_por, uuid_idempotente)
  values ('Arroz con pollo (Demo)', 'almuerzo', false, true, v_admin, gen_random_uuid())
  returning id into v_plato_alm1;

  insert into public.plato (nombre, tipo_comida, es_estandar, activo, creado_por, uuid_idempotente)
  values ('Tallarines boloñesa (Demo)', 'almuerzo', false, true, v_admin, gen_random_uuid())
  returning id into v_plato_alm2;

  insert into public.plato (nombre, tipo_comida, es_estandar, activo, creado_por, uuid_idempotente)
  values ('Pollo con arroz cena (Demo)', 'cena', false, true, v_admin, gen_random_uuid())
  returning id into v_plato_cen1;

  insert into public.plato (nombre, tipo_comida, es_estandar, activo, creado_por, uuid_idempotente)
  values ('Tallarines livianos (Demo)', 'cena', false, true, v_admin, gen_random_uuid())
  returning id into v_plato_cen2;

  insert into public.receta_version (plato_id, vigente_desde, creado_por, uuid_idempotente)
  values (v_plato_des, v_hoy - 20, v_admin, gen_random_uuid())
  returning id into v_ver_des;

  insert into public.receta_version (plato_id, vigente_desde, creado_por, uuid_idempotente)
  values (v_plato_alm1, v_hoy - 20, v_admin, gen_random_uuid())
  returning id into v_ver_alm1;

  insert into public.receta_version (plato_id, vigente_desde, creado_por, uuid_idempotente)
  values (v_plato_alm2, v_hoy - 20, v_admin, gen_random_uuid())
  returning id into v_ver_alm2;

  insert into public.receta_version (plato_id, vigente_desde, creado_por, uuid_idempotente)
  values (v_plato_cen1, v_hoy - 20, v_admin, gen_random_uuid())
  returning id into v_ver_cen1;

  insert into public.receta_version (plato_id, vigente_desde, creado_por, uuid_idempotente)
  values (v_plato_cen2, v_hoy - 20, v_admin, gen_random_uuid())
  returning id into v_ver_cen2;

  -- Ingredientes por ración
  insert into public.receta_item (version_id, insumo_id, cantidad_neta, merma_pct, uuid_idempotente) values
    -- Desayuno: 2 pan + 2 huevos + 250 ml leche (~$1.360/ración)
    (v_ver_des,  v_ins_pan,    2,   0,  gen_random_uuid()),
    (v_ver_des,  v_ins_huevos, 2,   0,  gen_random_uuid()),
    (v_ver_des,  v_ins_leche,  250, 0,  gen_random_uuid()),
    -- Almuerzo 1 (Arroz con pollo): 150 g arroz + 200 g pollo (10% merma) + 15 ml aceite (~$1.384/ración)
    (v_ver_alm1, v_ins_arroz,  150, 0,  gen_random_uuid()),
    (v_ver_alm1, v_ins_pollo,  200, 10, gen_random_uuid()),
    (v_ver_alm1, v_ins_aceite, 15,  0,  gen_random_uuid()),
    -- Almuerzo 2 (Tallarines boloñesa): 120 g fideos + 150 g carne + 15 ml aceite (~$1.473/ración)
    (v_ver_alm2, v_ins_fideos, 120, 0,  gen_random_uuid()),
    (v_ver_alm2, v_ins_carne,  150, 0,  gen_random_uuid()),
    (v_ver_alm2, v_ins_aceite, 15,  0,  gen_random_uuid()),
    -- Cena 1 (Pollo con arroz): 120 g arroz + 180 g pollo (10% merma) + 10 ml aceite (~$1.214/ración)
    (v_ver_cen1, v_ins_arroz,  120, 0,  gen_random_uuid()),
    (v_ver_cen1, v_ins_pollo,  180, 10, gen_random_uuid()),
    (v_ver_cen1, v_ins_aceite, 10,  0,  gen_random_uuid()),
    -- Cena 2 (Tallarines livianos): 110 g fideos + 100 g carne + 10 ml aceite (~$1.042/ración)
    (v_ver_cen2, v_ins_fideos, 110, 0,  gen_random_uuid()),
    (v_ver_cen2, v_ins_carne,  100, 0,  gen_random_uuid()),
    (v_ver_cen2, v_ins_aceite, 10,  0,  gen_random_uuid());

  -- ===================================================================
  -- 3. CONTRATO B2B CON 10 TRABAJADORES (8 CONSUMEN, 2 NO CONSUMEN)
  -- ===================================================================
  insert into public.empresa (razon_social, rut, contacto)
  values ('Minera Paposo Demo SpA', '76.999.888-7', 'Carlos Rojas (Demo) +56 9 0000 0001')
  returning id into v_empresa_id;

  insert into public.contrato_empresa (
    empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida,
    incluye_desayuno, incluye_almuerzo, incluye_cena, creado_por
  ) values (
    v_empresa_id,
    least(date_trunc('month', v_hoy)::date, v_inicio_14),
    (date_trunc('month', v_hoy) + interval '1 month - 1 day')::date,
    10,
    25000,
    true, true, true, v_admin
  )
  returning id into v_contrato_id;

  for v_t in 1..10 loop
    insert into public.trabajador (contrato_empresa_id, nombre, rut)
    values (
      v_contrato_id,
      'Trabajador Demo ' || lpad(v_t::text, 2, '0'),
      (18000000 + v_t)::text || '-K'
    )
    returning id into v_trab_id;
    v_trabajadores := array_append(v_trabajadores, v_trab_id);
  end loop;

  -- ===================================================================
  -- 4. MENÚ DE 2 SEMANAS (14 DÍAS) Y CONSUMOS (8 DE 10 TRABAJADORES)
  --    El día (hoy - 2) se deja SIN menú en almuerzo y cena para mostrar
  --    la advertencia de cobertura en pantalla.
  -- ===================================================================
  for v_idx in 0..13 loop
    v_dia := v_inicio_14 + v_idx;

    -- Desayuno todos los días
    insert into public.menu_dia (fecha, tipo_comida, plato_id, registrado_por, uuid_idempotente, created_at)
    values (v_dia, 'desayuno', v_plato_des, v_encargada, gen_random_uuid(), v_dia + time '07:00');

    -- Almuerzo y cena en todos los días EXCEPTO hoy - 2
    if v_dia <> (v_hoy - 2) then
      insert into public.menu_dia (fecha, tipo_comida, plato_id, registrado_por, uuid_idempotente, created_at)
      values (
        v_dia,
        'almuerzo',
        case when (v_idx % 2 = 0) then v_plato_alm1 else v_plato_alm2 end,
        v_encargada,
        gen_random_uuid(),
        v_dia + time '11:30'
      );

      insert into public.menu_dia (fecha, tipo_comida, plato_id, registrado_por, uuid_idempotente, created_at)
      values (
        v_dia,
        'cena',
        case when (v_idx % 2 = 0) then v_plato_cen1 else v_plato_cen2 end,
        v_encargada,
        gen_random_uuid(),
        v_dia + time '18:30'
      );
    end if;

    -- 8 trabajadores consumen las 3 comidas (trabajadores 9 y 10 no consumen)
    for v_t in 1..8 loop
      insert into public.consumo (trabajador_id, tipo_consumo, fecha_hora, registrado_por, uuid_idempotente) values
        (v_trabajadores[v_t], 'desayuno', (v_dia + time '08:00') at time zone 'America/Santiago', v_encargada, gen_random_uuid()),
        (v_trabajadores[v_t], 'almuerzo', (v_dia + time '13:00') at time zone 'America/Santiago', v_encargada, gen_random_uuid()),
        (v_trabajadores[v_t], 'cena',     (v_dia + time '20:00') at time zone 'America/Santiago', v_encargada, gen_random_uuid());
    end loop;
  end loop;

  -- ===================================================================
  -- 5. 3 CONTEOS DE ARROZ CON VARIANZA ROJA SOSTENIDA (2 PERÍODOS)
  --    Período 1 (hoy - 13 inicio a hoy - 7 cierre, 7 días):
  --      Días pares con Arroz (idx 0, 2, 4, 6 -> 4 días):
  --      Teórico = 4 días × 8 personas × (150 g + 120 g) = 8.640 g
  --      Conteo 1 = 30.000 g + Compra hoy - 10 (10.000 g) = 40.000 g
  --      Conteo 2 = 28.500 g -> Real = 11.500 g -> Varianza = +2.860 g (+33% ROJA)
  --    Período 2 (hoy - 6 inicio a hoy cierre, 7 días):
  --      Días pares con Arroz (idx 8, 10, 12; idx 11 es hoy - 2 sin menú):
  --      3 días con Arroz -> Teórico = 3 × 8 × 270 g = 6.480 g
  --      Conteo 3 = 20.000 g -> Real = 8.500 g -> Varianza = +2.020 g (+31% ROJA)
  --    Resultado: 2 períodos consecutivos en rojo -> dispara "Revisar la receta".
  -- ===================================================================
  insert into public.movimiento_stock (
    insumo_id, tipo, cantidad, unidad, fecha, momento, motivo, registrado_por, uuid_idempotente, created_at
  ) values
    (v_ins_arroz, 'conteo', 30000, 'g', v_inicio_14, 'inicio_de_dia', 'Conteo inicial demo', v_admin, gen_random_uuid(), v_inicio_14 + time '07:30'),
    (v_ins_arroz, 'conteo', 28500, 'g', v_hoy - 7,   'cierre_de_dia', 'Conteo semana 1 demo', v_admin, gen_random_uuid(), (v_hoy - 7) + time '21:30'),
    (v_ins_arroz, 'conteo', 20000, 'g', v_hoy,       'cierre_de_dia', 'Conteo semana 2 demo', v_admin, gen_random_uuid(), v_hoy + time '21:30'),
    -- Conteos normales para Pollo y Aceite (varianza baja/verde)
    (v_ins_pollo,  'conteo', 35000, 'g',  v_inicio_14, 'inicio_de_dia', 'Conteo inicial pollo demo', v_admin, gen_random_uuid(), v_inicio_14 + time '07:35'),
    (v_ins_pollo,  'conteo', 11000, 'g',  v_hoy,       'cierre_de_dia', 'Conteo actual pollo demo',  v_admin, gen_random_uuid(), v_hoy + time '21:35'),
    (v_ins_aceite, 'conteo', 10000, 'ml', v_inicio_14, 'inicio_de_dia', 'Conteo inicial aceite demo', v_admin, gen_random_uuid(), v_inicio_14 + time '07:40'),
    (v_ins_aceite, 'conteo', 7200,  'ml', v_hoy,       'cierre_de_dia', 'Conteo actual aceite demo',  v_admin, gen_random_uuid(), v_hoy + time '21:40');

  raise notice 'Seed demo Costos v2 cargado correctamente (solo desarrollo).';
end $$;

commit;
