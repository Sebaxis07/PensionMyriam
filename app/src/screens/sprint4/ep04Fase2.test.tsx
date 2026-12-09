// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { CostoRealMedido } from "../../features/costos/consumoRealInsumo";
import type { InsumoAContar } from "../../features/costos/useConteoStock";

const mockUseConteoSemanal = vi.fn();
const mockRegistrarConteoSemanal = vi.fn();
const mockUseConfigConteoInsumos = vi.fn();
const mockAgregarInsumoAConteo = vi.fn();
const mockActualizarConteoInsumo = vi.fn();

vi.mock("../../features/costos/useConteoStock", () => ({
  useConteoSemanal: () => mockUseConteoSemanal(),
  useCostoRealMedido: vi.fn(),
  useConteoStockHabilitado: () => ({ habilitado: true, cambiar: vi.fn() })
}));

vi.mock("../../features/costos/registrarMovimientoStock", () => ({
  registrarConteoSemanal: (...args: unknown[]) => mockRegistrarConteoSemanal(...args)
}));

vi.mock("../../features/costos/configurarConteoInsumos", () => ({
  useConfigConteoInsumos: () => mockUseConfigConteoInsumos(),
  agregarInsumoAConteo: (...args: unknown[]) => mockAgregarInsumoAConteo(...args),
  actualizarConteoInsumo: (...args: unknown[]) => mockActualizarConteoInsumo(...args)
}));

import { ConteoSemanalScreen } from "./ConteoSemanalScreen";
import { TarjetaCostoRealMedido } from "./TarjetaCostoRealMedido";
import { ConfigurarConteoModal } from "./ConfigurarConteoModal";

const INSUMOS_MOCK: InsumoAContar[] = [
  {
    insumoId: "11111111-1111-1111-1111-111111111111",
    nombre: "Carne de vacuno",
    unidad: "kg",
    ultimaFecha: "2026-11-15",
    ultimaCantidad: 12,
    diasDesdeUltimoConteo: 9,
    toca: true
  },
  {
    insumoId: "22222222-2222-2222-2222-222222222222",
    nombre: "Arroz",
    unidad: "kg",
    ultimaFecha: "2026-11-15",
    ultimaCantidad: 25,
    diasDesdeUltimoConteo: 9,
    toca: true
  },
  {
    insumoId: "33333333-3333-3333-3333-333333333333",
    nombre: "Aceite",
    unidad: "litros",
    ultimaFecha: "2026-11-22",
    ultimaCantidad: 8,
    diasDesdeUltimoConteo: 2,
    toca: false
  }
];

const MEDIDO_BASE: CostoRealMedido = {
  mediciones: [
    {
      insumoId: "11111111-1111-1111-1111-111111111111",
      nombre: "Carne de vacuno",
      unidad: "kg",
      medible: true,
      fechaDesde: "2026-11-10",
      fechaHasta: "2026-11-17",
      diasVentana: 7,
      consumoReal: 20,
      costoRealMedido: 160000,
      rendimientoReal: 7,
      rendimientoDeclarado: 4,
      hayInconsistencia: false
    }
  ],
  insumosMedidos: 1,
  insumosPendientes: 0,
  ventanaDesde: "2026-11-10",
  ventanaHasta: "2026-11-17",
  ventanasDesalineadas: false,
  costoRealMedidoTotal: 160000,
  costoRealPorRacion: 1143,
  costoEstimadoComparable: 180000,
  coberturaGasto: 0.72,
  varianza: {
    costoReal: 160000,
    costoTeorico: 180000,
    varianzaMonto: -20000,
    varianzaPorcentaje: -11.1
  },
  estadoVarianza: "amarillo",
  mensaje:
    "El consumo medido salió 11,1% más bajo que lo estimado; conviene revisar el rendimiento anotado o los conteos."
};

