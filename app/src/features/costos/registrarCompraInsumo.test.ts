import { describe, it, expect, vi, beforeEach } from "vitest";

const { getOptional, execute } = vi.hoisted(() => ({
  getOptional: vi.fn(),
  execute: vi.fn().mockResolvedValue(undefined)
}));

vi.mock("../../lib/powersync", () => ({
  powersync: {
    writeTransaction: async (fn: (tx: { getOptional: typeof getOptional; execute: typeof execute }) => Promise<void>) =>
      fn({ getOptional, execute })
  }
}));

import {
  registrarCompraInsumo,
  detectarConflictoUnidad,
  FaltaFactorConversionError
} from "./registrarCompraInsumo";

describe("Conversión obligatoria a unidad_base (Fase 1 v2)", () => {
  beforeEach(() => {
    getOptional.mockReset();
    execute.mockReset().mockResolvedValue(undefined);
  });

  it("detectarConflictoUnidad sigue funcionando para avisos previos en UI", () => {
    const aviso = detectarConflictoUnidad("litro", "kg", "Aceite");
    expect(aviso).toContain("Aceite");
    expect(detectarConflictoUnidad("kg", " KG ", "Carne")).toBeNull();
    expect(detectarConflictoUnidad(null, "kg", "Carne")).toBeNull();
  });

  it("exige factor de conversión cuando el insumo existe y la unidad no tiene factor definido", async () => {
    getOptional
      .mockResolvedValueOnce({
        id: "insumo-aceite",
        cantidad_total: 10000,
        costo_promedio: 1,
        unidad_medida: "litro",
        unidad_base: "ml"
      })
      .mockResolvedValueOnce(null); // sin factor guardado en insumo_unidad_conversion

    await expect(
      registrarCompraInsumo({
        nombreInsumo: "Aceite",
        categoria: "abarrotes",
        unidadMedida: "bidón",
        montoTotal: 12000,
        cantidad: 2,
        registradoPor: "admin-1"
      })
    ).rejects.toBeInstanceOf(FaltaFactorConversionError);

    expect(execute).not.toHaveBeenCalled();
  });

  it("guarda el factor nuevo en insumo_unidad_conversion y convierte la compra a unidad_base", async () => {
    getOptional
      .mockResolvedValueOnce({
        id: "insumo-arroz",
        cantidad_total: 10000, // 10 kg en g
        costo_promedio: 1.5,   // $1.500 / kg = $1,5 / g
        unidad_medida: "kg",
        unidad_base: "g"
      })
      .mockResolvedValueOnce(null); // sin factor previo para "saco"

    const resultado = await registrarCompraInsumo({
      nombreInsumo: "Arroz",
      categoria: "abarrotes",
      unidadMedida: "saco",
      factorConversionNuevo: 25000, // 1 saco = 25.000 g (25 kg)
      montoTotal: 30000,
      cantidad: 1,
      registradoPor: "admin-1"
    });

    expect(resultado.unidadBase).toBe("g");
    expect(resultado.factorConversion).toBe(25000);
    expect(resultado.cantidadBase).toBe(25000);

    const insertFactor = execute.mock.calls.find(([sql]) =>
      /insert into insumo_unidad_conversion/i.test(sql)
    );
    expect(insertFactor).toBeDefined();

    const insertCompra = execute.mock.calls.find(([sql]) => /insert into compra_insumo/i.test(sql));
    expect(insertCompra).toBeDefined();
    expect(insertCompra![1]).toContain(25000); // cantidad en g
    expect(insertCompra![1]).toContain("saco");
  });

  it("convierte automáticamente unidades estándar (litro -> ml) y calcula PMP en unidad_base", async () => {
    getOptional
      .mockResolvedValueOnce({
        id: "insumo-aceite",
        cantidad_total: 10000, // 10 L en ml
        costo_promedio: 1,     // $1.000 / L = $1 / ml
        unidad_medida: "litro",
        unidad_base: "ml"
      })
      .mockResolvedValueOnce(null); // usa factor estándar 1000

    const resultado = await registrarCompraInsumo({
      nombreInsumo: "Aceite",
      categoria: "abarrotes",
      unidadMedida: "litro",
      montoTotal: 12000,
      cantidad: 10,
      registradoPor: "admin-1"
    });

    expect(resultado.unidadBase).toBe("ml");
    expect(resultado.cantidadBase).toBe(10000);
    expect(resultado.factorConversion).toBe(1000);
    expect(resultado.advertencias).toEqual([]);

    const updateInsumo = execute.mock.calls.find(([sql]) => /update insumo set/i.test(sql));
    expect(updateInsumo).toBeDefined();
    // (10000 * 1 + 12000) / 20000 = 1.1 $/ml ($1.100 / L)
    expect(updateInsumo![1][0]).toBe(20000);
    expect(updateInsumo![1][1]).toBeCloseTo(1.1, 4);
  });
});

