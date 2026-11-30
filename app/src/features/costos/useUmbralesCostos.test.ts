import { describe, it, expect, vi } from "vitest";

vi.mock("../../lib/powersync", () => ({
  powersync: {
    execute: vi.fn().mockResolvedValue(undefined)
  }
}));

import {
  UMBRALES_COSTOS_DEFAULT,
  UmbralesCostosSchema,
  filaAUmbralesCostos
} from "./useUmbralesCostos";

describe("useUmbralesCostos (Fase 1 v2)", () => {
  it("devuelve defaults cuando la fila aún no llegó o está vacía", () => {
    expect(filaAUmbralesCostos(null)).toEqual(UMBRALES_COSTOS_DEFAULT);
    expect(filaAUmbralesCostos({})).toEqual(UMBRALES_COSTOS_DEFAULT);
  });

  it("mapea una fila parcial de config_costos respetando valores válidos y defaults", () => {
    const res = filaAUmbralesCostos({
      margen_objetivo_pct: 35,
      supuesto_costo_diario: 16000
    });
    expect(res.margenObjetivoPct).toBe(35);
    expect(res.supuestoCostoDiario).toBe(16000);
    expect(res.margenRojoPct).toBe(UMBRALES_COSTOS_DEFAULT.margenRojoPct);
  });

  it("rechaza umbrales incoherentes (rojo >= objetivo o aceptable >= alerta)", () => {
    expect(() =>
      UmbralesCostosSchema.parse({
        ...UMBRALES_COSTOS_DEFAULT,
        margenRojoPct: 30,
        margenObjetivoPct: 30
      })
    ).toThrow(/menor que el margen objetivo/i);

    expect(() =>
      UmbralesCostosSchema.parse({
        ...UMBRALES_COSTOS_DEFAULT,
        varianzaAceptablePct: 12,
        varianzaAlertaPct: 10
      })
    ).toThrow(/menor que la varianza de alerta/i);
  });

  it("acepta configuración válida dentro de los rangos de la migración 0031", () => {
    const parsed = UmbralesCostosSchema.parse({
      margenObjetivoPct: 35,
      margenRojoPct: 18,
      varianzaAceptablePct: 4,
      varianzaAlertaPct: 9,
      coberturaMinimaConteoPct: 65,
      supuestoCostoDiario: 15000,
      minimoRendimientoDeclaradoPct: 55
    });
    expect(parsed.margenObjetivoPct).toBe(35);
    expect(parsed.supuestoCostoDiario).toBe(15000);
  });
});
