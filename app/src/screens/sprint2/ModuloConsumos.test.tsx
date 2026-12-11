// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { ModuloConsumos } from "./ModuloConsumos";
import {
  UMBRAL_MARGEN_VERDE,
  UMBRAL_MARGEN_AMARILLO,
  VARIANZA_ACEPTABLE_PCT,
  VARIANZA_ALERTA_PCT,
  UMBRAL_COBERTURA_CONTEO,
  COSTO_DIARIO_TRABAJADOR_SUPUESTO,
  COBERTURA_RENDIMIENTO_CONFIABLE
} from "../../features/costos/umbralesMargen";

const mockSeleccionarMenuDia = vi.fn().mockResolvedValue(undefined);
const mockConsumoRapido = vi.fn().mockResolvedValue([{ trabajadorId: "t-1", ok: true }, { trabajadorId: "t-2", ok: true }]);
const mockRegistrarConsumo = vi.fn().mockResolvedValue("cons-1");

let mockContratos = [
  {
    id: "cont-1",
    empresa_id: "emp-1",
    razon_social: "Minera Paposo SpA",
    headcount: 2,
    vigencia_desde: "2026-01-01"
  }
];

let mockPlatos = [
  { id: "plato-1", nombre: "Cazuela de vacuno", tipo_comida: "almuerzo", activo: 1, es_estandar: 1 },
  { id: "plato-2", nombre: "Pollo arvejado", tipo_comida: "almuerzo", activo: 1, es_estandar: 0 }
];

let mockRegistrosMenu: Array<{
  id: string;
  fecha: string;
  tipo_comida: string;
  plato_id: string;
  registrado_en: string;
}> = [];

let mockProductosExtra = [
  { id: "ext-1", nombre: "Colación terreno", precio_unitario: 4500 }
];

let mockRecetasHabilitado = true;

vi.mock("../../lib/powersync", () => ({
  powersync: { execute: vi.fn(), getAll: vi.fn().mockResolvedValue([]) }
}));

vi.mock("@powersync/react", () => ({
  useQuery: (sql: string) => {
    if (sql.includes("from contrato_empresa")) {
      return { data: mockContratos, isLoading: false };
    }
    return { data: [], isLoading: false };
  }
}));

vi.mock("../../features/consumo/useConsumoHoy", () => ({
  useConsumoHoy: () => [
    { id: "t-1", nombre: "Pedro Almonte", ya_registrado: 0, hora_consumo: null },
    { id: "t-2", nombre: "Luis Vergara", ya_registrado: 0, hora_consumo: null }
  ],
  useResumenConsumosDia: () => []
}));

vi.mock("../../features/consumo/useProductosExtra", () => ({
  useProductosExtra: () => mockProductosExtra
}));

vi.mock("../../features/consumo/consumoRapido", () => ({
  consumoRapido: (...args: unknown[]) => mockConsumoRapido(...args)
}));

vi.mock("../../features/consumo/registrarConsumo", () => ({
  registrarConsumo: (...args: unknown[]) => mockRegistrarConsumo(...args),
  ConsumoDuplicadoError: class extends Error {},
  // corregirConsumo importa TIPOS_CONSUMO de este modulo para su esquema de
  // Zod, asi que el mock tiene que exponerlo o la suite no llega a cargar.
  TIPOS_CONSUMO: ["cama_noche", "desayuno", "almuerzo", "cena", "colacion"] as const
}));

