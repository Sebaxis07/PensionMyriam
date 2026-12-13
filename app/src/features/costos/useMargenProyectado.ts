import { useMemo } from "react";
import { useQuery } from "@powersync/react";
import { MetricasMargen } from "./types";
import { calcularMetricasMargen } from "./calcularMargen";
import { obtenerRangoMesActual } from "./periodoMargen";
import { TIPOS_CONSUMO } from "../consumo/registrarConsumo";
import { useConfigPension } from "../perfil/useConfigPension";
import { useUmbralesCostos } from "./useUmbralesCostos";
import {
  inicioDiaSantiagoUTC,
  finDiaSantiagoUTC,
  sqlFechaHoraNormalizada
} from "../../lib/fechaNegocio";

/**
 * Tipos de consumo que son una RACIÓN de comida. `cama_noche` queda
 * fuera: no sale de la despensa y la genera pg_cron, no un clic. Se
 * deriva de TIPOS_CONSUMO para que agregar un tipo nuevo al ledger no
 * deje este cálculo desactualizado en silencio.
 */
const TIPOS_RACION = TIPOS_CONSUMO.filter((t) => t !== "cama_noche");
const LISTA_SQL_TIPOS_RACION = TIPOS_RACION.map((t) => `'${t}'`).join(", ");

