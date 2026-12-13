-- Migración 0045: arreglos de la Regla 8.
--
-- Cubre los tres defectos que dejó la migración 0044:
--
--   A) La guarda contra suplantación en `app.validar_cancelacion_reserva()`
--      quedó muerta por lógica de tres valores. Esto ya lo cubre
--      `20_cancelacion_reserva.sql` (prueba 2), que volvió a verde con el
--      arreglo. Acá se repite de forma aislada para que quede explícito
--      de qué regresión se trata y entre quiénes: las dos cuentas son
--      administradoras, que es el escenario real de la pensión.
--
--   B) La guarda que exige autorización para liberar una reserva de
--      empresa se había eliminado sin reemplazo y NINGUNA prueba la
--      cubría, que es exactamente por qué su desaparición no puso nada
--      en rojo. Estas son las pruebas que faltaban.
--
--      Se ejercita por la vía del superusuario sin sesión, porque es la
--      única que llega al trigger: un request autenticado sin rol válido
--      lo detiene antes la seguridad por fila (`reserva_update` exige
--      `app.rol() is not null`), y entonces el UPDATE no afecta filas y
--      no lanza excepción. La guarda del trigger es defensa en
--      profundidad detrás de la RLS, y lo que prueba es que un contexto
--      de mantención o un script futuro tampoco pueden cancelar una
--      reserva de empresa sin identificarse.
--
--   C) El bloque B.1 comparaba `contrato_empresa_id` en vez de la
--      empresa, así que una renovación de contrato impedía que dos
--      trabajadores de la MISMA minera compartieran una pieza doble.
--      El montaje reproduce el traslape real de una renovación: el
--      contrato de julio sigue corriendo cuando llega la cuadrilla del
--      contrato de agosto.
--
--      Las reservas van con `trabajador_id` y sin `cupo_numero` a
--      propósito: `app.validar_cupo_empresa()` obliga a que las fechas
--      de un cupo coincidan con la vigencia del contrato, y como dos
--      contratos de la misma empresa no pueden traslapar vigencias
--      (EXCLUDE `contrato_empresa_empresa_id_daterange_excl`), con cupo
--      el caso sería inconstruible. Sin cupo, las fechas son libres, que
--      es como la app asigna trabajadores a camas.
begin;
select plan(8);

insert into auth.users(id) values
  ('00000000-0000-0000-0000-0000000af001'),
  ('00000000-0000-0000-0000-0000000af002');

insert into public.usuario(id, auth_uid, rol, nombre) values
  ('10000000-0000-0000-0000-0000000af001', '00000000-0000-0000-0000-0000000af001', 'administradora', 'María de prueba'),
  ('10000000-0000-0000-0000-0000000af002', '00000000-0000-0000-0000-0000000af002', 'administradora', 'Myriam de prueba');

insert into public.habitacion(id, numero, capacidad) values
  ('30000000-0000-0000-0000-0000000af001', 968, 2),
  ('30000000-0000-0000-0000-0000000af002', 969, 2);

insert into public.cama(id, habitacion_id, numero) values
  ('40000000-0000-0000-0000-0000000af001', '30000000-0000-0000-0000-0000000af001', 1),
  ('40000000-0000-0000-0000-0000000af002', '30000000-0000-0000-0000-0000000af001', 2),
  ('40000000-0000-0000-0000-0000000af003', '30000000-0000-0000-0000-0000000af002', 1),
  ('40000000-0000-0000-0000-0000000af004', '30000000-0000-0000-0000-0000000af002', 2);

-- Una sola minera con dos contratos consecutivos (la renovación) y otra
-- minera distinta.
insert into public.empresa(id, razon_social, rut) values
  ('20000000-0000-0000-0000-0000000af001', 'Minera Renovación SpA', '77.968.001-1'),
  ('20000000-0000-0000-0000-0000000af002', 'Minera Ajena SpA', '77.969.002-9');

insert into public.contrato_empresa(id, empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida, creado_por) values
  -- Contrato de julio y su renovación de agosto, vigencias sin traslape.
  ('21000000-0000-0000-0000-0000000af001', '20000000-0000-0000-0000-0000000af001', '2030-07-01', '2030-07-31', 4, 40000, '10000000-0000-0000-0000-0000000af001'),
  ('21000000-0000-0000-0000-0000000af002', '20000000-0000-0000-0000-0000000af001', '2030-08-01', '2030-08-31', 4, 40000, '10000000-0000-0000-0000-0000000af001'),
  ('21000000-0000-0000-0000-0000000af003', '20000000-0000-0000-0000-0000000af002', '2030-07-01', '2030-07-31', 4, 39000, '10000000-0000-0000-0000-0000000af001');

insert into public.trabajador(id, contrato_empresa_id, nombre) values
  ('22000000-0000-0000-0000-0000000af001', '21000000-0000-0000-0000-0000000af001', 'Trabajador Julio'),
  ('22000000-0000-0000-0000-0000000af002', '21000000-0000-0000-0000-0000000af002', 'Trabajador Agosto'),
  ('22000000-0000-0000-0000-0000000af003', '21000000-0000-0000-0000-0000000af001', 'Trabajador Julio Dos'),
  ('22000000-0000-0000-0000-0000000af004', '21000000-0000-0000-0000-0000000af003', 'Trabajador Ajeno');

-- Reserva de turista para la prueba de suplantación.
insert into public.reserva(id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, creado_por, uuid_idempotente) values
  ('50000000-0000-0000-0000-0000000af001', 'turista', '40000000-0000-0000-0000-0000000af001',
   'Huésped de prueba', '2030-02-01', '2030-02-05', '10000000-0000-0000-0000-0000000af001', gen_random_uuid());

