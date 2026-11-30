-- =====================================================================
-- Historial de demo para "Minera Demo SpA" (datos 100% ficticios).
-- Usa el ledger append-only tal cual (insert en `consumo`) y la MISMA
-- función de conciliación que la aplicación (public.recalcular_conciliacion).
--
-- Estado que deja:
--   * 2026-11-01 .. 2026-11-21, salvo el 18: los 4 servicios completos
--     (16/16) y conciliados -> día "Conciliado".
--   * 2026-11-18: cama/desayuno/cena completos y SOLO 14 almuerzos, y
--     SIN conciliar (no se llama a recalcular) -> día pendiente a
--     propósito, para el Caso 2.
--   * 2026-11-22 (hoy): cama/desayuno/cena completos y conciliados;
--     ALMUERZO VACÍO -> se registra en vivo durante el Caso 1.
-- =====================================================================
do $$
declare
  v_contrato uuid;
  v_admin    uuid;
  v_fecha    date;
  v_tipo     text;
  v_trab     record;
  v_i        int;
  v_limite   int;
begin
  select c.id into v_contrato
    from public.contrato_empresa c
    join public.empresa e on e.id = c.empresa_id
   where e.razon_social = 'Minera Demo SpA'
   order by c.vigencia_desde desc limit 1;
  if v_contrato is null then raise exception 'No existe el contrato de Minera Demo SpA'; end if;

  select id into v_admin from public.usuario
   where nombre like 'Administradora (cuenta de demostracion)%' limit 1;
  if v_admin is null then
    select id into v_admin from public.usuario where rol = 'administradora' order by created_at limit 1;
  end if;

  for v_fecha in select generate_series('2026-11-01'::date, '2026-11-22'::date, '1 day')::date loop
    foreach v_tipo in array array['cama_noche','desayuno','almuerzo','cena'] loop

      -- hoy: el almuerzo se registra en vivo en el video
      continue when v_fecha = '2026-11-22'::date and v_tipo = 'almuerzo';

      -- el 18 queda con 14 almuerzos de 16 (descuadre a justificar)
      v_limite := case when v_fecha = '2026-11-18'::date and v_tipo = 'almuerzo' then 14 else 999 end;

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
                                        else ' 23:30:00' end)::timestamp
            at time zone 'America/Santiago',
          case when v_tipo = 'cama_noche' then null else v_admin end,
          gen_random_uuid()
        )
        on conflict do nothing;
      end loop;
    end loop;

    -- El 18 se deja SIN conciliar a propósito (Caso 2 lo resuelve en vivo).
    if v_fecha <> '2026-11-18'::date then
      perform public.recalcular_conciliacion(v_contrato, v_fecha);
    end if;
  end loop;

  raise notice 'Historial de demo cargado para el contrato %', v_contrato;
end $$;
