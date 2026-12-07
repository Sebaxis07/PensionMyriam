// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { FichaTrabajadorModal } from "./FichaTrabajadorModal";

vi.mock("../../features/nomina/useFichaTrabajador", () => ({
  useFichaTrabajador: () => ({
    cargando: false,
    ficha: {
      id: "trab-1",
      nombre: "Pedro Almonte",
      rut: "12.345.678-9",
      anonimizado_at: null,
      cama_id: "cama-1",
      habitacion_numero: 3,
      habitacion_estado: "ocupada",
      cama_numero: 1,
      contrato_empresa_id: "cont-1",
      empresa_razon_social: "Minera Norte SpA",
      vigencia_desde: "2026-12-01",
      vigencia_hasta: "2026-12-31",
      headcount: 10,
      tarifa_convenida: 42000,
      incluye_desayuno: 1,
      incluye_almuerzo: 1,
      incluye_cena: 1,
      reserva_fecha_inicio: "2026-12-01",
      reserva_fecha_fin: "2026-12-31",
      alojado_ahora: 1
    },
    resumenConsumos: {
      esteMes: {
        desayuno: 5,
        almuerzo: 4,
        cena: 3,
        colacion: 1,
        cama_noche: 5,
        totalComidas: 13
      },
      todoContrato: {
        desayuno: 12,
        almuerzo: 10,
        cena: 9,
        colacion: 2,
        cama_noche: 12,
        totalComidas: 33
      },
      historialDiario: [
        {
          fechaYmd: "2026-12-06",
          items: [
            { tipo: "desayuno", etiqueta: "Desayuno" },
            { tipo: "almuerzo", etiqueta: "Almuerzo" }
          ]
        }
      ]
    }
  })
}));

afterEach(() => cleanup());

describe("FichaTrabajadorModal", () => {
  it("muestra pieza/cama, contrato y consumos con cambio entre Este mes y Todo", () => {
    const onCambiarPieza = vi.fn();
    render(
      <FichaTrabajadorModal
        trabajadorId="trab-1"
        onCerrar={vi.fn()}
        onCambiarPieza={onCambiarPieza}
        onQuitarPieza={vi.fn()}
        onEliminarTrabajador={vi.fn()}
      />
    );

    expect(screen.getByText("Pedro Almonte")).toBeInTheDocument();
    expect(screen.getByText(/Pieza #3 · Cama 1/)).toBeInTheDocument();
    expect(screen.getByText("Alojado ahora")).toBeInTheDocument();
    expect(screen.getByText("Minera Norte SpA")).toBeInTheDocument();
    expect(screen.getByText("$42.000/día")).toBeInTheDocument();

    // Conteos de este mes
    expect(screen.getByText("Desayunos")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument(); // 4 almuerzos este mes

    // Cambiar a Todo el contrato
    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    expect(screen.getByText("10")).toBeInTheDocument(); // 10 almuerzos totales

    // Desplegar detalle diario
    fireEvent.click(screen.getByRole("button", { name: /Ver detalle por día/i }));
    expect(screen.getByText("06/12/2026")).toBeInTheDocument();
    expect(screen.getByText("Desayuno, Almuerzo")).toBeInTheDocument();

    // Acción cambiar pieza
    fireEvent.click(screen.getByRole("button", { name: "Cambiar pieza" }));
    expect(onCambiarPieza).toHaveBeenCalledTimes(1);
  });
});
