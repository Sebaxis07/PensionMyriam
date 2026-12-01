import { useQuery } from "@powersync/react";
import { useMemo } from "react";
import { useMargenAvanzado } from "../../features/costos/useMargenAvanzado";
import { QUERY_PIEZAS, parametrosQueryPiezas, type PiezaRow } from "../../lib/queries";
import { mesHoySantiago } from "../../lib/fechaNegocio";

export interface DiaSemanaInfo {
  fechaIso: string;
  nombreDia: string;
  numeroDia: number;
  esHoy: boolean;
}

export type EstadoCeldaRack = "disponible" | "empresa" | "turista" | "aseo" | "mantencion";

export interface CeldaRackSemanal {
  habitacionId: string;
  habitacionNumero: number;
  fechaIso: string;
  estado: EstadoCeldaRack;
  huesped?: string;
  tipoCliente?: string;
}

interface ConciliacionMesRow {
  id: string;
  fecha: string;
  tipo: string;
  cantidad_esperada: number;
  cantidad_servida: number;
  estado: string;
  justificacion_id: string | null;
}

export function useDashboardAdminMetricas() {
  // 1. Fuente única de verdad para ganancia, cobrado, gastado, proyección y tarifa mínima
  const { metricasCapaA, cargando, ...margenAvanzado } = useMargenAvanzado();

  // Compatibilidad: proyectamos los campos de margen desde margenAvanzado para que
  // ninguna tarjeta ni modal pueda mostrar cifras distintas para el mismo concepto.
  const metricasMargen = useMemo(
    () => ({
      ...metricasCapaA,
      ingresosDevengados: margenAvanzado.ingresosDevengadosTotal,
      costoRealALaFecha: margenAvanzado.costoRealTotal,
      margenRealMonto: margenAvanzado.margenRealMonto,
      margenRealPorcentaje: margenAvanzado.margenRealPct,
      estadoSemaforoReal: margenAvanzado.estadoSemaforoReal,
      margenRealDisponible:
        margenAvanzado.ingresosDevengadosTotal > 0 || margenAvanzado.costoRealTotal > 0,
      ingresosTotales: margenAvanzado.ingresosProyectadosMes,
      costosTotales: margenAvanzado.costoProyectadoMes,
      margenNetoMonto: margenAvanzado.margenProyectadoMonto,
      margenPorcentaje: margenAvanzado.margenProyectadoPct,
      estadoSemaforo: margenAvanzado.estadoSemaforoProyectado,
      costoDiarioTrabajador: margenAvanzado.costoDiarioPorPersona,
      tarifaMinimaSugerida: margenAvanzado.tarifaMinimaSugerida
    }),
    [metricasCapaA, margenAvanzado]
  );

  // 2. Habitaciones y ocupación actual
  const { data: piezas } = useQuery<PiezaRow>(QUERY_PIEZAS, parametrosQueryPiezas());

  // 3. Conciliación B2B del mes actual
  const { data: conciliacionesMes } = useQuery<ConciliacionMesRow>(
    `select cd.id, cd.fecha, cd.tipo, cd.cantidad_esperada, cd.cantidad_servida,
            cd.estado, jd.id as justificacion_id
     from conciliacion_diaria cd
     left join justificacion_descuadre jd on jd.conciliacion_diaria_id = cd.id
     where strftime('%Y-%m', cd.fecha) = ?
     order by cd.fecha desc`,
    [mesHoySantiago()]
  );

  // Métricas de conciliación
  const metricasConciliacion = useMemo(() => {
    const filas = conciliacionesMes ?? [];
    if (filas.length === 0) {
      return {
        tasaConciliacion: 100,
        totalRegistros: 0,
        conciliados: 0,
        pendientesJustificar: 0,
        racionesServidas: 0,
        racionesEsperadas: 0,
        diasConDescuadre: [] as string[],
        diasSinDiferencias: 0,
        totalDiasConciliados: 0
      };
    }

    let conciliadosCount = 0;
    let pendientesCount = 0;
    let racionesServidas = 0;
    let racionesEsperadas = 0;
    const diasConDescuadre: string[] = [];
    const diasUnicos = new Set<string>();

    filas.forEach((f) => {
      diasUnicos.add(f.fecha);
      racionesServidas += f.cantidad_servida;
      racionesEsperadas += f.cantidad_esperada;

      const estaConciliado =
        f.cantidad_esperada === f.cantidad_servida ||
        f.estado === "conciliado" ||
        f.estado === "con_diferencia_justificada" ||
        Boolean(f.justificacion_id);

      if (estaConciliado) {
        conciliadosCount++;
      } else {
        pendientesCount++;
        if (!diasConDescuadre.includes(f.fecha)) {
          diasConDescuadre.push(f.fecha);
        }
      }
    });

    const tasaConciliacion =
      filas.length > 0 ? Math.round((conciliadosCount / filas.length) * 100) : 100;
    const totalDiasConciliados = diasUnicos.size;
    const diasSinDiferencias = Math.max(0, totalDiasConciliados - diasConDescuadre.length);

    return {
      tasaConciliacion,
      totalRegistros: filas.length,
      conciliados: conciliadosCount,
      pendientesJustificar: pendientesCount,
      racionesServidas,
      racionesEsperadas,
      diasConDescuadre,
      diasSinDiferencias,
      totalDiasConciliados
    };
  }, [conciliacionesMes]);

  // Métricas de ocupación actual
  const metricasOcupacion = useMemo(() => {
    const totalHabitaciones = piezas?.length ?? 0;
    const ocupadas = piezas?.filter((p) => p.estado === "ocupada").length ?? 0;
    const disponibles = piezas?.filter((p) => p.estado === "disponible").length ?? 0;
    const enMantencion = piezas?.filter((p) => p.estado === "mantencion").length ?? 0;
    const ocupadasEmpresa =
      piezas?.filter((p) => p.estado === "ocupada" && p.reserva_tipo === "empresa").length ?? 0;
    const ocupadasTurista =
      piezas?.filter((p) => p.estado === "ocupada" && p.reserva_tipo !== "empresa").length ?? 0;
    const porcentajeOcupacion =
      totalHabitaciones > 0 ? Math.round((ocupadas / totalHabitaciones) * 100) : 0;

    return {
      totalHabitaciones,
      ocupadas,
      disponibles,
      enMantencion,
      ocupadasEmpresa,
      ocupadasTurista,
      porcentajeOcupacion
    };
  }, [piezas]);

  return {
    margenAvanzado,
    metricasMargen,
    metricasConciliacion,
    metricasOcupacion,
    cargando,
    piezas: piezas ?? []
  };
}
