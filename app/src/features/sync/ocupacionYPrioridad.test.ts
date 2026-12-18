import { describe, it, expect, vi } from "vitest";

vi.mock("../perfil/useConfigPension", () => ({
  obtenerConfigPension: () => ({
    nombrePension: "Pensión Señora Myriam",
    tarifaBaseNoche: 15000,
    bancoNombre: "BancoEstado",
    tipoCuenta: "CuentaRUT",
    titularNombre: "Myriam",
    rutTitular: "11.111.111-1",
    correoContacto: "contacto@pension-myriam.local"
  })
}));

import { clasificarMetaConflicto } from "./clasificarConflicto";
import { describirRechazoDetallado } from "../../components/RegistroRechazado";
import { armarMensajeWhatsAppDesplazamiento } from "../reservas/compartirWhatsApp";

describe("Reglas oficiales de ocupación y prioridad de conflictos (migración 0044)", () => {
  it("clasifica B07 cuando prevalece empresa contratista sobre turista sin check-in", () => {
    const res = clasificarMetaConflicto(
      "reserva",
      "La pieza 4 ya quedó asignada a una empresa contratista en esas fechas (prioridad comercial)."
    );
    expect(res).toEqual({ tipoConflicto: "B07", accionSugerida: "reservar_otra_cama" });
  });

  it("clasifica B08 cuando un turista con check-in activo bloquea la asignación de empresa", () => {
    const res = clasificarMetaConflicto(
      "reserva",
      "La pieza 4 tiene un huésped turista con ingreso activo; no puede ser desplazado por una asignación de empresa."
    );
    expect(res).toEqual({ tipoConflicto: "B08", accionSugerida: "ir_pieza" });
  });

  it("clasifica B03 cuando se rechaza compartir habitación entre desconocidos", () => {
    const res = clasificarMetaConflicto(
      "reserva",
      "La pieza 2 ya está reservada por otro huésped en esas fechas (no se comparten habitaciones entre desconocidos)."
    );
    expect(res).toEqual({ tipoConflicto: "B03", accionSugerida: "reservar_otra_cama" });
  });

  it("describe en lenguaje simple el desplazamiento por empresa incluyendo contacto del turista", () => {
    const desc = describirRechazoDetallado({
      tabla: "reserva",
      motivo: "La pieza 4 ya quedó asignada a una empresa contratista en esas fechas (prioridad comercial).",
      datos_json: JSON.stringify({
        huesped_nombre: "Carlos Soto",
        huesped_telefono: "+56912345678",
        habitacion_numero: 4,
        fecha_inicio: "2026-08-10",
        fecha_fin: "2026-08-12"
      })
    });
    expect(desc.quePaso).toContain("Carlos Soto");
    expect(desc.quePaso).toContain("+56912345678");
    expect(desc.quePaso).toContain("pieza 4");
    expect(desc.comoQuedo).toMatch(/empresa contratista/i);
    expect(desc.comoQuedo).toMatch(/WhatsApp/i);
  });

  it("describe en lenguaje simple la inviolabilidad de huésped con check-in activo", () => {
    const desc = describirRechazoDetallado({
      tabla: "reserva",
      motivo: "La pieza 6 tiene un huésped turista con ingreso activo; no puede ser desplazado por una asignación de empresa.",
      datos_json: JSON.stringify({ habitacion_numero: 6 })
    });
    expect(desc.quePaso).toContain("La pieza 6");
    expect(desc.quePaso).toMatch(/ingreso activo/i);
    expect(desc.comoQuedo).toMatch(/ocupación actual del turista/i);
  });

  it("arma el mensaje de WhatsApp de desplazamiento con nombre, pieza y fechas", () => {
    const msg = armarMensajeWhatsAppDesplazamiento({
      huespedNombre: "Ana Pérez",
      habitacionNumero: 3,
      fechaInicio: "2026-08-10",
      fechaFin: "2026-08-12"
    });
    expect(msg).toContain("Ana Pérez");
    expect(msg).toContain("Pieza #3");
    expect(msg).toContain("2026-08-10");
    expect(msg).toContain("2026-08-12");
    expect(msg).toMatch(/reubicar/i);
  });
});
