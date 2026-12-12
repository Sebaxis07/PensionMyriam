/**
 * Aritmética del margen: función pura, sin PowerSync ni React.
 *
 * El hook `useMargenProyectado` solo hace las consultas y le pasa los
 * números a esta función. Así cada regla queda probada contra cálculo
 * manual en `calcularMargen.test.ts`, que es lo que la propuesta de
 * stock pide como prueba mínima.
 *
 * LOS DOS MÁRGENES, Y POR QUÉ SON DOS
 *
 * 1. MARGEN PROYECTADO (mes completo): ingresos pactados del mes contra
 *    el costo del mes proyectado. Responde "¿con estas tarifas y estos
 *    contratos, el mes cierra bien?". Sirve para negociar.
 *
 * 2. MARGEN REAL A LA FECHA: ingresos ya devengados contra el costo de
 *    lo efectivamente servido. Responde "¿cuánto llevo ganado hasta
 *    hoy?".
 *
 * Antes había uno solo y mezclaba los dos cortes: comparaba los
 * ingresos del mes COMPLETO contra las compras ya registradas. El día 3
 * del mes el margen salía altísimo y se desplomaba a fin de mes. La
 * regla ahora es que ningún margen compara dos cortes distintos.
 */

import { MetricasMargen } from "./types";
import { calcularMetricasRaciones } from "./costoRaciones";
import { generarRecomendacionMargen, obtenerEstadoSemaforo } from "./recomendarMargen";
import {
  COSTO_DIARIO_TRABAJADOR_SUPUESTO,
  MARGEN_META_TARIFA,
  UMBRAL_MARGEN_AMARILLO,
  UMBRAL_MARGEN_VERDE,
  COBERTURA_RENDIMIENTO_CONFIABLE
} from "./umbralesMargen";
import type { UmbralesCostos } from "./useUmbralesCostos";
import { diasActivosEnVentana, RangoMes } from "./periodoMargen";

export interface ContratoVigente {
  razon_social: string;
  headcount: number;
  tarifa_convenida: number;
  vigencia_desde: string;
  vigencia_hasta: string | null;
}

export interface EntradaMargen {
  rango: RangoMes;
  contratos: ContratoVigente[];
  /** Noches de turista del mes completo. */
  nochesTuristasMes: number;
  /** Noches de turista ya transcurridas. */
  nochesTuristasHastaHoy: number;
  /** HU-39: tarifa del turista configurada por la Administradora. */
  tarifaBaseNoche: number;
  compras: {
    /** Σ monto_total de todas las compras del mes. */
    totalMonto: number;
    /** Cantidad de compras anotadas (boletas, no pesos). */
    totalCompras: number;
    /** Σ monto_total de las compras con rendimiento declarado. */
    montoConRendimiento: number;
    /** Σ rendimiento_estimado de esas compras. */
    racionesCompradas: number;
  };
  consumos: {
    /** Raciones de comida del libro de consumos (sin cama_noche). */
    raciones: number;
    camasNoche: number;
  };
  /** Migración 0048: ventas particulares / al paso del mes (raciones y monto cobrado). */
  ventasParticulares?: {
    raciones: number;
    montoTotal: number;
  };
  /** Fase 1 v2: umbrales editables desde `config_costos`. Si se omiten, usan defaults. */
  umbrales?: Partial<UmbralesCostos>;
}

