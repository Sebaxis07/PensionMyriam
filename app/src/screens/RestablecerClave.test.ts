import { describe, expect, it } from "vitest";
import { validarNuevaContrasena } from "./RestablecerClave";

describe("validarNuevaContrasena", () => {
  it("exige mínimo 8 caracteres", () => {
    expect(validarNuevaContrasena("1234567", "1234567")).toContain("al menos 8 caracteres");
  });

  it("valida que ambas contraseñas coincidan", () => {
    expect(validarNuevaContrasena("Paposo2026!", "Paposo2027!")).toContain("no coinciden");
  });

  it("acepta una contraseña válida y coincidente", () => {
    expect(validarNuevaContrasena("Paposo2026!", "Paposo2026!")).toBeNull();
  });
});
