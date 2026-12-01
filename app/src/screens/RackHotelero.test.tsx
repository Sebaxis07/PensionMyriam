// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { readFileSync } from "fs";
import { resolve } from "path";
import { RackHotelero } from "./RackHotelero";

vi.mock("../lib/powersync", () => ({
  powersync: { execute: vi.fn(), getAll: vi.fn().mockResolvedValue([]) }
}));

// 12 habitaciones reales: 9 dobles (1 a 9) y 3 individuales (10 a 12)
const DOCE_HABITACIONES = Array.from({ length: 12 }, (_, idx) => ({
  id: `hab-${idx + 1}`,
  numero: idx + 1,
  capacidad: idx < 9 ? 2 : 1,
  estado: "disponible"
}));

vi.mock("@powersync/react", () => ({
  useQuery: (sql: string) => {
    if (sql.includes("from habitacion")) {
      return { data: DOCE_HABITACIONES, isLoading: false };
    }
    return { data: [], isLoading: false };
  }
}));

vi.mock("../lib/useUsuarioActual", () => ({
  useUsuarioActual: () => ({ id: "admin-1", rol: "administradora", nombre: "Maria" })
}));

function luminanciaRelativa(hex: string): number {
  const limpio = hex.replace("#", "");
  const r = parseInt(limpio.slice(0, 2), 16) / 255;
  const g = parseInt(limpio.slice(2, 4), 16) / 255;
  const b = parseInt(limpio.slice(4, 6), 16) / 255;
  const canal = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

function razonContraste(hexA: string, hexB: string): number {
  const l1 = luminanciaRelativa(hexA);
  const l2 = luminanciaRelativa(hexB);
  const clara = Math.max(l1, l2);
  const oscura = Math.min(l1, l2);
  return (clara + 0.05) / (oscura + 0.05);
}

describe("HU-04: matriz mensual dinamica con 12 habitaciones y seleccion de celda libre", () => {
  it("muestra las 12 piezas (9 dobles y 3 individuales) y al tocar una celda libre llama onSeleccionarParaReservar con pieza y fecha", () => {
    const onSeleccionar = vi.fn();
    render(<RackHotelero onSeleccionarParaReservar={onSeleccionar} />);

    for (let n = 1; n <= 12; n++) {
      expect(screen.getByText(`Pieza #${n}`)).toBeInTheDocument();
    }

    const celdaPieza12 = screen
      .getAllByRole("button")
      .find((btn) => (btn.getAttribute("aria-label") ?? "").startsWith("Pieza #12") && (btn.getAttribute("title") ?? "").includes("Disponible"));

    expect(celdaPieza12).toBeDefined();
    const etiqueta = celdaPieza12!.getAttribute("aria-label") ?? "";
    const fechaEsperada = etiqueta.match(/\d{4}-\d{2}-\d{2}/)?.[0];
    expect(fechaEsperada).toBeTruthy();

    fireEvent.click(celdaPieza12!);
    expect(onSeleccionar).toHaveBeenCalledTimes(1);
    expect(onSeleccionar).toHaveBeenCalledWith("hab-12", fechaEsperada);
  });
});

describe("HU-38: contraste WCAG AA (>= 4.5) y zoom habilitado en viewport", () => {
  it("app/index.html no restringe el zoom con maximum-scale", () => {
    const html = readFileSync(resolve(__dirname, "../../index.html"), "utf8");
    const metaViewport = html.match(/<meta\s+name="viewport"[^>]*>/i)?.[0] ?? "";
    expect(metaViewport).toContain("width=device-width");
    expect(metaViewport).not.toMatch(/maximum-scale/i);
    expect(metaViewport).not.toMatch(/user-scalable\s*=\s*no/i);
  });

  it("el color principal brand.terracotta cumple contraste >= 4.5 sobre blanco y sobre tarjeta brand.card", () => {
    const tailwind = readFileSync(resolve(__dirname, "../../tailwind.config.js"), "utf8");
    const terracotta = tailwind.match(/terracotta:\s*"(#[0-9a-fA-F]{6})"/)?.[1];
    const card = tailwind.match(/card:\s*"(#[0-9a-fA-F]{6})"/)?.[1];
    expect(terracotta).toBeTruthy();
    expect(card).toBeTruthy();
    expect(razonContraste(terracotta!, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(razonContraste(terracotta!, card!)).toBeGreaterThanOrEqual(4.5);
  });
});
