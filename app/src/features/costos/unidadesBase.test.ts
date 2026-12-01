import { describe, it, expect } from "vitest";
import {
  inferirUnidadBase,
  obtenerFactorEstandar,
  resolverFactorConversion,
  convertirAUnidadBase,
  formatearPrecioReferencia,
  formatearCantidadBase
} from "./unidadesBase";

describe("unidadesBase (Fase 1 v2)", () => {
  it("infiere unidad base correctamente desde unidades comunes", () => {
    expect(inferirUnidadBase("kg")).toBe("g");
    expect(inferirUnidadBase("Kilos")).toBe("g");
    expect(inferirUnidadBase("g")).toBe("g");
    expect(inferirUnidadBase("Litro")).toBe("ml");
    expect(inferirUnidadBase("ml")).toBe("ml");
    expect(inferirUnidadBase("bandeja")).toBe("unidad");
    expect(inferirUnidadBase("cilindros")).toBe("unidad");
  });

  it("resuelve factores estándar y devuelve null para envases sin factor", () => {
    expect(obtenerFactorEstandar("kg", "g")).toBe(1000);
    expect(obtenerFactorEstandar("g", "g")).toBe(1);
    expect(obtenerFactorEstandar("litros", "ml")).toBe(1000);
    expect(obtenerFactorEstandar("ml", "ml")).toBe(1);
    expect(obtenerFactorEstandar("unidades", "unidad")).toBe(1);

    // Envases o unidades incompatibles exigen factor explícito
    expect(obtenerFactorEstandar("saco", "g")).toBeNull();
    expect(obtenerFactorEstandar("caja", "unidad")).toBeNull();
    expect(obtenerFactorEstandar("kg", "ml")).toBeNull();
  });

  it("prioriza el factor personalizado del insumo sobre el estándar", () => {
    const factor = resolverFactorConversion("saco", "g", [
      { unidad_compra: "Saco", factor_a_base: 25000 }
    ]);
    expect(factor).toBe(25000);
    expect(convertirAUnidadBase(2, factor!)).toBe(50000);
  });

  it("formatea precio de referencia en kg/L para lectura humana manteniendo cálculo en g/ml", () => {
    expect(formatearPrecioReferencia(5.5, "g")).toEqual({ monto: 5500, etiquetaUnidad: "kg" });
    expect(formatearPrecioReferencia(1.2, "ml")).toEqual({ monto: 1200, etiquetaUnidad: "L" });
    expect(formatearPrecioReferencia(250, "unidad")).toEqual({ monto: 250, etiquetaUnidad: "unidad" });
  });

  it("formatea cantidades en unidad base de forma legible", () => {
    expect(formatearCantidadBase(2500, "g")).toContain("kg");
    expect(formatearCantidadBase(500, "g")).toContain("g");
    expect(formatearCantidadBase(1500, "ml")).toContain("L");
    expect(formatearCantidadBase(12, "unidad")).toContain("unidad");
  });
});
