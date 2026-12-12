-- P-08 / HU-35 / caso CP-17 / control C-01 del Anexo 2.
--
-- La auditoría del 30 de noviembre comprobó contra el servidor real que
-- crear_cuenta_usuario rechazaba bien las contraseñas cortas y aceptaba
-- "password1234", que tiene 12 caracteres y es de las más filtradas del
-- mundo (hallazgo I-02). El escenario de CP-17 pide rechazar las dos
-- cosas: la corta y la muy común.
--
-- Igual que 16_seguridad_cuentas.sql, acá solo se verifica lo que
-- ocurre ANTES de escribir en auth.users. El camino feliz completo se
-- verifica contra el stack real en e2e/sprint5-cuentas-seguridad.spec.ts.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000f101', 'maria.p08@pension-local.test');
insert into public.usuario (id, auth_uid, rol, nombre, email) values
  ('10000000-0000-0000-0000-00000000f101',
   '00000000-0000-0000-0000-00000000f101', 'administradora', 'María',
   'maria.p08@pension-local.test');

-- ---------------------------------------------------------------------
-- 1) La lista de bloqueo existe y no es un cascarón vacío
-- ---------------------------------------------------------------------
select has_table(
  'public', 'contrasena_filtrada',
  'debe existir la lista de bloqueo de contraseñas conocidas'
);

select cmp_ok(
  (select count(*)::int from public.contrasena_filtrada), '>=', 200,
  'la lista inicial debe traer al menos 200 contraseñas, no una muestra simbólica'
);

select ok(
  (select bool_and(valor = lower(valor)) from public.contrasena_filtrada),
  'la lista se guarda en minúsculas, para que la comparación no dependa de cómo se escriba'
);

-- La lista NO debe quedar al alcance de la API: es una tabla de apoyo
-- interno que solo consulta la función security definer.
select ok(
  not has_table_privilege('authenticated', 'public.contrasena_filtrada', 'SELECT'),
  'el rol authenticated no debe poder leer la lista de bloqueo'
);

-- ---------------------------------------------------------------------
-- 2) La revisión reconoce las variantes con cola de dígitos
-- ---------------------------------------------------------------------
select ok(
  app.contrasena_es_filtrada('password1234'),
  'password1234 debe reconocerse como filtrada (es la que se coló en la auditoría)'
);

select ok(
  app.contrasena_es_filtrada('PASSWORD2026!'),
  'la revisión no debe depender de mayúsculas ni de los símbolos del final'
);

select ok(
  app.contrasena_es_filtrada('qwerty123456'),
  'qwerty con dígitos al final también debe reconocerse'
);

select ok(
  not app.contrasena_es_filtrada('caballo correcto grapa engrampadora'),
  'una frase larga e inventada no debe bloquearse: la política no pide reglas de composición'
);

select ok(
  not app.contrasena_es_filtrada('ClaveLargaSegura2026'),
  'una contraseña larga que no está en la lista debe pasar'
);

-- ---------------------------------------------------------------------
-- 3) crear_cuenta_usuario aplica las dos revisiones, en orden
-- ---------------------------------------------------------------------
select throws_ok(
  $$select public.crear_cuenta_usuario('corta.p08@pension-local.test', 'abc123', 'Prueba', 'administradora')$$,
  '22023',
  'La contraseña debe tener al menos 12 caracteres.',
  'una contraseña de menos de 12 caracteres se rechaza por largo'
);

select throws_ok(
  $$select public.crear_cuenta_usuario('comun.p08@pension-local.test', 'password1234', 'Prueba', 'administradora')$$,
  '22023',
  'Esa contraseña es demasiado conocida y aparece en listas de contraseñas filtradas. Elige otra, por ejemplo tres palabras que recuerdes seguidas.',
  'una contraseña de 12 caracteres pero muy conocida se rechaza por filtrada (CP-17)'
);

-- El mensaje tiene que servirle a la Administradora, que no es técnica:
-- nada de códigos, hashes ni nombres de tabla.
select ok(
  (select count(*)::int from (
     select 1 where 'Esa contraseña es demasiado conocida y aparece en listas de contraseñas filtradas. Elige otra, por ejemplo tres palabras que recuerdes seguidas.'
       !~* '(hash|sql|tabla|constraint|22023|pgrst|null)'
   ) t) = 1,
  'el mensaje de rechazo se explica en lenguaje simple, sin jerga técnica'
);

select finish();
rollback;
