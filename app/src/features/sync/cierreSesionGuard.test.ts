import { describe, it, expect, vi } from "vitest";
import {
  confirmarCierreSesionConPendientes,
  decidirAccionAnteSesionRevocada
} from "./cierreSesionGuard";

describe("cierreSesionGuard (Paquete A — A1.2, puntos 2.5 y 2.6)", () => {
  it("cierre manual sin pendientes: procede sin pedir confirmación extra", async () => {
    const confirmar = vi.fn(() => false);
    const ok = await confirmarCierreSesionConPendientes(async () => 0, confirmar);
    expect(ok).toBe(true);
    expect(confirmar).not.toHaveBeenCalled();
  });

  it("cierre manual con pendientes: si la usuaria CANCELA, no cierra ni borra nada", async () => {
    const confirmar = vi.fn((_mensaje: string) => false);
    const ok = await confirmarCierreSesionConPendientes(async () => 4, confirmar);
    expect(ok).toBe(false);
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(confirmar).toHaveBeenCalledWith(expect.stringContaining("4 registro(s) sin enviar"));
  });

  it("cierre manual con pendientes: si la usuaria ACEPTA, permite continuar", async () => {
    const confirmar = vi.fn(() => true);
    const ok = await confirmarCierreSesionConPendientes(async () => 2, confirmar);
    expect(ok).toBe(true);
    expect(confirmar).toHaveBeenCalledTimes(1);
  });

  it("sesión revocada con pendientes en ps_crud: pausa sin borrar la base local", async () => {
    const accion = await decidirAccionAnteSesionRevocada(async () => 3);
    expect(accion).toBe("pausar_con_pendientes");
  });

  it("sesión revocada sin pendientes en ps_crud: mantiene el comportamiento de limpiar y salir", async () => {
    const accion = await decidirAccionAnteSesionRevocada(async () => 0);
    expect(accion).toBe("limpiar_y_salir");
  });

  it("sesión revocada si falla lectura de ps_crud: por seguridad pausa sin borrar", async () => {
    const accion = await decidirAccionAnteSesionRevocada(async () => {
      throw new Error("sqlite busy");
    });
    expect(accion).toBe("pausar_con_pendientes");
  });
});
