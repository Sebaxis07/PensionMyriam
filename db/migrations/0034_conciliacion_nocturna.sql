-- =====================================================================
-- Migración 0034 — P-07 (cierre de entrega). Conciliación diaria
-- automática.
--
-- Por qué existe: el informe describe la conciliación como un proceso
-- nocturno de pg_cron ("una función automatizada ejecuta la conciliación
-- diaria"), pero en la base solo había dos tareas programadas,
-- generar_cama_noche y purgar_datos_personales_facturados. La
-- conciliación dependía de que la Administradora abriera la pantalla con
-- señal, y en el entorno de demostración se habían acumulado 80 días en
-- estado "pendiente" sin que nadie lo notara. Es la contradicción C-01 y
-- el hallazgo I-01 de la auditoría del 30 de noviembre.
--
-- Qué hace: recorre los contratos vigentes del día anterior y llama a
-- public.recalcular_conciliacion, que ya existe desde la migración 0009
-- y ya es idempotente y reprocesable. No se duplica lógica de negocio.
--
-- Por qué el día ANTERIOR y no el de hoy: un día solo se puede conciliar
-- cuando ya terminó. El corte se calcula en America/Santiago, nunca en
-- la zona del servidor (NYC3, UTC).
--
-- Idempotente: puede ejecutarse dos veces seguidas sin errores.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1) Conciliación de un día completo, para todos los contratos vigentes
-- ---------------------------------------------------------------------
create or replace function public.conciliar_dia(
  p_fecha date default ((now() at time zone 'America/Santiago')::date - 1)
) returns integer
language plpgsql
security definer
set search_path = public, app
as $$
declare
  v_contrato uuid;
  v_procesados int := 0;
begin
  for v_contrato in
    select id
      from public.contrato_empresa
     where vigencia_desde <= p_fecha
       and (vigencia_hasta is null or vigencia_hasta >= p_fecha)
     order by id
  loop
    -- Un contrato que falle no debe dejar sin conciliar a los demás.
    -- El error se registra en el log de Postgres y la tarea sigue: la
    -- función es reprocesable, así que el día se puede recalcular.
    begin
      perform public.recalcular_conciliacion(v_contrato, p_fecha);
      v_procesados := v_procesados + 1;
    exception when others then
      raise warning 'conciliar_dia: el contrato % no se pudo conciliar para %: %',
        v_contrato, p_fecha, sqlerrm;
    end;
  end loop;

  return v_procesados;
end;
$$;

comment on function public.conciliar_dia(date) is
  'P-07: concilia todos los contratos vigentes de una fecha. Sin argumento toma el día anterior en America/Santiago. Reprocesable: volver a llamarla para la misma fecha recalcula sin duplicar.';

-- La ejecuta pg_cron, que corre como el dueño de la base. Se concede
-- también a `authenticated` para poder reprocesar un día atrasado desde
-- la aplicación, igual que ya se hace con generar_cama_noche.
grant execute on function public.conciliar_dia(date) to authenticated;

-- ---------------------------------------------------------------------
-- 2) Tarea nocturna
--
-- Horario: 04:30 UTC. Se eligió después de las dos tareas que ya
-- existían, para no pisarlas:
--   03:00 UTC  purgar_datos_personales_facturados
--   04:00 UTC  generar_cama_noche
-- generar_cama_noche crea las filas de cama noche del día que empieza,
-- así que conciliar media hora después deja el día anterior ya cerrado
-- y completo.
--
-- Igual que en 0009, la hora UTC es una aproximación a la madrugada de
-- Santiago (pg_cron no acepta zonas horarias con nombre y Chile cambia
-- de UTC-3 a UTC-4). No es crítico: la función es idempotente, así que
-- correr antes o después, o volver a correr un día que el servidor se
-- perdió, no duplica nada.
--
-- cron.schedule con un nombre ya usado reemplaza la tarea existente, así
-- que repetir la migración no crea una segunda copia.
-- ---------------------------------------------------------------------
select cron.schedule(
  'conciliar_dia_anterior_nocturno',
  '30 4 * * *',
  $$select public.conciliar_dia()$$
);

commit;
