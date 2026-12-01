/**
 * Fase 3 (v2) — Motor puro de consumo teórico, stock derivado por insumo,
 * cobertura en días y varianza insumo por insumo.
 *
 * Reglas clave:
 * - Todo cálculo opera en `insumo.unidad_base` (`g`, `ml`, `unidad`).
 * - `momento` del conteo define los bordes del período:
 *     * `inicio_de_dia`: incluye compras/consumos/mermas desde esa fecha inclusive.
 *     * `cierre_de_dia`: desde el día siguiente (y como cierre superior, hasta esa fecha inclusive).
 * - Las mermas registradas (`tipo = 'merma'`) se restan del consumo real
 *   antes de calcular la varianza sin explicar (y se exponen aparte).
 * - Si `consumo_teorico === 0`, no se calcula porcentaje (`varianzaPct = null`).
 * - La sugerencia "Revisar la receta de X" solo aparece si:
 *     (a) existen 2 períodos consecutivos (3 conteos),
 *     (b) ambos períodos tienen cobertura de recetas >= 80%, y
 *     (c) ambos dan varianza amarilla o roja.
 *   Si la cobertura de recetas es < 80%, la varianza se marca "parcial"
 *   y avisa en cuántos días faltó elegir el menú.
 */

import { sumarDiasYMD } from "../../lib/fechaNegocio";
import type { InsumoRow } from "./types";
import type { InsumoConversionRow, UnidadBase } from "./unidadesBase";
import { inferirUnidadBase, resolverFactorConversion } from "./unidadesBase";
import {
  MenuDiaRow,
  PlatoRow,
  RecetaItemRow,
  RecetaVersionRow,
  TipoComida,
  calcularCantidadBruta,
  resolverPlatoEfectivo,
  resolverRecetaVigente
} from "./recetas";
import type { MomentoConteo, TipoMovimientoStock } from "./registrarMovimientoStock";
import type { UmbralesCostos } from "./useUmbralesCostos";
import { VARIANZA_ACEPTABLE_PCT, VARIANZA_ALERTA_PCT } from "./umbralesMargen";

export const COBERTURA_RECETA_CONFIABLE_PCT = 80;
export const MIN_DIAS_DATOS_COBERTURA = 3;
export const VENTANA_DIAS_PROMEDIO_COBERTURA = 7;

export interface ConsumoAgregadoDiaTipo {
  fecha: string; // YYYY-MM-DD (America/Santiago)
  tipo_comida: TipoComida;
  raciones: number;
}

export interface CompraAgregadaInsumoDia {
  insumo_id: string;
  fecha: string; // YYYY-MM-DD
  cantidad_base: number;
  /** Hora de registro (ISO) para desempatar compras del mismo día que un conteo. */
  created_at?: string | null;
}

export interface MovimientoStockRow {
  id: string;
  insumo_id: string;
  tipo: TipoMovimientoStock;
  cantidad: number; // en `unidad` (se convierte a `unidad_base` al calcular)
  unidad: string;
  fecha: string; // YYYY-MM-DD
  momento?: MomentoConteo | null;
  motivo?: string | null;
  uuid_idempotente: string;
  created_at: string;
}

export interface ResumenConsumoTeorico {
  /** insumoId -> (fechaYmd -> cantidadBruta en unidad_base) */
  porInsumoYDia: Map<string, Map<string, number>>;
  /** insumoId -> platos que lo usan en el período (para enlazar "Revisar receta") */
  platosPorInsumo: Map<string, Array<{ id: string; nombre: string }>>;
  racionesTotales: number;
  racionesCubiertasPorReceta: number;
  racionesSinPlatoEfectivo: number;
  /** Porcentaje 0-100 de raciones del período cubiertas por receta vigente. */
  porcentajeCoberturaRecetas: number;
  /** Cantidad de días distintos donde hubo raciones servidas sin receta/plato efectivo. */
  diasSinMenu: number;
}

