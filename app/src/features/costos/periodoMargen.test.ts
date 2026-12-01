import { describe, it, expect } from "vitest";
import { diasActivosEnVentana, obtenerRangoMesActual } from "./periodoMargen";

describe("diasActivosEnVentana", () => {
  const MES_DESDE = "2026-11-01";
  const MES_HASTA = "2026-11-30";

  it("cuenta el mes completo para un contrato vigente de punta a punta", () => {
    expect(diasActivosEnVentana("2026-01-01", null, MES_DESDE, MES_HASTA)).toBe(30);
  });

  it("cuenta ambos extremos incluidos", () => {
    // Del 1 al 15 son 15 días, no 14.
    expect(diasActivosEnVentana("2026-11-01", "2026-11-15", MES_DESDE, MES_HASTA)).toBe(15);
  });

  it("recorta el inicio cuando el contrato empieza a mitad de mes", () => {
    expect(diasActivosEnVentana("2026-11-25", null, MES_DESDE, MES_HASTA)).toBe(6); // 25..30
  });

  it("devuelve 0, no 1, cuando el contrato todavía no empieza en la ventana", () => {
    // Clave del error (b): la versión anterior forzaba un mínimo de 1
    // día con Math.max(1, ...), así que un contrato que parte el 25
    // aportaba ingresos y persona-días al corte del día 10.
    expect(diasActivosEnVentana("2026-11-25", null, MES_DESDE, "2026-11-10")).toBe(0);
  });

  it("devuelve 0 cuando el contrato ya terminó antes de la ventana", () => {
    expect(diasActivosEnVentana("2026-09-01", "2026-10-15", MES_DESDE, MES_HASTA)).toBe(0);
  });

  it("cuenta 1 el día exacto en que empieza y termina el contrato", () => {
    expect(diasActivosEnVentana("2026-11-10", "2026-11-10", MES_DESDE, MES_HASTA)).toBe(1);
  });

  it("respeta la ventana a la fecha para un contrato abierto", () => {
    expect(diasActivosEnVentana("2026-11-01", null, MES_DESDE, "2026-11-10")).toBe(10);
  });
});

describe("obtenerRangoMesActual", () => {
  it("arma el mes completo y los días transcurridos a partir de hoy", () => {
    const r = obtenerRangoMesActual("2026-11-10");
    expect(r.primerDia).toBe("2026-11-01");
    expect(r.ultimoDia).toBe("2026-11-30");
    expect(r.hoyEnMes).toBe("2026-11-10");
    expect(r.totalDiasMes).toBe(30);
    expect(r.diasTranscurridos).toBe(10);
  });

  it("cuenta 1 día transcurrido el primer día del mes", () => {
    const r = obtenerRangoMesActual("2026-11-01");
    expect(r.diasTranscurridos).toBe(1);
  });

  it("resuelve febrero bisiesto sin tabla de días por mes", () => {
    const r = obtenerRangoMesActual("2028-02-15");
    expect(r.ultimoDia).toBe("2028-02-29");
    expect(r.totalDiasMes).toBe(29);
  });

  it("el último día del mes tiene tantos días transcurridos como el mes", () => {
    const r = obtenerRangoMesActual("2026-12-31");
    expect(r.diasTranscurridos).toBe(31);
    expect(r.totalDiasMes).toBe(31);
  });
});
