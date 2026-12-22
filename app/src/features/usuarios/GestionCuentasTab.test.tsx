// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GestionCuentasTab } from "./GestionCuentasTab";

const mocks = vi.hoisted(() => ({
  crearUsuario: vi.fn(),
  desactivarUsuario: vi.fn(),
  reactivarUsuario: vi.fn(),
  usuarios: [
    {
      id: "usr-1",
      auth_uid: "auth-1",
      nombre: "María Ejemplo",
      email: "maria@ejemplo.test",
      rol: "administradora",
      activa: 1,
      created_at: "2026-11-01T12:00:00.000Z"
    },
    {
      id: "usr-2",
      auth_uid: "auth-2",
      nombre: "Myriam Ejemplo",
      email: "myriam@ejemplo.test",
      rol: "administradora",
      activa: 0,
      created_at: "2026-11-15T12:00:00.000Z"
    }
  ]
}));

vi.mock("../../components/useConexionInterfaz", () => ({
  useConexionInterfaz: () => true
}));

vi.mock("./useGestionUsuarios", () => ({
  LARGO_MINIMO_PASSWORD: 12,
  estaActiva: (u: { activa?: number | boolean | null }) => u.activa !== 0 && u.activa !== false,
  useGestionUsuarios: () => ({
    usuarios: mocks.usuarios,
    cargando: false,
    creando: false,
    cambiandoId: null,
    crearUsuario: (...args: unknown[]) => mocks.crearUsuario(...args),
    desactivarUsuario: (...args: unknown[]) => mocks.desactivarUsuario(...args),
    reactivarUsuario: (...args: unknown[]) => mocks.reactivarUsuario(...args)
  })
}));

describe("HU-35 y HU-36: GestionCuentasTab (listado de cuentas y alta de administradora)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    mocks.crearUsuario.mockResolvedValue({ id: "usr-3" });
  });

  afterEach(() => {
    cleanup();
  });

  it("muestra nombre, correo, fecha de registro y estado Activa/Desactivada en el listado (HU-36)", () => {
    render(
      <GestionCuentasTab
        usuarioActual={{ id: "usr-1", nombre: "María Ejemplo", rol: "administradora" }}
      />
    );

    expect(screen.getByText("María Ejemplo")).toBeVisible();
    expect(screen.getByText("maria@ejemplo.test")).toBeVisible();
    expect(screen.getByText("Activa")).toBeVisible();

    expect(screen.getByText("Myriam Ejemplo")).toBeVisible();
    expect(screen.getByText("myriam@ejemplo.test")).toBeVisible();
    expect(screen.getByText("Desactivada")).toBeVisible();

    expect(screen.getAllByText(/^Desde /i)).toHaveLength(2);
  });

  it("muestra error cuando falla la validación de contraseña y crea una nueva administradora cuando es válida (HU-35)", async () => {
    mocks.crearUsuario
      .mockRejectedValueOnce(new Error("La contraseña debe tener al menos 12 caracteres."))
      .mockResolvedValueOnce({ id: "usr-3" });

    render(
      <GestionCuentasTab
        usuarioActual={{ id: "usr-1", nombre: "María Ejemplo", rol: "administradora" }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Crear Nueva Cuenta/i }));

    fireEvent.change(screen.getByLabelText(/Nombre de la persona/i), {
      target: { value: "Ana Ejemplo" }
    });
    fireEvent.change(screen.getByLabelText(/Correo electrónico/i), {
      target: { value: "ana@ejemplo.test" }
    });
    fireEvent.change(screen.getByLabelText(/Contraseña inicial/i), {
      target: { value: "corta123" }
    });

    fireEvent.click(screen.getByRole("button", { name: /Crear cuenta|Guardar|Registrar/i }));

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(/12 caracteres/i);

    fireEvent.change(screen.getByLabelText(/Contraseña inicial/i), {
      target: { value: "ClaveSeguraPaposo2026!" }
    });
    fireEvent.click(screen.getByRole("button", { name: /Crear cuenta|Guardar|Registrar/i }));

    await waitFor(() => {
      expect(mocks.crearUsuario).toHaveBeenLastCalledWith({
        nombre: "Ana Ejemplo",
        email: "ana@ejemplo.test",
        password: "ClaveSeguraPaposo2026!",
        rol: "administradora"
      });
    });

    expect(await screen.findByRole("status")).toHaveTextContent(/Cuenta creada para Ana Ejemplo/i);
  });
});
