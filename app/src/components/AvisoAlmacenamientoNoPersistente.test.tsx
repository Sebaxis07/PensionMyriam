// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, it, expect, beforeEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AvisoAlmacenamientoNoPersistente } from "./AvisoAlmacenamientoNoPersistente";
import {
  pedirPersistenciaDelAlmacenamiento,
  reiniciarPersistenciaParaPruebas
} from "../lib/persistenciaAlmacenamiento";

function montarAlmacenamiento(storage: unknown) {
  Object.defineProperty(globalThis.navigator, "storage", {
    value: storage,
    configurable: true,
    writable: true
  });
}

const TEXTO = /Este celular puede borrar lo anotado si se queda sin espacio/i;

describe("CP-13 — aviso de espacio en el celular", () => {
  beforeEach(() => {
    reiniciarPersistenciaParaPruebas();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("no muestra nada cuando el navegador concede la persistencia", async () => {
    montarAlmacenamiento({
      persisted: vi.fn().mockResolvedValue(true),
      persist: vi.fn()
    });
    await pedirPersistenciaDelAlmacenamiento();

    render(<AvisoAlmacenamientoNoPersistente />);
    expect(screen.queryByText(TEXTO)).toBeNull();
  });

  it("no muestra nada cuando el navegador no soporta la API", async () => {
    montarAlmacenamiento(undefined);
    await pedirPersistenciaDelAlmacenamiento();

    render(<AvisoAlmacenamientoNoPersistente />);
    expect(screen.queryByText(TEXTO)).toBeNull();
  });

  it("muestra el aviso solo cuando la persistencia fue negada", async () => {
    montarAlmacenamiento({
      persisted: vi.fn().mockResolvedValue(false),
      persist: vi.fn().mockResolvedValue(false)
    });
    await pedirPersistenciaDelAlmacenamiento();

    render(<AvisoAlmacenamientoNoPersistente />);
    expect(await screen.findByText(TEXTO)).toBeTruthy();
  });

  it("aparece aunque el resultado llegue después de montarse", async () => {
    montarAlmacenamiento({
      persisted: vi.fn().mockResolvedValue(false),
      persist: vi.fn().mockResolvedValue(false)
    });

    render(<AvisoAlmacenamientoNoPersistente />);
    expect(screen.queryByText(TEXTO)).toBeNull();

    await pedirPersistenciaDelAlmacenamiento();
    await waitFor(() => expect(screen.getByText(TEXTO)).toBeTruthy());
  });

  it("se puede ocultar y queda oculto durante el resto de la sesión", async () => {
    montarAlmacenamiento({
      persisted: vi.fn().mockResolvedValue(false),
      persist: vi.fn().mockResolvedValue(false)
    });
    await pedirPersistenciaDelAlmacenamiento();

    const { unmount } = render(<AvisoAlmacenamientoNoPersistente />);
    await screen.findByText(TEXTO);
    fireEvent.click(screen.getByLabelText("Ocultar aviso de espacio en el celular"));
    expect(screen.queryByText(TEXTO)).toBeNull();

    // Volver a entrar a la pantalla dentro de la misma sesión no lo revive.
    unmount();
    render(<AvisoAlmacenamientoNoPersistente />);
    expect(screen.queryByText(TEXTO)).toBeNull();
  });
});
