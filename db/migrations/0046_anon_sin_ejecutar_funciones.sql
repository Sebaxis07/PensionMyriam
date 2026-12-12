-- =====================================================================
-- Migración 0046: `anon` deja de poder ejecutar funciones propias.
--
-- EL PROBLEMA
-- La imagen `supabase/postgres` trae de fábrica este privilegio por
-- defecto, que se puede ver en `pg_default_acl`:
--
--   alter default privileges for role supabase_admin in schema public
--     grant execute on functions to anon, authenticated, service_role;
--
-- Es decir: toda función nueva creada en `public` nace ejecutable por
-- `anon`, que es el rol con el que PostgREST atiende los requests SIN
-- autenticar (`PGRST_DB_ANON_ROLE: anon`, y el único esquema expuesto es
-- `public`, `PGRST_DB_SCHEMA: public`).
--
-- La migración `0021_privilegios_minimos.sql` revocó los privilegios por
-- defecto, pero solo los de TABLAS:
--
--   alter default privileges in schema public revoke all on tables from anon, authenticated;
--
-- Nunca los de funciones. Algunas migraciones posteriores revocaron a
-- mano caso por caso (la 0028 en `eliminar_habitacion`, la 0041 en
-- `conciliar_dia`), pero la mayoría solo hizo `revoke ... from public`,
-- que NO quita un grant explícito a `anon`. Por eso
-- `db/pgtap/36_desactivar_cuenta.sql` estaba en rojo: `anon` tenía
-- EXECUTE sobre `public.desactivar_cuenta_usuario`.
--
-- LO QUE SÍ ESTABA PROTEGIDO
-- Nueve de las funciones alcanzables validaban autorización adentro y
-- devolvían 42501 a un request sin sesión, así que el grant sobrante no
-- era explotable en ellas. Eran defensa en profundidad, no suerte.
--
-- LA QUE NO
-- `public.conciliar_periodo` es `security definer`, no tenía NINGÚN
-- chequeo de autorización, y su bucle llama a
-- `public.generar_cama_noche(fecha)` ANTES de usar el contrato, así que
-- ni siquiera hacía falta un id de contrato válido. Un request sin
-- autenticar podía insertar filas `cama_noche` en `consumo`, que es un
-- libro contable inmutable y no se puede borrar. El daño estaba acotado
-- a lo que `pg_cron` generaría igual esa noche, y las fechas futuras las
-- topa `least(p_hasta, v_hoy)`, pero nada lo detenía.
--
-- LO QUE HACE ESTA MIGRACIÓN
--   1. Revoca EXECUTE de `anon` y de PUBLIC sobre las 13 funciones
--      propias de `public`.
--   2. Devuelve EXECUTE a `authenticated` y `service_role` solo en las
--      que la app llama por RPC.
--   3. Corrige el privilegio por defecto, para que las funciones futuras
--      no vuelvan a nacer abiertas. Esto es lo que evita que el problema
--      se repita en la próxima migración.
--   4. Agrega autorización a `conciliar_periodo`, con el mismo patrón
--      que ya usa `conciliar_dia` desde la 0041: pasa el mantenimiento
--      sin sesión (pg_cron corre como `supabase_admin`) y pasa una
--      administradora autenticada. Cualquier otro caso recibe 42501.
--      El revoke solo no bastaría: una cuenta autenticada cualquiera
--      seguiría pudiendo llamarla.
--   5. Arregla un defecto de la misma familia en
--      `public.eliminar_habitacion`, explicado más abajo.
--
-- NO SE TOCAN
--   - `public.conciliar_dia`: la 0041 ya la dejó bien.
--   - `public.tg_actualizar_estado_conciliacion_tras_justificacion`: es
--     función de trigger. Se le revoca a `anon` y a PUBLIC y no se le
--     otorga a nadie, porque un trigger no necesita EXECUTE para
--     dispararse y llamarla a mano solo devuelve error de tipo.
--   - Las funciones del esquema `app`: PostgREST no expone ese esquema y
--     `anon` no tiene USAGE sobre él.
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1 y 2) Permisos de ejecución de las funciones propias de `public`
--
-- Se recorre `pg_proc` en vez de escribir las firmas a mano: así la
-- migración no se rompe si una función tiene parámetros con valor por
-- defecto o alguna sobrecarga, y queda idempotente.
-- ---------------------------------------------------------------------
do $$
declare
  v_propias text[] := array[
    'atender_derecho_supresion',
    'conciliar_dia',
    'conciliar_periodo',
    'crear_cuenta_usuario',
    'desactivar_cuenta_usuario',
    'eliminar_habitacion',
    'generar_cama_noche',
    'identificar_cupo_empresa',
    'reactivar_cuenta_usuario',
    'recalcular_conciliacion',
    'registrar_acceso_datos_personales',
    'reservar_cupos_empresa',
    'tg_actualizar_estado_conciliacion_tras_justificacion'
  ];
  -- Las que la app llama por RPC con la sesión de una administradora.
  v_por_rpc text[] := array[
    'atender_derecho_supresion',
    'conciliar_periodo',
    'crear_cuenta_usuario',
    'desactivar_cuenta_usuario',
    'eliminar_habitacion',
    'generar_cama_noche',
    'identificar_cupo_empresa',
    'reactivar_cuenta_usuario',
    'recalcular_conciliacion',
    'registrar_acceso_datos_personales',
    'reservar_cupos_empresa'
  ];
  r record;
