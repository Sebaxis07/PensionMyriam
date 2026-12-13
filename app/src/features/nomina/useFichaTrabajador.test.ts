import { describe, it, expect } from "vitest";
import { resumirConsumosTrabajador, type ConsumoTrabajadorRow } from "./useFichaTrabajador";

describe("resumirConsumosTrabajador", () => {
  it("separa consumos del mes actual vs todo el contrato y agrupa por fecha local descendente", () => {
    const consumos: ConsumoTrabajadorRow[] = [
      { id: "1", tipo_consumo: "desayuno", fecha_hora: "2026-12-06T12:00:00Z" },
      { id: "2", tipo_consumo: "almuerzo", fecha_hora: "2026-12-06T16:30:00Z" },
      {
        id: "3",
        tipo_consumo: "colacion",
        fecha_hora: "2026-12-06T20:00:00Z",
        producto_extra_nombre: "Sandwich de ave"
      },
      { id: "4", tipo_consumo: "cama_noche", fecha_hora: "2026-12-06T07:00:00Z" },
      // Mes anterior
      { id: "5", tipo_consumo: "cena", fecha_hora: "2026-11-28T23:00:00Z" },
      { id: "6", tipo_consumo: "cama_noche", fecha_hora: "2026-11-28T07:00:00Z" }
    ];

    const res = resumirConsumosTrabajador(consumos, "2026-12");

    expect(res.esteMes).toEqual({
      desayuno: 1,
      almuerzo: 1,
      cena: 0,
      colacion: 1,
      cama_noche: 1,
      totalComidas: 3
    });

    expect(res.todoContrato).toEqual({
      desayuno: 1,
      almuerzo: 1,
      cena: 1,
      colacion: 1,
      cama_noche: 2,
      totalComidas: 4
    });

    expect(res.historialDiario).toHaveLength(2);
    expect(res.historialDiario[0].fechaYmd).toBe("2026-12-06");
    expect(res.historialDiario[0].items.map((i) => i.etiqueta)).toContain(
      "Colación (Sandwich de ave)"
    );
    expect(res.historialDiario[1].fechaYmd).toBe("2026-11-28");
  });

  it("retorna contadores en cero cuando el trabajador no tiene consumos", () => {
    const res = resumirConsumosTrabajador([], "2026-12");
    expect(res.esteMes.totalComidas).toBe(0);
    expect(res.todoContrato.cama_noche).toBe(0);
    expect(res.historialDiario).toEqual([]);
  });
});
