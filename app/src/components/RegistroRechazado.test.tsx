// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { RegistroRechazado, describirRechazo, describirRechazoDetallado } from "./RegistroRechazado";
import { describirErrorUi } from "./MensajeInterfaz";

afterEach(cleanup);

const registroBase = {
  id: "rechazo-ejemplo",
  tabla: "reserva",
  operacion: "PUT",
  motivo: '23P01 conflicting key value violates exclusion constraint "reserva_no_solapa_cama"',
  datos_json: JSON.stringify({ huesped_nombre: "Huésped de ejemplo", fecha_inicio: "2026-06-10", fecha_fin: "2026-06-15" }),
  fecha_hora: "2026-10-26T12:00:00Z",
  resuelta: 0,
  resuelta_por: null,
  resuelta_en: null
};

describe("Presentación de HU-42 y Fase 1 conflictos", () => {
  it("identifica el registro y explica B03 en lenguaje simple sin códigos internos", () => {
    render(<RegistroRechazado registro={registroBase} resolviendo={false} onResolver={() => {}} />);
    expect(screen.getByRole("heading")).toHaveTextContent("Reserva de Huésped de ejemplo");
    expect(screen.getByText(/Esa cama ya estaba reservada en esas fechas/)).toBeVisible();
    expect(screen.getByText(/Quedó la otra reserva\. La tuya no se guardó\./)).toBeVisible();
    expect(document.body).not.toHaveTextContent(/23P01|constraint|PUT|PATCH/);
  });

  it("explica B01 (consumo repetido) con Qué pasó y Cómo quedó", () => {
    const d = describirRechazoDetallado({
      tabla: "consumo",
      motivo: '23505 duplicate key value violates unique constraint "consumo_unico_por_tipo_dia"'
    });
    expect(d.quePaso).toBe("Este consumo ya estaba anotado hoy.");
    expect(d.comoQuedo).toBe("Quedó el primero. No se duplicó.");
  });

  it("explica B05 (pieza con huésped -> mantención rechazada) usando el número real de pieza", () => {
    render(
      <RegistroRechazado
        registro={{
          ...registroBase,
          tabla: "habitacion",
          operacion: "PATCH",
          motivo: "La pieza 7 tiene un huésped adentro y no se puede poner en mantención.",
          datos_json: JSON.stringify({ estado: "en_mantencion", habitacion_numero: 7 })
        }}
        resolviendo={false}
        onResolver={() => {}}
      />
    );
    expect(screen.getByRole("heading")).toHaveTextContent("Pieza 7");
    expect(
      screen.getByText("La pieza 7 ya tiene un huésped adentro, por eso no se pudo poner en mantención.")
    ).toBeVisible();
    expect(screen.getByText("La pieza sigue ocupada.")).toBeVisible();
  });

  it("explica B05 inverso (pieza ya en mantención -> ingreso posterior rechazado)", () => {
    const d = describirRechazoDetallado({
      tabla: "checkin",
      motivo: "no se puede hacer check-in: la habitación no está Disponible (estado actual: en_mantencion)",
      datos_json: JSON.stringify({ habitacion_numero: 4 })
    });
    expect(d.quePaso).toBe("La pieza 4 ya estaba en mantención, por eso no se pudo registrar el ingreso.");
    expect(d.comoQuedo).toBe("La pieza sigue en mantención.");
  });

  it("explica B06 (trabajador con dos camas en fechas solapadas)", () => {
    const d = describirRechazoDetallado({
      tabla: "reserva",
      motivo: 'conflicting key value violates exclusion constraint "reserva_no_solapa_trabajador"',
      datos_json: JSON.stringify({ trabajador_nombre: "Pedro Almonte" })
    });
    expect(d.quePaso).toBe("Pedro Almonte ya tiene una cama asignada en esas fechas.");
    expect(d.comoQuedo).toBe("Quedó la primera asignación. La segunda no se guardó.");
  });

  it("no filtra importes, RUT ni JSON de un contrato en texto o atributos", () => {
    const { container } = render(
      <RegistroRechazado
        registro={{
          ...registroBase,
          tabla: "contrato_empresa",
          datos_json: '{"tarifa_convenida":98765432,"rut":"DATO-NO-MOSTRAR"}'
        }}
        resolviendo={false}
        onResolver={() => {}}
      />
    );
    expect(container.innerHTML).not.toMatch(/98765432|DATO-NO-MOSTRAR|tarifa_convenida/);
    expect(screen.getByRole("heading")).toHaveTextContent("Contrato de empresa");
  });

  it("un detalle mal formado no hace desaparecer el rechazo", () => {
    render(
      <RegistroRechazado
        registro={{ ...registroBase, datos_json: "{" }}
        resolviendo={false}
        onResolver={() => {}}
      />
    );
    expect(screen.getByRole("heading")).toHaveTextContent("Reserva");
    expect(screen.getByRole("button", { name: "Entendido" })).toBeEnabled();
  });

  it("la única acción conserva el id original y se deshabilita al resolver", () => {
    const resolver = vi.fn();
    const { rerender } = render(
      <RegistroRechazado registro={registroBase} resolviendo={false} onResolver={resolver} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));
    expect(resolver).toHaveBeenCalledTimes(1);
    expect(resolver).toHaveBeenCalledWith(registroBase.id);
    rerender(<RegistroRechazado registro={registroBase} resolviendo onResolver={resolver} />);
    expect(screen.getByRole("button", { name: "Guardando revisión…" })).toBeDisabled();
  });

  it("distingue falta de permiso y duplicado sin devolver el error original", () => {
    expect(describirRechazo({ tabla: "consumo", motivo: "42501 permission denied" })).toMatch(/autorizar/);
    expect(describirRechazo({ tabla: "consumo", motivo: "23505 duplicate key" })).toMatch(/anotado hoy/);
  });

  it("mantiene las validaciones legibles y sustituye detalles técnicos de otros formularios", () => {
    expect(describirErrorUi("Indica la cantidad comprada.")).toBe("Indica la cantidad comprada.");
    expect(describirErrorUi("PGRST403 permission denied 42501")).not.toMatch(/PGRST|42501|permission/);
  });
});
