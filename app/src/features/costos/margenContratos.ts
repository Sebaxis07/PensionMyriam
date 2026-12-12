/**
 * Fase 4 (v2) — Motor puro de:
 *   1. Jerarquía de costo por ración día a día y por tipo de comida:
 *        Receta (PMP vigente) -> Rendimiento declarado (Capa A) -> Supuesto (config_costos)
 *   2. Insignia de confiabilidad (Alta / Media / Parcial).
 *   3. Margen real a la fecha y proyectado con costos indirectos
 *      (completos en real, prorrateados por persona-día en proyección).
 *   4. Margen por contrato B2B + "ingreso por contratados que no consumieron".
 *   5. Bloque de turistas marcado como "parcial" (sin costo de comida incluido).
 *
 * Módulo 100% puro (sin PowerSync ni React) para pruebas deterministas.
 */

import type { EstadoSemaforoMargen, InsumoRow } from "./types";
import type { UmbralesCostos } from "./useUmbralesCostos";
import {
  COBERTURA_RENDIMIENTO_CONFIABLE,
  COSTO_DIARIO_TRABAJADOR_SUPUESTO,
  UMBRAL_COBERTURA_CONTEO,
  UMBRAL_MARGEN_AMARILLO,
  UMBRAL_MARGEN_VERDE
} from "./umbralesMargen";
import { obtenerEstadoSemaforo } from "./recomendarMargen";
import { diasActivosEnVentana, type RangoMes } from "./periodoMargen";
import {
  MenuDiaRow,
  PlatoRow,
  RecetaItemRow,
  RecetaVersionRow,
  TipoComida,
  calcularCostoReceta,
  resolverPlatoEfectivo,
  resolverRecetaVigente
} from "./recetas";

export type NivelConfiabilidadMargen = "alta" | "media" | "parcial";

export interface ConsumoContratoDiaTipo {
  fecha: string; // YYYY-MM-DD (America/Santiago)
  tipo_comida: TipoComida;
  contrato_empresa_id: string;
  raciones: number;
}

export interface ContratoEconomico {
  id: string;
  razon_social: string;
  headcount: number;
  tarifa_convenida: number;
  vigencia_desde: string;
  vigencia_hasta: string | null;
  incluye_desayuno?: number | boolean | null;
  incluye_almuerzo?: number | boolean | null;
  incluye_cena?: number | boolean | null;
}

export interface DesgloseMetodosRacion {
  racionesTotales: number;
  racionesPorReceta: number;
  racionesPorRendimiento: number;
  racionesPorSupuesto: number;
  pctPorReceta: number;
  pctPorRendimiento: number;
  pctPorSupuesto: number;
  /** Etiqueta lista para pantalla: "78% por receta, 15% por rendimiento, 7% por supuesto". */
  etiquetaResumen: string;
  costoServidoTotal: number;
  costoPromedioPorRacion: number;
  insumosSinPrecioEnRecetas: string[];
}

export interface MargenContratoB2B {
  contratoId: string;
  razonSocial: string;
  headcount: number;
  tarifaConvenida: number;
  diasActivosHastaHoy: number;
  personasDiaHastaHoy: number;
  racionesContratadasHastaHoy: number;
  racionesServidas: number;
  racionesNoConsumidas: number;
  ingresoDevengado: number;
  /** Ingreso generado por trabajadores contratados que no consumieron. */
  ingresoPorNoConsumidos: number;
  costoRacionesServidas: number;
  indirectosAsignados: number;
  costoTotal: number;
  margenMonto: number;
  margenPct: number;
  estadoSemaforo: EstadoSemaforoMargen;
  tarifaBajoMinimo: boolean;
}

export interface MargenTuristasResumen {
  nochesHastaHoy: number;
  nochesMes: number;
  tarifaBaseNoche: number;
  ingresoDevengado: number;
  ingresoMes: number;
  /** Siempre "parcial": el costo de comidas de turistas no se descuenta en el sistema. */
  estado: "parcial";
  nota: string;
}

