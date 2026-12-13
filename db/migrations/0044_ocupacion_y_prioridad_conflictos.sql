-- =====================================================================
-- Migración 0044: Reglas oficiales de ocupación y resolución de
-- conflictos offline (Sección 8 de AGENTS.md).
--
-- 1. Prohibición de habitaciones compartidas entre desconocidos:
--    - Una reserva de turista ocupa la habitación completa (ningún otro
--      turista ni empresa puede tomar la otra cama en fechas solapadas).
--    - Dos empresas distintas no pueden compartir la misma habitación.
--    - Solo trabajadores del MISMO contrato_empresa_id pueden compartir
--      camas dentro de una misma habitación doble.
--
-- 2. Prioridad comercial en sincronización offline (Empresa vs. Turista):
--    - Si llega una asignación de empresa y choca en esa habitación con
--      una reserva de turista SIN check-in activo, prevalece la empresa:
--      la reserva de turista se cancela automáticamente y se genera una
--      alerta prioritaria (`severidad = 'rojo'`,
--      `tipo = 'turista_desplazado_por_empresa'`) en `aviso_conflicto`
--      con los datos de contacto (`huesped_nombre`, `huesped_telefono`)
--      para reubicarlo o avisarle por WhatsApp.
--    - Si la empresa llegó primero y luego llega la reserva de turista,
--      se rechaza la reserva de turista con `23P01` indicando prioridad
--      comercial.
--
-- 3. Inviolabilidad de huésped en pieza (Check-in activo):
--    - Si el turista ya realizó check-in físico (existe `checkin` sin
--      `checkout`), prevalece su ocupación actual y se bloquea la
--      asignación de empresa en esa pieza (`23P01`).
--
-- 4. Igual jerarquía (Turista vs. Turista):
--    - First-Write-Wins: la primera reserva confirmada prevalece; la
--      segunda se rechaza con `23P01` y pasa a la bandeja de Revisión.
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Contacto del turista en `reserva` y detalle en `aviso_conflicto`
-- ---------------------------------------------------------------------
alter table public.reserva
  add column if not exists huesped_telefono text;

alter table public.aviso_conflicto
  add column if not exists detalle_json jsonb;

-- ---------------------------------------------------------------------
-- 2. Permitir cancelación automática por desplazamiento de empresa
-- ---------------------------------------------------------------------
create or replace function app.validar_cancelacion_reserva() returns trigger
language plpgsql set search_path = pg_catalog, public, app as $$
declare
  v_es_desplazamiento boolean :=
    current_setting('app.desplazamiento_prioridad_empresa', true) = '1';
begin
  if tg_op = 'UPDATE' and old.estado = 'cancelada' then
    if new.estado is distinct from old.estado
       or row(new.motivo_cancelacion, new.cancelada_por, new.cancelada_en, new.uuid_cancelacion)
          is distinct from row(old.motivo_cancelacion, old.cancelada_por, old.cancelada_en, old.uuid_cancelacion) then
      raise exception 'La cancelación ya fue registrada y no se puede cambiar.' using errcode = '23514';
    end if;
    return new;
  end if;

  if new.estado = 'cancelada' then
    if tg_op = 'INSERT' then
      raise exception 'Primero debe existir una reserva confirmada.' using errcode = '23514';
    end if;
    if old.estado <> 'confirmada' then
      raise exception 'Solo se puede liberar una reserva antes de su llegada.' using errcode = '23514';
    end if;
    if exists (select 1 from public.checkin where reserva_id = old.id) then
      raise exception 'El huésped ya ingresó. Registra su salida en Habitaciones.' using errcode = '23514';
    end if;
    if old.tipo_cliente = 'empresa' then
      new.motivo_cancelacion := coalesce(new.motivo_cancelacion, 'Liberación de cama de empresa');
      new.cancelada_por := coalesce(new.cancelada_por, (select id from public.usuario where auth_uid = app.uid()));
      new.cancelada_en := coalesce(new.cancelada_en, now());
      new.uuid_cancelacion := coalesce(new.uuid_cancelacion, gen_random_uuid());
    end if;
    if not v_es_desplazamiento
       and new.cancelada_por is distinct from (select id from public.usuario where auth_uid = app.uid()) then
      raise exception 'No se pudo identificar a quien cancela la reserva.' using errcode = '42501';
    end if;
    if new.motivo_cancelacion is null or length(btrim(new.motivo_cancelacion)) not between 5 and 500
       or new.cancelada_en is null or new.uuid_cancelacion is null then
      raise exception 'Escribe el motivo de cancelación (entre 5 y 500 caracteres).' using errcode = '23514';
    end if;
    new.motivo_cancelacion := btrim(new.motivo_cancelacion);
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Trigger de ocupación y prioridad comercial en `public.reserva`
-- ---------------------------------------------------------------------
create or replace function app.aplicar_reglas_ocupacion_y_prioridad() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, app
as $$
declare
  v_habitacion_id     uuid;
  v_habitacion_numero int;
  v_rango             daterange;
  v_choque            record;
  v_tur               record;
  v_detalle           jsonb;
