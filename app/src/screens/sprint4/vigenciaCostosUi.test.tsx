// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { TarjetaTarifaSugerida } from "./TarjetaTarifaSugerida";
import { GraficoTacometroMargen } from "./GraficoTacometroMargen";
import { TarjetaDespensaEstimada } from "./TarjetaDespensaEstimada";
import { BotonSinComprasSemana } from "./BotonSinComprasSemana";
import { calcularVigenciaCostos } from "../../features/costos/vigenciaCostos";
import type { MetricasMargen } from "../../features/costos/types";

const mockRegistrarSemanaSinCompras = vi.fn();

vi.mock("../../features/costos/declaracionSinCompras", () => ({
  registrarSemanaSinCompras: (...args: unknown[]) => mockRegistrarSemanaSinCompras(...args)
}));

afterEach(() => {
  cleanup();
  mockRegistrarSemanaSinCompras.mockReset();
});

const METRICAS_BASE: MetricasMargen = {
  ingresosTotales: 2000000,
  costosTotales: 1000000,
  margenNetoMonto: 1000000,
  margenPorcentaje: 50,
  estadoSemaforo: "verde",
  costoDiarioTrabajador: 15000,
  tarifaMinimaSugerida: 21429,
  totalComprasPeriodo: 2,
  recomendacion: "Bien",
  ingresosDevengados: 1000000,
  comprasALaFecha: 500000,
  diasTranscurridos: 15,
  totalDiasMes: 30,
  personasDiaMes: 60,
  personasDiaHastaHoy: 30,
  costoDiarioEsEstimado: false,
  costoPorRacion: 2500,
  racionesCompradas: 40,
  racionesServidas: 65,
  camasNocheServidas: 30,
  stockRacionesEstimado: -25,
  valorStockEstimado: 0,
  costoServido: 162500,
  racionesPorDia: 4,
  coberturaDias: 0,
  hayDescuadreStock: true,
  confiabilidadCostoRacion: "parcial",
  porcentajeComprasConRendimiento: 1,
  costoNoRacionALaFecha: 50000,
  costoRealALaFecha: 212500,
  margenRealMonto: 787500,
  margenRealPorcentaje: 79,
  margenRealDisponible: true,
  estadoSemaforoReal: "verde"
};

describe("UI de vigencia de costos, margen provisional y stock negativo", () => {
  it("oculta la tarifa mínima sugerida cuando el margen es Provisional", () => {
    render(
      <TarjetaTarifaSugerida
        metricas={METRICAS_BASE}
        esProvisional={true}
        etiquetaFechaAlDia="Costos al día hasta el 15 de noviembre"
      />
    );
    expect(screen.getByText(/No confiable · Provisional/i)).toBeInTheDocument();
    expect(screen.getByText(/Costos al día hasta el 15 de noviembre/i)).toBeInTheDocument();
    expect(screen.queryByText(/21\.429/)).not.toBeInTheDocument();
  });

  it("muestra el semáforo en gris Provisional y la fecha al día en GraficoTacometroMargen", () => {
    render(
      <GraficoTacometroMargen
        margenPorcentaje={52}
        estadoSemaforo="verde"
        ingresosTotales={2000000}
        costosTotales={960000}
        esProvisional={true}
        etiquetaFechaAlDia="Costos al día hasta el 30 de noviembre"
      />
    );
    expect(screen.getByText("Provisional")).toBeInTheDocument();
    expect(screen.getByText("Costos al día hasta el 30 de noviembre")).toBeInTheDocument();
    expect(screen.queryByText("Ganancia sana")).not.toBeInTheDocument();
  });

  it("avisa objetivamente en TarjetaDespensaEstimada cuando se sirvió más de lo comprado", () => {
    render(<TarjetaDespensaEstimada metricas={METRICAS_BASE} />);
    expect(
      screen.getByText("Se sirvió más de lo que se registró como comprado")
    ).toBeInTheDocument();
  });

  it("BotonSinComprasSemana exige confirmación explícita antes de guardar", async () => {
    mockRegistrarSemanaSinCompras.mockResolvedValue({
      id: "decl-1",
      fechaDesde: "2026-12-07",
      fechaHasta: "2026-12-10"
    });
    const vigencia = calcularVigenciaCostos({
      ultimaCompraFecha: "2026-11-20",
      ultimaDeclaracionHasta: null,
      hoyYmd: "2026-12-10"
    });

    render(<BotonSinComprasSemana usuarioId="admin-1" vigencia={vigencia} />);
    fireEvent.click(screen.getByRole("button", { name: "Esta semana no hubo compras" }));

    expect(
      screen.getByText(/Confirmo que no compré nada del lunes 7 de diciembre a hoy/i)
    ).toBeInTheDocument();
    expect(mockRegistrarSemanaSinCompras).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Sí, confirmar que no compré/i }));
    await waitFor(() => {
      expect(mockRegistrarSemanaSinCompras).toHaveBeenCalledWith("admin-1", "2026-12-10");
    });
  });
});
