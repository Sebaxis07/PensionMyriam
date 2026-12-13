import { describe, it, expect } from "vitest";
import { estaActiva, sesionFueRevocada } from "./estadoCuenta";

/**
 * Migración 0037: desactivar cuentas (celular perdido o robado).
 *
 * Lo más importante de este archivo es el segundo bloque: un celular que
 * está sin señal, o con el servidor caído, NO debe cerrar sesión ni
 * borrar su base local, porque esa base puede tener registros sin enviar.
 */
describe("estaActiva", () => {
  it("una cuenta sin el dato (réplica anterior a la migración) cuenta como activa", () => {
    expect(estaActiva({})).toBe(true);
    expect(estaActiva({ activa: null })).toBe(true);
  });
  it("SQLite guarda el booleano como 1 o 0", () => {
    expect(estaActiva({ activa: 1 })).toBe(true);
    expect(estaActiva({ activa: 0 })).toBe(false);
    expect(estaActiva({ activa: true })).toBe(true);
    expect(estaActiva({ activa: false })).toBe(false);
  });
});

describe("sesionFueRevocada: solo ante una respuesta explícita del servidor", () => {
  it("cuenta bloqueada", () => {
    expect(sesionFueRevocada({ status: 403, code: "user_banned" })).toBe(true);
  });
  it("sesión borrada en el servidor", () => {
    expect(sesionFueRevocada({ status: 403, code: "session_not_found" })).toBe(true);
    expect(sesionFueRevocada({ status: 400, code: "refresh_token_not_found" })).toBe(true);
  });
  it("versiones de GoTrue sin código: se reconoce por el mensaje", () => {
    expect(sesionFueRevocada({ status: 403, message: "User is banned" })).toBe(true);
    expect(sesionFueRevocada({ status: 400, message: "Invalid Refresh Token: Refresh Token Not Found" })).toBe(true);
  });

  it("sin error no hay revocación", () => {
    expect(sesionFueRevocada(null)).toBe(false);
    expect(sesionFueRevocada(undefined)).toBe(false);
  });
  it("sin señal o servidor inalcanzable NO borra nada", () => {
    expect(sesionFueRevocada({ name: "AuthRetryableFetchError", status: 0, message: "Failed to fetch" })).toBe(false);
    expect(sesionFueRevocada({ name: "AuthRetryableFetchError", status: 503 })).toBe(false);
    expect(sesionFueRevocada({ message: "Failed to fetch" })).toBe(false);
  });
  it("servidor caído (5xx) NO borra nada, ni siquiera con un código reconocible", () => {
    expect(sesionFueRevocada({ status: 502, code: "session_not_found" })).toBe(false);
    expect(sesionFueRevocada({ status: 500, message: "User is banned" })).toBe(false);
  });
  it("refresh_token_already_used (dos pestañas a la vez) NO borra nada", () => {
    expect(sesionFueRevocada({ status: 400, code: "refresh_token_already_used" })).toBe(false);
  });
  it("un error cualquiera de la API no cuenta como revocación", () => {
    expect(sesionFueRevocada({ status: 429, code: "over_request_rate_limit" })).toBe(false);
    expect(sesionFueRevocada({ status: 400, code: "validation_failed" })).toBe(false);
  });
});
