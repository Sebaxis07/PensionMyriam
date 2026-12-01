-- =====================================================================
-- Migración 0036 — P-13 (cierre de entrega). Bitácora de respaldos.
--
-- Por qué existe: el SLA-03 compromete "100 % de los respaldos diarios
-- ejecutados y verificados", y hasta ahora no había forma de saber si se
-- cumplía. Los respaldos eran dos guiones manuales y nadie llevaba la
-- cuenta (hallazgo I-08 y Anexo C de la auditoría del 30 de noviembre).
--
-- Esta tabla es lo que vuelve medible ese SLA: cada corrida del respaldo
-- deja una fila con su resultado, su tamaño y si la verificación de
-- lectura pasó. Con eso, el porcentaje de días cubiertos es una consulta
-- (ver db/kpi/consultas.sql).
--
-- No guarda el respaldo ni ningún dato personal: solo el nombre del
-- archivo, cuánto pesa y si se pudo leer.
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

create table if not exists public.respaldo_ejecucion (
  id uuid primary key default gen_random_uuid(),
  -- Fecha local del respaldo, en America/Santiago igual que todo corte
  -- de día del sistema.
  fecha date not null,
  iniciado_en timestamptz not null default now(),
  terminado_en timestamptz,
  archivo text,
  tamano_bytes bigint,
  -- 'ok' cuando el volcado se generó y además se pudo leer de vuelta.
  -- 'fallido' cuando cualquiera de los dos pasos no resultó.
  resultado text not null check (resultado in ('ok', 'fallido')),
  verificado boolean not null default false,
  cifrado boolean not null default false,
  copia_externa boolean not null default false,
  detalle text
);

comment on table public.respaldo_ejecucion is
  'P-13: una fila por cada corrida del respaldo automático. Es la fuente con la que se mide el SLA-03. No contiene datos personales.';
comment on column public.respaldo_ejecucion.verificado is
  'true solo si el volcado se volvió a leer con pg_restore --list sin errores. Un archivo que existe pero no se puede leer no cuenta como respaldo.';
comment on column public.respaldo_ejecucion.copia_externa is
  'true si además se copió fuera del equipo. Hoy queda en false: la copia con rclone no está configurada (falta la credencial del destino).';

create index if not exists respaldo_ejecucion_fecha_idx
  on public.respaldo_ejecucion (fecha desc);

-- Append only, igual que el resto de las bitácoras del sistema: un
-- registro de respaldos que se puede editar no sirve para demostrar
-- nada. Se reutiliza el mismo patrón de `bitacora_acceso_datos_personales`.
create or replace function app.bloquear_edicion_respaldo()
returns trigger
language plpgsql as $$
begin
  raise exception 'La bitácora de respaldos es de solo inserción: no se puede % una corrida ya registrada.', lower(tg_op)
    using errcode = '42501';
end;
$$;

drop trigger if exists respaldo_sin_update on public.respaldo_ejecucion;
create trigger respaldo_sin_update before update on public.respaldo_ejecucion
  for each row execute function app.bloquear_edicion_respaldo();

drop trigger if exists respaldo_sin_delete on public.respaldo_ejecucion;
create trigger respaldo_sin_delete before delete on public.respaldo_ejecucion
  for each row execute function app.bloquear_edicion_respaldo();

-- Quién la ve: solo la Administradora, y solo para leer. La escribe el
-- contenedor de respaldo, que entra con el rol de mantenimiento y no
-- pasa por RLS.
alter table public.respaldo_ejecucion enable row level security;

drop policy if exists respaldo_ejecucion_select on public.respaldo_ejecucion;
create policy respaldo_ejecucion_select on public.respaldo_ejecucion
  for select using (app.es_administradora());

revoke all on table public.respaldo_ejecucion from anon, authenticated;
grant select on table public.respaldo_ejecucion to authenticated;

commit;
