// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { ResultadoMargenAvanzado } from "../../features/costos/margenContratos";
import type { MetricasMargen } from "../../features/costos/types";

vi.mock("../../lib/powersync", () => ({
  powersync: { execute: vi.fn(), getAll: vi.fn() }
}));

vi.mock("../../features/costos/useVigenciaCostos", () => ({
  useVigenciaCostos: () => ({
    cargando: false,
    vigencia: {
      fechaAlDia: "2026-12-07",
      etiquetaFechaAlDia: "Costos al día hasta el 7 de diciembre",
      diasSinRegistrar: 0,
      esProvisional: false,
      mostrarRecordatorio: false,
      mensajeRecordatorio: null,
      yaDeclaroEstaSemana: false,
      semanaActualDesde: "2026-12-07",
      semanaActualHasta: "2026-12-07",
      textoConfirmacionSinCompras: "Confirmo que no compré nada hoy (7 de diciembre)."
    }
  })
}));

import { DashboardAdmin } from "./DashboardAdmin";

const MARGEN_AVANZADO_MOCK: ResultadoMargenAvanzado = {
  desgloseMetodos: {
    racionesTotales: 96,
    racionesPorReceta: 96,
    racionesPorRendimiento: 0,
    racionesPorSupuesto: 0,
    pctPorReceta: 100,
    pctPorRendimiento: 0,
    pctPorSupuesto: 0,
    costoServidoTotal: 288000,
    costoPromedioPorRacion: 3000,
    etiquetaResumen: "100% por receta",
    insumosSinPrecioEnRecetas: []
  },
  confiabilidad: "alta",
  motivoConfiabilidad: "Cobertura completa de recetas y conteo reciente.",
  costosIndirectosReal: 120000,
  costosIndirectosProyectados: 900000,
  ingresosDevengadosTotal: 1000000,
  costoRealTotal: 408000,
  margenRealMonto: 592000,
  margenRealPct: 59,
  estadoSemaforoReal: "verde",
  ingresosProyectadosMes: 7500000,
  costoProyectadoMes: 3060000,
  margenProyectadoMonto: 4440000,
  margenProyectadoPct: 59,
  estadoSemaforoProyectado: "verde",
  costoDiarioPorPersona: 7600,
  tarifaMinimaSugerida: 10857,
  contratos: [
    {
      contratoId: "ctr-norte",
      razonSocial: "Minera Norte SpA",
      headcount: 10,
      tarifaConvenida: 25000,
      diasActivosHastaHoy: 4,
      personasDiaHastaHoy: 40,
      racionesContratadasHastaHoy: 120,
      racionesServidas: 96,
      racionesNoConsumidas: 24,
      ingresoDevengado: 1000000,
      ingresoPorNoConsumidos: 200000,
      costoRacionesServidas: 288000,
      indirectosAsignados: 120000,
      costoTotal: 408000,
      margenMonto: 592000,
      margenPct: 59,
      estadoSemaforo: "verde",
      tarifaBajoMinimo: false
    }
  ],
  turistas: {
    nochesHastaHoy: 0,
    nochesMes: 0,
    tarifaBaseNoche: 15000,
    ingresoDevengado: 0,
    ingresoMes: 0,
    estado: "parcial",
    nota: "El costo de comidas de turistas no está incluido; este margen es parcial."
  },
  totalIngresoPorNoConsumidos: 200000
};

const METRICAS_CAPA_A_MOCK: MetricasMargen = {
  ingresosTotales: 7500000,
  costosTotales: 3060000,
  margenNetoMonto: 4440000,
  margenPorcentaje: 59,
  estadoSemaforo: "verde",
  costoDiarioTrabajador: 7600,
  tarifaMinimaSugerida: 10857,
  totalComprasPeriodo: 8,
  recomendacion: "Todos los contratos cubren la tarifa mínima sugerida.",
  ingresosDevengados: 1000000,
  comprasALaFecha: 408000,
  diasTranscurridos: 4,
  totalDiasMes: 30,
  personasDiaMes: 300,
  personasDiaHastaHoy: 40,
  costoDiarioEsEstimado: false,
  costoPorRacion: 3000,
  racionesCompradas: 0,
  racionesServidas: 96,
  camasNocheServidas: 40,
  stockRacionesEstimado: -96,
  valorStockEstimado: -288000,
  costoServido: 288000,
  racionesPorDia: 24,
  coberturaDias: null,
  hayDescuadreStock: true,
  confiabilidadCostoRacion: "buena",
  porcentajeComprasConRendimiento: 0.8,
  costoNoRacionALaFecha: 120000,
  costoRealALaFecha: 408000,
  margenRealMonto: 592000,
  margenRealPorcentaje: 59,
  margenRealDisponible: true,
  estadoSemaforoReal: "verde"
};

