// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CierreMensualModal } from "./CierreMensualModal";

const mocks = vi.hoisted(() => ({
  buscarCierrePeriodo: vi.fn(),
  registrarCierreFacturacion: vi.fn(),
  conciliarPeriodo: vi.fn(),
  cierreMensual: {
    isLoading: false,
    estaCerrable: true,
    diasPendientes: [] as Array<{ fecha: string; tiposPendientes: string[] }>,
    diasSinCalcular: [] as Array<{ fecha: string; tiposPendientes: string[] }>,
    diasPorExplicar: [] as Array<{ fecha: string; tiposPendientes: string[] }>,
    headcountContratado: 10,
    totalDiasContrato: 30,
    tarifaPactadaDiaria: 40000,
    totalContratoCompleto: 12000000,
    colacionesDetalle: [],
    subtotalNeto: 12000000,
    montoIva: 2280000,
    totalFinalConIva: 14280000
  }
}));

vi.mock("@powersync/react", () => ({
  useQuery: () => ({ data: [{ vigencia_desde: "2026-01-01", vigencia_hasta: null }] })
}));

vi.mock("../../features/cierre/useCierreMensual", () => ({
  useCierreMensual: () => mocks.cierreMensual
}));

vi.mock("../../features/cierre/registrarCierreFacturacion", () => ({
  buscarCierrePeriodo: (...args: unknown[]) => mocks.buscarCierrePeriodo(...args),
  registrarCierreFacturacion: (...args: unknown[]) => mocks.registrarCierreFacturacion(...args)
}));

vi.mock("../../features/perfil/useConfigPension", () => ({
  useConfigPension: () => ({ config: { diasGraciaAnonimizacion: 7 } })
}));

vi.mock("../../lib/useUsuarioActual", () => ({
  useUsuarioActual: () => ({ id: "usr-admin-1", rol: "administradora", nombre: "María" })
}));

vi.mock("../../features/conciliacion/useConciliacion", () => ({
  conciliarPeriodo: (...args: unknown[]) => mocks.conciliarPeriodo(...args)
}));

vi.mock("../../features/reportes/generarPreFacturaPdf", () => ({
  descargarPreFacturaPdf: vi.fn()
}));

vi.mock("../../features/reportes/generarPlanillaExcel", () => ({
  descargarPlanillaExcel: vi.fn()
}));

vi.mock("../../lib/powersync", () => ({
  powersync: { getAll: vi.fn(async () => []) }
}));