-- OJO con el orden: la reserva de empresa se inserta DESPUÉS de la
-- prueba A, y no acá, a propósito.
--
-- El bloque B.3 de la 0044 deja el ajuste de sesión
-- `app.desplazamiento_prioridad_empresa` en '0' al terminar. Un '0' no
-- es NULL, así que repara por accidente la condición defectuosa de (A)
-- durante todo el resto de la transacción. Si la reserva de empresa se
-- insertara en el montaje, la prueba A pasaría incluso con la 0044
-- defectuosa y no estaría probando nada. Se verificó las dos veces.
-- Por lo mismo `20_cancelacion_reserva.sql` sí destapó el defecto: ese
-- archivo no escribe ninguna reserva de empresa antes.

-- =====================================================================
-- A) Suplantación: nadie cancela a nombre de la otra administradora
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000af002"}', true);

select throws_ok(
  $$update public.reserva
       set estado = 'cancelada',
           motivo_cancelacion = 'Cancelación escrita a nombre de otra',
           cancelada_por = '10000000-0000-0000-0000-0000000af001',
           cancelada_en = now(),
           uuid_cancelacion = gen_random_uuid()
     where id = '50000000-0000-0000-0000-0000000af001'$$,
  '42501',
  null,
  'REGRESIÓN 0044: no se cancela una reserva a nombre de la otra administradora'
);

reset role;

-- =====================================================================
-- B) Liberar una reserva de empresa exige identificarse
-- =====================================================================
insert into public.reserva(id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente) values
  ('50000000-0000-0000-0000-0000000af002', 'empresa', '40000000-0000-0000-0000-0000000af002',
   '22000000-0000-0000-0000-0000000af001', '21000000-0000-0000-0000-0000000af001',
   '2030-07-25', '2030-07-31', '10000000-0000-0000-0000-0000000af001', gen_random_uuid());

-- Sin sesión (superusuario de mantención, sin JWT): la guarda debe
-- rechazar. Antes de la 0045 esta cancelación pasaba sin control.
select set_config('request.jwt.claims', '', true);

select throws_ok(
  $$update public.reserva
       set estado = 'cancelada',
           motivo_cancelacion = 'Liberación sin identificar a nadie'
     where id = '50000000-0000-0000-0000-0000000af002'$$,
  '42501',
  null,
  'sin sesión identificada no se puede liberar una reserva de empresa'
);

select is(
  (select estado::text from public.reserva where id = '50000000-0000-0000-0000-0000000af002'),
  'confirmada',
  'la reserva de empresa sigue confirmada tras el intento sin sesión'
);

-- Con sesión de administradora: sí puede liberarla.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000af001"}', true);

select lives_ok(
  $$update public.reserva
       set estado = 'cancelada',
           motivo_cancelacion = 'El trabajador no llegó a la faena'
     where id = '50000000-0000-0000-0000-0000000af002'$$,
  'una administradora identificada sí puede liberar una reserva de empresa'
);

select is(
  (select estado::text from public.reserva where id = '50000000-0000-0000-0000-0000000af002'),
  'cancelada',
  'la liberación autorizada queda registrada'
);

-- =====================================================================
-- C) Compartir pieza: manda la empresa, no el contrato
-- =====================================================================
-- Misma minera, dos contratos (julio y su renovación de agosto), fechas
-- de reserva que se traslapan en la pieza 968. Debe permitirse.
select lives_ok(
  $$insert into public.reserva
      (id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
    values ('50000000-0000-0000-0000-0000000af003', 'empresa', '40000000-0000-0000-0000-0000000af001',
            '22000000-0000-0000-0000-0000000af001', '21000000-0000-0000-0000-0000000af001',
            '2030-07-25', '2030-07-31', '10000000-0000-0000-0000-0000000af001', gen_random_uuid());
    insert into public.reserva
      (id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
    values ('50000000-0000-0000-0000-0000000af004', 'empresa', '40000000-0000-0000-0000-0000000af002',
            '22000000-0000-0000-0000-0000000af002', '21000000-0000-0000-0000-0000000af002',
            '2030-07-28', '2030-08-05', '10000000-0000-0000-0000-0000000af001', gen_random_uuid())$$,
  'dos contratos de la MISMA empresa pueden compartir una pieza doble (renovación)'
);

-- Dos mineras distintas en la pieza 969, fechas traslapadas: se rechaza.
select lives_ok(
  $$insert into public.reserva
      (id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
    values ('50000000-0000-0000-0000-0000000af005', 'empresa', '40000000-0000-0000-0000-0000000af003',
            '22000000-0000-0000-0000-0000000af003', '21000000-0000-0000-0000-0000000af001',
            '2030-07-25', '2030-07-31', '10000000-0000-0000-0000-0000000af001', gen_random_uuid())$$,
  'la primera minera toma una cama de la pieza 969'
);

select throws_ok(
  $$insert into public.reserva
      (id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, creado_por, uuid_idempotente)
    values ('50000000-0000-0000-0000-0000000af006', 'empresa', '40000000-0000-0000-0000-0000000af004',
            '22000000-0000-0000-0000-0000000af004', '21000000-0000-0000-0000-0000000af003',
            '2030-07-28', '2030-07-31', '10000000-0000-0000-0000-0000000af001', gen_random_uuid())$$,
  '23P01',
  null,
  'dos empresas DISTINTAS siguen sin poder compartir la misma pieza'
);

reset role;
select * from finish();
rollback;