export function calcularConsumoTeorico(params: {
  consumos: ReadonlyArray<ConsumoAgregadoDiaTipo>;
  menus: ReadonlyArray<MenuDiaRow>;
  platos: ReadonlyArray<PlatoRow>;
  versiones: ReadonlyArray<RecetaVersionRow>;
  items: ReadonlyArray<RecetaItemRow>;
  desdeYmd?: string;
  hastaYmd?: string;
}): ResumenConsumoTeorico {
  const { consumos, menus, platos, versiones, items, desdeYmd, hastaYmd } = params;

  const itemsPorVersion = new Map<string, RecetaItemRow[]>();
  for (const it of items) {
    const lista = itemsPorVersion.get(it.version_id) ?? [];
    lista.push(it);
    itemsPorVersion.set(it.version_id, lista);
  }

  const porInsumoYDia = new Map<string, Map<string, number>>();
  const platosPorInsumoMap = new Map<string, Map<string, string>>();
  const diasConFaltaDeMenu = new Set<string>();

  let racionesTotales = 0;
  let racionesCubiertasPorReceta = 0;
  let racionesSinPlatoEfectivo = 0;

  for (const c of consumos) {
    if (desdeYmd && c.fecha < desdeYmd) continue;
    if (hastaYmd && c.fecha > hastaYmd) continue;
    const raciones = Number(c.raciones || 0);
    if (raciones <= 0) continue;

    racionesTotales += raciones;

    const platoEff = resolverPlatoEfectivo(menus, platos, c.fecha, c.tipo_comida);
    if (!platoEff) {
      racionesSinPlatoEfectivo += raciones;
      diasConFaltaDeMenu.add(c.fecha);
      continue;
    }

    const version = resolverRecetaVigente(versiones, platoEff.plato.id, c.fecha);
    const itemsVersion = version ? itemsPorVersion.get(version.id) ?? [] : [];
    if (!version || itemsVersion.length === 0) {
      racionesSinPlatoEfectivo += raciones;
      diasConFaltaDeMenu.add(c.fecha);
      continue;
    }

    racionesCubiertasPorReceta += raciones;

    for (const it of itemsVersion) {
      const brutaPorRacion = calcularCantidadBruta(Number(it.cantidad_neta), Number(it.merma_pct || 0));
      const totalDia = Math.round(raciones * brutaPorRacion * 10000) / 10000;

      let mapaDias = porInsumoYDia.get(it.insumo_id);
      if (!mapaDias) {
        mapaDias = new Map<string, number>();
        porInsumoYDia.set(it.insumo_id, mapaDias);
      }
      mapaDias.set(c.fecha, Math.round(((mapaDias.get(c.fecha) ?? 0) + totalDia) * 10000) / 10000);

      let mapaPlatos = platosPorInsumoMap.get(it.insumo_id);
      if (!mapaPlatos) {
        mapaPlatos = new Map<string, string>();
        platosPorInsumoMap.set(it.insumo_id, mapaPlatos);
      }
      mapaPlatos.set(platoEff.plato.id, platoEff.plato.nombre);
    }
  }

  const platosPorInsumo = new Map<string, Array<{ id: string; nombre: string }>>();
  for (const [insumoId, mapa] of platosPorInsumoMap.entries()) {
    platosPorInsumo.set(
      insumoId,
      Array.from(mapa.entries()).map(([id, nombre]) => ({ id, nombre }))
    );
  }

  const porcentajeCoberturaRecetas =
    racionesTotales > 0 ? Math.round((racionesCubiertasPorReceta / racionesTotales) * 1000) / 10 : 0;

  return {
    porInsumoYDia,
    platosPorInsumo,
    racionesTotales,
    racionesCubiertasPorReceta,
    racionesSinPlatoEfectivo,
    porcentajeCoberturaRecetas,
    diasSinMenu: diasConFaltaDeMenu.size
  };
}

function normalizarMomento(m?: MomentoConteo | null): MomentoConteo {
  return m === "inicio_de_dia" ? "inicio_de_dia" : "cierre_de_dia";
}

/**
 * Orden cronológico determinista para conteos (independiente del orden de
 * llegada offline): fecha ASC, inicio_de_dia antes de cierre_de_dia,
 * created_at ASC, uuid_idempotente ASC.
 */
function compararConteosAsc(a: MovimientoStockRow, b: MovimientoStockRow): number {
  if (a.fecha !== b.fecha) return a.fecha.localeCompare(b.fecha);
  const ma = normalizarMomento(a.momento) === "inicio_de_dia" ? 0 : 1;
  const mb = normalizarMomento(b.momento) === "inicio_de_dia" ? 0 : 1;
  if (ma !== mb) return ma - mb;
  if (a.created_at !== b.created_at) return a.created_at.localeCompare(b.created_at);
  return a.uuid_idempotente.localeCompare(b.uuid_idempotente);
}