vi.mock("./useDashboardAdminMetricas", () => ({
  useDashboardAdminMetricas: () => ({
    margenAvanzado: MARGEN_AVANZADO_MOCK,
    metricasMargen: METRICAS_CAPA_A_MOCK,
    metricasConciliacion: {
      tasaConciliacion: 90,
      totalRegistros: 10,
      conciliados: 9,
      pendientesJustificar: 1,
      racionesServidas: 96,
      racionesEsperadas: 120,
      diasConDescuadre: ["2026-11-04"],
      diasSinDiferencias: 3,
      totalDiasConciliados: 4
    },
    metricasOcupacion: {
      totalHabitaciones: 8,
      ocupadas: 6,
      disponibles: 2,
      enMantencion: 0,
      ocupadasEmpresa: 5,
      ocupadasTurista: 1,
      porcentajeOcupacion: 75
    },
    diasSemana: [],
    matrizRackSemanal: {},
    piezas: []
  })
}));

vi.mock("../../features/costos/useStockInsumos", () => ({
  useStockInsumos: () => ({
    filas: [],
    insumosEnAlerta: [],
    haySugerenciasReceta: false,
    resumenConsumo: {
      porInsumo: new Map(),
      porInsumoYDia: new Map(),
      racionesSinPlatoEfectivo: 0,
      totalRacionesEvaluadas: 96,
      porcentajeCoberturaRecetas: 100,
      diasSinMenu: 0
    }
  })
}));

vi.mock("../../features/costos/useUmbralesCostos", () => ({
  useInterruptoresCostos: () => ({
    interruptores: { recetasHabilitado: true, comprasEncargadaHabilitado: false },
    cambiarInterruptor: vi.fn()
  }),
  useUmbralesCostos: () => ({
    umbrales: {
      margenObjetivoPct: 30,
      margenRojoPct: 15,
      supuestoCostoDiario: 6000,
      varianzaAmarillaPct: 10,
      varianzaRojaPct: 20,
      diasCoberturaAlerta: 3
    },
    guardar: vi.fn(),
    restaurarDefectos: vi.fn()
  }),
  UMBRALES_COSTOS_DEFAULT: {
    margenObjetivoPct: 30,
    margenRojoPct: 15,
    supuestoCostoDiario: 6000,
    varianzaAmarillaPct: 10,
    varianzaRojaPct: 20,
    diasCoberturaAlerta: 3
  }
}));

vi.mock("../../features/costos/useConteoStock", () => ({
  useConteoStockHabilitado: () => ({ habilitado: false })
}));

describe("Coherencia Resumen del mes vs Ver detalle de costos (fuente única de verdad)", () => {
  afterEach(() => cleanup());

  it("muestra exactamente las mismas cifras de ganancia, cobrado y gastado en Resumen y en Detalle", () => {
    render(
      <DashboardAdmin
        usuarioId="admin-1"
        onIrAConciliacion={vi.fn()}
        onIrAEmpresas={vi.fn()}
        onIrACalendario={vi.fn()}
        onIrACostos={vi.fn()}
      />
    );

    const resumenMargen = screen.getByTestId("resumen-margen-real").textContent;
    const resumenIngresos = screen.getByTestId("resumen-ingresos-real").textContent;
    const resumenCosto = screen.getByTestId("resumen-costo-real").textContent;

    expect(resumenMargen).toBe("$592.000");
    expect(resumenIngresos).toBe("$1.000.000");
    expect(resumenCosto).toBe("$408.000");

    // Abrir pantalla secundaria "Ver detalle de costos"
    fireEvent.click(screen.getByRole("button", { name: /Ver detalle de costos/i }));

    // Las cifras del Detalle DEBEN coincidir exactamente con las del Resumen
    expect(screen.getByTestId("detalle-margen-real").textContent).toBe(resumenMargen);
    expect(screen.getByTestId("detalle-ingresos-real").textContent).toBe(resumenIngresos);
    expect(screen.getByTestId("detalle-costo-real").textContent).toBe(resumenCosto);

    // Tarifa mínima proyectada de Fase 4 ($10.857) y Despensa sin raciones negativas
    expect(screen.getByText("$10.857")).toBeInTheDocument();
    expect(
      screen.getByText("Se sirvió más de lo que se registró como comprado")
    ).toBeInTheDocument();
    expect(screen.queryByText("-96 raciones")).not.toBeInTheDocument();
  });

  it("el Resumen principal evita jerga técnica, oculta 'Se acaba pronto' vacío y abre detalle al tocar empresa", () => {
    const { container } = render(
      <DashboardAdmin
        usuarioId="admin-1"
        onIrAConciliacion={vi.fn()}
        onIrAEmpresas={vi.fn()}
        onIrACalendario={vi.fn()}
        onIrACostos={vi.fn()}
      />
    );

    const texto = container.textContent ?? "";
    expect(texto).not.toMatch(/rendimiento/i);
    expect(texto).not.toMatch(/calibraci[oó]n/i);
    expect(texto).not.toMatch(/indirectos/i);
    expect(texto).not.toMatch(/devengado/i);
    expect(texto).not.toMatch(/varianza/i);
    expect(texto).not.toMatch(/Por validar/i);

    // Sin insumos críticos, el bloque "Se acaba pronto" no aparece
    expect(screen.queryByText("Se acaba pronto")).not.toBeInTheDocument();

    // Tocar empresa abre su detalle con ingreso por no consumidos
    fireEvent.click(screen.getByRole("button", { name: /Minera Norte SpA/i }));
    expect(screen.getByText("Ingreso por contratados que no consumieron")).toBeInTheDocument();
    expect(screen.getByText("$200.000")).toBeInTheDocument();
  });
});
