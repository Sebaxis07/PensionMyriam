-- =====================================================================
-- Datos de demostración para /instalacion (instalación local en un
-- computador de terceros). TODO lo que agrega este script es
-- ficticio: ninguna persona, empresa, RUT ni monto real.
--
-- Se ejecuta con psql, como superusuario, DESPUÉS de las migraciones y
-- de crear la cuenta Administradora inicial (busca esa cuenta por rol,
-- no por nombre, para no depender de qué correo haya elegido quien
-- instala). Idempotente por bloque: si ya existen habitaciones, o ya
-- existe la empresa de demo, ese bloque no hace nada (igual que
-- db/seed-demo.sh / db/seed-demo-empresa.sh, de los que esta versión
-- está adaptada quitando cualquier nombre real y la dependencia de
-- Node/GoTrue — solo necesita psql).
--
-- Uso: psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f db/seed-instalacion-demo.sql
-- =====================================================================
begin;

set local timezone to 'America/Santiago';

do $$
declare
  v_admin           uuid;
  v_encargada_auth  uuid;
  v_pieza1 uuid; v_pieza2 uuid; v_pieza3 uuid; v_pieza4 uuid; v_pieza5 uuid; v_pieza6 uuid;
  v_cama1 uuid; v_cama2 uuid; v_cama6 uuid;
  v_reserva uuid;
begin
  select id into v_admin from public.usuario where rol = 'administradora' order by created_at asc limit 1;
  if v_admin is null then
    raise exception 'No hay ninguna cuenta Administradora creada todavía. Crea la cuenta inicial antes de cargar los datos de demostración.';
  end if;

  -- -------------------------------------------------------------------
  -- Segunda cuenta de demostración (fija y documentada
  -- en INSTALACION_LOCAL.md: encargada.demo@pension-local.test /
  -- DemoPension2026!). No es una persona real.
  --
  -- La contraseña tiene 16 caracteres porque crear_cuenta_usuario exige
  -- al menos 12 (HU-35, migración 0017). La anterior ("Demo1234!", 9)
  -- hacía fallar esta carga desde que esa migración subió el mínimo.
  -- -------------------------------------------------------------------
  if not exists (select 1 from auth.users where email = 'encargada.demo@pension-local.test') then
    perform public.crear_cuenta_usuario(
      'encargada.demo@pension-local.test', 'DemoPension2026!', 'Segunda administradora (cuenta de demostración)', 'administradora'
    );
  end if;

  -- -------------------------------------------------------------------
  -- Habitaciones, camas, reservas, check-in y aseo de ejemplo.
  -- Si ya hay habitaciones cargadas (otra corrida previa, o datos
  -- reales), no se toca nada.
  -- -------------------------------------------------------------------
  if exists (select 1 from public.habitacion) then
    raise notice 'Ya hay habitaciones cargadas: se omite la sección de habitaciones/reservas de demostración.';
  else
    insert into public.habitacion (numero, capacidad, estado, motivo_mantencion) values
      (1, 2, 'disponible', null),
      (2, 2, 'disponible', null),
      (3, 2, 'en_aseo', null),
      (4, 1, 'en_mantencion', 'Cambio de calefón (demostración)'),
      (5, 2, 'disponible', null),
      (6, 1, 'disponible', null);

    select id into v_pieza1 from public.habitacion where numero = 1;
    select id into v_pieza2 from public.habitacion where numero = 2;
    select id into v_pieza3 from public.habitacion where numero = 3;
    select id into v_pieza4 from public.habitacion where numero = 4;
    select id into v_pieza5 from public.habitacion where numero = 5;
    select id into v_pieza6 from public.habitacion where numero = 6;

    insert into public.cama (habitacion_id, numero) values
      (v_pieza1, 1), (v_pieza2, 1), (v_pieza3, 1), (v_pieza4, 1), (v_pieza5, 1), (v_pieza6, 1);
    -- Dos camas extra en la pieza 5 para la empresa de demostración más abajo.
    insert into public.cama (habitacion_id, numero) values (v_pieza5, 2), (v_pieza5, 3);

    select id into v_cama1 from public.cama where habitacion_id = v_pieza1 and numero = 1;
    select id into v_cama2 from public.cama where habitacion_id = v_pieza2 and numero = 1;
    select id into v_cama6 from public.cama where habitacion_id = v_pieza6 and numero = 1;

    -- Reserva de turista lista para hacer check-in hoy (pieza 1, Disponible).
    insert into public.reserva (tipo_cliente, cama_id, huesped_nombre, fecha_inicio, creado_por, uuid_idempotente)
      values ('turista', v_cama1, 'Carla Fuentes Arancibia (demostración)', current_date, v_admin, gen_random_uuid());

    -- Pieza 2 queda Ocupada de verdad (con check-in activo de ayer), para
    -- mostrar la hoja de acción "Salió" y el aseo post-checkout.
    insert into public.reserva (tipo_cliente, cama_id, huesped_nombre, fecha_inicio, estado, creado_por, uuid_idempotente)
      values ('turista', v_cama2, 'Julio Álvarez Pizarro (demostración)', current_date - 1, 'confirmada', v_admin, gen_random_uuid())
      returning id into v_reserva;
    insert into public.checkin (reserva_id, realizado_por, fecha_hora, uuid_idempotente)
      values (v_reserva, v_admin, now() - interval '1 day', gen_random_uuid());

    -- Pieza 6 ya tuvo su aseo diario de hoy.
    insert into public.aseo (habitacion_id, tipo, responsable, uuid_idempotente)
      values (v_pieza6, 'diario', v_admin, gen_random_uuid());
  end if;
