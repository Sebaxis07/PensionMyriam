-- =====================================================================
-- Estado de datos para la toma de 40 segundos (ver guion-40s.md).
-- Empresa: Minera Atacama SpA (16 cupos, $25.000 por persona y día).
--
-- Reejecutable. NO toca ni una fila de `consumo`: el ledger es
-- append-only y acá solo se INSERTA lo que falte. Lo único que borra son
-- filas de `conciliacion_diaria` (tabla derivada y recalculable) y las
-- justificaciones de prueba del día de hoy.
--
-- Deja listo:
--   * HOY (America/Santiago): cama_noche, desayuno y cena completos
--     (16/16) y conciliados; el ALMUERZO queda VACÍO y en estado
--     "pendiente" -> es lo que se registra en vivo en la toma 2, y el
--     aviso de faltantes pide motivo y supervisor de verdad.
--   * El último día pasado con el almuerzo completo (16/16) pierde solo
--     su fila de conciliación del almuerzo -> el cierre del mes lo lista
--     como "Falta: Almuerzo" y un toque en "Conciliar días del mes
--     automáticamente" lo deja en verde. Es un día realmente sin
--     cuadrar, no un día con la justificación escondida.
--   * El día con 14 almuerzos de 16 y su justificación queda intacto:
--     es la línea real de auditoría que sale en la pre-factura.
-- =====================================================================
do $$
declare
  c_empresa  text := 'Minera Atacama SpA';   -- cambiar si grabas con otra empresa
  v_contrato uuid;
  v_admin    uuid;
  v_hoy      date := (now() at time zone 'America/Santiago')::date;
  v_desde    date;
  v_tipo     text;
  v_trab     record;
  v_dia      date;
  v_lista    text;
begin
  select c.id, c.vigencia_desde into v_contrato, v_desde
    from public.contrato_empresa c
    join public.empresa e on e.id = c.empresa_id
   where e.razon_social = c_empresa
     and c.vigencia_desde <= v_hoy
     and (c.vigencia_hasta is null or c.vigencia_hasta >= v_hoy)
   order by c.vigencia_desde desc
   limit 1;
  if v_contrato is null then
    raise exception 'No hay contrato vigente para "%"', c_empresa;
  end if;

  select id into v_admin
    from public.usuario where rol = 'administradora'
   order by created_at limit 1;

  -- 1. Hoy: todos los servicios menos el almuerzo ---------------------
  foreach v_tipo in array array['cama_noche','desayuno','cena'] loop
    for v_trab in select id from public.trabajador
                   where contrato_empresa_id = v_contrato order by nombre loop
      if not exists (
        select 1 from public.consumo cs
         where cs.trabajador_id = v_trab.id
           and cs.tipo_consumo = v_tipo::public.tipo_consumo
           and cs.consumo_corregido_id is null
           and app.fecha_santiago(cs.fecha_hora) = v_hoy
      ) then
        insert into public.consumo
          (id, trabajador_id, tipo_consumo, recargo, fecha_hora, registrado_por, uuid_idempotente)
        values (
          gen_random_uuid(), v_trab.id, v_tipo::public.tipo_consumo, 0,
          (v_hoy::text || case v_tipo when 'desayuno' then ' 07:40:00'
                                      when 'cena'     then ' 20:15:00'
                                      else ' 22:30:00' end)::timestamp
            at time zone 'America/Santiago',
          case when v_tipo = 'cama_noche' then null else v_admin end,
          gen_random_uuid()
        )
        on conflict do nothing;
      end if;
    end loop;
  end loop;

  -- 2. Hoy: borrar justificaciones de prueba del almuerzo y recalcular,
  --    para que el almuerzo de hoy quede virgen (0/16, pendiente).
  delete from public.justificacion_descuadre j
   using public.conciliacion_diaria cd
   where j.conciliacion_diaria_id = cd.id
     and cd.contrato_empresa_id = v_contrato
     and cd.fecha = v_hoy
     and cd.tipo::text = 'almuerzo';
  perform public.recalcular_conciliacion(v_contrato, v_hoy);

  -- 3. Un día pasado realmente sin cuadrar, arreglable en un toque ----
  --    Si ya hay uno de una corrida anterior, se reusa: así volver a
  --    ejecutar el script no va dejando un día sin cuadrar por corrida.
  select f.fecha into v_dia
    from (
      select gs::date as fecha
        from generate_series(
               greatest(v_desde, date_trunc('month', v_hoy::timestamp)::date)::timestamp,
               (v_hoy - 1)::timestamp,
               interval '1 day') gs
    ) f
   where not exists (
     select 1 from public.conciliacion_diaria cd
      where cd.contrato_empresa_id = v_contrato
        and cd.fecha = f.fecha
        and cd.tipo::text = 'almuerzo')
   order by f.fecha desc
   limit 1;

  if v_dia is not null then
    raise notice 'Ya habia un dia sin cuadrar: %  (no toco nada mas)', v_dia;
  else
  select cd.fecha into v_dia
    from public.conciliacion_diaria cd
   where cd.contrato_empresa_id = v_contrato
     and cd.tipo::text = 'almuerzo'
     and cd.estado::text = 'conciliado'
     and cd.cantidad_servida = cd.cantidad_esperada
     and cd.fecha < v_hoy
   order by cd.fecha desc
   limit 1;

  if v_dia is null then
    raise notice 'AVISO: no encontre un dia pasado completo; la toma 3 no tendra dia sin cuadrar que mostrar.';
  else
    delete from public.conciliacion_diaria
     where contrato_empresa_id = v_contrato
       and fecha = v_dia
       and tipo::text = 'almuerzo';
    raise notice 'Dia sin cuadrar para la toma 3: %  (va a decir "Falta: Almuerzo")', v_dia;
  end if;
  end if;

  -- 4. Lo que el cierre del mes va a listar ---------------------------
  select string_agg(f.fecha::text, ', ' order by f.fecha) into v_lista
    from (
      select gs::date as fecha
        from generate_series(
               greatest(v_desde, date_trunc('month', v_hoy::timestamp)::date)::timestamp,
               v_hoy::timestamp,
               interval '1 day') gs
    ) f
   where exists (
     select 1 from unnest(array['cama_noche','desayuno','almuerzo','cena']) tp
      where not exists (
        select 1 from public.conciliacion_diaria cd
         where cd.contrato_empresa_id = v_contrato
           and cd.fecha = f.fecha
           and cd.tipo::text = tp
           and cd.estado::text <> 'pendiente')
   );
  raise notice 'Dias pendientes ahora: %  (hoy desaparece de la lista cuando registres el almuerzo en vivo)',
    coalesce(v_lista, '(ninguno)');
end $$;