export function useMargenProyectado(): MetricasMargen {
  const { primerDia, ultimoDia, hoyEnMes, totalDiasMes, diasTranscurridos } = useMemo(
    () => obtenerRangoMesActual(),
    []
  );

  // HU-39: la tarifa del turista se lee de la configuración del negocio,
  // que la Administradora edita en Ajustes y PowerSync replica a los dos
  // celulares. Antes estaba como literal 15000 acá, así que cambiarla en
  // Ajustes no movía el margen.
  const { config } = useConfigPension();
  const tarifaBaseNoche = config.tarifaBaseNoche;
  const { umbrales } = useUmbralesCostos();

  // 1. Contratos vigentes para calcular ingresos pactados
  const { data: contratos } = useQuery<{
    id: string;
    empresa_id: string;
    razon_social: string;
    headcount: number;
    tarifa_convenida: number;
    vigencia_desde: string;
    vigencia_hasta: string | null;
  }>(
    `select ce.id, ce.empresa_id, e.razon_social, ce.headcount, ce.tarifa_convenida,
            ce.vigencia_desde, ce.vigencia_hasta
     from contrato_empresa ce
     join empresa e on e.id = ce.empresa_id
     where ce.vigencia_desde <= ?
       and (ce.vigencia_hasta is null or ce.vigencia_hasta >= ?)`,
    [ultimoDia, primerDia]
  );

  // 2. Noches de turista del mes y, aparte, las ya devengadas hasta hoy.
  //
  //    LIMITACIÓN CONOCIDA (heredada): el filtro `fecha_fin >= ?` deja
  //    fuera una reserva de turista sin fecha de salida (fecha_fin null),
  //    porque en SQL `null >= '2026-11-01'` no es verdadero. Hoy el alta
  //    de turista siempre pide salida, así que no afecta; queda anotado
  //    para no "arreglarlo" sin revisar antes cuánto mueve los ingresos.
  const { data: reservasTuristas } = useQuery<{
    count: number;
    noches_mes: number;
    noches_hasta_hoy: number;
  }>(
    `select count(*) as count,
            coalesce(sum(
              case
                when fecha_inicio is not null and fecha_fin is not null
                then max(1, (julianday(min(fecha_fin, ?)) - julianday(max(fecha_inicio, ?))))
                else 1
              end
            ), 0) as noches_mes,
            coalesce(sum(
              case
                when fecha_inicio > ? then 0
                when fecha_inicio is not null and fecha_fin is not null
                then max(1, (julianday(min(fecha_fin, ?)) - julianday(max(fecha_inicio, ?))))
                else 1
              end
            ), 0) as noches_hasta_hoy
     from reserva
     where tipo_cliente = 'turista'
       and estado <> 'cancelada'
       and fecha_inicio <= ?
       and fecha_fin >= ?`,
    [ultimoDia, primerDia, hoyEnMes, hoyEnMes, primerDia, ultimoDia, primerDia]
  );

  // 3. Compras de insumos del mes. `monto_con_rendimiento` y
  //    `raciones_compradas` son la base del costo por ración (Capa A):
  //    solo entran las compras donde la Administradora declaró cuántas
  //    raciones rinde la mercadería (HU-23).
  const { data: comprasMes } = useQuery<{
    total_monto: number;
    total_compras: number;
    monto_alimentos: number;
    monto_operacion: number;
    monto_con_rendimiento: number;
    raciones_compradas: number;
  }>(
    `select coalesce(sum(monto_total), 0) as total_monto,
            count(*) as total_compras,
            coalesce(sum(case when categoria in ('carnes', 'verduras', 'abarrotes') then monto_total else 0 end), 0) as monto_alimentos,
            coalesce(sum(case when categoria in ('gas_combustible', 'aseo', 'otro') then monto_total else 0 end), 0) as monto_operacion,
            coalesce(sum(case when rendimiento_estimado > 0 then monto_total else 0 end), 0) as monto_con_rendimiento,
            coalesce(sum(case when rendimiento_estimado > 0 then rendimiento_estimado else 0 end), 0) as raciones_compradas
     from compra_insumo
     where fecha >= ? and fecha <= ?`,
    [primerDia, ultimoDia]
  );

  // 4. Lo SERVIDO según el libro de consumos: la pieza que antes se
  //    consultaba y no se usaba. Cada ración que marca la Encargada
  //    ahora descuenta stock estimado y valoriza el costo real.
  //
  //    `consumo_corregido_id is null` es la convención del resto de la
  //    app para "fila vigente": excluye la fila de corrección y deja la
  //    original, así que una corrección no cambia el total de raciones
  //    servidas (sigue siendo una).
  const { data: consumosMes } = useQuery<{ raciones: number; camas_noche: number }>(
    `select coalesce(sum(case when tipo_consumo in (${LISTA_SQL_TIPOS_RACION}) then 1 else 0 end), 0) as raciones,
            coalesce(sum(case when tipo_consumo = 'cama_noche' then 1 else 0 end), 0) as camas_noche
     from consumo
     where ${sqlFechaHoraNormalizada("fecha_hora")} >= ${sqlFechaHoraNormalizada("?")}
       and ${sqlFechaHoraNormalizada("fecha_hora")} < ${sqlFechaHoraNormalizada("?")}
       and consumo_corregido_id is null`,
    [inicioDiaSantiagoUTC(primerDia).toISOString(), finDiaSantiagoUTC(ultimoDia).toISOString()]
  );

  // 4b. Ventas particulares / al paso del mes (raciones e ingresos)
  const { data: ventasParticularesMes } = useQuery<{ raciones: number; monto_total: number }>(
    `select coalesce(sum(cantidad), 0) as raciones,
            coalesce(sum(cantidad * monto_unitario), 0) as monto_total
       from venta_particular
      where venta_corregida_id is null
        and ${sqlFechaHoraNormalizada("fecha_hora")} >= ${sqlFechaHoraNormalizada("?")}
        and ${sqlFechaHoraNormalizada("fecha_hora")} < ${sqlFechaHoraNormalizada("?")}
        and id not in (
          select venta_corregida_id
            from venta_particular
           where venta_corregida_id is not null
        )`,
    [inicioDiaSantiagoUTC(primerDia).toISOString(), finDiaSantiagoUTC(ultimoDia).toISOString()]
  );

  // Toda la aritmética vive en `calcularMargen.ts` (función pura y
  // probada contra cálculo manual). Acá solo se le entregan los números
  // que vinieron de la réplica local.
  return useMemo(
    () =>
      calcularMetricasMargen({
        rango: { primerDia, ultimoDia, hoyEnMes, totalDiasMes, diasTranscurridos },
        contratos: contratos ?? [],
        nochesTuristasMes: Number(reservasTuristas?.[0]?.noches_mes || 0),
        nochesTuristasHastaHoy: Number(reservasTuristas?.[0]?.noches_hasta_hoy || 0),
        tarifaBaseNoche,
        compras: {
          totalMonto: Number(comprasMes?.[0]?.total_monto || 0),
          totalCompras: Number(comprasMes?.[0]?.total_compras || 0),
          montoConRendimiento: Number(comprasMes?.[0]?.monto_con_rendimiento || 0),
          racionesCompradas: Number(comprasMes?.[0]?.raciones_compradas || 0)
        },
        consumos: {
          raciones: Number(consumosMes?.[0]?.raciones || 0),
          camasNoche: Number(consumosMes?.[0]?.camas_noche || 0)
        },
        ventasParticulares: {
          raciones: Number(ventasParticularesMes?.[0]?.raciones || 0),
          montoTotal: Number(ventasParticularesMes?.[0]?.monto_total || 0)
        },
        umbrales
      }),
    [
      contratos,
      reservasTuristas,
      comprasMes,
      consumosMes,
      ventasParticularesMes,
      tarifaBaseNoche,
      umbrales,
      primerDia,
      ultimoDia,
      hoyEnMes,
      totalDiasMes,
      diasTranscurridos
    ]
  );
}
