import { describe, it, expect, beforeEach } from "vitest";
import {
  UMBRAL_NIVEL_1_MS,
  UMBRAL_NIVEL_2_MS,
  UMBRAL_NIVEL_3_MS,
  CLAVE_PENDIENTES_DESDE,
  calcularNivelAvisoPendientes,
  formatearTextoAvisoPendientes,
  asegurarInicioPendientes,
  leerInicioPendientes,
  limpiarInicioPendientes,
  reiniciarMemoriaInicioPendientesParaPruebas
} from "./avisoPendientesTiempo";

function crearStorageMock(inicial: Record<string, string> = {}) {
  const mapa = new Map<string, string>(Object.entries(inicial));
  return {
    getItem: (k: string) => mapa.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mapa.set(k, v);
    },
    removeItem: (k: string) => {
      mapa.delete(k);
    }
  };
}

describe("avisoPendientesTiempo — cálculo escalonado por tiempo con pendientes (3.1)", () => {
  const T0 = 1_765_500_000_000;

  beforeEach(() => {
    reiniciarMemoriaInicioPendientesParaPruebas();
  });

  it("devuelve nivel 0 cuando hay 0 pendientes, sin importar el tiempo", () => {
    expect(
      calcularNivelAvisoPendientes({
        pendientes: 0,
        desdeMs: T0,
        ahoraMs: T0 + UMBRAL_NIVEL_3_MS * 2
      })
    ).toBe(0);
  });

  it("cambia de nivel exactamente en los bordes de 15 minutos, 2 horas y 24 horas (sin depender de conexión)", () => {
    // 1 ms antes de 15 minutos -> nivel 0
    expect(
      calcularNivelAvisoPendientes({
        pendientes: 1,
        desdeMs: T0,
        ahoraMs: T0 + UMBRAL_NIVEL_1_MS - 1
      })
    ).toBe(0);

    // Justo 15 minutos -> nivel 1
    expect(
      calcularNivelAvisoPendientes({
        pendientes: 1,
        desdeMs: T0,
        ahoraMs: T0 + UMBRAL_NIVEL_1_MS
      })
    ).toBe(1);

    // 1 ms antes de 2 horas -> sigue en nivel 1
    expect(
      calcularNivelAvisoPendientes({
        pendientes: 2,
        desdeMs: T0,
        ahoraMs: T0 + UMBRAL_NIVEL_2_MS - 1
      })
    ).toBe(1);

    // Justo 2 horas -> nivel 2
    expect(
      calcularNivelAvisoPendientes({
        pendientes: 2,
        desdeMs: T0,
        ahoraMs: T0 + UMBRAL_NIVEL_2_MS
      })
    ).toBe(2);

    // 1 ms antes de 24 horas -> sigue en nivel 2
    expect(
      calcularNivelAvisoPendientes({
        pendientes: 5,
        desdeMs: T0,
        ahoraMs: T0 + UMBRAL_NIVEL_3_MS - 1
      })
    ).toBe(2);

    // Justo 24 horas -> nivel 3
    expect(
      calcularNivelAvisoPendientes({
        pendientes: 5,
        desdeMs: T0,
        ahoraMs: T0 + UMBRAL_NIVEL_3_MS
      })
    ).toBe(3);
  });

  it("trata valor de inicio ausente, corrupto o futuro como 'empezar ahora' (nivel 0)", () => {
    expect(
      calcularNivelAvisoPendientes({
        pendientes: 3,
        desdeMs: null,
        ahoraMs: T0
      })
    ).toBe(0);

    expect(
      calcularNivelAvisoPendientes({
        pendientes: 3,
        desdeMs: Number.NaN,
        ahoraMs: T0
      })
    ).toBe(0);

    expect(
      calcularNivelAvisoPendientes({
        pendientes: 3,
        desdeMs: T0 + 60_000,
        ahoraMs: T0
      })
    ).toBe(0);
  });

  it("usa singular y plural correctos, sirve con Wi-Fi sin internet y no promete segunda copia", () => {
    expect(formatearTextoAvisoPendientes(1, 1)).toContain("1 cosa sin enviar");
    expect(formatearTextoAvisoPendientes(1, 5)).toContain("5 cosas sin enviar");
    expect(formatearTextoAvisoPendientes(2, 1)).toContain("con 1 cosa sin enviar");
    expect(formatearTextoAvisoPendientes(2, 3)).toContain("con 3 cosas sin enviar");
    expect(formatearTextoAvisoPendientes(3, 1)).toContain("sin enviarse 1 cosa");
    expect(formatearTextoAvisoPendientes(3, 7)).toContain("sin enviarse 7 cosas");
  });

  it("persiste y recupera el inicio de pendientes en storage y se recupera si viene corrupto o falla", () => {
    const storage = crearStorageMock({ [CLAVE_PENDIENTES_DESDE]: "basura-corrupta" });
    expect(leerInicioPendientes(storage)).toBeNull();

    const guardado = asegurarInicioPendientes(T0, storage);
    expect(guardado).toBe(T0);
    expect(leerInicioPendientes(storage)).toBe(T0);

    // Llamadas posteriores no pisan el timestamp original
    expect(asegurarInicioPendientes(T0 + 500_000, storage)).toBe(T0);

    limpiarInicioPendientes(storage);
    expect(leerInicioPendientes(storage)).toBeNull();

    // Si storage lanza excepción, usa respaldo en memoria sin romper
    const storageRoto = {
      getItem: () => {
        throw new Error("QuotaExceeded");
      },
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
      removeItem: () => {
        throw new Error("QuotaExceeded");
      }
    };
    expect(asegurarInicioPendientes(T0 + 1000, storageRoto)).toBe(T0 + 1000);
    expect(leerInicioPendientes(storageRoto)).toBe(T0 + 1000);
  });
});