export interface VentaParticularDiaTipo {
  fecha: string; // YYYY-MM-DD (America/Santiago)
  tipo_comida: TipoComida;
  raciones: number;
  monto_total: number;
}

export interface MargenVentasParticularesResumen {
  raciones: number;
  ingresoTotal: number;
  costoEstimado: number;
  margenMonto: number;
}

export interface ResultadoMargenAvanzado {
  desgloseMetodos: DesgloseMetodosRacion;
  confiabilidad: NivelConfiabilidadMargen;
  motivoConfiabilidad: string;
  /** Indirectos del mes (gas, aseo, otros) cargados completos en margen real. */
  costosIndirectosReal: number;
  /** Indirectos prorrateados por persona-día para la proyección del mes. */
  costosIndirectosProyectados: number;
  ingresosDevengadosTotal: number;
  costoRealTotal: number;
  margenRealMonto: number;
  margenRealPct: number;
  estadoSemaforoReal: EstadoSemaforoMargen;
  ingresosProyectadosMes: number;
  costoProyectadoMes: number;
  margenProyectadoMonto: number;
  margenProyectadoPct: number;
  estadoSemaforoProyectado: EstadoSemaforoMargen;
  costoDiarioPorPersona: number;
  tarifaMinimaSugerida: number;
  contratos: MargenContratoB2B[];
  turistas: MargenTuristasResumen;
  ventasParticulares?: MargenVentasParticularesResumen;
  totalIngresoPorNoConsumidos: number;
}

function contarComidasIncluidas(c: ContratoEconomico): number {
  const d = c.incluye_desayuno == null ? true : c.incluye_desayuno === true || Number(c.incluye_desayuno) === 1;
  const a = c.incluye_almuerzo == null ? true : c.incluye_almuerzo === true || Number(c.incluye_almuerzo) === 1;
  const ce = c.incluye_cena == null ? true : c.incluye_cena === true || Number(c.incluye_cena) === 1;
  const total = (d ? 1 : 0) + (a ? 1 : 0) + (ce ? 1 : 0);
  return total > 0 ? total : 3;
}