/** Calcula los bordes [fechaDesde, fechaHasta] (inclusive) de un período entre dos conteos. */
export function calcularBordesPeriodoConteos(
  conteoAnterior: Pick<MovimientoStockRow, "fecha" | "momento">,
  conteoActual: Pick<MovimientoStockRow, "fecha" | "momento">
): { fechaDesde: string; fechaHasta: string } {
  const fechaDesde =
    normalizarMomento(conteoAnterior.momento) === "inicio_de_dia"
      ? conteoAnterior.fecha
      : sumarDiasYMD(conteoAnterior.fecha, 1);

  const fechaHasta =
    normalizarMomento(conteoActual.momento) === "inicio_de_dia"
      ? sumarDiasYMD(conteoActual.fecha, -1)
      : conteoActual.fecha;

  return { fechaDesde, fechaHasta };
}

function compararIso(a: string, b: string): number {
  const aMs = Date.parse(a);
  const bMs = Date.parse(b);
  if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) {
    return aMs - bMs;
  }
  return a.localeCompare(b);
}

/**
 * Regla de compras/ajustes/mermas respecto a un conteo:
 * - Día estrictamente posterior -> SÍ entra.
 * - Día estrictamente anterior -> NO entra.
 * - Mismo día del conteo -> entra SOLO si su `created_at` es posterior
 *   al `created_at` del conteo (lo registrado antes ya quedó incluido en lo contado).
 *   Si no viene `created_at` (ej. datos agregados históricos), cae al criterio de `momento`.
 */
function esPosteriorAConteo(
  item: { fecha: string; created_at?: string | null },
  conteo: Pick<MovimientoStockRow, "fecha" | "momento" | "created_at">
): boolean {
  if (item.fecha > conteo.fecha) return true;
  if (item.fecha < conteo.fecha) return false;
  if (item.created_at && conteo.created_at) {
    return compararIso(item.created_at, conteo.created_at) > 0;
  }
  return normalizarMomento(conteo.momento) === "inicio_de_dia";
}

function esHastaConteo(
  item: { fecha: string; created_at?: string | null },
  conteo: Pick<MovimientoStockRow, "fecha" | "momento" | "created_at">
): boolean {
  if (item.fecha < conteo.fecha) return true;
  if (item.fecha > conteo.fecha) return false;
  if (item.created_at && conteo.created_at) {
    return compararIso(item.created_at, conteo.created_at) <= 0;
  }
  return normalizarMomento(conteo.momento) === "cierre_de_dia";
}

/** Borde inferior inclusivo para consumos posteriores al último conteo. */
export function fechaInicioDesdeUltimoConteo(
  ultimoConteo: Pick<MovimientoStockRow, "fecha" | "momento">
): string {
  return normalizarMomento(ultimoConteo.momento) === "inicio_de_dia"
    ? ultimoConteo.fecha
    : sumarDiasYMD(ultimoConteo.fecha, 1);
}

function convertirMovimientoABase(
  mov: MovimientoStockRow,
  unidadBase: UnidadBase,
  conversionesInsumo: ReadonlyArray<InsumoConversionRow>
): number {
  const factor = resolverFactorConversion(mov.unidad, unidadBase, conversionesInsumo) ?? 1;
  return Math.round(Number(mov.cantidad) * factor * 10000) / 10000;
}

export type EstadoVarianzaInsumo = "verde" | "amarillo" | "rojo" | "sin_base" | "parcial";

export interface VarianzaPeriodoInsumo {
  fechaAnterior: string;
  momentoAnterior: MomentoConteo;
  fechaActual: string;
  momentoActual: MomentoConteo;
  fechaDesde: string;
  fechaHasta: string;
  conteoAnteriorBase: number;
  conteoActualBase: number;
  comprasPeriodoBase: number;
  mermaRegistradaBase: number;
  consumoRealBrutoBase: number;
  consumoRealNetoBase: number;
  consumoTeoricoBase: number;
  varianzaCantidadBase: number;
  varianzaPesos: number;
  /** null cuando consumoTeoricoBase === 0 ("sin base de comparación"). */
  varianzaPct: number | null;
  estado: EstadoVarianzaInsumo;
  /** Cobertura de recetas (%) en este período específico. */
  coberturaRecetasPct: number;
  diasSinMenu: number;
  esConfiable: boolean;
}

