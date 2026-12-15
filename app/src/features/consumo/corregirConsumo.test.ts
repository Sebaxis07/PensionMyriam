import { describe, it, expect, vi, beforeEach } from "vitest";

const { executeMock } = vi.hoisted(() => ({
  executeMock: vi.fn()
}));

vi.mock("../../lib/powersync", () => ({
  powersync: {
    execute: (...args: unknown[]) => executeMock(...args)
  }
}));

import { corregirConsumo } from "./corregirConsumo";

const UUID_ADMIN = "11111111-1111-4111-8111-111111111111";
const UUID_ORIGINAL = "22222222-2222-4222-8222-222222222222";
const UUID_TRAB = "33333333-3333-4333-8333-333333333333";
const UUID_EXTRA = "44444444-4444-4444-8444-444444444444";

describe("HU-13: corregirConsumo (ledger inmutable append-only)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    executeMock.mockResolvedValue({ rowsAffected: 1 });
  });

  it("inserta una nueva fila con consumo_corregido_id y justificación sin hacer UPDATE ni DELETE", async () => {
    const id = await corregirConsumo(UUID_ADMIN, {
      consumoOriginalId: UUID_ORIGINAL,
      trabajadorId: UUID_TRAB,
      tipoConsumo: "almuerzo",
      justificacion: "Marcado por error en mesón"
    });

    expect(id).toBeTruthy();
    expect(executeMock).toHaveBeenCalledTimes(1);
    const [sql, params] = executeMock.mock.calls[0] as [string, unknown[]];
    expect(sql.toLowerCase()).toContain("insert into consumo");
    expect(sql.toLowerCase()).not.toContain("update ");
    expect(sql.toLowerCase()).not.toContain("delete ");
    expect(params[1]).toBe(UUID_TRAB);
    expect(params[2]).toBe("almuerzo");
    expect(params[8]).toBe(UUID_ORIGINAL);
    expect(params[9]).toBe("Marcado por error en mesón");
  });

  it("permite corregir una colacion pasando productoExtraId y recargo", async () => {
    await corregirConsumo(UUID_ADMIN, {
      consumoOriginalId: UUID_ORIGINAL,
      trabajadorId: UUID_TRAB,
      tipoConsumo: "colacion",
      productoExtraId: UUID_EXTRA,
      recargo: 3500,
      justificacion: "Se anotó colación equivocada"
    });

    const [, params] = executeMock.mock.calls[0] as [string, unknown[]];
    expect(params[2]).toBe("colacion");
    expect(params[3]).toBe(3500);
    expect(params[4]).toBe(UUID_EXTRA);
  });

  it("rechaza una corrección sin motivo obligatorio", async () => {
    await expect(
      corregirConsumo(UUID_ADMIN, {
        consumoOriginalId: UUID_ORIGINAL,
        trabajadorId: UUID_TRAB,
        tipoConsumo: "cena",
        justificacion: "   "
      })
    ).rejects.toThrow(/motivo/i);
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("rechaza corregir una colacion si falta productoExtraId", async () => {
    await expect(
      corregirConsumo(UUID_ADMIN, {
        consumoOriginalId: UUID_ORIGINAL,
        trabajadorId: UUID_TRAB,
        tipoConsumo: "colacion",
        justificacion: "Error en colación"
      })
    ).rejects.toThrow(/colación/i);
    expect(executeMock).not.toHaveBeenCalled();
  });
});