describe("CierreMensualModal — diálogo de confirmación del cierre", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.buscarCierrePeriodo.mockResolvedValue(null);
    mocks.registrarCierreFacturacion.mockResolvedValue({
      id: "cierre-1",
      contrato_empresa_id: "cont-1",
      anio: 2026,
      mes: 12,
      total_facturado: 14280000,
      cerrado_por: "usr-admin-1",
      cerrado_at: "2026-12-09T12:00:00.000Z"
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("muestra el aviso 'Este cierre no se puede deshacer.' al abrir la confirmación y permite volver sin cerrar", async () => {
    render(
      <CierreMensualModal
        contratoEmpresaId="cont-1"
        razonSocialEmpresa="Minera Paposo SpA"
        onCerrar={() => {}}
      />
    );

    const btnAbrir = await screen.findByRole("button", { name: /Cerrar cobro de/i });
    fireEvent.click(btnAbrir);

    expect(screen.getByText("Este cierre no se puede deshacer.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Sí, cerrar cobro" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Volver" }));

    expect(screen.queryByText("Este cierre no se puede deshacer.")).not.toBeInTheDocument();
    expect(mocks.registrarCierreFacturacion).not.toHaveBeenCalled();
  });

  it("registra el cierre al confirmar y muestra el aviso de cobro cerrado", async () => {
    render(
      <CierreMensualModal
        contratoEmpresaId="cont-1"
        razonSocialEmpresa="Minera Paposo SpA"
        onCerrar={() => {}}
      />
    );

    const btnAbrir = await screen.findByRole("button", { name: /Cerrar cobro de/i });
    fireEvent.click(btnAbrir);
    fireEvent.click(screen.getByRole("button", { name: "Sí, cerrar cobro" }));

    await waitFor(() => {
      expect(mocks.registrarCierreFacturacion).toHaveBeenCalledWith(
        expect.objectContaining({
          contratoEmpresaId: "cont-1",
          totalFacturado: 14280000,
          cerradoPor: "usr-admin-1"
        })
      );
    });

    expect(await screen.findByText(/¡Cobro de .+ cerrado!/i)).toBeVisible();
  });

  it("bloquea PDF, Excel y el cierre mensual cuando aún hay días sin calcular o con descuadres sin justificar (HU-18/19/20)", async () => {
    mocks.cierreMensual.estaCerrable = false;
    mocks.cierreMensual.diasPendientes = [{ fecha: "2026-12-05", tiposPendientes: ["almuerzo"] }];
    mocks.cierreMensual.diasSinCalcular = [{ fecha: "2026-12-05", tiposPendientes: ["almuerzo"] }];
    mocks.cierreMensual.diasPorExplicar = [];

    render(
      <CierreMensualModal
        contratoEmpresaId="cont-1"
        razonSocialEmpresa="Minera Paposo SpA"
        onCerrar={() => {}}
      />
    );

    expect(screen.getByText(/Faltan 1 día por calcular/i)).toBeVisible();
    expect(screen.getByRole("button", { name: /Calcular 1 día faltante ahora/i })).toBeVisible();
    expect(screen.getByRole("button", { name: /Descargar cuenta en PDF/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Descargar Excel para contadora/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Cerrar cobro de/i })).toBeDisabled();
    expect(screen.getByText(/Cierre bloqueado/i)).toBeVisible();

    mocks.cierreMensual.estaCerrable = true;
    mocks.cierreMensual.diasPendientes = [];
    mocks.cierreMensual.diasSinCalcular = [];
  });

  it("distingue días ya calculados con diferencias sin explicar y permite saltar directo a esa fecha", async () => {
    const onIrAConciliacion = vi.fn();
    mocks.cierreMensual.estaCerrable = false;
    mocks.cierreMensual.diasPendientes = [{ fecha: "2026-12-09", tiposPendientes: ["desayuno", "almuerzo"] }];
    mocks.cierreMensual.diasSinCalcular = [];
    mocks.cierreMensual.diasPorExplicar = [{ fecha: "2026-12-09", tiposPendientes: ["desayuno", "almuerzo"] }];

    render(
      <CierreMensualModal
        contratoEmpresaId="cont-1"
        razonSocialEmpresa="Minera Paposo SpA"
        onCerrar={() => {}}
        onIrAConciliacion={onIrAConciliacion}
      />
    );

    expect(screen.getByText(/Hay 1 día con diferencias sin explicar/i)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Calcular .* ahora/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Ver días con diferencias/i }));
    fireEvent.click(screen.getByRole("button", { name: /2026-12-09/i }));
    expect(onIrAConciliacion).toHaveBeenCalledWith("2026-12-09");

    mocks.cierreMensual.estaCerrable = true;
    mocks.cierreMensual.diasPendientes = [];
    mocks.cierreMensual.diasPorExplicar = [];
  });

  it("nunca muestra el falso mensaje de conexión si falla el cálculo local del mes", async () => {
    mocks.cierreMensual.estaCerrable = false;
    mocks.cierreMensual.diasSinCalcular = [{ fecha: "2026-12-09", tiposPendientes: ["almuerzo"] }];
    mocks.conciliarPeriodo.mockRejectedValueOnce(new Error("No se encontró el contrato en este celular."));

    render(
      <CierreMensualModal
        contratoEmpresaId="cont-1"
        razonSocialEmpresa="Minera Paposo SpA"
        onCerrar={() => {}}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Calcular 1 día faltante ahora/i }));

    expect(await screen.findByText(/No se encontró el contrato en este celular/i)).toBeVisible();
    expect(screen.queryByText(/Revisa tu conexión/i)).not.toBeInTheDocument();

    mocks.cierreMensual.estaCerrable = true;
    mocks.cierreMensual.diasSinCalcular = [];
  });
});
