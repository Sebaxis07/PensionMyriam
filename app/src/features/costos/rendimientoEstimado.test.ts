import { describe, it, expect } from "vitest";
import { estimarRendimientoCompra } from "./rendimientoEstimado";

describe("HU-23: estimarRendimientoCompra (raciones y camas-noche según rubro y cantidad)", () => {
  it("calcula raciones para carnes, verduras y abarrotes", () => {
    expect(estimarRendimientoCompra("carnes", 10, "kg")).toEqual({
      cantidad: 50,
      unidad: "raciones",
      etiqueta: "50 raciones"
    });
    expect(estimarRendimientoCompra("verduras", 5, "kg")).toEqual({
      cantidad: 20,
      unidad: "raciones",
      etiqueta: "20 raciones"
    });
    expect(estimarRendimientoCompra("abarrotes", 2000, "g")).toEqual({
      cantidad: 12,
      unidad: "raciones",
      etiqueta: "12 raciones"
    });
  });

  it("calcula camas-noche para gas_combustible y aseo", () => {
    expect(estimarRendimientoCompra("gas_combustible", 2, "balones")).toEqual({
      cantidad: 60,
      unidad: "camas-noche",
      etiqueta: "60 camas-noche"
    });
    expect(estimarRendimientoCompra("aseo", 5, "litros")).toEqual({
      cantidad: 50,
      unidad: "camas-noche",
      etiqueta: "50 camas-noche"
    });
  });

  it("devuelve null cuando la cantidad es 0 o negativa", () => {
    expect(estimarRendimientoCompra("carnes", 0, "kg")).toBeNull();
    expect(estimarRendimientoCompra("aseo", -3, "unidades")).toBeNull();
  });
});