export function calcularMetricasMargen(entrada: EntradaMargen): MetricasMargen {
  const {
    rango,
    contratos,
    nochesTuristasMes,
    nochesTuristasHastaHoy,
    tarifaBaseNoche,
    compras,
    consumos,
    ventasParticulares,
    umbrales
  } = entrada;
  const { primerDia, ultimoDia, hoyEnMes, totalDiasMes, diasTranscurridos } = rango;

  const umbralVerde = umbrales?.margenObjetivoPct ?? UMBRAL_MARGEN_VERDE;
  const umbralAmarillo = umbrales?.margenRojoPct ?? UMBRAL_MARGEN_AMARILLO;
  const margenMetaTarifa =
    umbrales?.margenObjetivoPct != null ? umbrales.margenObjetivoPct / 100 : MARGEN_META_TARIFA;
  const supuestoCostoDiario = umbrales?.supuestoCostoDiario ?? COSTO_DIARIO_TRABAJADOR_SUPUESTO;
  const coberturaRendimientoConfiable =
    umbrales?.minimoRendimientoDeclaradoPct != null
      ? umbrales.minimoRendimientoDeclaradoPct / 100
      : COBERTURA_RENDIMIENTO_CONFIABLE;

  // ===================================================================
  // A. INGRESOS — dos cortes, calculados por separado
  // ===================================================================
  let ingresosEmpresas = 0;
  let ingresosEmpresasDevengados = 0;
  // "Persona-día" = una persona alojada un día. Es la unidad que reparte
  // los costos. Antes el headcount se multiplicaba por TODOS los días
  // del mes aunque el contrato empezara el día 25: eso inflaba el
  // denominador y hundía artificialmente el costo por persona.
  let personasDiaMes = 0;
  let personasDiaHastaHoy = 0;

  contratos.forEach((c) => {
    const headcount = Number(c.headcount || 0);
    const tarifa = Number(c.tarifa_convenida || 0);
    const diasMes = diasActivosEnVentana(c.vigencia_desde, c.vigencia_hasta, primerDia, ultimoDia);
    const diasHastaHoy = diasActivosEnVentana(c.vigencia_desde, c.vigencia_hasta, primerDia, hoyEnMes);

    ingresosEmpresas += diasMes * headcount * tarifa;
    ingresosEmpresasDevengados += diasHastaHoy * headcount * tarifa;
    personasDiaMes += diasMes * headcount;
    personasDiaHastaHoy += diasHastaHoy * headcount;
  });

  const ingresoVentasParticulares = Number(ventasParticulares?.montoTotal || 0);
  const racionesVentasParticulares = Number(ventasParticulares?.raciones || 0);

  const ingresosTotales =
    ingresosEmpresas + nochesTuristasMes * tarifaBaseNoche + ingresoVentasParticulares;
  const ingresosDevengados =
    ingresosEmpresasDevengados + nochesTuristasHastaHoy * tarifaBaseNoche + ingresoVentasParticulares;

  personasDiaMes += nochesTuristasMes;
  personasDiaHastaHoy += nochesTuristasHastaHoy;

  // ===================================================================
  // B. COSTOS — al mismo corte que los ingresos
  //
  // Las compras anotadas son, por naturaleza, "hasta hoy". Por eso el
  // costo por persona-día se calcula con el corte a la fecha y recién
  // después se proyecta al mes completo.
  //
  // Se eliminó el piso que convertía un costo bajo $8.000 en $12.000:
  // era discontinuo (un cálculo de $7.999 saltaba a $12.000 mientras
  // $8.500 quedaba intacto) y tapaba el caso que de verdad importa —
  // que todavía no hay suficientes compras anotadas. Eso ahora se
  // informa con `costoDiarioEsEstimado`, sin inventar un número.
  // ===================================================================
  const comprasALaFecha = Number(compras.totalMonto || 0);
  const hayBaseParaCostoReal = comprasALaFecha > 0 && personasDiaHastaHoy > 0;
  const costoDiarioTrabajador = hayBaseParaCostoReal
    ? Math.round(comprasALaFecha / personasDiaHastaHoy)
    : supuestoCostoDiario;

  const costosTotales = Math.round(costoDiarioTrabajador * personasDiaMes);

  // ===================================================================
  // C. CAPA A — raciones, stock estimado y costo de lo servido
  // ===================================================================
  const racionesServidas = Number(consumos.raciones || 0) + racionesVentasParticulares;
  const raciones = calcularMetricasRaciones({
    montoComprasConRendimiento: Number(compras.montoConRendimiento || 0),
    racionesCompradas: Number(compras.racionesCompradas || 0),
    montoComprasTotal: comprasALaFecha,
    racionesServidas,
    diasTranscurridos,
    coberturaRendimientoConfiable
  });

  // ===================================================================
  // D. LOS DOS MÁRGENES
  // ===================================================================
  const margenNetoMonto = ingresosTotales - costosTotales;
  const margenPorcentaje =
    ingresosTotales > 0 ? Math.round((margenNetoMonto / ingresosTotales) * 100) : 0;

  // COSTO REAL A LA FECHA — dos partes, y la diferencia importa:
  //
  //  · La comida se cobra al margen según lo SERVIDO. Lo que todavía
  //    está en la despensa no es gasto del mes: es mercadería que
  //    queda, y aparece como `valorStockEstimado`.
  //  · El gas, el aseo y los otros insumos se cobran COMPLETOS: no
  //    rinden raciones, se gastaron y punto.
  //
  // La propuesta original definía el costo real solo como las raciones
  // servidas. Eso dejaba el gas y el aseo fuera del margen y lo hacía
  // ver mejor de lo que es, así que acá se suman. Efecto secundario
  // útil: si no hay ningún rendimiento declarado, el costo real termina
  // siendo exactamente todas las compras del mes — conservador y nunca
  // absurdo, en vez del 100% de margen que daría valorizar en cero.
  const costoNoRacionALaFecha = Math.max(
    0,
    Math.round(comprasALaFecha - Number(compras.montoConRendimiento || 0))
  );
  const costoRealALaFecha = raciones.costoServido + costoNoRacionALaFecha;

  const margenRealDisponible = ingresosDevengados > 0;
  const margenRealMonto = ingresosDevengados - costoRealALaFecha;
  const margenRealPorcentaje = margenRealDisponible
    ? Math.round((margenRealMonto / ingresosDevengados) * 100)
    : 0;

  // ===================================================================
  // E. TARIFA MÍNIMA SUGERIDA (HU-25)
  //    tarifa = costo / (1 − margen_meta): markup sobre el precio de
  //    venta. Con costo/0,7 el margen resultante es exactamente 30%;
  //    con costo×1,3 sería 23%.
  // ===================================================================
  const tarifaMinimaSugerida = Math.round(costoDiarioTrabajador / (1 - margenMetaTarifa));

  const contratosBajoMinimo = contratos
    .filter((c) => Number(c.tarifa_convenida || 0) > 0 && Number(c.tarifa_convenida) < tarifaMinimaSugerida)
    .map((c) => ({ razonSocial: c.razon_social, tarifa: Number(c.tarifa_convenida) }));

  return {
    ingresosTotales,
    costosTotales,
    margenNetoMonto,
    margenPorcentaje,
    estadoSemaforo: obtenerEstadoSemaforo(margenPorcentaje, umbralVerde, umbralAmarillo),
    costoDiarioTrabajador,
    tarifaMinimaSugerida,
    totalComprasPeriodo: Number(compras.totalCompras || 0),
    recomendacion: generarRecomendacionMargen({
      margenPorcentaje,
      costoDiarioTrabajador,
      tarifaMinimaSugerida,
      contratosBajoMinimo,
      umbralVerde,
      umbralAmarillo
    }),

    ingresosDevengados,
    comprasALaFecha,
    diasTranscurridos,
    totalDiasMes,
    personasDiaMes,
    personasDiaHastaHoy,
    costoDiarioEsEstimado: !hayBaseParaCostoReal,

    costoPorRacion: raciones.costoPorRacion,
    racionesCompradas: raciones.racionesCompradas,
    racionesServidas: raciones.racionesServidas,
    camasNocheServidas: Number(consumos.camasNoche || 0),
    stockRacionesEstimado: raciones.stockRacionesEstimado,
    valorStockEstimado: raciones.valorStockEstimado,
    costoServido: raciones.costoServido,
    racionesPorDia: raciones.racionesPorDia,
    coberturaDias: raciones.coberturaDias,
    hayDescuadreStock: raciones.hayDescuadreStock,
    confiabilidadCostoRacion: raciones.confiabilidad,
    porcentajeComprasConRendimiento: raciones.porcentajeComprasConRendimiento,

    costoNoRacionALaFecha,
    costoRealALaFecha,
    margenRealMonto,
    margenRealPorcentaje,
    margenRealDisponible,
    estadoSemaforoReal: obtenerEstadoSemaforo(margenRealPorcentaje, umbralVerde, umbralAmarillo)
  };
}
