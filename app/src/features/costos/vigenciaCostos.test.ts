import { describe, it, expect } from "vitest";
import {
  calcularVigenciaCostos,
  formatearFechaLargaEs,
  inicioSemanaLunesYMD
} from "./vigenciaCostos";

describe("vigenciaCostos — vigencia, margen provisional y recordatorio", () => {
  it("formatea la fecha al día en lenguaje simple", () => {
    expect(formatearFechaLargaEs("2026-11-30")).toBe("30 de noviembre");
    expect(formatearFechaLargaEs("2026-12-07")).toBe("7 de diciembre");
  });

  it("calcula el lunes de la semana en curso (incluyendo domingo)", () => {
    // 2026-12-07 es lunes; 2026-12-13 es domingo
    expect(inicioSemanaLunesYMD("2026-12-07")).toBe("2026-12-07");
    expect(inicioSemanaLunesYMD("2026-12-10")).toBe("2026-12-07");
    expect(inicioSemanaLunesYMD("2026-12-13")).toBe("2026-12-07");
  });

  it("a los 6 días sin compras: al día, sin recordatorio ni provisional", () => {
    const r = calcularVigenciaCostos({
      ultimaCompraFecha: "2026-12-01",
      ultimaDeclaracionHasta: null,
      hoyYmd: "2026-12-07"
    });
    expect(r.diasSinRegistrar).toBe(6);
    expect(r.mostrarRecordatorio).toBe(false);
    expect(r.esProvisional).toBe(false);
    expect(r.etiquetaFechaAlDia).toBe("Costos al día hasta el 1 de diciembre");
  });

  it("a los 7 días sin compras: muestra recordatorio pero aún no es provisional", () => {
    const r = calcularVigenciaCostos({
      ultimaCompraFecha: "2026-11-30",
      ultimaDeclaracionHasta: null,
      hoyYmd: "2026-12-07"
    });
    expect(r.diasSinRegistrar).toBe(7);
    expect(r.mostrarRecordatorio).toBe(true);
    expect(r.mensajeRecordatorio).toBe("Hace 7 días sin registrar compras");
    expect(r.esProvisional).toBe(false);
    expect(r.etiquetaFechaAlDia).toBe("Costos al día hasta el 30 de noviembre");
  });

  it("a los 14 días (límite de la quincena): sigue sin ser provisional; al día 15 pasa a gris Provisional", () => {
    const dia14 = calcularVigenciaCostos({
      ultimaCompraFecha: "2026-11-23",
      ultimaDeclaracionHasta: null,
      hoyYmd: "2026-12-07"
    });
    expect(dia14.diasSinRegistrar).toBe(14);
    expect(dia14.esProvisional).toBe(false);

    const dia15 = calcularVigenciaCostos({
      ultimaCompraFecha: "2026-11-22",
      ultimaDeclaracionHasta: null,
      hoyYmd: "2026-12-07"
    });
    expect(dia15.diasSinRegistrar).toBe(15);
    expect(dia15.esProvisional).toBe(true);
    expect(dia15.mostrarRecordatorio).toBe(true);
    expect(dia15.mensajeRecordatorio).toBe("Hace 15 días sin registrar compras");
  });

  it("declarar 'esta semana no hubo compras' saca el margen de Provisional y limpia el recordatorio", () => {
    const r = calcularVigenciaCostos({
      ultimaCompraFecha: "2026-11-10",
      ultimaDeclaracionHasta: "2026-12-07",
      hoyYmd: "2026-12-07"
    });
    expect(r.fechaAlDia).toBe("2026-12-07");
    expect(r.diasSinRegistrar).toBe(0);
    expect(r.esProvisional).toBe(false);
    expect(r.mostrarRecordatorio).toBe(false);
    expect(r.yaDeclaroEstaSemana).toBe(true);
  });

  it("una compra tardía con fecha reciente (ej. hace 3 días) devuelve el margen a vigente", () => {
    const r = calcularVigenciaCostos({
      ultimaCompraFecha: "2026-12-04",
      ultimaDeclaracionHasta: null,
      hoyYmd: "2026-12-07"
    });
    expect(r.diasSinRegistrar).toBe(3);
    expect(r.esProvisional).toBe(false);
    expect(r.mostrarRecordatorio).toBe(false);
    expect(r.etiquetaFechaAlDia).toBe("Costos al día hasta el 4 de diciembre");
  });

  it("sin compras ni declaraciones previas: es Provisional y muestra recordatorio", () => {
    const r = calcularVigenciaCostos({
      ultimaCompraFecha: null,
      ultimaDeclaracionHasta: null,
      hoyYmd: "2026-12-07"
    });
    expect(r.fechaAlDia).toBeNull();
    expect(r.esProvisional).toBe(true);
    expect(r.mostrarRecordatorio).toBe(true);
    expect(r.etiquetaFechaAlDia).toBe("Sin compras registradas todavía");
  });
});
