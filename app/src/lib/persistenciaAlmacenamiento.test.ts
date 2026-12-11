import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  pedirPersistenciaDelAlmacenamiento,
  reiniciarPersistenciaParaPruebas,
  resultadoPersistencia
} from "./persistenciaAlmacenamiento";

/** Reemplaza navigator.storage por el doble que necesite cada caso. */
function montarAlmacenamiento(storage: unknown) {
  Object.defineProperty(globalThis.navigator, "storage", {
    value: storage,
    configurable: true,
    writable: true
  });
}

describe("CP-13 — persistencia del almacenamiento local", () => {
  beforeEach(() => {
    reiniciarPersistenciaParaPruebas();
  });

  it('devuelve "concedida" sin volver a pedirla si el navegador ya la había concedido', async () => {
    const persist = vi.fn();
    montarAlmacenamiento({ persisted: vi.fn().mockResolvedValue(true), persist });

    expect(await pedirPersistenciaDelAlmacenamiento()).toBe("concedida");
    // No se molesta al navegador con una petición que ya está concedida.
    expect(persist).not.toHaveBeenCalled();
  });

  it('devuelve "concedida" cuando no estaba concedida y el navegador acepta la petición', async () => {
    const persist = vi.fn().mockResolvedValue(true);
    montarAlmacenamiento({ persisted: vi.fn().mockResolvedValue(false), persist });

    expect(await pedirPersistenciaDelAlmacenamiento()).toBe("concedida");
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('devuelve "negada" cuando el navegador rechaza la petición', async () => {
    montarAlmacenamiento({
      persisted: vi.fn().mockResolvedValue(false),
      persist: vi.fn().mockResolvedValue(false)
    });

    expect(await pedirPersistenciaDelAlmacenamiento()).toBe("negada");
  });

  it('devuelve "no_soportada" si el navegador no tiene la API', async () => {
    montarAlmacenamiento(undefined);
    expect(await pedirPersistenciaDelAlmacenamiento()).toBe("no_soportada");

    reiniciarPersistenciaParaPruebas();
    montarAlmacenamiento({});
    expect(await pedirPersistenciaDelAlmacenamiento()).toBe("no_soportada");
  });

  it('devuelve "no_soportada" en vez de lanzar si el navegador falla', async () => {
    montarAlmacenamiento({
      persisted: vi.fn().mockRejectedValue(new Error("sin permiso")),
      persist: vi.fn()
    });

    expect(await pedirPersistenciaDelAlmacenamiento()).toBe("no_soportada");
  });

  it("pide la persistencia una sola vez por sesión, aunque se llame varias veces", async () => {
    const persisted = vi.fn().mockResolvedValue(false);
    const persist = vi.fn().mockResolvedValue(false);
    montarAlmacenamiento({ persisted, persist });

    const [a, b] = await Promise.all([
      pedirPersistenciaDelAlmacenamiento(),
      pedirPersistenciaDelAlmacenamiento()
    ]);
    const c = await pedirPersistenciaDelAlmacenamiento();

    expect([a, b, c]).toEqual(["negada", "negada", "negada"]);
    expect(persisted).toHaveBeenCalledTimes(1);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(resultadoPersistencia()).toBe("negada");
  });
});
