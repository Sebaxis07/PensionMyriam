-- =====================================================================
-- Migración 0039: Purga automática de nombres de turistas (Ley 21.719).
--
-- Extiende `app.purgar_datos_personales_facturados()` (0018) para que
-- también anonimice `reserva.huesped_nombre` en reservas de turistas
-- cuya estadía ya terminó (`finalizada`) o fue `cancelada` hace más de
-- `config_negocio.dias_gracia_anonimizacion` días (por defecto 7).
--
-- Reglas preservadas:
--   - Nunca toca reservas `confirmada` (estadías activas o futuras).
--   - Nunca borra la fila de `reserva`: conserva fechas, cama, estado
--     e historial de ocupación (solo reemplaza `huesped_nombre`).
--   - Idempotente: usa `huesped_anonimizado_at` para no re-procesar
--     ni recontar filas ya anonimizadas (RNF-06).
--   - Deja constancia auditable en `bitacora_acceso_datos_personales`.
-- =====================================================================
begin;

alter table public.reserva
  add column if not exists huesped_anonimizado_at timestamptz;

-- Blindaje para pg_cron y sesiones sin JWT: si `request.jwt.claims` es ''
-- (cadena vacía), `''::jsonb` lanzaba 22P02 al disparar triggers de reserva.
create or replace function app.uid() returns uuid
language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
$$;

create or replace function app.purgar_datos_personales_facturados()
returns jsonb
language plpgsql
security definer
set search_path = public, app
as $fn$
declare
  v_trabajadores_purgados int := 0;
  v_supervisores_purgados int := 0;
  v_turistas_purgados     int := 0;
  v_dias_gracia int;
  v_corte timestamptz;
  v_fecha_corte date;
begin
  select dias_gracia_anonimizacion into v_dias_gracia
    from public.config_negocio where id = 'singleton';
  v_dias_gracia := coalesce(v_dias_gracia, 7);

  v_corte := now() - make_interval(days => v_dias_gracia);
  v_fecha_corte := (v_corte at time zone 'America/Santiago')::date;

  -- A. Trabajadores (contrato terminado + período facturado/cerrado hace > plazo de gracia)
  with trabajadores_actualizados as (
    update public.trabajador t
       set nombre = 'TRABAJADOR ANONIMIZADO (LEY 21.719)',
           rut = null,
           anonimizado_at = now()
      from public.contrato_empresa c
      join public.cierre_facturacion cf
        on cf.contrato_empresa_id = c.id
       and cf.periodo_anio = extract(year from c.vigencia_hasta)::int
       and cf.periodo_mes  = extract(month from c.vigencia_hasta)::int
     where t.contrato_empresa_id = c.id
       and t.anonimizado_at is null
       and c.vigencia_hasta is not null
       and c.vigencia_hasta < (now() at time zone 'America/Santiago')::date
       and cf.cerrado_at < v_corte
    returning t.id
  )
  select count(*) into v_trabajadores_purgados from trabajadores_actualizados;

  -- B. Supervisores en justificaciones de descuadre (período cerrado hace > plazo de gracia)
  with justificaciones_actualizadas as (
    update public.justificacion_descuadre jd
       set supervisor_nombre = 'SUPERVISOR ANONIMIZADO (LEY 21.719)',
           supervisor_anonimizado_at = now()
      from public.conciliacion_diaria cd
      join public.cierre_facturacion cf
        on cf.contrato_empresa_id = cd.contrato_empresa_id
       and cf.periodo_anio = extract(year from cd.fecha)::int
       and cf.periodo_mes  = extract(month from cd.fecha)::int
     where jd.conciliacion_diaria_id = cd.id
       and jd.supervisor_anonimizado_at is null
       and cf.cerrado_at < v_corte
    returning jd.id
  )
  select count(*) into v_supervisores_purgados from justificaciones_actualizadas;

  -- C. Turistas: reservas finalizadas o canceladas hace más del plazo de gracia.
  --    Nunca toca reservas `confirmada` (en curso o futuras) ni borra la fila.
  with turistas_actualizados as (
    update public.reserva r
       set huesped_nombre = 'TURISTA ANONIMIZADO (LEY 21.719)',
           huesped_anonimizado_at = now()
     where r.tipo_cliente = 'turista'
       and r.huesped_anonimizado_at is null
       and r.huesped_nombre not in (
         'TURISTA ANONIMIZADO (LEY 21.719)',
         'TURISTA ANONIMIZADO (SOLICITUD TITULAR)'
       )
       and (
         (r.estado = 'finalizada' and coalesce(r.fecha_fin, r.fecha_inicio) < v_fecha_corte)
         or (r.estado = 'cancelada' and coalesce(r.cancelada_en, r.created_at) < v_corte)
       )
    returning r.id
  )
  select count(*) into v_turistas_purgados from turistas_actualizados;

  -- D. Evento inmutable y auditable en la bitácora (siempre se registra).
  insert into public.bitacora_acceso_datos_personales (
    usuario_id, accion, detalle, fecha_hora
  ) values (
    null,
    'purga_automatica',
    jsonb_build_object(
      'trabajadores_anonimizados', v_trabajadores_purgados,
      'supervisores_anonimizados', v_supervisores_purgados,
      'turistas_anonimizados', v_turistas_purgados,
      'dias_gracia_aplicados', v_dias_gracia,
      'origen', 'pg_cron:purga-datos-ley21719',
      'normativa', 'Ley 21.719 — principio de limitación del plazo de conservación'
    ),
    now()
  );

  return jsonb_build_object(
    'trabajadores_purgados', v_trabajadores_purgados,
    'supervisores_purgados', v_supervisores_purgados,
    'turistas_purgados', v_turistas_purgados,
    'dias_gracia_aplicados', v_dias_gracia,
    'ejecutado_at', now()
  );