export type EstadoStockInsumo = "sin_base_conteo" | "verde" | "amarillo" | "rojo";

export interface FilaStockInsumo {
  insumoId: string;
  nombre: string;
  categoria: string;
  unidadBase: UnidadBase;
  costoPromedioBase: number;
  ultimoConteoFecha: string | null;
  ultimoConteoMomento: MomentoConteo | null;
  ultimoConteoBase: number | null;
  /** null cuando nunca hubo un conteo (estado "sin_base_conteo"). */
  stockTeoricoBase: number | null;
  hayDescuadre: boolean;
  consumoDiarioPromedioBase: number | null;
  diasConDatosConsumo: number;
  /** null si sin_base_conteo o menos de 3 días con datos ("datos insuficientes"). */
  coberturaDias: number | null;
  estadoCobertura: "sin_base_conteo" | "datos_insuficientes" | "ok";
  estadoStock: EstadoStockInsumo;
  /** Varianza del período más reciente (si existen >= 2 conteos). */
  varianzaActual: VarianzaPeriodoInsumo | null;
  /** true solo si los 2 períodos consecutivos más recientes (>= 3 conteos) tienen cobertura >= 80% y varianza amarilla o roja. */
  sugerirRevisarReceta: boolean;
  /** Platos que usan este insumo, para abrir la receta directo desde la sugerencia. */
  platosRelacionados: Array<{ id: string; nombre: string }>;
  enAlerta: boolean;
}

