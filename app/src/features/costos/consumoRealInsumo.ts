/**
 * FASE 2 — consumo real medido por conteo físico. Módulo puro.
 *
 * QUÉ MIDE Y CONTRA QUÉ
 *
 * La Fase 1 estima el costo por ración con un dato declarado a mano:
 * cuántas raciones rinde cada compra. Esta capa lo CALIBRA con el
 * control clásico de cocina — dos conteos consecutivos de un insumo:
 *
 *     consumo_real = conteo_anterior + compras del período − conteo_actual
 *
 * Todo se valoriza al Promedio Móvil Ponderado del insumo
 * (`insumo.costo_promedio`), que es exactamente para lo que ese
 * promedio existe. Como los tres términos usan el mismo precio,
 * `consumo_real × PMP` es idéntico a `inicial + compras − final`
 * valorizados por separado; eso permite reusar `calcularVarianzaConteo`
 * sin inventar una segunda fórmula.
 *
 * LA COMPARACIÓN JUSTA (y por qué no es la obvia)
 *
 * Se cuentan 5 a 8 insumos, no toda la despensa. Comparar el costo
 * medido de ese puñado contra el costo estimado de TODA la comida daría
 * siempre una varianza negativa enorme, por construcción. Así que el
 * estimado se escala a la misma porción del gasto que cubren los
 * insumos contados:
 *
 *     costo_estimado_comparable = raciones servidas
 *                               × costo estimado por ración
 *                               × cobertura del conteo
 *
 * Con cobertura 1,0 (se contó todo) queda la comparación completa. Bajo
 * el umbral mínimo no se muestra varianza: se dice "conteo parcial".
 *
 * LIMITACIÓN CONOCIDA — ventanas desalineadas
 *
 * Cada insumo tiene su propia ventana entre conteos. Las raciones
 * servidas, en cambio, se cuentan en UNA ventana común (la más amplia
 * que cubre a todos). Si la Encargada no cuenta todo el mismo día, esa
 * ventana común es más larga que la de algunos insumos y el rendimiento
 * real de esos sale sobreestimado. Por eso existe
 * `ventanasDesalineadas`: la pantalla avisa que conviene contar todo el
 * mismo día en vez de mostrar un número que parece exacto.
 */

import { calcularVarianzaConteo, VarianzaConteo } from "./costoRaciones";
import {
  UMBRAL_COBERTURA_CONTEO,
  VARIANZA_ACEPTABLE_PCT,
  VARIANZA_ALERTA_PCT,
  DIAS_TOLERANCIA_VENTANA_CONTEO
} from "./umbralesMargen";
import { diferenciaDiasYMD } from "../../lib/fechaNegocio";

export interface ConteoDeInsumo {
  insumoId: string;
  nombre: string;
  unidad: string;
  /** PMP del insumo. 0 en el celular de la Encargada: no recibe costos. */
  costoPromedio: number;
  fechaAnterior: string | null;
  cantidadAnterior: number | null;
  fechaActual: string | null;
  cantidadActual: number | null;
  /** Unidades compradas en (fechaAnterior, fechaActual]. */
  comprasPeriodo: number;
  /** Pesos gastados en ese mismo período, para calcular la cobertura. */
  montoComprasPeriodo: number;
  /** Raciones declaradas en las compras de ese período (HU-23). */
  rendimientoDeclaradoPeriodo: number;
}

export interface MedicionInsumo {
  insumoId: string;
  nombre: string;
  unidad: string;
  /** false mientras falte el segundo conteo: no hay con qué comparar. */
  medible: boolean;
  fechaDesde: string | null;
  fechaHasta: string | null;
  /** Días que cubre la medición de este insumo. */
  diasVentana: number;
  consumoReal: number;
  costoRealMedido: number;
  /** Raciones por unidad, medido: raciones servidas ÷ consumo real. */
  rendimientoReal: number | null;
  /** Raciones por unidad, declarado en las compras del período. */
  rendimientoDeclarado: number | null;
  /** consumo negativo = error de conteo o compra sin anotar. */
  hayInconsistencia: boolean;
}

export type EstadoVarianza = "verde" | "amarillo" | "rojo";

export interface EntradaCostoRealMedido {
  insumos: ConteoDeInsumo[];
  /** Raciones servidas en la ventana común, del libro de consumos. */
  racionesServidasPeriodo: number;
  /** Costo por ración estimado de la Fase 1. */
  costoEstimadoPorRacion: number;
  /** Gasto total en comida del período (denominador de la cobertura). */
  montoComidaPeriodo: number;
  /** Cobertura mínima (0-1) para mostrar varianza. Configurable en config_costos. */
  umbralCobertura?: number;
  /** Varianza aceptable (%). Configurable en config_costos. */
  varianzaAceptablePct?: number;
  /** Varianza alerta (%). Configurable en config_costos. */
  varianzaAlertaPct?: number;
}

