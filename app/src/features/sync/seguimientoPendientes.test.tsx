// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";

vi.mock("../../lib/powersync", () => ({ powersync: {} }));

import {
  CLAVE_PENDIENTES_DESDE,
  UMBRAL_NIVEL_2_MS,
  calcularNivelAvisoPendientes,
  limpiarInicioPendientes,
  reiniciarMemoriaInicioPendientesParaPruebas
} from "./avisoPendientesTiempo";
import {
  iniciarSeguimientoPendientes,
  reiniciarSeguimientoPendientesParaPruebas,
  useEstadoPendientes,
  type FuenteColaPendientes
} from "./seguimientoPendientes";

function crearFuenteMock() {
  let count = 0;
  let onStatus: (() => void) | null = null;
  let onChangeCb: (() => void) | null = null;

  const db: FuenteColaPendientes = {
    getUploadQueueStats: async () => ({ count }),
    getAll: async () => [{ n: count }] as never[],
    registerListener: (listener) => {
      onStatus = listener.statusChanged ?? null;
      return () => {
        onStatus = null;
      };
    },
    onChange: (cb) => {
      onChangeCb = cb.onChange;
    }
  };

  return {
    db,
    setCount(n: number) {
      count = n;
    },
    dispararCambio() {
      onChangeCb?.();
    },
    dispararStatus() {
      onStatus?.();
    }
  };
}

function VisorHook() {
  const { pendientes, desdeMs } = useEstadoPendientes();
  return (
    <div>
      <span data-testid="hook-pendientes">{pendientes}</span>
      <span data-testid="hook-desde">{desdeMs ?? "null"}</span>
    </div>
  );
}

describe("seguimientoPendientes — servicio global y hook useEstadoPendientes (3.1)", () => {
  beforeEach(() => {
    const mapa = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      writable: true,
      value: {
        getItem: (k: string) => mapa.get(k) ?? null,
        setItem: (k: string, v: string) => {
          mapa.set(k, v);
        },
        removeItem: (k: string) => {
          mapa.delete(k);
        },
        clear: () => {
          mapa.clear();
        }
      }
    });
    reiniciarMemoriaInicioPendientesParaPruebas();
    reiniciarSeguimientoPendientesParaPruebas();
  });

  afterEach(() => {
    cleanup();
  });

  it("limpia la marca al vaciarse la cola aunque el componente de la franja esté desmontado, evitando niveles 2/3 falsos", async () => {
    const T0 = 1_765_500_000_000;
    let reloj = T0;
    const fuente = crearFuenteMock();

    // El seguimiento global corre en App.tsx mientras la sesión está abierta
    const detener = iniciarSeguimientoPendientes(fuente.db, () => reloj);

    // 1. Estando en Piezas se crea un pendiente en T0
    const vista = render(<VisorHook />);
    fuente.setCount(1);
    act(() => {
      fuente.dispararCambio();
    });

    await waitFor(() => {
      expect(screen.getByTestId("hook-pendientes")).toHaveTextContent("1");
      expect(screen.getByTestId("hook-desde")).toHaveTextContent(String(T0));
    });

    // 2. La usuaria sale de Piezas (el componente se desmonta), pasan 3 horas y la cola se vacía
    vista.unmount();
    reloj = T0 + UMBRAL_NIVEL_2_MS + 60 * 60 * 1000; // T0 + 3 h
    fuente.setCount(0);
    act(() => {
      fuente.dispararStatus();
    });

    await waitFor(() => {
      expect(globalThis.localStorage.getItem(CLAVE_PENDIENTES_DESDE)).toBeNull();
    });

    // 3. Estando aún fuera de Piezas, se crea un pendiente NUEVO en T0 + 3 h
    const T_NUEVO = reloj;
    fuente.setCount(1);
    act(() => {
      fuente.dispararCambio();
    });

    await waitFor(() => {
      expect(globalThis.localStorage.getItem(CLAVE_PENDIENTES_DESDE)).toBe(String(T_NUEVO));
    });

    // 4. Vuelve a Piezas 5 minutos después -> debe usar T_NUEVO (nivel 0), nunca T0 (nivel 2 falso)
    reloj = T_NUEVO + 5 * 60 * 1000;
    render(<VisorHook />);

    expect(screen.getByTestId("hook-pendientes")).toHaveTextContent("1");
    expect(screen.getByTestId("hook-desde")).toHaveTextContent(String(T_NUEVO));

    const nivel = calcularNivelAvisoPendientes({
      pendientes: 1,
      desdeMs: Number(screen.getByTestId("hook-desde").textContent),
      ahoraMs: reloj
    });
    expect(nivel).toBe(0);

    detener();
    limpiarInicioPendientes();
  });
});
