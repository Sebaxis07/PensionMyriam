import { useMemo } from "react";
import { useQuery } from "@powersync/react";
import { obtenerRangoMesActual } from "./periodoMargen";
import { useConfigPension } from "../perfil/useConfigPension";
import { useInterruptoresCostos, useUmbralesCostos } from "./useUmbralesCostos";
import { useInsumos } from "./useInsumos";
import {
  useMenuDiaRango,
  usePlatos,
  useRecetaItems,
  useRecetasVersiones
} from "./usePlatosYRecetas";
import { useMargenProyectado } from "./useMargenProyectado";
import type { MetricasMargen } from "./types";
import { fechaSantiago, sumarDiasYMD } from "../../lib/fechaNegocio";
import type { TipoComida } from "./recetas";
import {
  ConsumoContratoDiaTipo,
  ContratoEconomico,
  ResultadoMargenAvanzado,
  VentaParticularDiaTipo,
  calcularMargenAvanzado
} from "./margenContratos";

export interface ResultadoMargenAvanzadoHook extends ResultadoMargenAvanzado {
  /** Métricas auxiliares Capa A reutilizadas sin duplicar queries. */
  metricasCapaA: MetricasMargen;
  /** true mientras las consultas principales aún no devuelven su primera respuesta. */
  cargando: boolean;
}

/**
 * Fase 4 (v2) — Hook de márgenes avanzados (jerarquía por ración,
 * insignia de confiabilidad, indirectos y margen por contrato B2B).
 *
 * Solo debe montarse en pantallas de la Administradora: depende de
 * `contrato_empresa.tarifa_convenida`, `insumo`, `compra_insumo`,
 * `receta_version`, `receta_item` y `config_costos`, que nunca se
 * replican al celular de la Encargada.
 */
