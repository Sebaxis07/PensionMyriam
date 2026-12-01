import { describe, expect, it } from "vitest";
import { calcularResumenCorporativo } from "./calculoCorporativo";
import {
  construirDocPreFacturaCorporativa,
  construirLibroExcelCorporativo
} from "./exportarReportes";
import type { ContratoEmpresa, Empresa } from "../lib/tipos";

describe("exportarReportes", () => {
  const empresa: Empresa = {
    id: "e1",
    razon_social: "Minera Norte SpA",
    rut: "76.543.210-K",
    contacto: "contacto@mineranorte.cl",
    created_at: "2026-11-01T00:00:00Z"
  };

  const contrato: ContratoEmpresa = {
    id: "c1",
    empresa_id: "e1",
    vigencia_desde: "2026-11-01",
    vigencia_hasta: null,
    headcount: 20,
    tarifa_convenida: 35000,
    incluye_desayuno: true,
    incluye_almuerzo: true,
    incluye_cena: true,
    condicion_tributaria: "neto",
    creado_por: "u1",
    created_at: "2026-11-01T00:00:00Z"
  };

  it("construye el libro Excel corporativo con sus 3 hojas y montos correctos", async () => {
    const resumen = calcularResumenCorporativo({
      rango: { desde: "2026-11-23", hasta: "2026-11-29" },
      contratos: [contrato],
      trabajadores: [],
      consumos: [],
      productosExtra: [],
      conciliaciones: [],
      justificaciones: []
    });

    const wb = await construirLibroExcelCorporativo({
      empresa,
      resumen,
      consumos: [],
      trabajadores: [],
      productosExtra: []
    });

    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Resumen Corporativo",
      "Libro de Consumos",
      "Auditoría de Descuadres"
    ]);
    const wsResumen = wb.getWorksheet("Resumen Corporativo");
    expect(wsResumen?.getRow(5).getCell(6).value).toBe(20 * 35000 * 7);
  });

  it("genera definición pdfmake válida para la Pre-Factura Corporativa", () => {
    const resumen = calcularResumenCorporativo({
      rango: { desde: "2026-11-23", hasta: "2026-11-29" },
      contratos: [contrato],
      trabajadores: [],
      consumos: [],
      productosExtra: [],
      conciliaciones: [],
      justificaciones: []
    });

    const doc = construirDocPreFacturaCorporativa({
      empresa,
      resumen,
      consumos: [],
      trabajadores: [],
      productosExtra: []
    });

    expect(doc.pageSize).toBe("LETTER");
    expect(Array.isArray(doc.content)).toBe(true);
    expect(JSON.stringify(doc.content)).toContain("Minera Norte SpA");
  });
});
