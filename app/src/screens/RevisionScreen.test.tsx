// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { OperacionRechazadaRow } from "../features/sync/operacionesRechazadas";
import type { AvisoConflictoRow } from "../features/sync/avisosConflicto";

const mocks = vi.hoisted(() => ({
  rechazos: [] as OperacionRechazadaRow[],
  avisos: [] as AvisoConflictoRow[],
  resolverUno: vi.fn().mockResolvedValue(undefined),
  resolverTodos: vi.fn().mockResolvedValue(undefined),
  marcarAvisoUno: vi.fn().mockResolvedValue(undefined),
  marcarAvisoTodos: vi.fn().mockResolvedValue(undefined),
  abrirWhatsAppDesplazamiento: vi.fn()
}));

vi.mock("../features/reservas/compartirWhatsApp", () => ({
  abrirWhatsAppDesplazamiento: mocks.abrirWhatsAppDesplazamiento
}));

vi.mock("../features/sync/operacionesRechazadas", async () => {
  const { clasificarMetaConflicto } = await vi.importActual<
    typeof import("../features/sync/clasificarConflicto")
  >("../features/sync/clasificarConflicto");
  return {
    clasificarMetaConflicto,
    useOperacionesRechazadas: () => mocks.rechazos,
    resolverOperacionRechazada: mocks.resolverUno,
    resolverTodasOperacionesRechazadas: mocks.resolverTodos
  };
});

vi.mock("../features/sync/avisosConflicto", () => ({
  useAvisosConflicto: () => mocks.avisos,
  marcarAvisoConflictoResuelto: mocks.marcarAvisoUno,
  marcarTodosAvisosConflictoResueltos: mocks.marcarAvisoTodos
}));

import { RevisionScreen } from "./RevisionScreen";