vi.mock("../../features/costos/useUmbralesCostos", () => ({
  useInterruptoresCostos: () => ({
    interruptores: { recetasHabilitado: mockRecetasHabilitado, conteoStockHabilitado: false }
  }),
  // El aviso de cobertura de raciones se muestra ahora a las dos
  // administradoras, y llega hasta aca por useMargenProyectado.
  // Los umbrales se arman con las mismas constantes del modulo real
  // (umbralesMargen), no con numeros inventados aqui.
  useUmbralesCostos: () => ({
    umbrales: {
      margenObjetivoPct: UMBRAL_MARGEN_VERDE,
      margenRojoPct: UMBRAL_MARGEN_AMARILLO,
      varianzaAceptablePct: VARIANZA_ACEPTABLE_PCT,
      varianzaAlertaPct: VARIANZA_ALERTA_PCT,
      coberturaMinimaConteoPct: Math.round(UMBRAL_COBERTURA_CONTEO * 100),
      supuestoCostoDiario: COSTO_DIARIO_TRABAJADOR_SUPUESTO,
      minimoRendimientoDeclaradoPct: Math.round(COBERTURA_RENDIMIENTO_CONFIABLE * 100)
    },
    isLoading: false
  })
}));

vi.mock("../../features/costos/usePlatosYRecetas", () => ({
  usePlatos: () => mockPlatos,
  useMenuHoyYAyer: () => ({
    hoy: "2026-12-03",
    ayer: "2026-12-02",
    registros: mockRegistrosMenu
  }),
  seleccionarMenuDia: (...args: unknown[]) => mockSeleccionarMenuDia(...args),
  crearPlato: vi.fn(async () => "plato-nuevo-1")
}));

vi.mock("../sprint4/AvisoCoberturaRaciones", () => ({
  AvisoCoberturaRaciones: () => null
}));