end;
$fn$;

revoke all on function app.purgar_datos_personales_facturados() from public;
grant execute on function app.purgar_datos_personales_facturados() to postgres;

-- Actualizar la supresión manual (0019) para sellar `huesped_anonimizado_at`
-- y reconocer también turistas ya anonimizados por la purga automática.
create or replace function public.atender_derecho_supresion(
  p_tipo_titular text,
  p_titular_id   uuid,
  p_motivo       text
) returns jsonb
language plpgsql
security definer
set search_path = public, app
as $fn$
declare
  v_usuario_id uuid;
  v_motivo text;
  v_filas int := 0;
  v_ya_anonimizado boolean := false;
  v_nombre_previo text;
begin
  if not coalesce(app.es_administradora(), false) then
    raise exception 'La supresión de datos personales es facultad exclusiva de la Administradora (Ley 21.719).'
      using errcode = '42501';
  end if;

  select u.id into v_usuario_id from public.usuario u where u.auth_uid = app.uid();
  if v_usuario_id is null then
    raise exception 'No se pudo identificar la cuenta que ejecuta la supresión.'
      using errcode = '42501';
  end if;

  v_motivo := btrim(coalesce(p_motivo, ''));
  if v_motivo = '' then
    raise exception 'Debe indicar el motivo de la solicitud de supresión.'
      using errcode = '22023';
  end if;
  if length(v_motivo) > 500 then
    raise exception 'El motivo no puede superar los 500 caracteres.'
      using errcode = '22023';
  end if;

  if p_titular_id is null then
    raise exception 'Debe indicar a qué titular corresponde la solicitud.'
      using errcode = '22023';
  end if;

  if p_tipo_titular = 'trabajador' then
    select t.nombre, t.anonimizado_at is not null
      into v_nombre_previo, v_ya_anonimizado
      from public.trabajador t where t.id = p_titular_id;

    if v_nombre_previo is null then
      raise exception 'No existe el trabajador indicado.' using errcode = '22023';
    end if;

    update public.trabajador
       set nombre = 'TRABAJADOR ANONIMIZADO (SOLICITUD TITULAR)',
           rut = null,
           anonimizado_at = now()
     where id = p_titular_id
       and anonimizado_at is null;
    v_filas := coalesce((select count(*) from public.trabajador
                          where id = p_titular_id and anonimizado_at is not null), 0);

  elsif p_tipo_titular = 'turista' then
    select r.huesped_nombre,
           (r.huesped_anonimizado_at is not null
             or r.huesped_nombre in ('TURISTA ANONIMIZADO (SOLICITUD TITULAR)', 'TURISTA ANONIMIZADO (LEY 21.719)'))
      into v_nombre_previo, v_ya_anonimizado
      from public.reserva r
     where r.id = p_titular_id and r.tipo_cliente = 'turista';

    if v_nombre_previo is null then
      raise exception 'No existe la reserva de turista indicada.' using errcode = '22023';
    end if;

    update public.reserva
       set huesped_nombre = 'TURISTA ANONIMIZADO (SOLICITUD TITULAR)',
           huesped_anonimizado_at = coalesce(huesped_anonimizado_at, now())
     where id = p_titular_id
       and tipo_cliente = 'turista'
       and huesped_anonimizado_at is null
       and huesped_nombre not in ('TURISTA ANONIMIZADO (SOLICITUD TITULAR)', 'TURISTA ANONIMIZADO (LEY 21.719)');
    v_filas := 1;

  else
    raise exception 'Tipo de titular inválido: debe ser "trabajador" o "turista".'
      using errcode = '22023';
  end if;

  insert into public.bitacora_acceso_datos_personales (
    usuario_id, accion, detalle, fecha_hora
  ) values (
    v_usuario_id,
    'solicitud_derechos_arco',
    jsonb_build_object(
      'tipo_derecho', 'supresion',
      'tipo_titular', p_tipo_titular,
      'titular_id', p_titular_id,
      'motivo', v_motivo,
      'ya_estaba_anonimizado', v_ya_anonimizado,
      'plazo_legal_maximo_dias', 30,
      'normativa', 'Ley 21.719 — derecho de supresión'
    ),
    now()
  );

  return jsonb_build_object(
    'ok', true,
    'tipo_titular', p_tipo_titular,
    'titular_id', p_titular_id,
    'ya_estaba_anonimizado', v_ya_anonimizado,
    'filas_afectadas', v_filas
  );
end;
$fn$;

revoke all on function public.atender_derecho_supresion(text, uuid, text) from public;
grant execute on function public.atender_derecho_supresion(text, uuid, text) to authenticated;

notify pgrst, 'reload schema';
commit;
