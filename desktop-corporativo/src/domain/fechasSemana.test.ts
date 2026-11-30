import { describe, expect, it } from "vitest";
import {
  desplazarSemana,
  extraerFechaSantiago,
  formatearEtiquetaRango,
  listarDiasRango,
  numeroSemanaIso,
  obtenerRangoPorPreset,
  rangoFechasAIsoSantiago,
  rangoSemanaDesdeFecha
} from "./fechasSemana";

describe("fechasSemana (America/Santiago)", () => {
  it("calcula correctamente lunes a domingo para cualquier día de la semana", () => {
    // 2026-11-29 es domingo -> semana del lunes 23 al domingo 29 de noviembre
    expect(rangoSemanaDesdeFecha("2026-11-29")).toEqual({
      desde: "2026-11-23",
      hasta: "2026-11-29"
    });
    // 2026-11-25 es miércoles -> misma semana
    expect(rangoSemanaDesdeFecha("2026-11-25")).toEqual({
      desde: "2026-11-23",
      hasta: "2026-11-29"
    });
  });

  it("navega semanas hacia atrás y adelante", () => {
    const sem = { desde: "2026-11-23", hasta: "2026-11-29" };
    expect(desplazarSemana(sem, -1)).toEqual({
      desde: "2026-11-16",
      hasta: "2026-11-22"
    });
    expect(desplazarSemana(sem, 1)).toEqual({
      desde: "2026-11-30",
      hasta: "2026-12-06"
    });
  });

  it("calcula número de semana ISO y etiqueta legible", () => {
    expect(numeroSemanaIso("2026-11-23")).toBe(48);
    expect(formatearEtiquetaRango({ desde: "2026-11-23", hasta: "2026-11-29" })).toContain(
      "Semana 48"
    );
  });

  it("calcula presets de mes actual y mes anterior correctamente", () => {
    expect(obtenerRangoPorPreset("mes_actual", "2026-11-15")).toEqual({
      desde: "2026-11-01",
      hasta: "2026-11-30"
    });
    expect(obtenerRangoPorPreset("mes_anterior", "2026-01-10")).toEqual({
      desde: "2025-12-01",
      hasta: "2025-12-31"
    });
  });

  it("extrae fecha local en America/Santiago sin desfase UTC nocturno", () => {
    // 2026-11-30T01:30:00Z en Santiago (-03:00) sigue siendo 2026-11-29 22:30
    expect(extraerFechaSantiago("2026-11-30T01:30:00Z")).toBe("2026-11-29");
  });

  it("convierte rango de fechas a ISO con offset exacto de Santiago", () => {
    const iso = rangoFechasAIsoSantiago("2026-11-23", "2026-11-29");
    expect(iso.inicioIso).toBe("2026-11-23T00:00:00.000-03:00");
    expect(iso.finIso).toBe("2026-11-29T23:59:59.999-03:00");
    expect(listarDiasRango("2026-11-23", "2026-11-29")).toHaveLength(7);
  });
});
