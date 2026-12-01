-- =====================================================================
-- P-19 (cierre de entrega). Consultas de los indicadores.
--
-- Para qué: la auditoría del 30 de noviembre encontró que varios KPI se
-- pueden calcular con los datos que el sistema ya guarda, pero que
-- nadie había escrito la consulta, así que en la práctica no se medían
-- (Anexo C de HALLAZGOS.txt). Este archivo deja cada cálculo escrito,
-- con su fuente, para que medir sea correr una consulta y no rehacer el
-- razonamiento.
--
-- Cómo correrlas, con el stack levantado:
--   docker exec -i -e PGPASSWORD=<clave> pension-myriam-postgres-1 \
--     psql -U postgres -d postgres -f /dev/stdin < db/kpi/consultas.sql
--
-- ADVERTENCIA sobre los datos de demostración: KPI-07 mide el retraso
-- entre el momento en que se tocó el botón en el celular y el momento en
-- que el servidor recibió la fila. Las filas sembradas por los guiones
-- de demostración tienen fechas hacia atrás, de hasta un mes, así que el
-- resultado sobre ellas no significa nada. Ese indicador solo se lee
-- sobre datos registrados de verdad.
--
-- Todo corte de día usa America/Santiago, nunca la zona del servidor.
-- =====================================================================

\echo '== KPI-01: conciliación automática de consumos B2B =='
-- Definición del informe: porcentaje de días de consumo que se cierran
-- sin corrección manual del registro. Una justificación tipificada NO
-- cuenta como corrección, porque la empresa paga igual por el contrato
-- completo. Lo que sí cuenta como corrección es una fila de `consumo`
-- que corrige a otra (consumo_corregido_id).
-- Fuente: conciliacion_diaria y el libro de consumos.
select
  count(*) filter (where estado in ('conciliado', 'con_diferencia_justificada')) as cerrados,
  count(*) as total_registros,
  round(
    100.0 * count(*) filter (where estado in ('conciliado', 'con_diferencia_justificada'))
    / nullif(count(*), 0), 1
  ) as pct_cerrados,
  count(*) filter (where estado = 'pendiente') as pendientes_de_justificar
from public.conciliacion_diaria;

\echo '== KPI-01 (detalle): correcciones del libro de consumos =='
select
  count(*) filter (where consumo_corregido_id is not null) as correcciones,
  count(*) as filas_totales,
  round(100.0 * count(*) filter (where consumo_corregido_id is not null) / nullif(count(*), 0), 2) as pct_corregido
from public.consumo;

\echo '== KPI-04: adopción efectiva, por día y por usuaria =='
-- Definición del informe: qué tanto se usa de verdad el sistema. Se
-- deriva de quién registró cada ración y en qué día local. Las filas de
-- cama_noche las genera pg_cron sin responsable humano
-- (registrado_por nulo), así que se excluyen: no son adopción.
-- Nota: falta acordar con el equipo qué umbral cuenta como "día
-- adoptado". La consulta entrega el dato crudo, no el veredicto.
select
  app.fecha_santiago(c.fecha_hora) as dia,
  u.nombre as registro,
  count(*) as raciones_registradas
from public.consumo c
join public.usuario u on u.id = c.registrado_por
where c.registrado_por is not null
  and app.fecha_santiago(c.fecha_hora) >= (now() at time zone 'America/Santiago')::date - 30
group by 1, 2
order by 1 desc, 3 desc;

\echo '== KPI-06: oportunidad de la proyección de margen =='
-- Definición del informe: que la Administradora pueda ver el margen del
-- mes en curso sin esperar al cierre. El dato existe si hay compras
-- cargadas en el mes y contratos vigentes con tarifa: esas son las dos
-- mitades del cálculo.
select
  (select count(*) from public.compra_insumo
    where fecha >= date_trunc('month', (now() at time zone 'America/Santiago')::date)) as compras_del_mes,
  (select count(*) from public.contrato_empresa
    where vigencia_desde <= (now() at time zone 'America/Santiago')::date
      and (vigencia_hasta is null or vigencia_hasta >= (now() at time zone 'America/Santiago')::date)) as contratos_vigentes,
  (select count(*) from public.insumo where costo_promedio > 0) as insumos_con_costo,
  (select max(fecha) from public.compra_insumo) as ultima_compra_registrada;

