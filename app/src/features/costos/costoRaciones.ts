/**
 * CAPA A: stock y costo en RACIONES, derivados de datos que ya existen.
 *
 * IDEA CENTRAL
 *
 * El stock no se guarda como un número que alguien edita. Se calcula
 * sumando movimientos: las compras suman raciones (el rendimiento que
 * la Administradora declara al anotar la compra) y el libro de consumos
 * las resta (cada ración que la Encargada marca). Así nunca hay un
 * campo "cantidad en bodega" que dos celulares puedan sobrescribirse
 * entre ellos sin conexión — que es justamente lo que PowerSync
 * recomienda evitar.
 *
 * Nada de esto agrega tablas ni cambia la sincronización: son lecturas
 * sobre `compra_insumo` (histórico inmutable) y `consumo` (ledger
 * inmutable), que ya se replican a los dos teléfonos.
 *
 * LO QUE ESTA CAPA **NO** PUEDE HACER
 *
 * Sin conteo físico no existe varianza real. La diferencia entre lo
 * comprado y lo servido es, por definición, el stock estimado
 * valorizado — no una medición de merma. Para separar "quedó en la
 * despensa" de "se perdió" hace falta el conteo semanal de la Fase 2
 * (`calcularVarianzaConteo`, más abajo, ya implementada y probada para
 * cuando exista la tabla de movimientos).
 *
 * REGLA DE DISEÑO
 *
 * El stock negativo NO bloquea nada. En una pensión se sirve igual: si
 * falta mercadería se compra en el momento y a veces se anota después.
 * Un stock negativo significa que la estimación quedó corta (rendimiento
 * mal estimado o compra sin anotar), y se muestra como aviso de
 * descuadre, nunca como error que impida registrar un consumo. Esto se
 * aparta a propósito de la guía de inventarios de PowerSync, pensada
 * para una venta que no debe concretarse sin stock.
 */

import { COBERTURA_RENDIMIENTO_CONFIABLE } from "./umbralesMargen";

/**
 * Qué tan creíble es el costo por ración. Depende de cuántas compras
 * del mes traen rendimiento declarado: si la Administradora anotó el
 * rendimiento en 2 de 20 compras, el número se calcula igual pero la
 * pantalla no debe presentarlo como un dato firme.
 */
export type ConfiabilidadCostoRacion = "sin_datos" | "parcial" | "buena";

export interface EntradaMetricasRaciones {
  /** Suma de `monto_total` de las compras del período QUE declararon rendimiento. */
  montoComprasConRendimiento: number;
  /** Suma de `rendimiento_estimado` de esas mismas compras: raciones compradas. */
  racionesCompradas: number;
  /** Suma de `monto_total` de TODAS las compras del período (con y sin rendimiento). */
  montoComprasTotal: number;
  /** Raciones servidas según el libro de consumos, en el mismo período. */
  racionesServidas: number;
  /** Días del período ya transcurridos (al menos 1), para promedios y cobertura. */
  diasTranscurridos: number;
  /** Proporción (0-1) mínima de compras con rendimiento para considerar confiable. */
  coberturaRendimientoConfiable?: number;
}

export interface MetricasRaciones {
  /** $ por ración = plata gastada en comida ÷ raciones que esa comida rinde. */
  costoPorRacion: number;
  racionesCompradas: number;
  racionesServidas: number;
  /** Compradas − servidas. Puede ser negativo: es un aviso, no un error. */
  stockRacionesEstimado: number;
  /** Stock estimado valorizado al costo por ración. */
  valorStockEstimado: number;
  /** Raciones servidas × costo por ración: el costo de lo que realmente se sirvió. */
  costoServido: number;
  /** Promedio de raciones servidas por día transcurrido. */
  racionesPorDia: number;
  /** Días que alcanza el stock estimado al ritmo actual. null si aún no hay ritmo. */
  coberturaDias: number | null;
  /** true cuando se sirvió más de lo comprado: hay que revisar compras o rendimientos. */
  hayDescuadreStock: boolean;
  /** Proporción (0-1) del gasto del mes que trae rendimiento declarado. */
  porcentajeComprasConRendimiento: number;
  confiabilidad: ConfiabilidadCostoRacion;
}

function redondearPesos(valor: number): number {
  return Math.round(valor);
}

function redondearDecimal(valor: number, decimales = 1): number {
  const factor = 10 ** decimales;
  return Math.round(valor * factor) / factor;
}