export interface CostoRealMedido {
  mediciones: MedicionInsumo[];
  insumosMedidos: number;
  /** Insumos de la lista que todavía no tienen dos conteos. */
  insumosPendientes: number;
  /** Ventana común usada para las raciones servidas. */
  ventanaDesde: string | null;
  ventanaHasta: string | null;
  ventanasDesalineadas: boolean;
  costoRealMedidoTotal: number;
  /** Costo medido ÷ raciones servidas. 0 si todavía no hay medición. */
  costoRealPorRacion: number;
  costoEstimadoComparable: number;
  coberturaGasto: number;
  /** null = conteo parcial: no alcanza para una varianza creíble. */
  varianza: VarianzaConteo | null;
  estadoVarianza: EstadoVarianza;
  /** Mensaje sin jerga, listo para pantalla. */
  mensaje: string;
}

function redondearPesos(valor: number): number {
  return Math.round(valor);
}

function redondearDecimal(valor: number, decimales = 2): number {
  const factor = 10 ** decimales;
  return Math.round(valor * factor) / factor;
}

/** 4.7(a) — consumo real de un insumo entre sus dos últimos conteos. */
export function calcularConsumoReal(
  cantidadAnterior: number,
  comprasPeriodo: number,
  cantidadActual: number
): number {
  return redondearDecimal(cantidadAnterior + comprasPeriodo - cantidadActual, 4);
}

/** 4.7(d) — rendimiento real: raciones por unidad consumida. */
export function calcularRendimientoReal(
  racionesServidas: number,
  consumoReal: number
): number | null {
  if (consumoReal <= 0) return null;
  return redondearDecimal(racionesServidas / consumoReal);
}

export function calcularCostoRealMedido(entrada: EntradaCostoRealMedido): CostoRealMedido {
  const {
    insumos,
    racionesServidasPeriodo,
    costoEstimadoPorRacion,
    montoComidaPeriodo,
    umbralCobertura = UMBRAL_COBERTURA_CONTEO,
    varianzaAceptablePct = VARIANZA_ACEPTABLE_PCT,
    varianzaAlertaPct = VARIANZA_ALERTA_PCT
  } = entrada;

  // --- Ventana común: la más amplia que cubre a todos los medibles ---
  const medibles = insumos.filter(
    (i) =>
      i.fechaAnterior != null &&
      i.fechaActual != null &&
      i.cantidadAnterior != null &&
      i.cantidadActual != null
  );

  const ventanaDesde = medibles.length
    ? medibles.map((i) => i.fechaAnterior!).sort()[0]
    : null;
  const ventanaHasta = medibles.length
    ? medibles.map((i) => i.fechaActual!).sort().slice(-1)[0]
    : null;

  // Si los conteos no se hicieron el mismo día, la comparación con las
  // raciones servidas es aproximada (ver limitación arriba).
  const ventanasDesalineadas = medibles.some((i) => {
    if (!ventanaDesde || !ventanaHasta) return false;
    return (
      Math.abs(diferenciaDiasYMD(ventanaDesde, i.fechaAnterior!)) > DIAS_TOLERANCIA_VENTANA_CONTEO ||
      Math.abs(diferenciaDiasYMD(i.fechaActual!, ventanaHasta)) > DIAS_TOLERANCIA_VENTANA_CONTEO
    );
  });

  // --- Medición por insumo ---
  const mediciones: MedicionInsumo[] = insumos.map((i) => {
    const esMedible =
      i.fechaAnterior != null &&
      i.fechaActual != null &&
      i.cantidadAnterior != null &&
      i.cantidadActual != null;

    if (!esMedible) {
      return {
        insumoId: i.insumoId,
        nombre: i.nombre,
        unidad: i.unidad,
        medible: false,
        fechaDesde: i.fechaAnterior,
        fechaHasta: i.fechaActual,
        diasVentana: 0,
        consumoReal: 0,
        costoRealMedido: 0,
        rendimientoReal: null,
        rendimientoDeclarado: null,
        hayInconsistencia: false
      };
    }

    const consumoReal = calcularConsumoReal(
      Number(i.cantidadAnterior),
      Number(i.comprasPeriodo || 0),
      Number(i.cantidadActual)
    );

    return {
      insumoId: i.insumoId,
      nombre: i.nombre,
      unidad: i.unidad,
      medible: true,
      fechaDesde: i.fechaAnterior,
      fechaHasta: i.fechaActual,
      diasVentana: diferenciaDiasYMD(i.fechaAnterior!, i.fechaActual!),
      consumoReal,
      costoRealMedido: redondearPesos(consumoReal * Number(i.costoPromedio || 0)),
      rendimientoReal: calcularRendimientoReal(racionesServidasPeriodo, consumoReal),
      rendimientoDeclarado:
        i.comprasPeriodo > 0 && i.rendimientoDeclaradoPeriodo > 0
          ? redondearDecimal(i.rendimientoDeclaradoPeriodo / i.comprasPeriodo)
          : null,
      // Un consumo negativo no es un dato: es señal de que falta anotar
      // una compra o de que alguien contó mal. Se muestra, no se oculta.
      hayInconsistencia: consumoReal < 0
    };
  });

  const medidas = mediciones.filter((m) => m.medible);
  const costoRealMedidoTotal = medidas.reduce((acc, m) => acc + m.costoRealMedido, 0);

  // --- Cobertura: qué parte del gasto en comida se alcanzó a medir ---
  const montoMedido = medibles.reduce((acc, i) => acc + Number(i.montoComprasPeriodo || 0), 0);
  const coberturaGasto =
    montoComidaPeriodo > 0 ? redondearDecimal(Math.min(1, montoMedido / montoComidaPeriodo)) : 0;

  // --- 4.7(c) y (e) ---
  const costoRealPorRacion =
    racionesServidasPeriodo > 0 ? redondearPesos(costoRealMedidoTotal / racionesServidasPeriodo) : 0;

  const costoEstimadoComparable = redondearPesos(
    racionesServidasPeriodo * costoEstimadoPorRacion * coberturaGasto
  );

  const hayVarianza =
    medidas.length > 0 &&
    racionesServidasPeriodo > 0 &&
    costoEstimadoPorRacion > 0 &&
    coberturaGasto >= umbralCobertura;

  // 4.7(f): se reusa la función ya probada. Los tres términos se
  // valorizan al mismo PMP, así que `costoReal` coincide exactamente
  // con la suma de los costos medidos por insumo.
  const varianza: VarianzaConteo | null = hayVarianza
    ? calcularVarianzaConteo({
        inventarioInicial: redondearPesos(
          medibles.reduce((acc, i) => acc + Number(i.cantidadAnterior) * Number(i.costoPromedio || 0), 0)
        ),
        compras: redondearPesos(
          medibles.reduce((acc, i) => acc + Number(i.comprasPeriodo || 0) * Number(i.costoPromedio || 0), 0)
        ),
        inventarioFinal: redondearPesos(
          medibles.reduce((acc, i) => acc + Number(i.cantidadActual) * Number(i.costoPromedio || 0), 0)
        ),
        costoServido: costoEstimadoComparable
      })
    : null;

  // --- Semáforo y mensaje ---
  let estadoVarianza: EstadoVarianza = "verde";
  if (varianza?.varianzaPorcentaje != null) {
    const magnitud = Math.abs(varianza.varianzaPorcentaje);
    if (magnitud > varianzaAlertaPct) estadoVarianza = "rojo";
    else if (magnitud > varianzaAceptablePct) estadoVarianza = "amarillo";
  }

  return {
    mediciones,
    insumosMedidos: medidas.length,
    insumosPendientes: mediciones.length - medidas.length,
    ventanaDesde,
    ventanaHasta,
    ventanasDesalineadas,
    costoRealMedidoTotal,
    costoRealPorRacion,
    costoEstimadoComparable,
    coberturaGasto,
    varianza,
    estadoVarianza,
    mensaje: armarMensaje({
      medidas: medidas.length,
      pendientes: mediciones.length - medidas.length,
      coberturaGasto,
      umbralCobertura,
      varianza,
      estadoVarianza,
      hayInconsistencia: mediciones.some((m) => m.hayInconsistencia),
      ventanasDesalineadas
    })
  };
}