\echo '== KPI-07: oportunidad de la sincronización =='
-- Definición del informe: porcentaje de operaciones que llegan al
-- servidor dentro de los 5 minutos siguientes a recuperar conexión.
--
-- De dónde sale: en `consumo`, `fecha_hora` la pone el celular en el
-- momento del toque y `created_at` la pone el servidor al recibir la
-- fila (el insert del cliente no manda created_at, ver
-- app/src/features/consumo/registrarConsumo.ts). La diferencia entre
-- las dos ES la latencia de sincronización.
--
-- LÍMITE IMPORTANTE, verificado en P-19: esa pareja de marcas solo
-- existe en `consumo`. `aseo`, `checkin` y `checkout` guardan solo
-- fecha_hora, y `reserva` y `movimiento_stock` solo created_at, que
-- además la escribe el propio cliente. Para esas tablas el KPI-07 NO se
-- puede calcular hoy, y no hay que prometerlo.
select
  count(*) as operaciones,
  count(*) filter (where created_at - fecha_hora <= interval '5 minutes') as dentro_de_5_min,
  round(
    100.0 * count(*) filter (where created_at - fecha_hora <= interval '5 minutes')
    / nullif(count(*), 0), 1
  ) as pct_en_5_min,
  count(*) filter (where created_at - fecha_hora > interval '30 minutes') as incidentes_sla_02,
  max(created_at - fecha_hora) as peor_retraso
from public.consumo
where registrado_por is not null;

\echo '== KPI-08 (parte medible): nóminas con datos personales vencidos =='
-- Definición del informe: cuántas nóminas conservan nombre o RUT
-- pasados 7 días del cierre de facturación de su contrato. La meta es
-- cero. La otra mitad del KPI-08 (controles verificados sobre controles
-- definidos) es una lista manual, no una consulta.
select
  count(*) as trabajadores_con_datos_vencidos
from public.trabajador t
join public.cierre_facturacion cf on cf.contrato_empresa_id = t.contrato_empresa_id
where cf.cerrado_en < now() - interval '7 days'
  and (t.nombre is not null or t.rut is not null);

\echo '== SLA-02: operaciones retenidas más de 30 minutos =='
-- Mismo origen que KPI-07, con el umbral del incidente.
select
  app.fecha_santiago(fecha_hora) as dia,
  count(*) filter (where created_at - fecha_hora > interval '30 minutes') as retenidas_mas_de_30_min,
  count(*) as operaciones_del_dia
from public.consumo
where registrado_por is not null
group by 1
having count(*) filter (where created_at - fecha_hora > interval '30 minutes') > 0
order by 1 desc;

\echo '== SLA-03: cobertura de respaldos diarios =='
-- Un día cuenta como cubierto solo si hubo una corrida con resultado ok
-- Y verificada (el archivo se pudo leer de vuelta). Ver la migración
-- 0036 y el servicio `respaldo` de infra/docker-compose.yml.
select
  count(distinct fecha) filter (where resultado = 'ok' and verificado) as dias_cubiertos,
  (current_date - min(fecha) + 1) as dias_transcurridos,
  round(
    100.0 * count(distinct fecha) filter (where resultado = 'ok' and verificado)
    / nullif(current_date - min(fecha) + 1, 0), 1
  ) as pct_cobertura,
  count(*) filter (where resultado = 'fallido') as corridas_fallidas,
  count(*) filter (where resultado = 'ok' and not cifrado) as corridas_sin_cifrar,
  count(*) filter (where copia_externa) as corridas_copiadas_fuera_del_equipo,
  max(terminado_en) as ultimo_respaldo
from public.respaldo_ejecucion;

\echo '== SLA-01: disponibilidad mensual =='
-- No se puede calcular desde la base: la disponibilidad se mide desde
-- afuera, consultando el servicio. Lo mide
-- instalacion/scripts/verificar-disponibilidad.sh, que escribe en
-- instalacion/logs/disponibilidad.csv. La consulta de ese archivo está
-- en el mismo guion, con la opción --resumen.
select 'SLA-01 se mide fuera de la base: ver instalacion/scripts/verificar-disponibilidad.sh' as nota;