end $$;

-- -----------------------------------------------------------------------
-- Empresa de demostración, contrato, nómina ficticia y un mes de
-- consumos (cama_noche se genera igual que en producción, vía
-- generar_cama_noche(), no se inserta a mano).
-- -----------------------------------------------------------------------
do $$
declare
  v_admin uuid := (select id from public.usuario where rol = 'administradora' order by created_at asc limit 1);
  v_empresa uuid;
  v_contrato uuid;
  v_pieza5 uuid := (select id from public.habitacion where numero = 5);
  v_cama uuid;
  v_trabajador uuid;
  v_producto_colacion uuid;
  v_nombres text[] := array['Rosa Maldonado Cortés (demostración)', 'Iván Carvajal Rojas (demostración)', 'Marta Espinoza Luna (demostración)'];
  v_numeros_cama int[] := array[1, 2, 3];
  v_dia date;
  i int;
begin
  if v_pieza5 is null then
    raise notice 'No existe la pieza 5 de demostración (probablemente ya había datos reales cargados): se omite la empresa de demostración.';
    return;
  end if;

  if exists (select 1 from public.empresa where razon_social = 'Empresa Demo Paposo SpA') then
    raise notice 'La empresa de demostración ya existe: no se vuelve a crear (el libro de consumos es inmutable).';
    return;
  end if;

  insert into public.empresa (razon_social, rut, contacto)
    values ('Empresa Demo Paposo SpA', '76.000.111-1', 'Hernán Pizarro Vega (demostración)')
    returning id into v_empresa;

  insert into public.contrato_empresa (empresa_id, vigencia_desde, headcount, tarifa_convenida, creado_por)
    values (v_empresa, current_date - 30, 3, 25000, v_admin)
    returning id into v_contrato;

  for i in 1..3 loop
    insert into public.trabajador (contrato_empresa_id, nombre)
      values (v_contrato, v_nombres[i])
      returning id into v_trabajador;

    select id into v_cama from public.cama where habitacion_id = v_pieza5 and numero = v_numeros_cama[i];

    insert into public.reserva
        (tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, estado, creado_por, uuid_idempotente)
      values ('empresa', v_cama, v_trabajador, v_contrato, current_date - 30, 'confirmada', v_admin, gen_random_uuid());
    update public.trabajador set cama_id = v_cama where id = v_trabajador;

    -- Un mes de raciones completas, salvo el trabajador 3 que falta un
    -- día completo (para tener un descuadre de ejemplo que conciliar).
    for v_dia in select generate_series(current_date - 29, current_date - 1, interval '1 day')::date loop
      if not (i = 3 and v_dia = current_date - 5) then
        insert into public.consumo (trabajador_id, tipo_consumo, registrado_por, fecha_hora, uuid_idempotente)
          values
            (v_trabajador, 'desayuno', v_admin, v_dia + time '07:30', gen_random_uuid()),
            (v_trabajador, 'almuerzo', v_admin, v_dia + time '13:00', gen_random_uuid()),
            (v_trabajador, 'cena', v_admin, v_dia + time '20:00', gen_random_uuid());
      end if;
    end loop;
  end loop;

  for v_dia in select generate_series(current_date - 29, current_date - 1, interval '1 day')::date loop
    perform public.generar_cama_noche(v_dia);
  end loop;

  insert into public.producto_extra (nombre, precio_unitario)
    values ('Colación fría (demostración)', 3500)
    on conflict (nombre) do nothing;
  select id into v_producto_colacion from public.producto_extra where nombre = 'Colación fría (demostración)';

  insert into public.consumo (trabajador_id, tipo_consumo, recargo, producto_extra_id, registrado_por, fecha_hora, uuid_idempotente)
    select id, 'colacion', 3500, v_producto_colacion, v_admin, current_date - 1 + time '11:00', gen_random_uuid()
    from public.trabajador
    where contrato_empresa_id = v_contrato
    limit 1;

  for v_dia in select generate_series(current_date - 29, current_date - 1, interval '1 day')::date loop
    perform public.recalcular_conciliacion(v_contrato, v_dia);
  end loop;

  insert into public.justificacion_descuadre (conciliacion_diaria_id, motivo, supervisor_nombre, registrado_por)
    select id, 'ausencia_justificada', 'Hernán Pizarro Vega (demostración)', v_admin
    from public.conciliacion_diaria
    where contrato_empresa_id = v_contrato and fecha = current_date - 5
      and cantidad_esperada <> cantidad_servida;
  perform public.recalcular_conciliacion(v_contrato, current_date - 5);
end $$;

commit;