describe("EP-04 Fase 2 (10.1) — ConteoSemanalScreen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRegistrarConteoSemanal.mockResolvedValue(["id-1"]);
    mockUseConfigConteoInsumos.mockReturnValue({
      activos: [],
      inactivos: [],
      sugeridos: [],
      todosDisponibles: [],
      siguienteOrden: 1
    });
  });

  afterEach(() => cleanup());

  it("muestra sinListaDefinida sin campos y sin cifras de dinero; Admin ve botón de configurar", () => {
    mockUseConteoSemanal.mockReturnValue({
      insumos: [],
      isLoading: false,
      tocaContar: false,
      pendientes: 0,
      diasDelMasAtrasado: null,
      nuncaSeHaContado: false,
      sinListaDefinida: true
    });

    const { container, rerender } = render(
      <ConteoSemanalScreen usuarioId="u-enc" esAdmin={false} />
    );

    expect(
      screen.getByText("Todavía no se han elegido qué productos contar.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Elegir productos/i })).not.toBeInTheDocument();
    expect(container.textContent).not.toContain("$");

    rerender(<ConteoSemanalScreen usuarioId="u-adm" esAdmin={true} />);
    expect(screen.getByRole("button", { name: /^Elegir productos para contar$/i })).toBeInTheDocument();
  });

  it("muestra aviso de primer conteo cuando nuncaSeHaContado es true", () => {
    mockUseConteoSemanal.mockReturnValue({
      insumos: INSUMOS_MOCK.map((i) => ({ ...i, ultimaFecha: null, ultimaCantidad: null })),
      isLoading: false,
      tocaContar: true,
      pendientes: 3,
      diasDelMasAtrasado: null,
      nuncaSeHaContado: true,
      sinListaDefinida: false
    });

    render(<ConteoSemanalScreen usuarioId="u-enc" esAdmin={false} />);

    expect(
      screen.getByText(/Este es el primer conteo\. Anota cuánto queda hoy de cada producto/i)
    ).toBeInTheDocument();
  });

  it("muestra días atrasados >= 7, acepta 0 como dato válido, permite guardado parcial y nunca muestra $", async () => {
    mockUseConteoSemanal.mockReturnValue({
      insumos: INSUMOS_MOCK,
      isLoading: false,
      tocaContar: true,
      pendientes: 2,
      diasDelMasAtrasado: 9,
      nuncaSeHaContado: false,
      sinListaDefinida: false
    });

    const { container } = render(<ConteoSemanalScreen usuarioId="u-enc" esAdmin={false} />);

    expect(screen.getByText("Pasaron 9 días del último conteo.")).toBeInTheDocument();
    expect(screen.getByText(/La vez pasada había 12 kg \(2026-11-15\)/i)).toBeInTheDocument();
    expect(container.textContent).not.toContain("$");

    // Anota 0 en Carne (cero válido) y 10,5 en Arroz; deja Aceite vacío (guardado parcial)
    const inputCarne = screen.getByLabelText("Cantidad actual de Carne de vacuno en kg");
    const inputArroz = screen.getByLabelText("Cantidad actual de Arroz en kg");
    expect(inputCarne).toHaveAttribute("inputmode", "decimal");

    fireEvent.change(inputCarne, { target: { value: "0" } });
    fireEvent.change(inputArroz, { target: { value: "10,5" } });

    fireEvent.click(screen.getByRole("button", { name: /Guardar conteo/i }));

    await waitFor(() => {
      expect(mockRegistrarConteoSemanal).toHaveBeenCalledWith("u-enc", [
        { insumoId: "11111111-1111-1111-1111-111111111111", cantidad: 0, unidad: "kg" },
        { insumoId: "22222222-2222-2222-2222-222222222222", cantidad: 10.5, unidad: "kg" }
      ]);
    });
  });
});