export function useMargenAvanzado(): ResultadoMargenAvanzadoHook {
  const rango = useMemo(() => obtenerRangoMesActual(), []);
  const hace8Dias = useMemo(() => sumarDiasYMD(rango.hoyEnMes, -8), [rango.hoyEnMes]);

  const { config } = useConfigPension();
  const { umbrales } = useUmbralesCostos();
  const { interruptores } = useInterruptoresCostos();
  const metricasBase = useMargenProyectado();

  const insumos = useInsumos();
  const platos = usePlatos();
  const versiones = useRecetasVersiones();
  const items = useRecetaItems();
  const menus = useMenuDiaRango(rango.primerDia, rango.hoyEnMes);

  // 1. Contratos vigentes con servicios incluidos
  const { data: contratos, isLoading: cargandoContratos } = useQuery<ContratoEconomico>(
    `select ce.id, e.razon_social, ce.headcount, ce.tarifa_convenida,
            ce.vigencia_desde, ce.vigencia_hasta,
            ce.incluye_desayuno, ce.incluye_almuerzo, ce.incluye_cena
       from contrato_empresa ce
       join empresa e on e.id = ce.empresa_id
      where ce.vigencia_desde <= ?
        and (ce.vigencia_hasta is null or ce.vigencia_hasta >= ?)
      order by e.razon_social asc`,
    [rango.ultimoDia, rango.primerDia]
  );

  // 2. Consumos del mes agrupados en SQLite por (hora_utc, tipo_consumo, contrato_empresa_id)
  //    Usa `c.id not in (...)` en O(N) (<5ms) para no bloquear SQLite WASM.
  const { data: consumosRaw, isLoading: cargandoConsumos } = useQuery<{
    hora_utc: string;
    tipo_consumo: string;
    contrato_empresa_id: string;
    raciones: number;
  }>(
    `select substr(replace(c.fecha_hora, 'T', ' '), 1, 13) as hora_utc,
            c.tipo_consumo,
            t.contrato_empresa_id,
            count(*) as raciones
       from consumo c
       join trabajador t on t.id = c.trabajador_id
      where c.tipo_consumo in ('desayuno', 'almuerzo', 'cena', 'colacion')
        and substr(replace(c.fecha_hora, 'T', ' '), 1, 10) >= ?
        and c.id not in (
          select consumo_corregido_id
            from consumo
           where consumo_corregido_id is not null
        )
      group by substr(replace(c.fecha_hora, 'T', ' '), 1, 13), c.tipo_consumo, t.contrato_empresa_id`,
    [sumarDiasYMD(rango.primerDia, -1)]
  );

  const consumosPorContrato: ConsumoContratoDiaTipo[] = useMemo(() => {
    const mapa = new Map<string, ConsumoContratoDiaTipo>();
    for (const r of consumosRaw ?? []) {
      const iso = `${r.hora_utc.replace(" ", "T")}:00:00.000Z`;
      let fechaLocal: string;
      try {
        fechaLocal = fechaSantiago(iso);
      } catch {
        fechaLocal = r.hora_utc.slice(0, 10);
      }
      if (fechaLocal < rango.primerDia || fechaLocal > rango.hoyEnMes) continue;
      const tipo = r.tipo_consumo as TipoComida;
      const clave = `${fechaLocal}|${tipo}|${r.contrato_empresa_id}`;
      const actual = mapa.get(clave);
      if (actual) {
        actual.raciones += Number(r.raciones || 0);
      } else {
        mapa.set(clave, {
          fecha: fechaLocal,
          tipo_comida: tipo,
          contrato_empresa_id: r.contrato_empresa_id,
          raciones: Number(r.raciones || 0)
        });
      }
    }
    return Array.from(mapa.values());
  }, [consumosRaw, rango.primerDia, rango.hoyEnMes]);

  // 2b. Ventas particulares / al paso del mes agrupadas por (hora_utc, tipo_comida)
  const { data: ventasParticularesRaw } = useQuery<{
    hora_utc: string;
    tipo_comida: string;
    raciones: number;
    monto_total: number;
  }>(
    `select substr(replace(vp.fecha_hora, 'T', ' '), 1, 13) as hora_utc,
            vp.tipo_comida,
            coalesce(sum(vp.cantidad), 0) as raciones,
            coalesce(sum(vp.cantidad * vp.monto_unitario), 0) as monto_total
       from venta_particular vp
      where vp.venta_corregida_id is null
        and substr(replace(vp.fecha_hora, 'T', ' '), 1, 10) >= ?
        and vp.id not in (
          select venta_corregida_id
            from venta_particular
           where venta_corregida_id is not null
        )
      group by substr(replace(vp.fecha_hora, 'T', ' '), 1, 13), vp.tipo_comida`,
    [sumarDiasYMD(rango.primerDia, -1)]
  );

  const ventasParticulares: VentaParticularDiaTipo[] = useMemo(() => {
    const mapa = new Map<string, VentaParticularDiaTipo>();
    for (const r of ventasParticularesRaw ?? []) {
      const iso = `${r.hora_utc.replace(" ", "T")}:00:00.000Z`;
      let fechaLocal: string;
      try {
        fechaLocal = fechaSantiago(iso);
      } catch {
        fechaLocal = r.hora_utc.slice(0, 10);
      }
      if (fechaLocal < rango.primerDia || fechaLocal > rango.hoyEnMes) continue;
      const tipo = r.tipo_comida as TipoComida;
      const clave = `${fechaLocal}|${tipo}`;
      const actual = mapa.get(clave);
      if (actual) {
        actual.raciones += Number(r.raciones || 0);
        actual.monto_total += Number(r.monto_total || 0);
      } else {
        mapa.set(clave, {
          fecha: fechaLocal,
          tipo_comida: tipo,
          raciones: Number(r.raciones || 0),
          monto_total: Number(r.monto_total || 0)
        });
      }
    }
    return Array.from(mapa.values());
  }, [ventasParticularesRaw, rango.primerDia, rango.hoyEnMes]);

  // 3. Costos indirectos del mes (gas_combustible, aseo, otro)
  const { data: indirectosRow } = useQuery<{ monto: number }>(
    `select coalesce(sum(monto_total), 0) as monto
       from compra_insumo
      where categoria in ('gas_combustible', 'aseo', 'otro')
        and fecha >= ? and fecha <= ?`,
    [rango.primerDia, rango.ultimoDia]
  );

  // 4. Noches de turista del mes y hasta hoy
  const { data: turistasRow } = useQuery<{ noches_mes: number; noches_hasta_hoy: number }>(
    `select coalesce(sum(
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
    [
      rango.ultimoDia,
      rango.primerDia,
      rango.hoyEnMes,
      rango.hoyEnMes,
      rango.primerDia,
      rango.ultimoDia,
      rango.primerDia
    ]
  );

  // 5. ¿Hubo conteo físico en los últimos 8 días y qué % del gasto de alimentos cubre?
  //    Consulta liviana en una sola pasada (evita la cascada de queries de useCostoRealMedido).
  const { data: conteoResumenRow } = useQuery<{
    conteos_recientes: number;
    monto_alimentos_mes: number;
    monto_alimentos_contados: number;
  }>(
    `select
        (select count(*) from movimiento_stock where tipo = 'conteo' and fecha >= ?) as conteos_recientes,
        coalesce((select sum(monto_total) from compra_insumo
                   where categoria in ('carnes', 'verduras', 'abarrotes')
                     and fecha >= ? and fecha <= ?), 0) as monto_alimentos_mes,
        coalesce((select sum(ci.monto_total) from compra_insumo ci
                   where ci.categoria in ('carnes', 'verduras', 'abarrotes')
                     and ci.fecha >= ? and ci.fecha <= ?
                     and ci.insumo_id in (select insumo_id from conteo_insumo_config where activo = 1)), 0) as monto_alimentos_contados`,
    [hace8Dias, rango.primerDia, rango.ultimoDia, rango.primerDia, rango.ultimoDia]
  );

  const coberturaGastoConteoPct = useMemo(() => {
    const total = Number(conteoResumenRow?.[0]?.monto_alimentos_mes || 0);
    const contados = Number(conteoResumenRow?.[0]?.monto_alimentos_contados || 0);
    return total > 0 ? Math.round((contados / total) * 100) : 0;
  }, [conteoResumenRow]);

  const resultado = useMemo(
    () =>
      calcularMargenAvanzado({
        rango,
        contratos: contratos ?? [],
        nochesTuristasMes: Number(turistasRow?.[0]?.noches_mes || 0),
        nochesTuristasHastaHoy: Number(turistasRow?.[0]?.noches_hasta_hoy || 0),
        tarifaBaseNoche: config.tarifaBaseNoche,
        consumosPorContrato,
        ventasParticulares,
        costoPorRacionCapaA: metricasBase.costoPorRacion,
        costosIndirectosMes: Number(indirectosRow?.[0]?.monto || 0),
        recetasHabilitado: interruptores.recetasHabilitado,
        menus,
        platos,
        versiones,
        items,
        insumos,
        hayConteoReciente8Dias: Number(conteoResumenRow?.[0]?.conteos_recientes || 0) > 0,
        coberturaGastoConteoPct,
        umbrales
      }),
    [
      rango,
      contratos,
      turistasRow,
      config.tarifaBaseNoche,
      consumosPorContrato,
      ventasParticulares,
      metricasBase.costoPorRacion,
      indirectosRow,
      interruptores.recetasHabilitado,
      menus,
      platos,
      versiones,
      items,
      insumos,
      conteoResumenRow,
      coberturaGastoConteoPct,
      umbrales
    ]
  );

  return {
    ...resultado,
    metricasCapaA: metricasBase,
    cargando: cargandoContratos || cargandoConsumos
  };
}
