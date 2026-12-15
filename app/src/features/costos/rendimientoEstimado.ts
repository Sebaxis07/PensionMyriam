import type { CategoriaCompra } from "./types";

export interface RendimientoEstimado {
  cantidad: number;
  unidad: "raciones" | "camas-noche";
  etiqueta: string;
}

/**
 * HU-23: estima automáticamente cuántas raciones (rubros de alimentos) o
 * camas-noche (gas/combustible y aseo) rinde una compra a partir de su
 * categoría, cantidad y unidad de medida. La usuaria puede ajustar el valor
 * antes de guardar.
 */
export function estimarRendimientoCompra(
  categoria: CategoriaCompra,
  cantidad: number,
  unidadMedida: string
): RendimientoEstimado | null {
  if (!Number.isFinite(cantidad) || cantidad <= 0) return null;

  const u = unidadMedida.trim().toLowerCase();
  const esGramosOMl = u === "g" || u === "gr" || u === "gramos" || u === "ml";
  const cantidadNormalizada = esGramosOMl ? cantidad / 1000 : cantidad;

  if (categoria === "gas_combustible") {
    // 1 balón/unidad de 45 kg ≈ 45 camas-noche; por kg ≈ 1.5 camas-noche
    const factor = u.includes("kg") || esGramosOMl ? 1.5 : 30;
    const est = Math.max(1, Math.round(cantidadNormalizada * factor));
    return {
      cantidad: est,
      unidad: "camas-noche",
      etiqueta: `${est} ${est === 1 ? "cama-noche" : "camas-noche"}`
    };
  }

  if (categoria === "aseo") {
    // 1 litro/kg de detergente/cloro ≈ 10 camas-noche; 1 unidad ≈ 6 camas-noche
    const factor = u.includes("l") || u.includes("kg") || esGramosOMl ? 10 : 6;
    const est = Math.max(1, Math.round(cantidadNormalizada * factor));
    return {
      cantidad: est,
      unidad: "camas-noche",
      etiqueta: `${est} ${est === 1 ? "cama-noche" : "camas-noche"}`
    };
  }

  // Rubros de alimentación: raciones por kg/litro/unidad
  const factorPorCategoria: Record<Exclude<CategoriaCompra, "gas_combustible" | "aseo">, number> = {
    carnes: 5, // ~200 g por ración
    verduras: 4, // ~250 g por ración
    abarrotes: 6, // ~165 g por ración
    otro: 2
  };
  const baseFactor = factorPorCategoria[categoria] ?? 4;
  const est = Math.max(1, Math.round(cantidadNormalizada * baseFactor));
  return {
    cantidad: est,
    unidad: "raciones",
    etiqueta: `${est} ${est === 1 ? "ración" : "raciones"}`
  };
}
