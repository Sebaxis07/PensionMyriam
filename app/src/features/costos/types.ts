import type { ConfiabilidadCostoRacion } from "./costoRaciones";
import type { UnidadBase } from "./unidadesBase";

export type { ConfiabilidadCostoRacion, UnidadBase };

export type CategoriaCompra =
  | "carnes"
  | "verduras"
  | "abarrotes"
  | "gas_combustible"
  | "aseo"
  | "otro";

export type MedioPagoCompra =
  | "efectivo"
  | "transferencia"
  | "tarjeta_debito"
  | "tarjeta_credito"
  | "otro";

export interface InsumoRow {
  id: string;
  nombre: string;
  categoria: CategoriaCompra;
  unidad_medida: string;
  /** Unidad base del insumo para PMP, recetas y stock: g, ml o unidad. */
  unidad_base?: UnidadBase | null;
  /** Promedio Móvil Ponderado: referencia de PRECIO por unidad_base, no de stock. */
  costo_promedio: number;
  /**
   * CUIDADO — esto NO es stock. Es la **cantidad comprada acumulada**
   * en unidad_base: solo crece, nunca baja. Es el denominador del PMP.
   */
  cantidad_total: number;
}

export interface CompraInsumoRow {
  id: string;
  insumo_id: string;
  insumo_nombre?: string;
  categoria: CategoriaCompra;
  monto_total: number;
  /** Cantidad expresada en insumo.unidad_base (denominador del PMP). */
  cantidad: number;
  /** Unidad original de compra (ej. kg, saco, caja, litro). */
  unidad_compra?: string | null;
  /** Cantidad original antes de aplicar factor_conversion. */
  cantidad_compra?: number | null;
  /** Factor aplicado: cantidad = cantidad_compra * factor_conversion. */
  factor_conversion?: number | null;
  rendimiento_estimado?: number | null;
  fecha: string;
  registrado_por: string;
  uuid_idempotente: string;
  created_at: string;
  proveedor?: string | null;
  descripcion?: string | null;
  medio_pago?: MedioPagoCompra | null;
  referencia_comprobante?: string | null;
  monto_neto?: number | null;
  monto_iva?: number | null;
  observaciones?: string | null;
}

export type EstadoSemaforoMargen = "verde" | "amarillo" | "rojo" | "gris";

export interface MetricasMargen {
  // ------------------------------------------------------------------
  // PROYECCIÓN DEL MES COMPLETO
  // Ingresos pactados del mes contra el costo del mes proyectado al
  // mismo corte (costo por persona-día observado × persona-días del
  // mes). Sirve para decidir tarifas, no para saber cuánto se ganó.
  // ------------------------------------------------------------------
  ingresosTotales: number;
  costosTotales: number;
  margenNetoMonto: number;
  margenPorcentaje: number;
  estadoSemaforo: EstadoSemaforoMargen;
  costoDiarioTrabajador: number;
  tarifaMinimaSugerida: number;
  /** Cuántas compras se anotaron en el mes (cantidad de boletas, no monto). */
  totalComprasPeriodo: number;
  recomendacion: string;

  // ------------------------------------------------------------------
  // CORTE A LA FECHA
  // ------------------------------------------------------------------
  /** Ingresos ya ganados: solo los días del mes que ya pasaron. */
  ingresosDevengados: number;
  /** Plata efectivamente gastada en compras anotadas este mes. */
  comprasALaFecha: number;
  diasTranscurridos: number;
  totalDiasMes: number;
  /** Persona-días del mes completo (una persona alojada un día = 1). */
  personasDiaMes: number;
  /** Persona-días ya transcurridos. */
  personasDiaHastaHoy: number;
  /** true cuando el costo por persona viene del supuesto, no de compras reales. */
  costoDiarioEsEstimado: boolean;

  // ------------------------------------------------------------------
  // CAPA A — RACIONES, STOCK ESTIMADO Y COSTO DE LO SERVIDO
  // ------------------------------------------------------------------
  costoPorRacion: number;
  racionesCompradas: number;
  racionesServidas: number;
  /** Camas-noche del ledger. No descuentan despensa; van aparte. */
  camasNocheServidas: number;
  /** Compradas − servidas. Negativo = descuadre, se avisa y no se bloquea. */
  stockRacionesEstimado: number;
  valorStockEstimado: number;
  /** Raciones servidas valorizadas al costo por ración. */
  costoServido: number;
  racionesPorDia: number;
  /** Días que alcanza la despensa al ritmo actual. null = aún sin ritmo. */
  coberturaDias: number | null;
  hayDescuadreStock: boolean;
  confiabilidadCostoRacion: ConfiabilidadCostoRacion;
  /** Proporción 0-1 del gasto del mes con rendimiento declarado. */
  porcentajeComprasConRendimiento: number;

  // ------------------------------------------------------------------
  // MARGEN REAL A LA FECHA
  // Ingresos devengados − costo real a la fecha. Es lo más cercano a
  // "cuánto gané hasta hoy" que se puede calcular sin conteo físico.
  // ------------------------------------------------------------------
  /** Gas, aseo y otros: compras que no rinden raciones, se gastan completas. */
  costoNoRacionALaFecha: number;
  /** Costo servido (comida) + costo no-ración. Lo que queda en despensa no entra. */
  costoRealALaFecha: number;
  margenRealMonto: number;
  margenRealPorcentaje: number;
  /** false cuando todavía no hay ingresos devengados: la pantalla debe ocultarlo. */
  margenRealDisponible: boolean;
  estadoSemaforoReal: EstadoSemaforoMargen;
}