describe("RevisionScreen (Fase 2)", () => {
  afterEach(cleanup);

  beforeEach(() => {
    mocks.rechazos = [];
    mocks.avisos = [];
    mocks.resolverUno.mockClear();
    mocks.resolverTodos.mockClear();
    mocks.marcarAvisoUno.mockClear();
    mocks.marcarAvisoTodos.mockClear();
  });

  it("muestra el título grande, resumen del día, tarjetas ordenadas más reciente arriba y máximo 2 botones por tarjeta", () => {
    const hoy = new Date().toISOString();
    mocks.rechazos = [
      {
        id: "r-b03",
        tabla: "reserva",
        operacion: "PUT",
        motivo: '23P01 conflicting key "reserva_no_solapa_cama"',
        datos_json: JSON.stringify({ fecha_inicio: "2026-06-15", fecha_fin: "2026-06-17" }),
        fecha_hora: "2026-12-06T12:00:00Z",
        resuelta: 0,
        resuelta_por: null,
        resuelta_en: null
      },
      {
        id: "r-b01-revisado",
        tabla: "consumo",
        operacion: "PUT",
        motivo: '23505 duplicate key "consumo_unico_por_tipo_dia"',
        datos_json: JSON.stringify({ tipo_consumo: "almuerzo" }),
        fecha_hora: "2026-12-06T10:00:00Z",
        resuelta: 1,
        resuelta_por: "u-1",
        resuelta_en: hoy,
        revisado_en: hoy
      }
    ];
    mocks.avisos = [
      {
        id: "a-b05",
        destinatario_id: "u-1",
        tipo: "mantencion_desplazada_por_checkin",
        severidad: "amarillo",
        habitacion_id: "hab-7",
        habitacion_numero: 7,
        fecha_hora: "2026-12-06T15:00:00Z",
        resuelto: 0,
        resuelto_en: null
      }
    ];

    const onIrAPieza = vi.fn();
    const onReservarOtraCama = vi.fn();
    const onVerTrabajador = vi.fn();

    render(
      <RevisionScreen
        usuarioId="u-1"
        usuarioRol="administradora"
        onVolver={() => {}}
        onIrAPieza={onIrAPieza}
        onReservarOtraCama={onReservarOtraCama}
        onVerTrabajador={onVerTrabajador}
      />
    );

    expect(screen.getByRole("heading", { name: "Hay 2 cosas que revisar" })).toBeVisible();
    expect(screen.getByText("2 por revisar, 1 ya revisada hoy")).toBeVisible();
    // Cero jerga técnica
    expect(document.body).not.toHaveTextContent(/23P01|23505|constraint|PUT|PATCH/);

    // Tarjeta amarilla más reciente arriba y con navegación a pieza 7
    const tarjetasPendientes = screen
      .getByRole("region", { name: "Pendientes por revisar" })
      .querySelectorAll("article");
    expect(tarjetasPendientes).toHaveLength(2);
    expect(tarjetasPendientes[0]).toHaveTextContent("La pieza 7 estaba marcada en mantención");
    expect(tarjetasPendientes[0].querySelectorAll("button").length).toBeLessThanOrEqual(2);
    expect(tarjetasPendientes[1].querySelectorAll("button").length).toBeLessThanOrEqual(2);

    // Acciones con precarga
    fireEvent.click(screen.getByRole("button", { name: "Ir a la pieza" }));
    expect(onIrAPieza).toHaveBeenCalledWith({ habitacionId: "hab-7", habitacionNumero: 7 });

    fireEvent.click(screen.getByRole("button", { name: "Reservar en otra cama" }));
    expect(onReservarOtraCama).toHaveBeenCalledWith({
      fechaInicio: "2026-06-15",
      fechaFin: "2026-06-17"
    });

    // Sección verde ya revisadas hoy
    expect(screen.getByRole("region", { name: "Ya revisadas hoy" })).toHaveTextContent(
      "Este consumo ya estaba anotado hoy."
    );
  });

  it("botón 'Ya revisé todo' marca todos los rechazos y avisos sin tocar consumos", async () => {
    mocks.rechazos = [
      {
        id: "r-1",
        tabla: "consumo",
        operacion: "PUT",
        motivo: "23505 duplicate key",
        datos_json: "{}",
        fecha_hora: "2026-12-06T12:00:00Z",
        resuelta: 0,
        resuelta_por: null,
        resuelta_en: null
      }
    ];
    mocks.avisos = [
      {
        id: "a-1",
        destinatario_id: "u-1",
        tipo: "mantencion_desplazada_por_checkin",
        severidad: "amarillo",
        habitacion_id: "hab-7",
        habitacion_numero: 7,
        fecha_hora: "2026-12-06T13:00:00Z",
        resuelto: 0,
        resuelto_en: null
      }
    ];

    render(
      <RevisionScreen
        usuarioId="u-admin"
        usuarioRol="administradora"
        onVolver={() => {}}
        onIrAPieza={() => {}}
        onReservarOtraCama={() => {}}
        onVerTrabajador={() => {}}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Ya revisé todo" }));
    await waitFor(() => {
      expect(mocks.resolverTodos).toHaveBeenCalledWith("u-admin");
      expect(mocks.marcarAvisoTodos).toHaveBeenCalledTimes(1);
    });
  });

  it("B06 muestra 'Ver al trabajador' solo cuando el rol es administradora y lo oculta sin rol válido", () => {
    mocks.rechazos = [
      {
        id: "r-b06",
        tabla: "reserva",
        operacion: "PUT",
        motivo: '23P01 conflicting key "reserva_no_solapa_trabajador"',
        datos_json: JSON.stringify({
          trabajador_id: "trab-1",
          contrato_empresa_id: "cont-1",
          trabajador_nombre: "Pedro Almonte"
        }),
        fecha_hora: "2026-12-06T14:00:00Z",
        resuelta: 0,
        resuelta_por: null,
        resuelta_en: null
      }
    ];

    const onVerTrabajador = vi.fn();
    const { rerender } = render(
      <RevisionScreen
        usuarioId="u-sin-rol"
        usuarioRol=""
        onVolver={() => {}}
        onIrAPieza={() => {}}
        onReservarOtraCama={() => {}}
        onVerTrabajador={onVerTrabajador}
      />
    );

    expect(screen.queryByRole("button", { name: "Ver al trabajador" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Entendido" })).toBeVisible();

    rerender(
      <RevisionScreen
        usuarioId="u-admin"
        usuarioRol="administradora"
        onVolver={() => {}}
        onIrAPieza={() => {}}
        onReservarOtraCama={() => {}}
        onVerTrabajador={onVerTrabajador}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Ver al trabajador" }));
    expect(onVerTrabajador).toHaveBeenCalledWith({
      contratoEmpresaId: "cont-1",
      trabajadorId: "trab-1"
    });
  });

  it("muestra alerta prioritaria roja con contacto y botones WhatsApp + Reubicar cuando una empresa desplaza a un turista", () => {
    mocks.avisos = [
      {
        id: "aviso-prioritario-1",
        destinatario_id: "u-admin",
        tipo: "turista_desplazado_por_empresa",
        severidad: "rojo",
        habitacion_id: "hab-4",
        habitacion_numero: 4,
        fecha_hora: new Date().toISOString(),
        detalle_json: JSON.stringify({
          huesped_nombre: "Carlos Soto",
          huesped_telefono: "+56912345678",
          fecha_inicio: "2026-08-10",
          fecha_fin: "2026-08-12"
        }),
        resuelto: 0,
        resuelto_en: null
      }
    ];

    const onReservarOtraCama = vi.fn();
    render(
      <RevisionScreen
        usuarioId="u-admin"
        usuarioRol="administradora"
        onVolver={() => {}}
        onIrAPieza={() => {}}
        onReservarOtraCama={onReservarOtraCama}
        onVerTrabajador={() => {}}
      />
    );

    expect(screen.getByText(/Prioritario · Turista desplazado por empresa/i)).toBeVisible();
    expect(screen.getByText(/Carlos Soto/i)).toBeVisible();
    expect(screen.getByText(/\+56912345678/)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Avisar por WhatsApp" }));
    expect(mocks.abrirWhatsAppDesplazamiento).toHaveBeenCalledWith({
      huespedNombre: "Carlos Soto",
      telefonoDestino: "+56912345678",
      habitacionNumero: 4,
      fechaInicio: "2026-08-10",
      fechaFin: "2026-08-12"
    });

    fireEvent.click(screen.getByRole("button", { name: "Reubicar en otra pieza" }));
    expect(onReservarOtraCama).toHaveBeenCalledWith({
      fechaInicio: "2026-08-10",
      fechaFin: "2026-08-12"
    });
  });
});
