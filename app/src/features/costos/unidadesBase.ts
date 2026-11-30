/**
 * Fase 1 (v2): Unidades base (g, ml, unidad) y conversión de unidades
 * de compra (kg, saco, caja, litro, bandeja, etc.) a unidad base.
 *
 * Todo el PMP, las recetas y el stock derivado operan en `unidad_base`
 * para que nunca se sumen peras con manzanas.
 */

export const UNIDADES_BASE = ["g", "ml", "unidad"] as const;
export type UnidadBase = (typeof UNIDADES_BASE)[number];

export interface InsumoConversionRow {
  id: string;
  insumo_id: string;
  unidad_compra: string;
  factor_a_base: number;
}

function normalizarUnidad(unidad: string): string {
  return unidad.trim().toLowerCase();
}

/**
 * Infiere la unidad base natural al crear un insumo nuevo a partir de
 * la unidad en que se compró la primera vez.
 */
export function inferirUnidadBase(unidadCompra: string): UnidadBase {
  const u = normalizarUnidad(unidadCompra);
  if (["kg", "kilo", "kilos", "kilogramo", "kilogramos", "g", "gr", "grs", "gramo", "gramos"].includes(u)) {
    return "g";
  }
  if (["l", "lt", "lts", "litro", "litros", "ml", "cc", "mililitro", "mililitros"].includes(u)) {
    return "ml";
  }
  return "unidad";
}

/**
 * Factores de conversión universales que no requieren que la usuaria
 * los escriba cada vez. Si la unidad no es estándar para esa
 * `unidadBase` (ej. "caja", "saco", "bandeja", "bidón"), devuelve null
 * para que la pantalla pida definir el factor en ese momento.
 */
export function obtenerFactorEstandar(unidadCompra: string, unidadBase: UnidadBase): number | null {
  const u = normalizarUnidad(unidadCompra);
  if (!u) return null;

  if (unidadBase === "g") {
    if (["g", "gr", "grs", "gramo", "gramos"].includes(u)) return 1;
    if (["kg", "kilo", "kilos", "kilogramo", "kilogramos"].includes(u)) return 1000;
    return null;
  }

  if (unidadBase === "ml") {
    if (["ml", "cc", "mililitro", "mililitros"].includes(u)) return 1;
    if (["l", "lt", "lts", "litro", "litros"].includes(u)) return 1000;
    return null;
  }

  // unidadBase === "unidad"
  if (["unidad", "unidades", "u", "un", "unid"].includes(u)) return 1;
  return null;
}

/**
 * Resuelve el factor de conversión a `unidadBase` para una compra:
 *   1. Primero busca un factor personalizado guardado para ese insumo.
 *   2. Si no existe, aplica el factor estándar (kg->1000g, L->1000ml, etc.).
 *   3. Si tampoco existe, devuelve null (la pantalla debe pedir el factor).
 */
export function resolverFactorConversion(
  unidadCompra: string,
  unidadBase: UnidadBase,
  conversionesInsumo: ReadonlyArray<Pick<InsumoConversionRow, "unidad_compra" | "factor_a_base">> = []
): number | null {
  const objetivo = normalizarUnidad(unidadCompra);
  if (!objetivo) return null;

  const personalizada = conversionesInsumo.find(
    (c) => normalizarUnidad(c.unidad_compra) === objetivo && Number(c.factor_a_base) > 0
  );
  if (personalizada) return Number(personalizada.factor_a_base);

  return obtenerFactorEstandar(objetivo, unidadBase);
}

/** Convierte una cantidad comprada a `unidad_base` redondeada a 4 decimales. */
export function convertirAUnidadBase(cantidadCompra: number, factor: number): number {
  return Math.round(cantidadCompra * factor * 10000) / 10000;
}

/**
 * Etiqueta legible para la Administradora en el catálogo de precios:
 * mostrar "$6.500 / kg" en vez de "$6,5 / g" (y "$1.200 / L" en vez de
 * "$1,2 / ml"), manteniendo el cálculo interno en unidad base.
 */
export function formatearPrecioReferencia(
  costoPromedioBase: number,
  unidadBase: UnidadBase
): { monto: number; etiquetaUnidad: string } {
  if (unidadBase === "g") {
    return { monto: Math.round(costoPromedioBase * 1000), etiquetaUnidad: "kg" };
  }
  if (unidadBase === "ml") {
    return { monto: Math.round(costoPromedioBase * 1000), etiquetaUnidad: "L" };
  }
  return { monto: Math.round(costoPromedioBase), etiquetaUnidad: "unidad" };
}

/** Formatea una cantidad en unidad base a una presentación humana (ej. 2500 g -> "2,5 kg"). */
export function formatearCantidadBase(cantidadBase: number, unidadBase: UnidadBase): string {
  const valor = Number(cantidadBase || 0);
  if (unidadBase === "g" && Math.abs(valor) >= 1000) {
    const kg = Math.round((valor / 1000) * 100) / 100;
    return `${kg.toLocaleString("es-CL")} kg`;
  }
  if (unidadBase === "ml" && Math.abs(valor) >= 1000) {
    const litros = Math.round((valor / 1000) * 100) / 100;
    return `${litros.toLocaleString("es-CL")} L`;
  }
  return `${(Math.round(valor * 100) / 100).toLocaleString("es-CL")} ${unidadBase}`;
}

export function etiquetaUnidadBaseLarga(unidadBase: UnidadBase): string {
  if (unidadBase === "g") return "gramos (g)";
  if (unidadBase === "ml") return "mililitros (ml)";
  return "unidades";
}