describe("EP-04 Fase 2 (10.2) — TarjetaCostoRealMedido", () => {
  afterEach(() => cleanup());

  it("estado 1: insumosMedidos === 0 muestra 'Falta un conteo más para calcular.' y no ceros", () => {
    render(
      <TarjetaCostoRealMedido
        costoPorRacionEstimado={2000}
        datosPrueba={{ ...MEDIDO_BASE, insumosMedidos: 0, mediciones: [], varianza: null }}
      />
    );

    expect(screen.getByText("Falta un conteo más para calcular.")).toBeInTheDocument();
    expect(screen.queryByText("$0")).not.toBeInTheDocument();
  });

  it("estado 2: hayInconsistencia muestra aviso nombrando el producto afectado", () => {
    render(
      <TarjetaCostoRealMedido
        costoPorRacionEstimado={2000}
        datosPrueba={{
          ...MEDIDO_BASE,
          mediciones: [{ ...MEDIDO_BASE.mediciones[0], hayInconsistencia: true }]
        }}
      />
    );

    expect(screen.getByText(/conteo inconsistente en Carne de vacuno/i)).toBeInTheDocument();
  });

  it("estado 3: varianza === null muestra Conteo parcial con cobertura y oculta bloque de varianza", () => {
    const onConfig = vi.fn();
    render(
      <TarjetaCostoRealMedido
        costoPorRacionEstimado={2000}
        onConfigurarLista={onConfig}
        datosPrueba={{
          ...MEDIDO_BASE,
          coberturaGasto: 0.32,
          varianza: null
        }}
      />
    );

    expect(screen.getByText(/Conteo parcial \(32% del gasto en comida cubierto\)/i)).toBeInTheDocument();
    expect(screen.queryByText("Diferencia")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Agregar productos de mayor gasto/i }));
    expect(onConfig).toHaveBeenCalledTimes(1);
  });

  it("estado 4 y 5: muestra aviso de ventanasDesalineadas, mensaje verbatim y rendimiento anotado vs real", () => {
    render(
      <TarjetaCostoRealMedido
        costoPorRacionEstimado={2000}
        datosPrueba={{ ...MEDIDO_BASE, ventanasDesalineadas: true }}
      />
    );

    expect(
      screen.getByText(/Los conteos no se hicieron todos el mismo día, así que la comparación es aproximada/i)
    ).toBeInTheDocument();
    expect(screen.getByText(MEDIDO_BASE.mensaje)).toBeInTheDocument();
    expect(screen.getByText("4 platos/kg")).toBeInTheDocument();
    expect(screen.getByText("7 platos/kg")).toBeInTheDocument();
    expect(screen.getByText(/Por validar/i)).toBeInTheDocument();
  });
});

describe("EP-04 Fase 2 (10.3) — ConfigurarConteoModal", () => {
  afterEach(() => cleanup());

  it("muestra sugeridos por mayor gasto sin ofrecer 'contar todo' y avisa si supera 8 productos", () => {
    const nueveActivos = Array.from({ length: 9 }, (_, i) => ({
      id: `cfg-${i}`,
      insumo_id: `ins-${i}`,
      nombre_visible: `Producto ${i + 1}`,
      unidad_medida: "kg",
      orden: i + 1,
      activo: 1,
      creado_por: "u-adm",
      created_at: "2026-11-24T00:00:00Z"
    }));

    mockUseConfigConteoInsumos.mockReturnValue({
      activos: nueveActivos,
      inactivos: [],
      sugeridos: [
        {
          insumoId: "ins-extra",
          nombre: "Pollo entero",
          unidad: "kg",
          categoria: "carnes",
          gastoMes: 240000
        }
      ],
      todosDisponibles: [],
      siguienteOrden: 10
    });

    render(<ConfigurarConteoModal usuarioId="u-adm" onCerrar={vi.fn()} />);

    expect(screen.getByText(/Conviene mantener entre 5 y 8 productos principales/i)).toBeInTheDocument();
    expect(screen.getByText("Pollo entero")).toBeInTheDocument();
    expect(screen.queryByText(/contar todo/i)).not.toBeInTheDocument();
  });
});