begin
  -- Solo aplica sobre reservas confirmadas (las canceladas o finalizadas no bloquean).
  if new.estado <> 'confirmada' then
    return new;
  end if;

  -- Si es un UPDATE que no toca estado, cama, tipo, contrato ni fechas, no revalidar.
  if tg_op = 'UPDATE'
     and old.estado = new.estado
     and old.cama_id = new.cama_id
     and old.tipo_cliente = new.tipo_cliente
     and old.contrato_empresa_id is not distinct from new.contrato_empresa_id
     and old.fecha_inicio = new.fecha_inicio
     and old.fecha_fin is not distinct from new.fecha_fin then
    return new;
  end if;

  select h.id, h.numero
    into v_habitacion_id, v_habitacion_numero
  from public.cama c
  join public.habitacion h on h.id = c.habitacion_id
  where c.id = new.cama_id
  for update of h;

  if v_habitacion_id is null then
    return new;
  end if;

  v_rango := daterange(new.fecha_inicio, coalesce(new.fecha_fin, 'infinity'::date), '[]');

  -- -------------------------------------------------------------------
  -- CASO A: Reserva de TURISTA
  -- -------------------------------------------------------------------
  if new.tipo_cliente = 'turista' then
    select r.id, r.tipo_cliente, r.huesped_nombre
      into v_choque
    from public.reserva r
    join public.cama c on c.id = r.cama_id
    where c.habitacion_id = v_habitacion_id
      and r.id <> new.id
      and r.estado = 'confirmada'
      and daterange(r.fecha_inicio, coalesce(r.fecha_fin, 'infinity'::date), '[]') && v_rango
    order by (r.tipo_cliente = 'empresa') desc, r.created_at asc
    limit 1;

    if found then
      if v_choque.tipo_cliente = 'empresa' then
        raise exception 'La pieza % ya quedó asignada a una empresa contratista en esas fechas (prioridad comercial). Reubica al turista o avísale por WhatsApp.',
          v_habitacion_numero
          using errcode = '23P01';
      end if;

      raise exception 'La pieza % ya está reservada por otro huésped en esas fechas (no se comparten habitaciones entre desconocidos).',
        v_habitacion_numero
        using errcode = '23P01';
    end if;

    return new;
  end if;

  -- -------------------------------------------------------------------
  -- CASO B: Reserva / asignación de EMPRESA CONTRATISTA
  -- -------------------------------------------------------------------
  -- B.1 No compartir habitación entre empresas/contratos distintos
  if exists (
    select 1
    from public.reserva r
    join public.cama c on c.id = r.cama_id
    where c.habitacion_id = v_habitacion_id
      and r.id <> new.id
      and r.estado = 'confirmada'
      and r.tipo_cliente = 'empresa'
      and r.contrato_empresa_id is distinct from new.contrato_empresa_id
      and daterange(r.fecha_inicio, coalesce(r.fecha_fin, 'infinity'::date), '[]') && v_rango
  ) then
    raise exception 'La pieza % ya está asignada a otra empresa contratista en esas fechas (no se comparten habitaciones entre desconocidos).',
      v_habitacion_numero
      using errcode = '23P01';
  end if;

  -- B.2 Inviolabilidad de huésped turista con check-in físico activo
  if exists (
    select 1
    from public.reserva r
    join public.cama c on c.id = r.cama_id
    join public.checkin ci on ci.reserva_id = r.id
    where c.habitacion_id = v_habitacion_id
      and r.id <> new.id
      and r.estado = 'confirmada'
      and r.tipo_cliente = 'turista'
      and daterange(r.fecha_inicio, coalesce(r.fecha_fin, 'infinity'::date), '[]') && v_rango
      and not exists (
        select 1 from public.checkout co where co.checkin_id = ci.id
      )
  ) then
    raise exception 'La pieza % tiene un huésped turista con ingreso activo; no puede ser desplazado por una asignación de empresa.',
      v_habitacion_numero
      using errcode = '23P01';
  end if;

  -- B.3 Prioridad comercial: desplazar reservas de turista SIN check-in activo
  perform set_config('app.desplazamiento_prioridad_empresa', '1', true);
  begin
    for v_tur in
      select r.id, r.huesped_nombre, r.huesped_telefono, r.fecha_inicio, r.fecha_fin, r.creado_por
      from public.reserva r
      join public.cama c on c.id = r.cama_id
      where c.habitacion_id = v_habitacion_id
        and r.id <> new.id
        and r.estado = 'confirmada'
        and r.tipo_cliente = 'turista'
        and daterange(r.fecha_inicio, coalesce(r.fecha_fin, 'infinity'::date), '[]') && v_rango
      for update of r
    loop
      update public.reserva
         set estado = 'cancelada',
             motivo_cancelacion = 'Desplazada por prioridad comercial de empresa contratista',
             cancelada_por = coalesce(new.creado_por, v_tur.creado_por),
             cancelada_en = now(),
             uuid_cancelacion = gen_random_uuid()
       where id = v_tur.id;

      v_detalle := jsonb_build_object(
        'reserva_id', v_tur.id,
        'huesped_nombre', v_tur.huesped_nombre,
        'huesped_telefono', v_tur.huesped_telefono,
        'fecha_inicio', v_tur.fecha_inicio,
        'fecha_fin', v_tur.fecha_fin,
        'habitacion_numero', v_habitacion_numero
      );

      if v_tur.creado_por is not null then
        insert into public.aviso_conflicto
          (destinatario_id, tipo, severidad, habitacion_id, habitacion_numero, fecha_hora, detalle_json)
        values
          (v_tur.creado_por, 'turista_desplazado_por_empresa', 'rojo', v_habitacion_id, v_habitacion_numero, now(), v_detalle);
      end if;

      if new.creado_por is not null and new.creado_por is distinct from v_tur.creado_por then
        insert into public.aviso_conflicto
          (destinatario_id, tipo, severidad, habitacion_id, habitacion_numero, fecha_hora, detalle_json)
        values
          (new.creado_por, 'turista_desplazado_por_empresa', 'rojo', v_habitacion_id, v_habitacion_numero, now(), v_detalle);
      end if;
    end loop;
  exception when others then
    perform set_config('app.desplazamiento_prioridad_empresa', '0', true);
    raise;
  end;
  perform set_config('app.desplazamiento_prioridad_empresa', '0', true);

  return new;
end;
$$;

drop trigger if exists a_aplicar_reglas_ocupacion_y_prioridad on public.reserva;
create trigger a_aplicar_reglas_ocupacion_y_prioridad
  before insert or update on public.reserva
  for each row execute function app.aplicar_reglas_ocupacion_y_prioridad();

-- ---------------------------------------------------------------------
-- 4. Ley 21.719: anonimizar también `huesped_telefono` al purgar turistas
-- ---------------------------------------------------------------------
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

  with turistas_actualizados as (
    update public.reserva r
       set huesped_nombre = 'TURISTA ANONIMIZADO (LEY 21.719)',
           huesped_telefono = null,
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
           huesped_telefono = null,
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
