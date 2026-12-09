// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AvisoSinConexionCelular } from "./AvisoSinConexionCelular";

const mockOnline = vi.hoisted(() => ({ valor: true }));

vi.mock("./useConexionInterfaz", () => ({
  useConexionInterfaz: () => mockOnline.valor
}));

describe("AvisoSinConexionCelular", () => {
  afterEach(() => {
    cleanup();
    mockOnline.valor = true;
  });

  it("no se muestra cuando hay conexión", () => {
    mockOnline.valor = true;
    render(<AvisoSinConexionCelular />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("muestra la recomendación de usar un solo celular sin señal y permite ocultarlo", () => {
    mockOnline.valor = false;
    render(<AvisoSinConexionCelular />);

    expect(screen.getByRole("status")).toBeVisible();
    expect(screen.getByText(/usa un solo celular mientras dure el corte/i)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Ocultar aviso de sin señal" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
