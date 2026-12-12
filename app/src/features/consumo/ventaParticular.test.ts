import { describe, it, expect, vi, beforeEach } from "vitest";

const executeMock = vi.fn();

vi.mock("../../lib/powersync", () => ({
  powersync: {
    execute: (...args: unknown[]) => executeMock(...args)
  }
}));

import { registrarVentaParticular, anularVentaParticular } from "./ventaParticular";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const PROD_ID = "22222222-2222-4222-8222-222222222222";
const VENTA_ID = "33333333-3333-4333-8333-333333333333";

describe("ventaParticular", () => {
  beforeEach(() => {
    executeMock.mockReset();
    executeMock.mockResolvedValue({ rowsAffected: 1 });
  });

  it("registra un almuerzo particular con uuid_idempotente sin pedir datos personales", async () => {
    const id = await registrarVentaParticular(USER_ID, {
      tipoComida: "almuerzo",
      cantidad: 2,
      montoUnitario: 7000
    });

    expect(id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(executeMock).toHaveBeenCalledTimes(1);
    const [sql, params] = executeMock.mock.calls[0];
    expect(sql).toContain("insert into venta_particular");
    expect(params[1]).toBe("almuerzo");
    expect(params[2]).toBe(2);
    expect(params[3]).toBe(7000);
    expect(params[4]).toBeNull();
    expect(params[6]).toBe(USER_ID);
    expect(params[7]).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it("exige productoExtraId cuando tipoComida es colacion", async () => {
    await expect(
      registrarVentaParticular(USER_ID, {
        tipoComida: "colacion",
        cantidad: 1,
        montoUnitario: 3500
      })
    ).rejects.toThrow();
    expect(executeMock).not.toHaveBeenCalled();

    await registrarVentaParticular(USER_ID, {
      tipoComida: "colacion",
      cantidad: 1,
      montoUnitario: 3500,
      productoExtraId: PROD_ID
    });
    expect(executeMock).toHaveBeenCalledTimes(1);
  });

  it("anula de forma inmutable insertando fila compensatoria con venta_corregida_id", async () => {
    await expect(
      anularVentaParticular(
        USER_ID,
        {
          id: VENTA_ID,
          tipo_comida: "cena",
          cantidad: 1,
          monto_unitario: 15000,
          producto_extra_id: null
        },
        "  "
      )
    ).rejects.toThrow(/Indica brevemente/);

    const idAnulacion = await anularVentaParticular(
      USER_ID,
      {
        id: VENTA_ID,
        tipo_comida: "cena",
        cantidad: 1,
        monto_unitario: 15000,
        producto_extra_id: null
      },
      "Toque accidental"
    );

    expect(idAnulacion).toMatch(/^[0-9a-f-]{36}$/i);
    const [sql, params] = executeMock.mock.calls[0];
    expect(sql).toContain("insert into venta_particular");
    expect(sql).toContain("venta_corregida_id");
    expect(params[8]).toBe(VENTA_ID);
    expect(params[9]).toBe("Toque accidental");
  });
});
