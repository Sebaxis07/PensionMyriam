-- =====================================================================
-- SOLO PARA LA BASE DE DESARROLLO / DEMOSTRACIÓN.
--
-- Libera el almuerzo de HOY de una empresa para poder volver a grabar la
-- toma del registro en lote. Borra las filas de `consumo` del almuerzo
-- de hoy de ese contrato, y para eso DESACTIVA los triggers
-- `consumo_sin_update` / `consumo_sin_delete` que hacen del ledger un
-- libro append-only.
--
-- CONTRADICE la regla central del proyecto ("prohibido UPDATE/DELETE en
-- consumo"). Es el mismo atajo que ya usa db/reset-datos-dev.sql con
-- TRUNCATE y por el mismo motivo: ensayar la demo contra datos
-- ficticios. NUNCA correrlo contra la base real: en producción una
-- ración mal registrada se corrige con una fila nueva
-- (`consumo_corregido_id`), jamás borrando.
--
-- Requiere conectarse como `supabase_admin` (dueño de la tabla);
-- `postgres` no alcanza para desactivar los triggers.
--
-- Uso, desde la raíz del repo:
--   docker exec -i -e PGPASSWORD=changeme_dev_password \
--     pension-myriam-postgres-1 psql -h 127.0.0.1 -U supabase_admin \
--     -d postgres -v ON_ERROR_STOP=1 < demo-video/liberar-almuerzo-hoy.sql
--
-- Después conviene correr demo-video/prep-40s.sql, que repone el día sin
-- cuadrar para la toma del cierre del mes.
-- =====================================================================
do $$
declare
  c_empresa  text := 'Minera Atacama SpA';   -- cambiar si grabas con otra empresa
  v_contrato uuid;
  v_hoy      date := (now() at time zone 'America/Santiago')::date;
  v_borradas int;
  v_apuntan  int;
begin
  select c.id into v_contrato
    from public.contrato_empresa c
    join public.empresa e on e.id = c.empresa_id
   where e.razon_social = c_empresa
     and c.vigencia_desde <= v_hoy
     and (c.vigencia_hasta is null or c.vigencia_hasta >= v_hoy)
   order by c.vigencia_desde desc limit 1;
  if v_contrato is null then
    raise exception 'No hay contrato vigente para "%"', c_empresa;
  end if;

  -- Si alguna corrección apunta a esos almuerzos, el borrado dejaría el
  -- ledger inconsistente: se aborta en vez de arrastrar la corrección.
  select count(*) into v_apuntan
    from public.consumo c2
   where c2.consumo_corregido_id in (
     select co.id from public.consumo co
       join public.trabajador t on t.id = co.trabajador_id
      where t.contrato_empresa_id = v_contrato
        and co.tipo_consumo = 'almuerzo'
        and app.fecha_santiago(co.fecha_hora) = v_hoy);
  if v_apuntan > 0 then
    raise exception 'Hay % correccion(es) apuntando al almuerzo de hoy: revisar a mano', v_apuntan;
  end if;

  alter table public.consumo disable trigger consumo_sin_delete;
  alter table public.consumo disable trigger consumo_sin_update;

  delete from public.consumo co
   using public.trabajador t
   where t.id = co.trabajador_id
     and t.contrato_empresa_id = v_contrato
     and co.tipo_consumo = 'almuerzo'
     and app.fecha_santiago(co.fecha_hora) = v_hoy;
  get diagnostics v_borradas = row_count;

  alter table public.consumo enable trigger consumo_sin_delete;
  alter table public.consumo enable trigger consumo_sin_update;

  -- La justificación de hoy (si quedó una de un ensayo) y la fila
  -- derivada de conciliación vuelven a cero.
  delete from public.justificacion_descuadre j
   using public.conciliacion_diaria cd
   where j.conciliacion_diaria_id = cd.id
     and cd.contrato_empresa_id = v_contrato
     and cd.fecha = v_hoy
     and cd.tipo::text = 'almuerzo';
  perform public.recalcular_conciliacion(v_contrato, v_hoy);

  raise notice 'Almuerzo de hoy liberado para "%": % filas borradas del ledger.', c_empresa, v_borradas;
end $$;

-- Control: los triggers tienen que quedar activos ('O') otra vez.
select tgname, tgenabled from pg_trigger
 where tgrelid = 'public.consumo'::regclass and not tgisinternal;
