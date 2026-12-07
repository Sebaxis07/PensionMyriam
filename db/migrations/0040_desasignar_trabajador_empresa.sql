-- Solo el perfil Gestión (administradora) puede liberar/cancelar reservas de empresa.
-- Se mantiene el autocompletado de respaldo de cancelación para empresa (0023)
-- y todas las reglas de cancelación de turista (0022).
begin;

create or replace function app.validar_cancelacion_reserva() returns trigger
language plpgsql set search_path = pg_catalog, public, app as $$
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
    -- UPDATE ya bloquea esta fila; el check-in toma el mismo bloqueo.
    if exists (select 1 from public.checkin where reserva_id = old.id) then
      raise exception 'El huésped ya ingresó. Registra su salida en Habitaciones.' using errcode = '23514';
    end if;
    if old.tipo_cliente = 'empresa' then
      if not app.es_administradora() then
        raise exception 'Solo el perfil Gestión puede liberar una reserva de empresa.' using errcode = '42501';
      end if;
      new.motivo_cancelacion := coalesce(new.motivo_cancelacion, 'Liberación de cama de empresa');
      new.cancelada_por := coalesce(new.cancelada_por, (select id from public.usuario where auth_uid = app.uid()));
      new.cancelada_en := coalesce(new.cancelada_en, now());
      new.uuid_cancelacion := coalesce(new.uuid_cancelacion, gen_random_uuid());
    end if;
    if new.cancelada_por is distinct from (select id from public.usuario where auth_uid = app.uid()) then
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

notify pgrst, 'reload schema';
commit;