begin
  for r in
    select p.proname, p.oid::regprocedure as firma
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = any (v_propias)
  loop
    execute format('revoke all on function %s from public', r.firma);
    execute format('revoke all on function %s from anon', r.firma);

    if r.proname = any (v_por_rpc) then
      execute format('grant execute on function %s to authenticated, service_role', r.firma);
    end if;
  end loop;
end
$$;

-- `conciliar_dia` la dejó lista la 0041 (authenticated sí, anon no). El
-- bucle de arriba le revocó anon y PUBLIC otra vez, que es inofensivo, y
-- no la incluye en `v_por_rpc` para no cambiar lo que la 0041 decidió.
grant execute on function public.conciliar_dia(date) to authenticated;

-- ---------------------------------------------------------------------
-- 3) El privilegio por defecto
--
-- Se corrige para los dos roles que aparecen creando funciones en
-- `public` según `pg_default_acl` en esta imagen: `supabase_admin` (con
-- el que corren `db/dev-run.sh` y el servicio `migrate`) y `postgres`.
-- Esto quita el grant EXPLÍCITO a `anon` de las funciones futuras.
--
-- LÍMITE IMPORTANTE, MEDIDO Y NO RESUELTO ACÁ:
-- esto NO alcanza para que una función futura quede cerrada. PostgreSQL
-- MEZCLA el valor de fábrica con lo que guarda `pg_default_acl`
-- (`get_user_default_acl` llama a `aclmerge` sobre `acldefault`), y el
-- valor de fábrica para funciones incluye EXECUTE para PUBLIC. Como una
-- ACL solo puede guardar permisos positivos, un
-- `revoke execute on functions from public` acá no queda registrado y el
-- permiso de fábrica se vuelve a mezclar. Se comprobó creando funciones
-- de prueba con los dos roles: nacen con `=X/` (PUBLIC) y por esa vía
-- `anon` las puede ejecutar igual.
--
-- Por eso la red de seguridad real para las migraciones futuras es la
-- prueba `db/pgtap/45_anon_sin_ejecutar.sql`, que BARRE el esquema
-- expuesto y se pone roja nombrando cualquier función propia que quede
-- alcanzable por `anon`, sin lista de excepciones. Quien agregue una
-- función nueva tendrá que revocarle el permiso o la prueba lo detiene.
--
-- Si el equipo prefiere una barrera en la base en vez de una en las
-- pruebas, la opción es un event trigger `ddl_command_end` que revoque
-- a PUBLIC y a `anon` cada función creada en `public`. No se agrega acá
-- porque es maquinaria nueva y no estaba decidida.
-- ---------------------------------------------------------------------
alter default privileges for role supabase_admin in schema public
  revoke execute on functions from anon;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon;