export function calcularMargenAvanzado(params: {
  rango: RangoMes;
  contratos: ReadonlyArray<ContratoEconomico>;
  nochesTuristasMes: number;
  nochesTuristasHastaHoy: number;
  tarifaBaseNoche: number;
  consumosPorContrato: ReadonlyArray<ConsumoContratoDiaTipo>;
  /** Migración 0048: ventas particulares / al paso del mes agrupadas por día y tipo. */
  ventasParticulares?: ReadonlyArray<VentaParticularDiaTipo>;
  /** Costo por ración de Capa A (rendimiento declarado); 0 si no hay compras con rendimiento. */
  costoPorRacionCapaA: number;
  /** Gasto acumulado del mes en categorías indirectas (gas_combustible, aseo, otro). */
  costosIndirectosMes: number;
  /** Si el módulo de recetas está encendido. Apagado => salta directo a Capa A / Supuesto. */
  recetasHabilitado: boolean;
  menus: ReadonlyArray<MenuDiaRow>;
  platos: ReadonlyArray<PlatoRow>;
  versiones: ReadonlyArray<RecetaVersionRow>;
  items: ReadonlyArray<RecetaItemRow>;
  insumos: ReadonlyArray<InsumoRow>;
  /** Para insignia Alta: ¿hubo conteo físico en los últimos 8 días? */
  hayConteoReciente8Dias: boolean;
  /** Para insignia Alta: cobertura de gasto en comida (%) de los insumos contados (0-100). */
  coberturaGastoConteoPct: number;
  umbrales?: Partial<UmbralesCostos>;
}): ResultadoMargenAvanzado {
  const {
    rango,
    contratos,
    nochesTuristasMes,
    nochesTuristasHastaHoy,
    tarifaBaseNoche,
    consumosPorContrato,
    ventasParticulares = [],
    costoPorRacionCapaA,
    costosIndirectosMes,
    recetasHabilitado,
    menus,
    platos,
    versiones,
    items,
    insumos,
    hayConteoReciente8Dias,
    coberturaGastoConteoPct,
    umbrales
  } = params;

  const umbralVerde = umbrales?.margenObjetivoPct ?? UMBRAL_MARGEN_VERDE;
  const umbralRojo = umbrales?.margenRojoPct ?? UMBRAL_MARGEN_AMARILLO;
  const margenMeta = umbralVerde / 100;
  const supuestoDiario = umbrales?.supuestoCostoDiario ?? COSTO_DIARIO_TRABAJADOR_SUPUESTO;
  const supuestoPorRacion = Math.round(supuestoDiario / 3);
  const coberturaMinConteoPct =
    umbrales?.coberturaMinimaConteoPct ?? Math.round(UMBRAL_COBERTURA_CONTEO * 100);
  const minRendimientoPct =
    umbrales?.minimoRendimientoDeclaradoPct ?? Math.round(COBERTURA_RENDIMIENTO_CONFIABLE * 100);

  const insumosPorId = new Map(insumos.map((i) => [i.id, i]));
  const itemsPorVersion = new Map<string, RecetaItemRow[]>();
  for (const it of items) {
    const arr = itemsPorVersion.get(it.version_id) ?? [];
    arr.push(it);
    itemsPorVersion.set(it.version_id, arr);
  }

  // 1. Valorizar raciones día a día y por tipo de comida según jerarquía
  let racionesTotales = 0;
  let racionesPorReceta = 0;
  let racionesPorRendimiento = 0;
  let racionesPorSupuesto = 0;
  let costoServidoTotal = 0;

  const insumosSinPrecioSet = new Set<string>();
  const costoServidoPorContrato = new Map<string, number>();
  const racionesServidasPorContrato = new Map<string, number>();

  const valorizarRaciones = (fecha: string, tipoComida: TipoComida, cant: number): number => {
    let costoUnitario = 0;
    let metodo: "receta" | "rendimiento" | "supuesto" = "supuesto";

    if (recetasHabilitado) {
      const platoEff = resolverPlatoEfectivo(menus, platos, fecha, tipoComida);
      if (platoEff) {
        const version = resolverRecetaVigente(versiones, platoEff.plato.id, fecha);
        const itemsVer = version ? itemsPorVersion.get(version.id) ?? [] : [];
        if (version && itemsVer.length > 0) {
          const calc = calcularCostoReceta(itemsVer, insumosPorId);
          for (const sinP of calc.insumosSinPrecio) insumosSinPrecioSet.add(sinP);
          if (!calc.incompleto && calc.costoPorRacion > 0) {
            costoUnitario = calc.costoPorRacion;
            metodo = "receta";
          }
        }
      }
    }

    if (metodo !== "receta") {
      if (costoPorRacionCapaA > 0) {
        costoUnitario = costoPorRacionCapaA;
        metodo = "rendimiento";
      } else {
        costoUnitario = supuestoPorRacion;
        metodo = "supuesto";
      }
    }

    if (metodo === "receta") racionesPorReceta += cant;
    else if (metodo === "rendimiento") racionesPorRendimiento += cant;
    else racionesPorSupuesto += cant;

    return Math.round(cant * costoUnitario);
  };

  let costoServidoEmpresas = 0;
  for (const c of consumosPorContrato) {
    if (c.fecha < rango.primerDia || c.fecha > rango.hoyEnMes) continue;
    const cant = Number(c.raciones || 0);
    if (cant <= 0) continue;

    racionesTotales += cant;
    racionesServidasPorContrato.set(
      c.contrato_empresa_id,
      (racionesServidasPorContrato.get(c.contrato_empresa_id) ?? 0) + cant
    );

    const costoFila = valorizarRaciones(c.fecha, c.tipo_comida, cant);
    costoServidoTotal += costoFila;
    costoServidoEmpresas += costoFila;
    costoServidoPorContrato.set(
      c.contrato_empresa_id,
      (costoServidoPorContrato.get(c.contrato_empresa_id) ?? 0) + costoFila
    );
  }

  let racionesParticulares = 0;
  let ingresoVentasParticulares = 0;
  let costoServidoParticulares = 0;
  for (const vp of ventasParticulares) {
    if (vp.fecha < rango.primerDia || vp.fecha > rango.hoyEnMes) continue;
    const cant = Number(vp.raciones || 0);
    if (cant <= 0) continue;

    racionesTotales += cant;
    racionesParticulares += cant;
    ingresoVentasParticulares += Number(vp.monto_total || 0);

    const costoFila = valorizarRaciones(vp.fecha, vp.tipo_comida, cant);
    costoServidoTotal += costoFila;
    costoServidoParticulares += costoFila;
  }

  const pctPorReceta = racionesTotales > 0 ? Math.round((racionesPorReceta / racionesTotales) * 100) : 0;
  const pctPorRendimiento =
    racionesTotales > 0 ? Math.round((racionesPorRendimiento / racionesTotales) * 100) : 0;
  const pctPorSupuesto =
    racionesTotales > 0 ? Math.max(0, 100 - pctPorReceta - pctPorRendimiento) : 0;

  const etiquetaResumen =
    racionesTotales > 0
      ? `${pctPorReceta}% por receta, ${pctPorRendimiento}% por rendimiento, ${pctPorSupuesto}% por supuesto`
      : "Sin raciones servidas en el período";

  const desgloseMetodos: DesgloseMetodosRacion = {
    racionesTotales,
    racionesPorReceta,
    racionesPorRendimiento,
    racionesPorSupuesto,
    pctPorReceta,
    pctPorRendimiento,
    pctPorSupuesto,
    etiquetaResumen,
    costoServidoTotal,
    costoPromedioPorRacion: racionesTotales > 0 ? Math.round(costoServidoTotal / racionesTotales) : 0,
    insumosSinPrecioEnRecetas: Array.from(insumosSinPrecioSet)
  };

  // 2. Insignia de confiabilidad (Alta / Media / Parcial)
  const coberturaRealPct = pctPorReceta + pctPorRendimiento;
  let confiabilidad: NivelConfiabilidadMargen = "parcial";
  let motivoConfiabilidad = `Menos del ${minRendimientoPct}% de las comidas tienen receta o rendimiento anotado.`;

  if (
    recetasHabilitado &&
    racionesTotales > 0 &&
    pctPorReceta >= 80 &&
    hayConteoReciente8Dias &&
    coberturaGastoConteoPct >= coberturaMinConteoPct
  ) {
    confiabilidad = "alta";
    motivoConfiabilidad = `Recetas cubren ${pctPorReceta}% de las comidas y hay conteo físico reciente (${Math.round(
      coberturaGastoConteoPct
    )}% del gasto en comida).`;
  } else if (racionesTotales > 0 && coberturaRealPct >= minRendimientoPct) {
    confiabilidad = "media";
    motivoConfiabilidad = `Recetas y rendimientos cubren ${coberturaRealPct}% de las comidas (falta conteo semanal reciente con ${coberturaMinConteoPct}% de cobertura para nivel Alto).`;
  }

  // 3. Personas-día e ingresos (empresas + turistas)
  let personasDiaEmpresasHastaHoy = 0;
  let personasDiaEmpresasMes = 0;
  let ingresosEmpresasDevengados = 0;
  let ingresosEmpresasMes = 0;

  const metaContratos = contratos.map((c) => {
    const headcount = Number(c.headcount || 0);
    const tarifa = Number(c.tarifa_convenida || 0);
    const diasMes = diasActivosEnVentana(c.vigencia_desde, c.vigencia_hasta, rango.primerDia, rango.ultimoDia);
    const diasHastaHoy = diasActivosEnVentana(c.vigencia_desde, c.vigencia_hasta, rango.primerDia, rango.hoyEnMes);
    const pdHastaHoy = diasHastaHoy * headcount;
    const pdMes = diasMes * headcount;
    const ingresoDev = pdHastaHoy * tarifa;
    const ingresoMes = pdMes * tarifa;

    personasDiaEmpresasHastaHoy += pdHastaHoy;
    personasDiaEmpresasMes += pdMes;
    ingresosEmpresasDevengados += ingresoDev;
    ingresosEmpresasMes += ingresoMes;

    return { c, headcount, tarifa, diasHastaHoy, pdHastaHoy, ingresoDev };
  });

  const personasDiaTotalHastaHoy = personasDiaEmpresasHastaHoy + nochesTuristasHastaHoy;
  const personasDiaTotalMes = personasDiaEmpresasMes + nochesTuristasMes;

  const ingresoTuristasDevengado = nochesTuristasHastaHoy * tarifaBaseNoche;
  const ingresoTuristasMes = nochesTuristasMes * tarifaBaseNoche;

  // 4. Costos indirectos: completos en Real, prorrateados por persona-día en Proyección
  const costosIndirectosReal = Math.round(Math.max(0, costosIndirectosMes));
  const costosIndirectosProyectados =
    personasDiaTotalHastaHoy > 0
      ? Math.round((costosIndirectosReal / personasDiaTotalHastaHoy) * personasDiaTotalMes)
      : costosIndirectosReal;

  const ingresosDevengadosTotal =
    ingresosEmpresasDevengados + ingresoTuristasDevengado + ingresoVentasParticulares;
  const costoRealTotal = costoServidoTotal + costosIndirectosReal;
  const margenRealMonto = ingresosDevengadosTotal - costoRealTotal;
  const margenRealPct =
    ingresosDevengadosTotal > 0 ? Math.round((margenRealMonto / ingresosDevengadosTotal) * 100) : 0;

  // Tarifa mínima sugerida usa el costo PROYECTADO por persona-día (comida servida por
  // persona-día contratada + indirectos prorrateados sobre las personas-día del mes completo),
  // para no inflarla cuando se compra gas al inicio del mes ni distorsionarla con ventas al paso.
  const costoComidaPorPersonaDiaContratada =
    personasDiaEmpresasHastaHoy > 0 && costoServidoEmpresas > 0
      ? costoServidoEmpresas / personasDiaEmpresasHastaHoy
      : supuestoDiario;
  const indirectosPorPersonaDiaMes =
    personasDiaTotalMes > 0 ? costosIndirectosReal / personasDiaTotalMes : 0;
  const costoDiarioProyectadoExacto =
    costoComidaPorPersonaDiaContratada + indirectosPorPersonaDiaMes;
  const costoDiarioPorPersona = Math.round(costoDiarioProyectadoExacto);

  const costoComidaProyectado =
    personasDiaEmpresasHastaHoy > 0
      ? Math.round((costoServidoEmpresas / personasDiaEmpresasHastaHoy) * personasDiaEmpresasMes)
      : Math.round(supuestoDiario * personasDiaEmpresasMes);
  const costoProyectadoMes =
    costoComidaProyectado + costoServidoParticulares + costosIndirectosProyectados;

  const ingresosProyectadosMes =
    ingresosEmpresasMes + ingresoTuristasMes + ingresoVentasParticulares;
  const margenProyectadoMonto = ingresosProyectadosMes - costoProyectadoMes;
  const margenProyectadoPct =
    ingresosProyectadosMes > 0
      ? Math.round((margenProyectadoMonto / ingresosProyectadosMes) * 100)
      : 0;

  const tarifaMinimaSugerida = Math.round(costoDiarioProyectadoExacto / (1 - margenMeta));

  // 5. Desglose por contrato B2B
  const contratosRes: MargenContratoB2B[] = metaContratos.map(
    ({ c, headcount, tarifa, diasHastaHoy, pdHastaHoy, ingresoDev }) => {
      const comidasDia = contarComidasIncluidas(c);
      const racionesContratadasHastaHoy = pdHastaHoy * comidasDia;
      const racionesServidas = racionesServidasPorContrato.get(c.id) ?? 0;
      const racionesNoConsumidas = Math.max(0, racionesContratadasHastaHoy - racionesServidas);

      const ingresoPorNoConsumidos =
        racionesContratadasHastaHoy > 0
          ? Math.round((racionesNoConsumidas / racionesContratadasHastaHoy) * ingresoDev)
          : 0;

      const costoRacionesServidas = costoServidoPorContrato.get(c.id) ?? 0;
      const proporcionIndirectos =
        personasDiaTotalHastaHoy > 0 ? pdHastaHoy / personasDiaTotalHastaHoy : 0;
      const indirectosAsignados = Math.round(costosIndirectosReal * proporcionIndirectos);
      const costoTotal = costoRacionesServidas + indirectosAsignados;
      const margenMonto = ingresoDev - costoTotal;
      const margenPct = ingresoDev > 0 ? Math.round((margenMonto / ingresoDev) * 100) : 0;

      return {
        contratoId: c.id,
        razonSocial: c.razon_social,
        headcount,
        tarifaConvenida: tarifa,
        diasActivosHastaHoy: diasHastaHoy,
        personasDiaHastaHoy: pdHastaHoy,
        racionesContratadasHastaHoy,
        racionesServidas,
        racionesNoConsumidas,
        ingresoDevengado: ingresoDev,
        ingresoPorNoConsumidos,
        costoRacionesServidas,
        indirectosAsignados,
        costoTotal,
        margenMonto,
        margenPct,
        estadoSemaforo: obtenerEstadoSemaforo(margenPct, umbralVerde, umbralRojo),
        tarifaBajoMinimo: tarifa > 0 && tarifa < tarifaMinimaSugerida
      };
    }
  );

  const totalIngresoPorNoConsumidos = contratosRes.reduce(
    (acc, c) => acc + c.ingresoPorNoConsumidos,
    0
  );

  return {
    desgloseMetodos,
    confiabilidad,
    motivoConfiabilidad,
    costosIndirectosReal,
    costosIndirectosProyectados,
    ingresosDevengadosTotal,
    costoRealTotal,
    margenRealMonto,
    margenRealPct,
    estadoSemaforoReal: obtenerEstadoSemaforo(margenRealPct, umbralVerde, umbralRojo),
    ingresosProyectadosMes,
    costoProyectadoMes,
    margenProyectadoMonto,
    margenProyectadoPct,
    estadoSemaforoProyectado: obtenerEstadoSemaforo(margenProyectadoPct, umbralVerde, umbralRojo),
    costoDiarioPorPersona,
    tarifaMinimaSugerida,
    contratos: contratosRes,
    turistas: {
      nochesHastaHoy: nochesTuristasHastaHoy,
      nochesMes: nochesTuristasMes,
      tarifaBaseNoche,
      ingresoDevengado: ingresoTuristasDevengado,
      ingresoMes: ingresoTuristasMes,
      estado: "parcial",
      nota: "Hospedaje de turistas. Las comidas vendidas al paso se contabilizan aparte en Ventas particulares."
    },
    ventasParticulares: {
      raciones: racionesParticulares,
      ingresoTotal: ingresoVentasParticulares,
      costoEstimado: costoServidoParticulares,
      margenMonto: ingresoVentasParticulares - costoServidoParticulares
    },
    totalIngresoPorNoConsumidos
  };
}