function armarMensaje(ctx: {
  medidas: number;
  pendientes: number;
  coberturaGasto: number;
  umbralCobertura: number;
  varianza: VarianzaConteo | null;
  estadoVarianza: EstadoVarianza;
  hayInconsistencia: boolean;
  ventanasDesalineadas: boolean;
}): string {
  if (ctx.medidas === 0) {
    return ctx.pendientes > 0
      ? "Falta un conteo más para poder calcular. Con dos conteos seguidos ya se puede saber cuánto se gastó de verdad."
      : "Todavía no hay insumos elegidos para contar.";
  }

  if (ctx.hayInconsistencia) {
    return "Hay un insumo donde el conteo nuevo salió más alto de lo posible. Puede que falte anotar una compra o que se haya contado en otra unidad. Conviene revisarlo antes de confiar en la comparación.";
  }

  if (!ctx.varianza) {
    const pct = Math.round(ctx.coberturaGasto * 100);
    return `Conteo parcial: lo contado cubre el ${pct}% de lo que gastaste en comida. Para comparar con confianza conviene llegar al ${Math.round(
      ctx.umbralCobertura * 100
    )}%, agregando los insumos de mayor gasto a la lista.`;
  }

  const monto = Math.abs(ctx.varianza.varianzaMonto).toLocaleString("es-CL");
  const base = ctx.ventanasDesalineadas
    ? " Ojo: los conteos no se hicieron todos el mismo día, así que la comparación es aproximada."
    : "";

  if (ctx.estadoVarianza === "verde") {
    return `Lo que se gastó de verdad coincide con lo estimado (diferencia de $${monto}). Los rendimientos que anotas están bien calculados.${base}`;
  }

  if (ctx.varianza.varianzaMonto > 0) {
    return `Se gastó $${monto} más de lo que decían los rendimientos anotados. Eso suele ser merma, platos servidos sin registrar, o un rendimiento declarado demasiado optimista.${base}`;
  }

  return `Se gastó $${monto} menos de lo que decían los rendimientos anotados. Suele ser un error de conteo, o que la mercadería rinde más de lo que estabas anotando.${base}`;
}
