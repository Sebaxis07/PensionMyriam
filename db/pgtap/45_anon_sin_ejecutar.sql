-- Migración 0046: `anon` no puede ejecutar funciones propias.
--
-- `anon` es el rol con el que PostgREST atiende los requests SIN
-- autenticar (`PGRST_DB_ANON_ROLE: anon` en infra/docker-compose.yml), y
-- el único esquema que expone por `/rpc` es `public`
-- (`PGRST_DB_SCHEMA: public`). Así que "qué puede ejecutar anon en
-- public" es exactamente "qué puede hacer cualquiera desde internet sin
-- contraseña".
--
-- La primera prueba es un BARRIDO, no una lista escrita a mano: recorre
-- todas las funciones del esquema expuesto y falla nombrando las que
-- estén abiertas. La lista de excepciones es vacía a propósito. Así, si
-- una migración futura crea una función y la deja abierta, esta prueba
-- se pone roja sola, sin que nadie tenga que acordarse de actualizarla.
--
-- Se excluyen las funciones que pertenecen a una EXTENSIÓN (`pg_depend`
-- con `deptype = 'e'`). No es una excepción de conveniencia: son las
-- funciones de pgTAP, que la imagen instala en `public` solo para correr
-- estas pruebas y que no existen en producción. Lo que queda tras ese
-- filtro es código propio del proyecto.
begin;
select plan(6);

-- =====================================================================
-- 1) Barrido: ninguna función propia del esquema expuesto abierta a anon
-- =====================================================================
select is(
  (select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by p.proname), '')
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and has_function_privilege('anon', p.oid, 'execute')
      and not exists (
        select 1 from pg_depend d
         where d.objid = p.oid
           and d.classid = 'pg_proc'::regclass
           and d.deptype = 'e'
      )),
  '',
  'anon no debe poder ejecutar NINGUNA función propia del esquema expuesto (public)'
);

-- =====================================================================
-- 2) La causa raíz: el privilegio por defecto de la imagen
-- =====================================================================
-- La imagen de Supabase deja `grant execute on functions to anon` como
-- privilegio por defecto en `public`, así que toda función nueva nacía
-- con un grant EXPLÍCITO a anon. La 0046 lo revoca para los dos roles
-- que crean funciones acá, y esto comprueba que no vuelva.
--
-- OJO con lo que esta prueba NO afirma. No afirma que una función nueva
-- quede cerrada a anon, porque NO queda: PostgreSQL mezcla el valor de
-- fábrica (que da EXECUTE a PUBLIC en las funciones) con lo guardado en
-- `pg_default_acl`, y una ACL no puede guardar un permiso negativo, así
-- que ese EXECUTE a PUBLIC no se puede quitar por esta vía. Se midió
-- creando funciones de prueba con los dos roles: nacen con `=X/`.
-- La prueba 1 de este archivo es la que cubre ese hueco, porque barre
-- todo el esquema y no depende de ningún privilegio por defecto.
select is(
  (select coalesce(string_agg(pg_get_userbyid(defaclrole)::text, ', ' order by pg_get_userbyid(defaclrole)), '')
     from pg_default_acl d
     join pg_namespace n on n.oid = d.defaclnamespace
    where d.defaclobjtype = 'f'
      and n.nspname = 'public'
      and exists (
        select 1 from aclexplode(d.defaclacl) a
         where a.grantee = 'anon'::regrole
           and a.privilege_type = 'EXECUTE'
      )),
  '',
  'ningún privilegio por defecto de public debe seguir otorgando EXECUTE a anon'
);

-- =====================================================================
-- 3) conciliar_periodo: el agujero que sí era explotable
-- =====================================================================
-- Era `security definer` sin ningún chequeo de autorización, y su bucle
-- llama a generar_cama_noche() antes de usar el contrato, así que no
-- hacía falta un id válido: un request sin autenticar podía insertar
-- filas cama_noche en `consumo`, que es inmutable.
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000fa001');
insert into public.usuario(id, auth_uid, rol, nombre, activa) values
  ('10000000-0000-0000-0000-0000000fa001', '00000000-0000-0000-0000-0000000fa001',
   'administradora', 'Cuenta desactivada de prueba', false);

select is(
  has_function_privilege('anon', 'public.conciliar_periodo(uuid,date,date)', 'execute'),
  false,
  'anon no puede ejecutar conciliar_periodo ni al nivel de permisos'
);

-- Defensa en profundidad: aunque alguien tenga el permiso, la función
-- exige autorización adentro. Se usa una cuenta DESACTIVADA porque es el
-- caso real del celular perdido (migración 0037) y porque su token de
-- GoTrue sigue siendo válido: `app.rol()` devuelve NULL para ella.
--
-- No se prueba con el rol anon directamente porque en pgTAP `set local
-- role` no cambia `session_user`, que sigue siendo postgres, y entonces
-- la función tomaría el camino de mantención. Con un JWT presente ese
-- camino queda descartado y se ejercita la guarda de rol.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000fa001"}', true);

select throws_ok(
  $$select public.conciliar_periodo('00000000-0000-0000-0000-000000000000', '2030-01-01', '2030-01-03')$$,
  '42501',
  null,
  'una cuenta sin rol válido no puede ejecutar conciliar_periodo'
);

select is(
  (select count(*)::integer from public.consumo),
  0,
  'el intento rechazado no escribió ninguna fila en el ledger `consumo`'
);

reset role;

-- =====================================================================
-- 4) No se rompió el mantenimiento nocturno
-- =====================================================================
-- `pg_cron` corre estos trabajos como `supabase_admin` y sin JWT (ver
-- `cron.job`). La guarda tiene que dejarlo pasar, o la conciliación
-- automática de las 04:30 se cae en silencio todas las noches.
select set_config('request.jwt.claims', '', true);

select lives_ok(
  $$select public.conciliar_periodo('00000000-0000-0000-0000-000000000000', '2030-01-01', '2030-01-03')$$,
  'el mantenimiento sin sesión (pg_cron) sigue pudiendo conciliar un período'
);

select * from finish();
rollback;
