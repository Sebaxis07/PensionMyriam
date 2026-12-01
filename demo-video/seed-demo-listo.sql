-- =====================================================================
-- Deja la empresa de demostración lista para grabar, RELATIVO AL DÍA EN
-- QUE SE EJECUTA (sirve igual si grabas hoy o mañana).
--
-- Usa el libro de consumos tal cual (insert en `consumo`, append-only) y
-- la MISMA función de conciliación de la aplicación
-- (public.recalcular_conciliacion). No inventa ningún dato derivado.
--
-- Estado que deja, para "Minera Atacama SpA":
--   * Desde el día 1 del mes hasta HOY: los cuatro servicios completos
--     (16/16) y conciliados -> días en verde.
--   * HOY - 4 días: cama/desayuno/cena completos y SOLO 14 almuerzos, y
--     SIN conciliar -> es el "día pendiente" del Caso 2. Queda a cuatro
--     toques de "día anterior" desde hoy.
--   * HOY: cama/desayuno/cena completos y conciliados; ALMUERZO VACÍO
--     -> es lo que se registra en vivo en el Caso 1.
--
-- Es seguro volver a ejecutarlo (los insert llevan `on conflict do
-- nothing` y la conciliación se recalcula). Córrelo de nuevo la mañana
-- de la demo si grabas otro día.
-- =====================================================================
do $$
declare
  v_empresa  text := coalesce(nullif(current_setting('demo.empresa', true), ''), 'Minera Atacama SpA');
  v_contrato uuid;
  v_admin    uuid;
  v_hoy      date := (now() at time zone 'America/Santiago')::date;
  v_pend     date;
  v_desde    date;
  v_fecha    date;
  v_tipo     text;
  v_trab     record;
  v_i        int;
  v_limite   int;
begin
  v_desde := date_trunc('month', v_hoy)::date;

  select c.id into v_contrato
    from public.contrato_empresa c
    join public.empresa e on e.id = c.empresa_id
   where e.razon_social = v_empresa
     and c.vigencia_desde <= v_hoy
     and (c.vigencia_hasta is null or c.vigencia_hasta >= v_hoy)
   order by c.vigencia_desde desc limit 1;

  if v_contrato is null then
    raise exception 'No hay contrato vigente para "%". Crea la empresa primero con demo-video/preparar-empresa.mjs', v_empresa;
  end if;

  -- El contrato no puede empezar después del primer día que vamos a llenar.
  select greatest(v_desde, c.vigencia_desde) into v_desde
    from public.contrato_empresa c where c.id = v_contrato;

  -- El "día pendiente" se PEGA al que ya esté incompleto, si existe. Si
  -- se recalculara siempre como hoy-4, al volver a correr el script otro
  -- día se rellenaría el día pendiente anterior y la demo se quedaría sin
  -- descuadre que justificar.
  select app.fecha_santiago(co.fecha_hora) into v_pend
    from public.consumo co
    join public.trabajador t on t.id = co.trabajador_id
   where t.contrato_empresa_id = v_contrato
     and co.tipo_consumo = 'almuerzo'
     and co.consumo_corregido_id is null
     and app.fecha_santiago(co.fecha_hora) < v_hoy
   group by app.fecha_santiago(co.fecha_hora)
  having count(*) < (select headcount from public.contrato_empresa where id = v_contrato)
   order by 1 desc limit 1;

  if v_pend is null then
    v_pend := v_hoy - 4;
  end if;

  select id into v_admin from public.usuario
   where nombre like 'Administradora (cuenta de demostracion)%' limit 1;
  if v_admin is null then
    select id into v_admin from public.usuario where rol = 'administradora' order by created_at limit 1;
  end if;

  for v_fecha in select generate_series(v_desde, v_hoy, '1 day')::date loop
    foreach v_tipo in array array['cama_noche','desayuno','almuerzo','cena'] loop

      -- Hoy el almuerzo se registra en vivo durante la grabación.
      continue when v_fecha = v_hoy and v_tipo = 'almuerzo';

      -- El día pendiente queda con 14 almuerzos de 16 (descuadre a justificar).
      v_limite := case when v_fecha = v_pend and v_tipo = 'almuerzo' then 14 else 999 end;

      v_i := 0;
      for v_trab in select id from public.trabajador
                     where contrato_empresa_id = v_contrato order by nombre loop
        v_i := v_i + 1;
        exit when v_i > v_limite;
        insert into public.consumo
          (id, trabajador_id, tipo_consumo, recargo, fecha_hora, registrado_por, uuid_idempotente)
        values (
          gen_random_uuid(), v_trab.id, v_tipo::public.tipo_consumo, 0,
          (v_fecha::text || case v_tipo when 'desayuno' then ' 07:40:00'
                                        when 'almuerzo' then ' 13:10:00'
                                        when 'cena'     then ' 20:15:00'
                                        else ' 22:30:00' end)::timestamp
            at time zone 'America/Santiago',
          case when v_tipo = 'cama_noche' then null else v_admin end,
          gen_random_uuid()
        )
        on conflict do nothing;
      end loop;
    end loop;

    -- El día pendiente se deja SIN conciliar a propósito (lo resuelve el
    -- Caso 2): se borra su fila derivada si quedó de una corrida anterior.
    if v_fecha = v_pend then
      delete from public.conciliacion_diaria
       where contrato_empresa_id = v_contrato and fecha = v_pend;
    else
      perform public.recalcular_conciliacion(v_contrato, v_fecha);
    end if;
  end loop;

  raise notice 'Listo. Empresa: % | contrato: % | primer día: % | día pendiente: % | hoy: %',
    v_empresa, v_contrato, v_desde, v_pend, v_hoy;
end $$;

-- Resumen de control
select cd.fecha,
       string_agg(cd.tipo || ':' || cd.cantidad_servida || '/' || cd.cantidad_esperada, '  ' order by cd.tipo) as servicios,
       count(*) filter (where cd.estado = 'pendiente') as pendientes
  from public.conciliacion_diaria cd
  join public.contrato_empresa c on c.id = cd.contrato_empresa_id
  join public.empresa e on e.id = c.empresa_id
 where e.razon_social = coalesce(nullif(current_setting('demo.empresa', true), ''), 'Minera Atacama SpA')
 group by cd.fecha order by cd.fecha desc limit 8;
