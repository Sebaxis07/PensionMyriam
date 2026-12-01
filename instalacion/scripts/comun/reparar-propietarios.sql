-- =====================================================================
-- P-17 (cierre de entrega). Reparación de propietarios después de una
-- restauración.
--
-- Por qué hace falta: `pg_dump -Fc` de una base guarda los objetos, pero
-- quien los vuelve a crear es el usuario que corre `pg_restore`. Como la
-- restauración entra como `supabase_admin`, los esquemas `auth`,
-- `powersync`, `storage` y `app` quedan a nombre de supabase_admin en
-- vez de sus dueños reales. El resultado es un sistema que arranca y no
-- funciona:
--   GoTrue entra en bucle con "relation schema_migrations already
--   exists", porque su migrador no ve las tablas que sí existen.
--   PowerSync muere al arrancar con "permission denied for database
--   postgres", porque perdió su esquema de almacenamiento.
--
-- Esto se descubrió el 30 de noviembre restaurando un respaldo de
-- verdad: la restauración decía "listo" y la aplicación no abría. El
-- procedimiento anterior no contemplaba este paso.
--
-- Es idempotente: si los dueños ya son los correctos, no cambia nada.
-- =====================================================================
do $$
declare
  v_objeto record;
begin
  -- 1) Esquemas a sus dueños reales
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin')
     and exists (select 1 from pg_namespace where nspname = 'auth') then
    execute 'alter schema auth owner to supabase_auth_admin';
  end if;

  if exists (select 1 from pg_roles where rolname = 'powersync_replication')
     and exists (select 1 from pg_namespace where nspname = 'powersync') then
    execute 'alter schema powersync owner to powersync_replication';
  end if;

  if exists (select 1 from pg_roles where rolname = 'supabase_storage_admin')
     and exists (select 1 from pg_namespace where nspname = 'storage') then
    execute 'alter schema storage owner to supabase_storage_admin';
  end if;

  -- 2) Tablas, vistas, secuencias y funciones de esos esquemas
  for v_objeto in
    select n.nspname,
           c.relname as nombre,
           case c.relkind
             when 'r' then 'table'
             when 'p' then 'table'
             when 'v' then 'view'
             when 'm' then 'materialized view'
             when 'S' then 'sequence'
           end as tipo,
           case n.nspname
             when 'auth' then 'supabase_auth_admin'
             when 'powersync' then 'powersync_replication'
             when 'storage' then 'supabase_storage_admin'
           end as dueno
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('auth', 'powersync', 'storage')
       and c.relkind in ('r', 'p', 'v', 'm', 'S')
       and c.relispartition = false
  loop
    if v_objeto.dueno is not null and exists (select 1 from pg_roles where rolname = v_objeto.dueno) then
      execute format('alter %s %I.%I owner to %I',
                     v_objeto.tipo, v_objeto.nspname, v_objeto.nombre, v_objeto.dueno);
    end if;
  end loop;

  for v_objeto in
    select n.nspname,
           p.oid::regprocedure::text as firma,
           case n.nspname
             when 'auth' then 'supabase_auth_admin'
             when 'powersync' then 'powersync_replication'
             when 'storage' then 'supabase_storage_admin'
           end as dueno
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('auth', 'powersync', 'storage')
  loop
    if v_objeto.dueno is not null and exists (select 1 from pg_roles where rolname = v_objeto.dueno) then
      execute format('alter function %s owner to %I', v_objeto.firma, v_objeto.dueno);
    end if;
  end loop;

  -- 3) Permisos que los servicios necesitan sobre el esquema público.
  --    La restauración los conserva, pero se vuelven a aplicar porque
  --    son baratos y porque un sistema a medio restaurar es peor que
  --    uno que tarda dos segundos más.
  if exists (select 1 from pg_roles where rolname = 'powersync_replication') then
    execute 'grant usage on schema public to powersync_replication';
    execute 'grant select on all tables in schema public to powersync_replication';
    execute 'alter default privileges in schema public grant select on tables to powersync_replication';
  end if;
end $$;

-- Verificación: las tres filas deben mostrar el dueño correcto.
select nspname as esquema, nspowner::regrole as dueno
  from pg_namespace
 where nspname in ('auth', 'powersync', 'storage')
 order by nspname;
