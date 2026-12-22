import { useQuery } from "@powersync/react";
import { useMemo } from "react";
import {
  fechaHoySantiago,
  sumarDiasYMD,
  inicioDiaSantiagoUTC,
  finDiaSantiagoUTC,
  sqlFechaHoraNormalizada
} from "../../lib/fechaNegocio";
import {
  serviciosIncluidosComoLista,
  etiquetaCondicionTributaria,
  type CondicionTributariaContrato
} from "../reservaEmpresa/estimacionContrato";

export interface DiaPendienteConciliacion {
  fecha: string;
  tiposPendientes: string[];
}

export interface JustificacionAuditoriaRow {
  fecha: string;
  tipo: string;
  diferencia: number;
  /** Diferencia con signo (servido - esperado): negativo = de menos, positivo = de más. */
  diferenciaConSigno?: number;
  cantidadEsperada?: number;
  cantidadServida?: number;
  motivo: string;
  supervisor_nombre: string;
}

export interface ColacionExtraResumen {
  nombre: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface ResumenTrabajadorConsumo {
  trabajadorId: string;
  nombre: string;
  camaNoche: number;
  desayuno: number;
  almuerzo: number;
  cena: number;
  colaciones: number;
}

export interface EstadoCierreMensual {
  estaCerrable: boolean;
  /** Unión de días sin calcular y días con diferencia sin justificar (compatibilidad). */
  diasPendientes: DiaPendienteConciliacion[];
  /** Días dentro de vigencia sin filas calculadas aún en `conciliacion_diaria`. */
  diasSinCalcular?: DiaPendienteConciliacion[];
  /** Días ya calculados que presentan diferencia entre servido y esperado sin justificar. */
  diasPorExplicar?: DiaPendienteConciliacion[];
  totalDiasContrato: number;
  diasConciliados: number;
  headcountContratado: number;
  tarifaPactadaDiaria: number;
  totalContratoCompleto: number;
  /** Lista para mostrar, ej. ["Alojamiento", "Desayuno", "Almuerzo"] — ver estimacionContrato.ts. */
  serviciosIncluidos: string[];
  /** Condición tributaria del contrato ('neto' | 'con_iva' | null). */
  condicionTributaria: CondicionTributariaContrato;
  /** Etiqueta legible, nunca infiere: "Condición tributaria no especificada" si es null. */
  condicionTributariaEtiqueta: string;
  totalColacionesExtras: number;
  granTotal: number;
  /** Subtotal neto afecto a IVA (o base imponible). */
  subtotalNeto: number;
  /** Monto del IVA (19%). */
  montoIva: number;
  /** Total a facturar con IVA incluido. */
  totalFinalConIva: number;
  colacionesDetalle: ColacionExtraResumen[];
  trabajadoresDetalle: ResumenTrabajadorConsumo[];
  justificacionesMes: JustificacionAuditoriaRow[];
  isLoading: boolean;
}

export function useCierreMensual(
  contratoEmpresaId: string,
  anio: number,
  mes: number // 1-12
): EstadoCierreMensual {
  const mesPadded = String(mes).padStart(2, "0");
  const primerDiaMes = `${anio}-${mesPadded}-01`;
  const ultimoDiaNum = new Date(anio, mes, 0).getDate();
  const ultimoDiaMes = `${anio}-${mesPadded}-${String(ultimoDiaNum).padStart(2, "0")}`;

  // 1. Datos del contrato
  const { data: contratoData, isLoading: loadingContrato } = useQuery<{
    id: string;
    empresa_id: string;
    vigencia_desde: string;
    vigencia_hasta: string | null;
    headcount: number;
    tarifa_convenida: number;
    incluye_desayuno: number | null;
    incluye_almuerzo: number | null;
    incluye_cena: number | null;
    condicion_tributaria: CondicionTributariaContrato;
  }>(
    `select id, empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida,
            incluye_desayuno, incluye_almuerzo, incluye_cena, condicion_tributaria
       from contrato_empresa where id = ?`,
    [contratoEmpresaId]
  );
  const contrato = contratoData?.[0];

  // 2. Conciliaciones del mes
  const { data: conciliaciones, isLoading: loadingConciliaciones } = useQuery<{
    id: string;
    fecha: string;
    tipo: string;
    headcount_esperado: number;
    cantidad_esperada: number;
    cantidad_servida: number;
    estado: string;
  }>(
    `select id, fecha, tipo, headcount_esperado, cantidad_esperada, cantidad_servida, estado
     from conciliacion_diaria
     where contrato_empresa_id = ?
       and fecha >= ? and fecha <= ?
     order by fecha, tipo`,
    [contratoEmpresaId, primerDiaMes, ultimoDiaMes]
  );

  // 3. Justificaciones del mes
  const { data: justificaciones, isLoading: loadingJustificaciones } = useQuery<{
    fecha: string;
    tipo: string;
    cantidad_esperada: number;
    cantidad_servida: number;
    motivo: string;
    supervisor_nombre: string;
  }>(
    `select cd.fecha, cd.tipo, cd.cantidad_esperada, cd.cantidad_servida,
            j.motivo, j.supervisor_nombre
     from justificacion_descuadre j
     join conciliacion_diaria cd on cd.id = j.conciliacion_diaria_id
     where cd.contrato_empresa_id = ?
       and cd.fecha >= ? and cd.fecha <= ?
     order by cd.fecha, cd.tipo`,
    [contratoEmpresaId, primerDiaMes, ultimoDiaMes]
  );

  // 4. Consumos detallados del mes por trabajador
  const { data: consumosRaw, isLoading: loadingConsumos } = useQuery<{
    trabajador_id: string;
    trabajador_nombre: string;
    tipo_consumo: string;
    producto_extra_nombre: string | null;
    recargo: number;
  }>(
    `select c.trabajador_id, t.nombre as trabajador_nombre, c.tipo_consumo,
            p.nombre as producto_extra_nombre, c.recargo
     from consumo c
     join trabajador t on t.id = c.trabajador_id
     left join producto_extra p on p.id = c.producto_extra_id
     where t.contrato_empresa_id = ?
       and ${sqlFechaHoraNormalizada("c.fecha_hora")} >= ${sqlFechaHoraNormalizada("?")}
       and ${sqlFechaHoraNormalizada("c.fecha_hora")} < ${sqlFechaHoraNormalizada("?")}
       and c.consumo_corregido_id is null`,
    [contratoEmpresaId, inicioDiaSantiagoUTC(primerDiaMes).toISOString(), finDiaSantiagoUTC(ultimoDiaMes).toISOString()]
  );

  const isLoading =
    loadingContrato ||
    loadingConciliaciones ||
    loadingJustificaciones ||
    loadingConsumos;

  return useMemo(() => {
    if (!contrato) {
      return {
        estaCerrable: false,
        diasPendientes: [],
        diasSinCalcular: [],
        diasPorExplicar: [],
        totalDiasContrato: 0,
        diasConciliados: 0,
        headcountContratado: 0,
        tarifaPactadaDiaria: 0,
        totalContratoCompleto: 0,
        serviciosIncluidos: [],
        condicionTributaria: null,
        condicionTributariaEtiqueta: etiquetaCondicionTributaria(null),
        totalColacionesExtras: 0,
        granTotal: 0,
        subtotalNeto: 0,
        montoIva: 0,
        totalFinalConIva: 0,
        colacionesDetalle: [],
        trabajadoresDetalle: [],
        justificacionesMes: [],
        isLoading
      };
    }

    const vigInicio = contrato.vigencia_desde;
    const vigFin = contrato.vigencia_hasta || "9999-12-31";

    // Calcular días efectivos del contrato dentro del mes seleccionado
    const fechaInicioEfectiva = vigInicio > primerDiaMes ? vigInicio : primerDiaMes;
    const fechaFinEfectiva = vigFin < ultimoDiaMes ? vigFin : ultimoDiaMes;

    const listaDiasEfectivos: string[] = [];
    if (fechaInicioEfectiva <= fechaFinEfectiva) {
      let actualStr = fechaInicioEfectiva;
      while (actualStr <= fechaFinEfectiva) {
        listaDiasEfectivos.push(actualStr);
        actualStr = sumarDiasYMD(actualStr, 1);
      }
    }

    const tiposContrato = ["cama_noche", "desayuno", "almuerzo", "cena"];
    const conciliacionesPorDia = new Map<string, Map<string, string>>();
    const justificadasPorDiaTipo = new Set<string>(
      (justificaciones ?? []).map((j) => `${j.fecha}|${j.tipo}`)
    );

    (conciliaciones ?? []).forEach((c) => {
      if (!conciliacionesPorDia.has(c.fecha)) {
        conciliacionesPorDia.set(c.fecha, new Map());
      }
      const estadoEfectivo =
        c.estado === "pendiente" && justificadasPorDiaTipo.has(`${c.fecha}|${c.tipo}`)
          ? "con_diferencia_justificada"
          : c.estado;
      conciliacionesPorDia.get(c.fecha)!.set(c.tipo, estadoEfectivo);
    });

    const diasPendientes: DiaPendienteConciliacion[] = [];
    const diasSinCalcular: DiaPendienteConciliacion[] = [];
    const diasPorExplicar: DiaPendienteConciliacion[] = [];
    let diasConciliadosContador = 0;
    const hoyStr = fechaHoySantiago();
    const diasEvaluables = listaDiasEfectivos.filter((f) => f <= hoyStr);

    for (const f of diasEvaluables) {
      const mapaTipos = conciliacionesPorDia.get(f);
      const faltantes: string[] = [];
      const sinCalcularTipos: string[] = [];
      const porExplicarTipos: string[] = [];

      for (const t of tiposContrato) {
        const est = mapaTipos?.get(t);
        if (!est) {
          faltantes.push(t);
          sinCalcularTipos.push(t);
        } else if (est === "pendiente") {
          faltantes.push(t);
          porExplicarTipos.push(t);
        }
      }

      if (sinCalcularTipos.length > 0) {
        diasSinCalcular.push({ fecha: f, tiposPendientes: sinCalcularTipos });
      }
      if (porExplicarTipos.length > 0) {
        diasPorExplicar.push({ fecha: f, tiposPendientes: porExplicarTipos });
      }

      if (faltantes.length > 0) {
        diasPendientes.push({ fecha: f, tiposPendientes: faltantes });
      } else {
        diasConciliadosContador++;
      }
    }

    const estaCerrable = diasEvaluables.length > 0 && diasPendientes.length === 0;

    // Calcular montos de contrato completo
    const totalDiasContrato = listaDiasEfectivos.length;
    const headcount = contrato.headcount;
    const tarifa = Number(contrato.tarifa_convenida ?? 0);
    const totalContratoCompleto = totalDiasContrato * headcount * tarifa;

    // Consolidar colaciones extras
    const colacionesMap = new Map<string, { cantidad: number; precioUnitario: number }>();
    const trabajadoresMap = new Map<string, ResumenTrabajadorConsumo>();

    (consumosRaw ?? []).forEach((c) => {
      // Por trabajador
      if (!trabajadoresMap.has(c.trabajador_id)) {
        trabajadoresMap.set(c.trabajador_id, {
          trabajadorId: c.trabajador_id,
          nombre: c.trabajador_nombre,
          camaNoche: 0,
          desayuno: 0,
          almuerzo: 0,
          cena: 0,
          colaciones: 0
        });
      }
      const t = trabajadoresMap.get(c.trabajador_id)!;
      if (c.tipo_consumo === "cama_noche") t.camaNoche++;
      else if (c.tipo_consumo === "desayuno") t.desayuno++;
      else if (c.tipo_consumo === "almuerzo") t.almuerzo++;
      else if (c.tipo_consumo === "cena") t.cena++;
      else if (c.tipo_consumo === "colacion") t.colaciones++;

      // Extras
      if (c.tipo_consumo === "colacion") {
        const prodNombre = c.producto_extra_nombre || "Colación Extra";
        const precio = Number(c.recargo || 0);
        if (!colacionesMap.has(prodNombre)) {
          colacionesMap.set(prodNombre, { cantidad: 0, precioUnitario: precio });
        }
        colacionesMap.get(prodNombre)!.cantidad++;
      }
    });

    const colacionesDetalle: ColacionExtraResumen[] = Array.from(colacionesMap.entries()).map(
      ([nombre, data]) => ({
        nombre,
        cantidad: data.cantidad,
        precioUnitario: data.precioUnitario,
        subtotal: data.cantidad * data.precioUnitario
      })
    );

    const totalColacionesExtras = colacionesDetalle.reduce((sum, item) => sum + item.subtotal, 0);
    const granTotal = totalContratoCompleto + totalColacionesExtras;

    const condicionTributaria = contrato.condicion_tributaria ?? null;
    let subtotalNeto: number;
    let montoIva: number;
    let totalFinalConIva: number;

    if (condicionTributaria === "con_iva") {
      totalFinalConIva = granTotal;
      subtotalNeto = Math.round(granTotal / 1.19);
      montoIva = granTotal - subtotalNeto;
    } else if (condicionTributaria === "neto") {
      subtotalNeto = granTotal;
      montoIva = Math.round(granTotal * 0.19);
      totalFinalConIva = subtotalNeto + montoIva;
    } else {
      subtotalNeto = granTotal;
      montoIva = Math.round(granTotal * 0.19);
      totalFinalConIva = subtotalNeto + montoIva;
    }

    const justificacionesMes: JustificacionAuditoriaRow[] = (justificaciones ?? []).map((j) => ({
      fecha: j.fecha,
      tipo: j.tipo,
      diferencia: Math.abs(j.cantidad_esperada - j.cantidad_servida),
      diferenciaConSigno: j.cantidad_servida - j.cantidad_esperada,
      cantidadEsperada: j.cantidad_esperada,
      cantidadServida: j.cantidad_servida,
      motivo: j.motivo,
      supervisor_nombre: j.supervisor_nombre
    }));

    return {
      estaCerrable,
      diasPendientes,
      diasSinCalcular,
      diasPorExplicar,
      totalDiasContrato,
      diasConciliados: diasConciliadosContador,
      headcountContratado: headcount,
      tarifaPactadaDiaria: tarifa,
      totalContratoCompleto,
      serviciosIncluidos: serviciosIncluidosComoLista({
        desayuno: Boolean(contrato.incluye_desayuno),
        almuerzo: Boolean(contrato.incluye_almuerzo),
        cena: Boolean(contrato.incluye_cena)
      }),
      condicionTributaria,
      condicionTributariaEtiqueta: etiquetaCondicionTributaria(contrato.condicion_tributaria),
      totalColacionesExtras,
      granTotal,
      subtotalNeto,
      montoIva,
      totalFinalConIva,
      colacionesDetalle,
      trabajadoresDetalle: Array.from(trabajadoresMap.values()).sort((a, b) =>
        a.nombre.localeCompare(b.nombre)
      ),
      justificacionesMes,
      isLoading
    };
  }, [
    contrato,
    conciliaciones,
    justificaciones,
    consumosRaw,
    isLoading,
    primerDiaMes,
    ultimoDiaMes
  ]);
}
