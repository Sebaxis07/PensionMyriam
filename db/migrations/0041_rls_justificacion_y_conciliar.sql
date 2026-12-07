-- =====================================================================
-- Migración 0041 — Fase 3 (puntos 3.1 y C):
--   1. Restringir RLS de `public.justificacion_descuadre` exclusivamente
--      al perfil Gestión (`app.es_administradora()`), alineado con la
--      definición de perfiles (Empresas/Conciliación solo para Gestión)
--      y protección de `supervisor_nombre` (Ley 21.719).
--   2. Exigir `app.es_administradora()` en `public.conciliar_dia(date)`
--      cuando se invoca con JWT, manteniendo la ejecución nocturna de
--      pg_cron (superusuario sin JWT).
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

-- 1) RLS en public.justificacion_descuadre: solo Gestión (administradora)
drop policy if exists justificacion_rw on public.justificacion_descuadre;
drop policy if exists justificacion_admin_select on public.justificacion_descuadre;
drop policy if exists justificacion_admin_insert on public.justificacion_descuadre;
drop policy if exists justificacion_admin_update on public.justificacion_descuadre;

create policy justificacion_admin_select on public.justificacion_descuadre
  for select using (app.es_administradora());

create policy justificacion_admin_insert on public.justificacion_descuadre
  for insert with check (app.es_administradora());

create policy justificacion_admin_update on public.justificacion_descuadre
  for update using (app.es_administradora())
  with check (app.es_administradora());

-- 2) Guardia de rol en public.conciliar_dia(date)
create or replace function public.conciliar_dia(
  p_fecha date default ((now() at time zone 'America/Santiago')::date - 1)
) returns integer
language plpgsql
security definer
set search_path = public, app
as $$
declare
  v_contrato uuid;
  v_procesados int := 0;
  v_es_mantenimiento boolean :=
    coalesce(nullif(current_setting('request.jwt.claims', true), ''), '') = ''
    and session_user in ('postgres', 'supabase_admin');
begin
  if not v_es_mantenimiento and not coalesce(app.es_administradora(), false) then
    raise exception 'Solo el perfil Gestión puede ejecutar la conciliación diaria.'
      using errcode = '42501';
  end if;

  for v_contrato in
    select id
      from public.contrato_empresa
     where vigencia_desde <= p_fecha
       and (vigencia_hasta is null or vigencia_hasta >= p_fecha)
     order by id
  loop
    begin
      perform public.recalcular_conciliacion(v_contrato, p_fecha);
      v_procesados := v_procesados + 1;
    exception when others then
      raise warning 'conciliar_dia: el contrato % no se pudo conciliar para %: %',
        v_contrato, p_fecha, sqlerrm;
    end;
  end loop;

  return v_procesados;
end;
$$;

revoke all on function public.conciliar_dia(date) from public, anon;
grant execute on function public.conciliar_dia(date) to authenticated;

notify pgrst, 'reload schema';
commit;
