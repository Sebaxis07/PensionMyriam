-- =====================================================================
-- Migración 0045: arreglos de la Regla 8 (migración 0044).
--
-- La 0044 dejó el esquema con seis archivos pgTAP en rojo. Esta
-- migración corrige las causas. NO se edita la 0044: el historial es
-- inmutable, así que acá se reemplazan las dos funciones completas.
--
-- A) Guarda de suplantación muerta por lógica de tres valores.
--    `app.validar_cancelacion_reserva()` calculaba así su bandera:
--
--      v_es_desplazamiento boolean :=
--        current_setting('app.desplazamiento_prioridad_empresa', true) = '1';
--
--    En el camino normal nadie fija ese ajuste de sesión, y
--    `current_setting(..., true)` devuelve NULL en vez de un texto.
--    Entonces `NULL = '1'` da NULL, `not NULL` da NULL, y la condición
--    `if not v_es_desplazamiento and ...` nunca llega a ser verdadera.
--    Resultado: la guarda que impide que una usuaria cancele poniendo
--    el nombre de la otra en `cancelada_por` quedó desactivada en TODAS
--    las cancelaciones manuales. Lo cubre `db/pgtap/20_cancelacion_reserva.sql`
--    (prueba 2, "no se suplanta a otra usuaria"), que esperaba 42501 y
--    no recibía ninguna excepción. Se arregla con `coalesce(..., false)`.
--
-- B) Guarda de empresa eliminada sin reemplazo.
--    La versión vigente antes de la 0044 (migración 0040) exigía rol de
--    Gestión para liberar una reserva de empresa. La 0044 la quitó y
--    ninguna prueba pgTAP la cubría, que es exactamente por qué nada se
--    puso rojo. Se restituye con el mensaje en neutro y, esta vez, con
--    `coalesce(app.es_administradora(), false)`: sin el coalesce la
--    guarda tendría el MISMO defecto que (A), porque
--    `app.es_administradora()` devuelve NULL (no falso) cuando la cuenta
--    no tiene fila en `usuario` o está desactivada.
--    Con el rol único esta guarda no es obsoleta: sigue protegiendo
--    contra cuentas desactivadas, que es el caso del celular perdido de
--    la migración 0037.
--
-- C) El bloque B.1 comparaba el contrato y no la empresa.
--    `app.aplicar_reglas_ocupacion_y_prioridad()` rechazaba compartir
--    pieza cuando `r.contrato_empresa_id is distinct from
--    new.contrato_empresa_id`. Una renovación de contrato de la MISMA
--    empresa crea otra fila en `contrato_empresa`, así que dos
--    trabajadores de la misma minera con contratos distintos no podían
--    compartir una pieza doble. La regla de negocio es por empresa, no
--    por contrato. Ahora se compara `empresa_id`.
--    Se conserva la semántica NULL anterior usando `is distinct from`
--    contra un escalar y un `left join`, en vez de un `join` que
--    silenciaría el caso sin contrato.
--
-- Auditoría del patrón de (A) en toda la 0044: se revisaron todas sus
-- condiciones booleanas. El único defecto de ese tipo es el de (A).
-- La cadena de corto circuito de `aplicar_reglas_ocupacion_y_prioridad`
-- ya estaba bien escrita: sus dos columnas que admiten NULL
-- (`contrato_empresa_id` y `fecha_fin`) usan `is not distinct from`, y
-- las otras cuatro que compara con `=` son NOT NULL en el esquema.
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- A + B) Cancelación de reservas
-- ---------------------------------------------------------------------
create or replace function app.validar_cancelacion_reserva() returns trigger
language plpgsql set search_path = pg_catalog, public, app as $$
declare
  -- coalesce: sin él, el ajuste no fijado devuelve NULL y toda la
  -- condición de más abajo queda en NULL, que plpgsql trata como falso
  -- y deja pasar la cancelación suplantada.
  v_es_desplazamiento boolean :=
    coalesce(current_setting('app.desplazamiento_prioridad_empresa', true) = '1', false);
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
      -- Restituida desde la 0040. El desplazamiento por prioridad
      -- comercial solo cancela reservas de turista (bloque B.3), así que
      -- esta guarda no necesita excepción por desplazamiento.
      if not coalesce(app.es_administradora(), false) then
        raise exception 'No tienes permiso para liberar una reserva de empresa.' using errcode = '42501';
      end if;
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
-- C) Ocupación y prioridad comercial: B.1 compara por empresa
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
  v_empresa_nueva     uuid;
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
  -- B.1 No compartir habitación entre EMPRESAS distintas.
  -- Se compara la empresa y no el contrato: una renovación crea otro
  -- contrato_empresa de la misma minera, y sus trabajadores sí pueden
  -- compartir una pieza doble.
  select ce.empresa_id into v_empresa_nueva
    from public.contrato_empresa ce
   where ce.id = new.contrato_empresa_id;

  if exists (
    select 1
    from public.reserva r
    join public.cama c on c.id = r.cama_id
    left join public.contrato_empresa ce on ce.id = r.contrato_empresa_id
    where c.habitacion_id = v_habitacion_id
      and r.id <> new.id
      and r.estado = 'confirmada'
      and r.tipo_cliente = 'empresa'
      and ce.empresa_id is distinct from v_empresa_nueva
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

notify pgrst, 'reload schema';
commit;
