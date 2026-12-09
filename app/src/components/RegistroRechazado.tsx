import type { OperacionRechazadaRow } from "../features/sync/operacionesRechazadas";
import { IconAlertTriangle } from "./Icons";

const NOMBRES: Record<string, string> = {
  reserva: "Reserva",
  consumo: "Consumo",
  habitacion: "Habitación",
  cama: "Cama",
  aseo: "Aseo",
  checkin: "Ingreso",
  checkout: "Salida",
  trabajador: "Trabajador",
  empresa: "Empresa",
  contrato_empresa: "Contrato de empresa",
  insumo: "Insumo",
  compra_insumo: "Compra",
  producto_extra: "Producto extra"
};

const COMIDAS: Record<string, string> = {
  desayuno: "desayuno",
  almuerzo: "almuerzo",
  cena: "cena",
  colacion: "colación",
  cama_noche: "alojamiento"
};

export type DescripcionRechazo = {
  quePaso: string;
  comoQuedo: string;
};

function leerDatosJson(datosJson?: string): Record<string, unknown> {
  if (!datosJson) return {};
  try {
    const valor = JSON.parse(datosJson);
    const datos = valor?.data ?? valor;
    return datos && typeof datos === "object" ? (datos as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function formatearFechaCorta(fecha?: unknown): string | null {
  if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(fecha)) return null;
  const [anio, mes, dia] = fecha.slice(0, 10).split("-");
  return `${dia}/${mes}/${anio}`;
}

/**
 * Fase 1 conflictos: traduce el error técnico a dos frases simples
 * ("Qué pasó" y "Cómo quedó"), sin códigos ni jerga técnica.
 */
export function describirRechazoDetallado(
  registro: Pick<OperacionRechazadaRow, "tabla" | "motivo"> & { datos_json?: string }
): DescripcionRechazo {
  const motivo = registro.motivo ?? "";
  const datos = leerDatosJson(registro.datos_json);
  const numeroPieza =
    typeof datos.habitacion_numero === "number" || typeof datos.habitacion_numero === "string"
      ? String(datos.habitacion_numero)
      : null;
  const etiquetaPieza = numeroPieza ? `La pieza ${numeroPieza}` : "Esa pieza";

  // B05: pieza ocupada con huésped adentro -> mantención rechazada
  if (
    registro.tabla === "habitacion" &&
    /huésped adentro|no se puede poner en mantención/i.test(motivo)
  ) {
    return {
      quePaso: `${etiquetaPieza} ya tiene un huésped adentro, por eso no se pudo poner en mantención.`,
      comoQuedo: "La pieza sigue ocupada."
    };
  }

  // B05 inverso: pieza ya en mantención -> ingreso posterior rechazado
  if (registro.tabla === "checkin" && /no está Disponible/i.test(motivo)) {
    const enMantencion = /en_mantencion/i.test(motivo);
    return {
      quePaso: enMantencion
        ? `${etiquetaPieza} ya estaba en mantención, por eso no se pudo registrar el ingreso.`
        : `${etiquetaPieza} ya no estaba disponible, por eso no se pudo registrar el ingreso.`,
      comoQuedo: enMantencion ? "La pieza sigue en mantención." : "La pieza mantuvo su estado actual."
    };
  }

  // Reserva cancelada / ingreso en otro teléfono
  if (/huésped ya ingresó|reserva no está confirmada|cancelación ya fue registrada/i.test(motivo)) {
    return {
      quePaso: "La reserva cambió en otro teléfono antes de sincronizar.",
      comoQuedo: "La operación no se guardó. Revisa en Piezas cómo quedó."
    };
  }

  // B06: trabajador ya tiene otra cama asignada en fechas solapadas
  if (
    /reserva_no_solapa_trabajador|ya tiene una cama reservada en esas fechas/i.test(motivo)
  ) {
    const trabajador =
      typeof datos.trabajador_nombre === "string" && datos.trabajador_nombre.trim()
        ? datos.trabajador_nombre.trim().slice(0, 64)
        : "Este trabajador";
    return {
      quePaso: `${trabajador} ya tiene una cama asignada en esas fechas.`,
      comoQuedo: "Quedó la primera asignación. La segunda no se guardó."
    };
  }

  // B07 (migración 0044): prioridad comercial Empresa vs. Turista sin check-in
  if (/prioridad comercial|asignada a una empresa contratista/i.test(motivo)) {
    const huesped =
      typeof datos.huesped_nombre === "string" && datos.huesped_nombre.trim()
        ? datos.huesped_nombre.trim().slice(0, 64)
        : "el turista";
    const telefono =
      typeof datos.huesped_telefono === "string" && datos.huesped_telefono.trim()
        ? ` (Tel: ${datos.huesped_telefono.trim()})`
        : "";
    const desde = formatearFechaCorta(datos.fecha_inicio);
    const hasta = formatearFechaCorta(datos.fecha_fin);
    const rango = desde && hasta ? ` (${desde} al ${hasta})` : desde ? ` (desde ${desde})` : "";
    return {
      quePaso: `La reserva de ${huesped}${telefono}${rango} en ${etiquetaPieza.toLowerCase()} chocó con una asignación de empresa contratista.`,
      comoQuedo: "Prevaleció la empresa contratista. Reubica al turista en otra pieza o avísale por WhatsApp."
    };
  }

  // B08 (migración 0044): inviolabilidad de huésped turista con check-in activo
  if (/ingreso activo|no puede ser desplazado/i.test(motivo)) {
    return {
      quePaso: `${etiquetaPieza} ya tiene un huésped turista con ingreso activo, por eso no se pudo asignar a la empresa.`,
      comoQuedo: "Se mantuvo la ocupación actual del turista. Asigna otra pieza disponible a la empresa."
    };
  }

  // B03 (migración 0044): prohibición de habitaciones compartidas entre desconocidos
  if (/no se comparten habitaciones/i.test(motivo)) {
    const desde = formatearFechaCorta(datos.fecha_inicio);
    const hasta = formatearFechaCorta(datos.fecha_fin);
    const rango = desde && hasta ? ` (${desde} al ${hasta})` : desde ? ` (desde ${desde})` : "";
    return {
      quePaso: `${etiquetaPieza} ya está reservada en esas fechas${rango} (no se comparten habitaciones entre desconocidos).`,
      comoQuedo: "Quedó la primera reserva confirmada. La tuya no se guardó."
    };
  }

  // B03: cama reservada por otra persona en fechas que se cruzan
  if (/23P01|overlap|solap|conflicting key|reserva_no_solapa_cama/i.test(motivo)) {
    const desde = formatearFechaCorta(datos.fecha_inicio);
    const hasta = formatearFechaCorta(datos.fecha_fin);
    const rango = desde && hasta ? ` (${desde} al ${hasta})` : desde ? ` (desde ${desde})` : "";
    return {
      quePaso: `Esa cama ya estaba reservada en esas fechas${rango} por otra persona.`,
      comoQuedo: "Quedó la otra reserva. La tuya no se guardó."
    };
  }

  // Permisos / autorización
  if (/42501|row.level|permission|permis|autoriz/i.test(motivo)) {
    return {
      quePaso: "No se pudo autorizar este registro con esta cuenta.",
      comoQuedo: "El cambio no se guardó. Pide a quien lleva Gestión que revise este permiso."
    };
  }

  // B01: consumo repetido el mismo día
  if (registro.tabla === "consumo" && /23505|duplicate|duplicad|unique/i.test(motivo)) {
    return {
      quePaso: "Este consumo ya estaba anotado hoy.",
      comoQuedo: "Quedó el primero. No se duplicó."
    };
  }

  // Otro duplicado genérico
  if (/23505|duplicate|duplicad|unique/i.test(motivo)) {
    return {
      quePaso: "Ya existe un registro equivalente guardado.",
      comoQuedo: "Se mantuvo el primero y no se duplicó."
    };
  }

  return {
    quePaso: "El servidor no aceptó este registro.",
    comoQuedo: "El cambio no se guardó. Revisa la información en el módulo correspondiente."
  };
}

/** Compatibilidad: devuelve el texto completo combinando Qué pasó + Cómo quedó. */
export function describirRechazo(
  registro: Pick<OperacionRechazadaRow, "tabla" | "motivo"> & { datos_json?: string }
) {
  const { quePaso, comoQuedo } = describirRechazoDetallado(registro);
  return `${quePaso} ${comoQuedo}`;
}

function identificarRegistro(registro: OperacionRechazadaRow) {
  const nombre = Object.hasOwn(NOMBRES, registro.tabla) ? NOMBRES[registro.tabla] : "Registro";
  const datos = leerDatosJson(registro.datos_json);
  if (registro.tabla === "reserva" && typeof datos.huesped_nombre === "string") {
    return `${nombre} de ${datos.huesped_nombre.slice(0, 96)}`;
  }
  if (registro.tabla === "reserva" && typeof datos.trabajador_nombre === "string") {
    return `Asignación de ${datos.trabajador_nombre.slice(0, 96)}`;
  }
  if (
    (registro.tabla === "habitacion" || registro.tabla === "checkin") &&
    (typeof datos.habitacion_numero === "number" || typeof datos.habitacion_numero === "string")
  ) {
    return `Pieza ${datos.habitacion_numero}`;
  }
  if (
    registro.tabla === "consumo" &&
    typeof datos.tipo_consumo === "string" &&
    Object.hasOwn(COMIDAS, datos.tipo_consumo)
  ) {
    return `Registro de ${COMIDAS[datos.tipo_consumo]}`;
  }
  return nombre;
}

export function RegistroRechazado({
  registro,
  resolviendo,
  onResolver,
  onReintentar,
  sinConexion = false
}: {
  registro: OperacionRechazadaRow;
  resolviendo: boolean;
  onResolver: (id: string) => void;
  onReintentar?: () => void;
  sinConexion?: boolean;
}) {
  const fecha = new Date(registro.fecha_hora);
  const fechaTexto = Number.isNaN(fecha.getTime())
    ? "Fecha no disponible"
    : fecha.toLocaleString("es-CL", {
        timeZone: "America/Santiago",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
      });
  const { quePaso, comoQuedo } = describirRechazoDetallado(registro);

  return (
    <article className="space-y-3 rounded-2xl border border-red-300 bg-white p-4">
      <div className="flex items-start gap-2.5">
        <IconAlertTriangle aria-hidden="true" className="mt-1 h-5 w-5 shrink-0 text-red-700" />
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-red-800">
            Necesita revisión · No se guardó
          </p>
          <h5 className="mt-1 font-display text-lg font-bold text-brand-ink">
            {identificarRegistro(registro)}
          </h5>
          <p className="text-sm text-brand-ink/80">Detectado: {fechaTexto}</p>
        </div>
      </div>

      <div className="space-y-1.5 text-sm leading-relaxed text-brand-ink">
        <p>{quePaso}</p>
        <p className="font-semibold text-brand-ink">{comoQuedo}</p>
      </div>

      {onReintentar && (
        <div className="space-y-2">
          <p className="text-sm">
            Reenvía los datos del contrato sin volver a llenar el formulario ni duplicar un contrato
            ya guardado. Requiere conexión.
          </p>
          <button
            type="button"
            disabled={resolviendo || sinConexion}
            onClick={onReintentar}
            className="min-h-11 w-full rounded-xl bg-brand-terracotta-deep px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
          >
            {resolviendo ? "Reintentando…" : "Reintentar guardado del contrato"}
          </button>
        </div>
      )}

      <button
        type="button"
        disabled={resolviendo}
        onClick={() => onResolver(registro.id)}
        className="min-h-11 w-full rounded-xl bg-brand-terracotta-deep px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
      >
        {resolviendo ? "Guardando revisión…" : "Entendido"}
      </button>
    </article>
  );
}