/**
 * Costo por ración del período.
 *
 *   costo_por_racion = Σ monto_total (compras con rendimiento)
 *                      ──────────────────────────────────────
 *                      Σ rendimiento_estimado (esas compras)
 *
 * Solo entran las compras con rendimiento declarado: una compra sin
 * rendimiento no aporta raciones al denominador, así que sumar su monto
 * al numerador inflaría artificialmente el costo de cada ración.
 */
export function calcularCostoPorRacion(montoComprasConRendimiento: number, racionesCompradas: number): number {
  if (racionesCompradas <= 0) return 0;
  return redondearPesos(montoComprasConRendimiento / racionesCompradas);
}

/** Stock estimado en raciones: lo comprado menos lo servido. Puede ser negativo. */
export function calcularStockRaciones(racionesCompradas: number, racionesServidas: number): number {
  return redondearDecimal(racionesCompradas - racionesServidas);
}

/**
 * Días que alcanza el stock al ritmo de consumo observado. Devuelve
 * null cuando todavía no hay consumo con qué estimar un ritmo — es
 * distinto de "alcanza para 0 días" y la pantalla debe decir otra cosa.
 */
export function calcularCoberturaDias(stockRaciones: number, racionesPorDia: number): number | null {
  if (racionesPorDia <= 0) return null;
  return redondearDecimal(stockRaciones / racionesPorDia);
}

export function calcularMetricasRaciones(entrada: EntradaMetricasRaciones): MetricasRaciones {
  const {
    montoComprasConRendimiento,
    racionesCompradas,
    montoComprasTotal,
    racionesServidas,
    diasTranscurridos,
    coberturaRendimientoConfiable = COBERTURA_RENDIMIENTO_CONFIABLE
  } = entrada;

  const costoPorRacion = calcularCostoPorRacion(montoComprasConRendimiento, racionesCompradas);
  const stockRacionesEstimado = calcularStockRaciones(racionesCompradas, racionesServidas);
  const dias = Math.max(1, diasTranscurridos);
  const racionesPorDia = redondearDecimal(racionesServidas / dias);

  const porcentajeComprasConRendimiento =
    montoComprasTotal > 0 ? redondearDecimal(montoComprasConRendimiento / montoComprasTotal, 2) : 0;

  let confiabilidad: ConfiabilidadCostoRacion = "buena";
  if (racionesCompradas <= 0) {
    confiabilidad = "sin_datos";
  } else if (porcentajeComprasConRendimiento < coberturaRendimientoConfiable) {
    confiabilidad = "parcial";
  }

  return {
    costoPorRacion,
    racionesCompradas: redondearDecimal(racionesCompradas),
    racionesServidas,
    stockRacionesEstimado,
    valorStockEstimado: redondearPesos(stockRacionesEstimado * costoPorRacion),
    costoServido: redondearPesos(racionesServidas * costoPorRacion),
    racionesPorDia,
    coberturaDias: calcularCoberturaDias(stockRacionesEstimado, racionesPorDia),
    hayDescuadreStock: stockRacionesEstimado < 0,
    porcentajeComprasConRendimiento,
    confiabilidad
  };
}

/**
 * FASE 2 — varianza contra conteo físico (todavía sin pantalla).
 *
 * Es el control clásico de cocina: el costo REAL de un período se mide
 * con inventario, no con compras.
 *
 *   costo_real    = inventario_inicial + compras − inventario_final
 *   costo_teorico = raciones servidas × costo por ración
 *   varianza      = costo_real − costo_teorico
 *
 * Una varianza positiva grande es merma, pérdida o consumo sin
 * registrar; una negativa suele ser error de conteo o de rendimiento
 * declarado. Queda implementada y probada ahora porque es aritmética
 * pura: cuando exista la tabla `movimiento_stock` con los conteos, solo
 * hay que alimentarla, sin volver a discutir la fórmula.
 */
export interface EntradaVarianzaConteo {
  inventarioInicial: number;
  compras: number;
  inventarioFinal: number;
  costoServido: number;
}

export interface VarianzaConteo {
  costoReal: number;
  costoTeorico: number;
  varianzaMonto: number;
  /** Varianza sobre el costo teórico, en %. null si no hubo nada servido. */
  varianzaPorcentaje: number | null;
}

export function calcularVarianzaConteo(entrada: EntradaVarianzaConteo): VarianzaConteo {
  const { inventarioInicial, compras, inventarioFinal, costoServido } = entrada;
  const costoReal = redondearPesos(inventarioInicial + compras - inventarioFinal);
  const varianzaMonto = redondearPesos(costoReal - costoServido);
  return {
    costoReal,
    costoTeorico: redondearPesos(costoServido),
    varianzaMonto,
    varianzaPorcentaje: costoServido > 0 ? redondearDecimal((varianzaMonto / costoServido) * 100) : null
  };
}