-- ---------------------------------------------------------------------
-- 4) Autorización dentro de `conciliar_periodo`
--
-- Mismo patrón que `public.conciliar_dia` (migración 0041). Dos notas
-- sobre por qué está escrito así:
--
--   - `coalesce(app.es_administradora(), false)`: sin el coalesce la
--     guarda quedaría muerta, porque `app.es_administradora()` devuelve
--     NULL (no falso) cuando la cuenta no tiene fila en `usuario` o está
--     desactivada, y plpgsql trata un `if NULL` como falso y se salta el
--     `raise`. Es el mismo defecto que la 0045 corrigió en la 0044.
--
--   - `session_user`: PostgREST se conecta como `authenticator` y hace
--     SET ROLE, así que `session_user` nunca es `postgres` ni
--     `supabase_admin` en un request de la app. `pg_cron`, en cambio,
--     corre estos trabajos como `supabase_admin` (ver `cron.job`), y por
--     eso el mantenimiento nocturno sigue pasando.
--
-- Se agrega además `set search_path`, que la 0012 no tenía: en una
-- función `security definer` sin search_path fijo, quien la llama puede
-- influir en qué objetos resuelve.
-- ---------------------------------------------------------------------
create or replace function public.conciliar_periodo(
  p_contrato_empresa_id uuid,
  p_desde date,
  p_hasta date
) returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, app
as $$
declare
  v_fecha date;
  v_hoy date := (now() at time zone 'America/Santiago')::date;
  v_limite date := least(p_hasta, v_hoy);
  v_dias_procesados integer := 0;
  v_es_mantenimiento boolean :=
    coalesce(nullif(current_setting('request.jwt.claims', true), ''), '') = ''
    and session_user in ('postgres', 'supabase_admin');
begin
  if not v_es_mantenimiento and not coalesce(app.es_administradora(), false) then
    raise exception 'No tienes permiso para recalcular la conciliación de un período.'
      using errcode = '42501';
  end if;

  v_fecha := p_desde;
  while v_fecha <= v_limite loop
    perform public.generar_cama_noche(v_fecha);
    perform public.recalcular_conciliacion(p_contrato_empresa_id, v_fecha);
    v_fecha := v_fecha + 1;
    v_dias_procesados := v_dias_procesados + 1;
  end loop;
  return v_dias_procesados;
end;
$$;

-- ---------------------------------------------------------------------
-- 5) `eliminar_habitacion`: la guarda estaba muerta por el mismo motivo
--
-- La migración 0028 escribió `if not app.es_administradora() then raise
-- 42501`, sin coalesce. Como esa función devuelve NULL cuando la cuenta
-- no tiene fila en `usuario` o está DESACTIVADA, el `if` quedaba en NULL
-- y el `raise` no se ejecutaba nunca para esos casos.
--
-- Se verificó en una base limpia: una cuenta desactivada, con su token
-- todavía vigente, llamaba a la función y la habitación se eliminaba.
-- Eso anula el propósito de la migración 0037, que existe justamente
-- para cortar el acceso de un celular perdido, y los tokens de GoTrue
-- son de larga duración.
--
-- `anon` no llegaba acá porque la 0028 sí le revocó el EXECUTE. La vía
-- alcanzable era una cuenta autenticada sin rol válido.
--
-- Solo cambia esa línea. El resto del cuerpo es idéntico a la 0028.
-- ---------------------------------------------------------------------
create or replace function public.eliminar_habitacion(p_habitacion_id uuid, p_motivo text default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, app as $$
declare
  v_habitacion public.habitacion;
  v_usuario uuid := (select u.id from public.usuario u where u.auth_uid = app.uid());
  v_tiene_reservas boolean;
  v_tiene_aseo boolean;
begin
  if not coalesce(app.es_administradora(), false) then
    raise exception 'No tienes permiso para eliminar habitaciones.' using errcode = '42501';
  end if;

  select * into v_habitacion from public.habitacion where id = p_habitacion_id for update;
  if not found then
    raise exception 'La habitación ya no existe.' using errcode = '23514';
  end if;

  select exists (
    select 1 from public.reserva r join public.cama c on c.id = r.cama_id
    where c.habitacion_id = p_habitacion_id
  ) into v_tiene_reservas;

  select exists (
    select 1 from public.aseo where habitacion_id = p_habitacion_id
  ) into v_tiene_aseo;

  if v_tiene_reservas or v_tiene_aseo then
    raise exception 'No se puede eliminar: la pieza tiene historial (reservas o registros de aseo). Desactívala en vez de eliminarla.' using errcode = '23514';
  end if;

  insert into public.habitacion_auditoria (habitacion_id, habitacion_numero, accion, detalle, realizado_por)
    values (p_habitacion_id, v_habitacion.numero, 'eliminada', p_motivo, v_usuario);

  delete from public.habitacion where id = p_habitacion_id;
end;
$$;

revoke all on function public.eliminar_habitacion(uuid, text) from public, anon;
grant execute on function public.eliminar_habitacion(uuid, text) to authenticated, service_role;

notify pgrst, 'reload schema';
commit;