export function calcularStockYVarianzasInsumos(params: {
  insumos: ReadonlyArray<InsumoRow>;
  conversiones: ReadonlyArray<InsumoConversionRow>;
  compras: ReadonlyArray<CompraAgregadaInsumoDia>;
  movimientos: ReadonlyArray<MovimientoStockRow>;
  consumos: ReadonlyArray<ConsumoAgregadoDiaTipo>;
  menus: ReadonlyArray<MenuDiaRow>;
  platos: ReadonlyArray<PlatoRow>;
  versiones: ReadonlyArray<RecetaVersionRow>;
  items: ReadonlyArray<RecetaItemRow>;
  umbrales?: Partial<UmbralesCostos>;
}): {
  filas: FilaStockInsumo[];
  resumenConsumo: ResumenConsumoTeorico;
} {
  const {
    insumos,
    conversiones,
    compras,
    movimientos,
    consumos,
    menus,
    platos,
    versiones,
    items,
    umbrales
  } = params;

  const varianzaAceptablePct = umbrales?.varianzaAceptablePct ?? VARIANZA_ACEPTABLE_PCT;
  const varianzaAlertaPct = umbrales?.varianzaAlertaPct ?? VARIANZA_ALERTA_PCT;

  const resumenConsumo = calcularConsumoTeorico({
    consumos,
    menus,
    platos,
    versiones,
    items
  });

  const filas: FilaStockInsumo[] = insumos.map((ins) => {
    const unidadBase: UnidadBase =
      ins.unidad_base === "g" || ins.unidad_base === "ml" || ins.unidad_base === "unidad"
        ? ins.unidad_base
        : inferirUnidadBase(ins.unidad_medida);

    const convsInsumo = conversiones.filter((c) => c.insumo_id === ins.id);
    const comprasInsumo = compras.filter((c) => c.insumo_id === ins.id);
    const movsInsumo = movimientos.filter((m) => m.insumo_id === ins.id);
    const conteosAsc = movsInsumo.filter((m) => m.tipo === "conteo").sort(compararConteosAsc);
    const consumoDiasMap = resumenConsumo.porInsumoYDia.get(ins.id) ?? new Map<string, number>();
    const platosRelacionados = resumenConsumo.platosPorInsumo.get(ins.id) ?? [];

    // Promedio diario de los últimos 7 días CON datos (consumo > 0)
    const diasConConsumo = Array.from(consumoDiasMap.entries())
      .filter(([, cant]) => cant > 0)
      .sort((a, b) => b[0].localeCompare(a[0])); // más recientes primero

    const diasParaPromedio = diasConConsumo.slice(0, VENTANA_DIAS_PROMEDIO_COBERTURA);
    const diasConDatosConsumo = diasParaPromedio.length;
    const consumoDiarioPromedioBase =
      diasConDatosConsumo >= MIN_DIAS_DATOS_COBERTURA
        ? Math.round(
            (diasParaPromedio.reduce((acc, [, v]) => acc + v, 0) / diasConDatosConsumo) * 10000
          ) / 10000
        : null;

    if (conteosAsc.length === 0) {
      return {
        insumoId: ins.id,
        nombre: ins.nombre,
        categoria: ins.categoria,
        unidadBase,
        costoPromedioBase: Number(ins.costo_promedio || 0),
        ultimoConteoFecha: null,
        ultimoConteoMomento: null,
        ultimoConteoBase: null,
        stockTeoricoBase: null,
        hayDescuadre: false,
        consumoDiarioPromedioBase,
        diasConDatosConsumo,
        coberturaDias: null,
        estadoCobertura: "sin_base_conteo",
        estadoStock: "sin_base_conteo",
        varianzaActual: null,
        sugerirRevisarReceta: false,
        platosRelacionados,
        enAlerta: false
      };
    }

    const ultimoConteo = conteosAsc[conteosAsc.length - 1];
    const ultimoConteoBase = convertirMovimientoABase(ultimoConteo, unidadBase, convsInsumo);
    const desdeStock = fechaInicioDesdeUltimoConteo(ultimoConteo);

    const comprasDesdeConteo = comprasInsumo
      .filter((c) => esPosteriorAConteo(c, ultimoConteo))
      .reduce((acc, c) => acc + Number(c.cantidad_base || 0), 0);

    let consumoDesdeConteo = 0;
    for (const [fecha, cant] of consumoDiasMap.entries()) {
      if (fecha >= desdeStock) consumoDesdeConteo += cant;
    }

    const ajustesYMermasDesdeConteo = movsInsumo
      .filter((m) => (m.tipo === "ajuste" || m.tipo === "merma") && esPosteriorAConteo(m, ultimoConteo))
      .reduce((acc, m) => acc + convertirMovimientoABase(m, unidadBase, convsInsumo), 0);

    const stockTeoricoBase =
      Math.round((ultimoConteoBase + comprasDesdeConteo - consumoDesdeConteo + ajustesYMermasDesdeConteo) * 10000) /
      10000;
    const hayDescuadre = stockTeoricoBase < 0;

    let coberturaDias: number | null = null;
    let estadoCobertura: "sin_base_conteo" | "datos_insuficientes" | "ok" = "datos_insuficientes";
    if (consumoDiarioPromedioBase !== null && consumoDiarioPromedioBase > 0) {
      coberturaDias = Math.round((stockTeoricoBase / consumoDiarioPromedioBase) * 10) / 10;
      estadoCobertura = "ok";
    }

    let estadoStock: EstadoStockInsumo = "verde";
    if (hayDescuadre || (coberturaDias !== null && coberturaDias < 3)) {
      estadoStock = "rojo";
    } else if (coberturaDias !== null && coberturaDias < 7) {
      estadoStock = "amarillo";
    }

    // Evaluar hasta los últimos 2 pares consecutivos de conteos (requiere >= 3 conteos para 2 pares)
    const evaluarPar = (ant: MovimientoStockRow, act: MovimientoStockRow): VarianzaPeriodoInsumo => {
      const { fechaDesde, fechaHasta } = calcularBordesPeriodoConteos(ant, act);
      const conteoAnteriorBase = convertirMovimientoABase(ant, unidadBase, convsInsumo);
      const conteoActualBase = convertirMovimientoABase(act, unidadBase, convsInsumo);

      const comprasPeriodoBase = comprasInsumo
        .filter((c) => esPosteriorAConteo(c, ant) && esHastaConteo(c, act))
        .reduce((acc, c) => acc + Number(c.cantidad_base || 0), 0);

      const mermaRegistradaBase = movsInsumo
        .filter((m) => m.tipo === "merma" && esPosteriorAConteo(m, ant) && esHastaConteo(m, act))
        .reduce((acc, m) => acc + Math.abs(convertirMovimientoABase(m, unidadBase, convsInsumo)), 0);

      const resumenPeriodo = calcularConsumoTeorico({
        consumos,
        menus,
        platos,
        versiones,
        items,
        desdeYmd: fechaDesde,
        hastaYmd: fechaHasta
      });

      const mapaInsumoPeriodo = resumenPeriodo.porInsumoYDia.get(ins.id);
      let consumoTeoricoBase = 0;
      if (mapaInsumoPeriodo) {
        for (const v of mapaInsumoPeriodo.values()) consumoTeoricoBase += v;
      }
      consumoTeoricoBase = Math.round(consumoTeoricoBase * 10000) / 10000;

      const consumoRealBrutoBase =
        Math.round((conteoAnteriorBase + comprasPeriodoBase - conteoActualBase) * 10000) / 10000;
      const consumoRealNetoBase =
        Math.round((consumoRealBrutoBase - mermaRegistradaBase) * 10000) / 10000;
      const varianzaCantidadBase =
        Math.round((consumoRealNetoBase - consumoTeoricoBase) * 10000) / 10000;
      const varianzaPesos = Math.round(varianzaCantidadBase * Number(ins.costo_promedio || 0));

      const esConfiable =
        resumenPeriodo.racionesTotales === 0 ||
        resumenPeriodo.porcentajeCoberturaRecetas >= COBERTURA_RECETA_CONFIABLE_PCT;

      let varianzaPct: number | null = null;
      let estado: EstadoVarianzaInsumo = "sin_base";

      if (consumoTeoricoBase > 0) {
        varianzaPct = Math.round((varianzaCantidadBase / consumoTeoricoBase) * 1000) / 10;
        if (!esConfiable) {
          estado = "parcial";
        } else {
          const mag = Math.abs(varianzaPct);
          if (mag > varianzaAlertaPct) estado = "rojo";
          else if (mag > varianzaAceptablePct) estado = "amarillo";
          else estado = "verde";
        }
      } else if (!esConfiable) {
        estado = "parcial";
      }

      return {
        fechaAnterior: ant.fecha,
        momentoAnterior: normalizarMomento(ant.momento),
        fechaActual: act.fecha,
        momentoActual: normalizarMomento(act.momento),
        fechaDesde,
        fechaHasta,
        conteoAnteriorBase,
        conteoActualBase,
        comprasPeriodoBase,
        mermaRegistradaBase,
        consumoRealBrutoBase,
        consumoRealNetoBase,
        consumoTeoricoBase,
        varianzaCantidadBase,
        varianzaPesos,
        varianzaPct,
        estado,
        coberturaRecetasPct: resumenPeriodo.porcentajeCoberturaRecetas,
        diasSinMenu: resumenPeriodo.diasSinMenu,
        esConfiable
      };
    };

    let varianzaActual: VarianzaPeriodoInsumo | null = null;
    let varianzaPrevia: VarianzaPeriodoInsumo | null = null;

    if (conteosAsc.length >= 2) {
      varianzaActual = evaluarPar(
        conteosAsc[conteosAsc.length - 2],
        conteosAsc[conteosAsc.length - 1]
      );
    }
    if (conteosAsc.length >= 3) {
      varianzaPrevia = evaluarPar(
        conteosAsc[conteosAsc.length - 3],
        conteosAsc[conteosAsc.length - 2]
      );
    }

    const esVarianzaFueraDeRango = (v: VarianzaPeriodoInsumo | null) =>
      v !== null && v.esConfiable && (v.estado === "amarillo" || v.estado === "rojo");

    const sugerirRevisarReceta =
      esVarianzaFueraDeRango(varianzaActual) && esVarianzaFueraDeRango(varianzaPrevia);

    const enAlerta =
      hayDescuadre ||
      estadoStock === "rojo" ||
      estadoStock === "amarillo" ||
      varianzaActual?.estado === "rojo" ||
      varianzaActual?.estado === "amarillo" ||
      sugerirRevisarReceta;

    return {
      insumoId: ins.id,
      nombre: ins.nombre,
      categoria: ins.categoria,
      unidadBase,
      costoPromedioBase: Number(ins.costo_promedio || 0),
      ultimoConteoFecha: ultimoConteo.fecha,
      ultimoConteoMomento: normalizarMomento(ultimoConteo.momento),
      ultimoConteoBase,
      stockTeoricoBase,
      hayDescuadre,
      consumoDiarioPromedioBase,
      diasConDatosConsumo,
      coberturaDias,
      estadoCobertura,
      estadoStock,
      varianzaActual,
      sugerirRevisarReceta,
      platosRelacionados,
      enAlerta
    };
  });

  return { filas, resumenConsumo };
}