describe("ModuloConsumos: flujo guiado de 4 pasos", () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    vi.clearAllMocks();
    mockRecetasHabilitado = true;
    mockRegistrosMenu = [];
    mockContratos = [
      {
        id: "cont-1",
        empresa_id: "emp-1",
        razon_social: "Minera Paposo SpA",
        headcount: 2,
        vigencia_desde: "2026-01-01"
      }
    ];
    mockPlatos = [
      { id: "plato-1", nombre: "Cazuela de vacuno", tipo_comida: "almuerzo", activo: 1, es_estandar: 1 },
      { id: "plato-2", nombre: "Pollo arvejado", tipo_comida: "almuerzo", activo: 1, es_estandar: 0 }
    ];
    mockProductosExtra = [
      { id: "ext-1", nombre: "Colación terreno", precio_unitario: 4500 }
    ];
  });

  it("siempre parte en el Paso 1 incluso con una sola empresa y recorre los 4 pasos hasta guardar en lote", async () => {
    render(<ModuloConsumos usuarioId="usr-1" usuarioRol="administradora" />);

    // Paso 1: Empresa
    expect(screen.getByText(/Paso 1 de 4/)).toBeInTheDocument();
    expect(screen.getByText("¿De qué empresa son?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Minera Paposo SpA/ }));

    // Paso 2: Comida
    expect(screen.getByText(/Paso 2 de 4/)).toBeInTheDocument();
    expect(screen.getByText("¿Qué comida vas a anotar?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Almuerzo/ }));

    // Paso 3: Menú del almuerzo
    expect(screen.getByText(/Paso 3 de 4/)).toBeInTheDocument();
    expect(screen.getByText("Cazuela de vacuno")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Cazuela de vacuno/ }));

    await waitFor(() => {
      expect(mockSeleccionarMenuDia).toHaveBeenCalledWith({
        tipoComida: "almuerzo",
        platoId: "plato-1",
        registradoPor: "usr-1",
        fecha: "2026-12-03"
      });
    });

    // Paso 4: Quién comió
    expect(await screen.findByText(/Paso 4 de 4/)).toBeInTheDocument();
    expect(screen.getByText("Pedro Almonte")).toBeInTheDocument();
    expect(screen.getByText("Luis Vergara")).toBeInTheDocument();

    // Seleccionar todos y guardar desde la barra fija inferior
    fireEvent.click(screen.getByRole("button", { name: /Seleccionar a los 2 que faltan/ }));
    // El redisenio renombro este boton: antes "Guardar N personas",
    // hoy "Marcar N seleccionados". Y aparece DOS veces a proposito:
    // en el panel de seleccion y en la barra fija inferior, para poder
    // guardar sin hacer scroll (ConsumoScreen.tsx lineas 527 y 769).
    const botonesMarcar = screen.getAllByRole("button", { name: /Marcar 2 seleccionados/ });
    expect(botonesMarcar).toHaveLength(2);
    fireEvent.click(botonesMarcar[botonesMarcar.length - 1]);

    await waitFor(() => {
      expect(mockConsumoRapido).toHaveBeenCalledWith(
        "usr-1",
        ["t-1", "t-2"],
        "almuerzo",
        undefined
      );
    });
  });

  it("en el Paso 3 muestra 'Seguir con [Plato]' si ya había menú elegido hoy y permite volver con chips", () => {
    mockRegistrosMenu = [
      {
        id: "m-1",
        fecha: "2026-12-03",
        tipo_comida: "almuerzo",
        plato_id: "plato-2",
        registrado_en: "2026-12-03T12:00:00Z"
      }
    ];

    render(<ModuloConsumos usuarioId="usr-1" usuarioRol="administradora" />);

    fireEvent.click(screen.getByRole("button", { name: /Minera Paposo SpA/ }));
    fireEvent.click(screen.getByRole("button", { name: /Almuerzo/ }));

    expect(screen.getByText(/Seguir con Pollo arvejado/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Seguir con Pollo arvejado/ }));

    expect(screen.getByText(/Paso 4 de 4/)).toBeInTheDocument();

    // Volver al Paso 2 tocando el chip de comida en la cabecera
    fireEvent.click(screen.getByRole("button", { name: /Almuerzo/ }));
    expect(screen.getByText(/Paso 2 de 4/)).toBeInTheDocument();
  });

  it("para Colación muestra el catálogo de extras en el Paso 3 y avanza al Paso 4 al elegir uno", () => {
    render(<ModuloConsumos usuarioId="usr-1" usuarioRol="administradora" />);

    fireEvent.click(screen.getByRole("button", { name: /Minera Paposo SpA/ }));
    fireEvent.click(screen.getByRole("button", { name: /Colación/ }));

    expect(screen.getByText(/Paso 3 de 4/)).toBeInTheDocument();
    expect(screen.getByText("Colación terreno")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Colación terreno/ }));

    expect(screen.getByText(/Paso 4 de 4/)).toBeInTheDocument();
    expect(screen.getByText("Pedro Almonte")).toBeInTheDocument();
  });

  it("muestra el Paso 3 para Desayuno/Cena aunque todavía no haya platos cargados de ese turno y permite omitir hacia Paso 4", () => {
    render(<ModuloConsumos usuarioId="usr-1" usuarioRol="administradora" />);

    fireEvent.click(screen.getByRole("button", { name: /Minera Paposo SpA/ }));
    fireEvent.click(screen.getByRole("button", { name: /Desayuno/ }));

    expect(screen.getByText(/Paso 3 de 4/)).toBeInTheDocument();
    expect(screen.getByText(/Todavía no tienes platos de desayuno/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Omitir por ahora e ir a anotar personas/i }));
    expect(screen.getByText(/Paso 4 de 4/)).toBeInTheDocument();
  });

  it("salta directo del Paso 2 al Paso 4 si recetas está apagado y no es colación", () => {
    mockRecetasHabilitado = false;
    render(<ModuloConsumos usuarioId="usr-1" usuarioRol="administradora" />);

    fireEvent.click(screen.getByRole("button", { name: /Minera Paposo SpA/ }));
    fireEvent.click(screen.getByRole("button", { name: /Desayuno/ }));

    expect(screen.getByText(/Paso 4 de 4/)).toBeInTheDocument();

    // Al volver desde Paso 4 sin menú, regresa directo al Paso 2
    fireEvent.click(screen.getByRole("button", { name: /Volver/ }));
    expect(screen.getByText(/Paso 2 de 4/)).toBeInTheDocument();
  });
});