describe("registrarCompraInsumo — detalle de comprobante (migración 0024)", () => {
  beforeEach(() => {
    getOptional.mockReset();
    execute.mockReset().mockResolvedValue(undefined);
  });

  it("registra el caso real de la boleta de combustible: proveedor, medio de pago y N° de comprobante, sin forzar un desglose de IVA que no cuadra", async () => {
    getOptional.mockResolvedValueOnce(null);

    await registrarCompraInsumo({
      nombreInsumo: "Diesel",
      categoria: "gas_combustible",
      unidadMedida: "litros",
      montoTotal: 15000,
      cantidad: 9.572,
      registradoPor: "admin-1",
      proveedor: "Estación de servicio Copec",
      medioPago: "tarjeta_debito",
      referenciaComprobante: "223505"
    });

    const insertCompra = execute.mock.calls.find(([sql]) => /insert into compra_insumo/i.test(sql));
    expect(insertCompra).toBeDefined();
    const [, params] = insertCompra!;
    expect(params).toContain("Estación de servicio Copec");
    expect(params).toContain("tarjeta_debito");
    expect(params).toContain("223505");
  });

  it("acepta un comprobante simple (no combustible) donde neto + IVA sí cuadra con el total", async () => {
    getOptional.mockResolvedValueOnce(null);

    await registrarCompraInsumo({
      nombreInsumo: "Arroz",
      categoria: "abarrotes",
      unidadMedida: "kg",
      montoTotal: 12000,
      cantidad: 10,
      registradoPor: "admin-1",
      proveedor: "Distribuidora Paposo",
      montoNeto: 10084,
      montoIva: 1916
    });

    const insertCompra = execute.mock.calls.find(([sql]) => /insert into compra_insumo/i.test(sql));
    const [, params] = insertCompra!;
    expect(params).toContain(10084);
    expect(params).toContain(1916);
  });

  it("rechaza un comprobante cuyo neto + IVA no cuadra con el total pagado", async () => {
    await expect(
      registrarCompraInsumo({
        nombreInsumo: "Diesel",
        categoria: "gas_combustible",
        unidadMedida: "litros",
        montoTotal: 15000,
        cantidad: 9.572,
        registradoPor: "admin-1",
        montoNeto: 10000,
        montoIva: 2687
      })
    ).rejects.toThrow(/no coincide/i);
    expect(execute).not.toHaveBeenCalled();
  });

  it("permite registrar una compra sin ningún dato de comprobante (caso común, sin boleta detallada)", async () => {
    getOptional.mockResolvedValueOnce(null);

    await registrarCompraInsumo({
      nombreInsumo: "Papas",
      categoria: "verduras",
      unidadMedida: "kg",
      montoTotal: 12000,
      cantidad: 20,
      registradoPor: "admin-1"
    });

    const insertCompra = execute.mock.calls.find(([sql]) => /insert into compra_insumo/i.test(sql));
    const [, params] = insertCompra!;
    expect(params.slice(-7)).toEqual([null, null, null, null, null, null, null]);
  });
});
