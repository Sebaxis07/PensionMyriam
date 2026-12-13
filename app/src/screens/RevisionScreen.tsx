import { useMemo, useState } from "react";
import {
  clasificarMetaConflicto,
  resolverOperacionRechazada,
  resolverTodasOperacionesRechazadas,
  useOperacionesRechazadas,
  type OperacionRechazadaRow
} from "../features/sync/operacionesRechazadas";
import {
  marcarAvisoConflictoResuelto,
  marcarTodosAvisosConflictoResueltos,
  useAvisosConflicto,
  type AvisoConflictoRow
} from "../features/sync/avisosConflicto";
import { describirRechazoDetallado } from "../components/RegistroRechazado";
import { abrirWhatsAppDesplazamiento } from "../features/reservas/compartirWhatsApp";
import { fechaHoySantiago } from "../lib/fechaNegocio";
import { IconAlertTriangle, IconCheckCircle, IconChevronLeft, IconRefresh } from "../components/Icons";
import { AvisoInterfaz } from "../components/MensajeInterfaz";

export type NavegacionRevision = {
  onIrAPieza: (destino: { habitacionId?: string; habitacionNumero?: number }) => void;
  onReservarOtraCama: (fechas: { fechaInicio?: string; fechaFin?: string }) => void;
  onVerTrabajador: (destino: { contratoEmpresaId?: string; trabajadorId?: string }) => void;
};

type ItemRevision = {
  id: string;
  fuente: "rechazo" | "aviso";
  color: "rojo" | "amarillo" | "verde";
  prioritario?: boolean;
  etiquetaEstado: string;
  quePaso: string;
  comoQuedo: string;
  fechaHora: string;
  revisadoEn: string | null;
  resuelto: boolean;
  accionUtil?: {
    etiqueta: string;
    ejecutar: () => void;
  };
  accionSecundaria?: {
    etiqueta: string;
    ejecutar: () => void;
  };
};

function leerDatosJson(datosJson?: string): Record<string, unknown> {
  if (!datosJson) return {};
  try {
    const parsed = JSON.parse(datosJson);
    const datos = parsed?.data ?? parsed;
    return datos && typeof datos === "object" ? (datos as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function esDeHoySantiago(iso?: string | null): boolean {
  if (!iso) return false;
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return false;
  try {
    const diaItem = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Santiago",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(fecha);
    return diaItem === fechaHoySantiago();
  } catch {
    return false;
  }
}

function formatearHoraSantiago(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "Hora no disponible";
  return fecha.toLocaleString("es-CL", {
    timeZone: "America/Santiago",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function construirItemDesdeRechazo(
  r: OperacionRechazadaRow,
  esAdmin: boolean,
  nav: NavegacionRevision
): ItemRevision {
  const resuelto = r.resuelta === 1;
  const datos = leerDatosJson(r.datos_json);
  const { quePaso, comoQuedo } = describirRechazoDetallado(r);
  const { tipoConflicto, accionSugerida } = clasificarMetaConflicto(r.tabla, r.motivo);
  const accion = r.accion_sugerida || accionSugerida;
  const esPrioridadEmpresa = (r.tipo_conflicto || tipoConflicto) === "B07";

  let accionUtil: ItemRevision["accionUtil"] = undefined;
  let accionSecundaria: ItemRevision["accionSecundaria"] = undefined;
  if (!resuelto) {
    if (accion === "ir_pieza") {
      const habitacionId = typeof datos.habitacion_id === "string" ? datos.habitacion_id : undefined;
      const habitacionNumero =
        typeof datos.habitacion_numero === "number"
          ? datos.habitacion_numero
          : typeof datos.habitacion_numero === "string" && !Number.isNaN(Number(datos.habitacion_numero))
          ? Number(datos.habitacion_numero)
          : undefined;
      if (habitacionId || habitacionNumero != null) {
        accionUtil = {
          etiqueta: "Ir a la pieza",
          ejecutar: () => nav.onIrAPieza({ habitacionId, habitacionNumero })
        };
      }
    } else if (accion === "reservar_otra_cama") {
      const fechaInicio = typeof datos.fecha_inicio === "string" ? datos.fecha_inicio : undefined;
      const fechaFin = typeof datos.fecha_fin === "string" ? datos.fecha_fin : undefined;
      accionUtil = {
        etiqueta: esPrioridadEmpresa ? "Reubicar en otra pieza" : "Reservar en otra cama",
        ejecutar: () => nav.onReservarOtraCama({ fechaInicio, fechaFin })
      };
      if (esPrioridadEmpresa) {
        accionSecundaria = {
          etiqueta: "Avisar por WhatsApp",
          ejecutar: () =>
            abrirWhatsAppDesplazamiento({
              huespedNombre: typeof datos.huesped_nombre === "string" ? datos.huesped_nombre : null,
              telefonoDestino: typeof datos.huesped_telefono === "string" ? datos.huesped_telefono : null,
              habitacionNumero:
                typeof datos.habitacion_numero === "number" ? datos.habitacion_numero : null,
              fechaInicio: fechaInicio ?? null,
              fechaFin: fechaFin ?? null
            })
        };
      }
    } else if (accion === "ver_trabajador" && esAdmin) {
      const contratoEmpresaId =
        typeof datos.contrato_empresa_id === "string" ? datos.contrato_empresa_id : undefined;
      const trabajadorId = typeof datos.trabajador_id === "string" ? datos.trabajador_id : undefined;
      if (contratoEmpresaId) {
        accionUtil = {
          etiqueta: "Ver al trabajador",
          ejecutar: () => nav.onVerTrabajador({ contratoEmpresaId, trabajadorId })
        };
      }
    }
  }

  return {
    id: r.id,
    fuente: "rechazo",
    color: resuelto ? "verde" : "rojo",
    prioritario: !resuelto && esPrioridadEmpresa,
    etiquetaEstado: resuelto
      ? "Ya revisado"
      : esPrioridadEmpresa
      ? "Prioritario · Turista desplazado por empresa"
      : "No se guardó",
    quePaso,
    comoQuedo,
    fechaHora: r.fecha_hora,
    revisadoEn: r.revisado_en ?? r.resuelta_en ?? null,
    resuelto,
    accionUtil,
    accionSecundaria
  };
}

function construirItemDesdeAviso(
  a: AvisoConflictoRow,
  nav: NavegacionRevision
): ItemRevision {
  const resuelto = a.resuelto === 1;
  const etiquetaPieza = a.habitacion_numero ? `La pieza ${a.habitacion_numero}` : "Esa pieza";

  if (a.tipo === "turista_desplazado_por_empresa") {
    const detalle = leerDatosJson(a.detalle_json ?? undefined);
    const nombre =
      typeof detalle.huesped_nombre === "string" && detalle.huesped_nombre.trim()
        ? detalle.huesped_nombre.trim()
        : "un turista";
    const telefono =
      typeof detalle.huesped_telefono === "string" && detalle.huesped_telefono.trim()
        ? detalle.huesped_telefono.trim()
        : null;
    const fechaInicio = typeof detalle.fecha_inicio === "string" ? detalle.fecha_inicio : undefined;
    const fechaFin = typeof detalle.fecha_fin === "string" ? detalle.fecha_fin : undefined;
    const telTexto = telefono ? ` (Tel: ${telefono})` : "";
    const rangoTexto =
      fechaInicio && fechaFin
        ? ` (${fechaInicio} al ${fechaFin})`
        : fechaInicio
        ? ` (desde ${fechaInicio})`
        : "";

    return {
      id: a.id,
      fuente: "aviso",
      color: resuelto ? "verde" : "rojo",
      prioritario: !resuelto,
      etiquetaEstado: resuelto ? "Ya revisado" : "Prioritario · Turista desplazado por empresa",
      quePaso: `La reserva de ${nombre}${telTexto} en ${etiquetaPieza.toLowerCase()}${rangoTexto} fue desplazada por prioridad comercial de una empresa contratista.`,
      comoQuedo: "La empresa quedó confirmada. Reubica al turista en otra pieza o avísale por WhatsApp.",
      fechaHora: a.fecha_hora,
      revisadoEn: a.resuelto_en ?? null,
      resuelto,
      accionUtil: !resuelto
        ? {
            etiqueta: "Reubicar en otra pieza",
            ejecutar: () => nav.onReservarOtraCama({ fechaInicio, fechaFin })
          }
        : undefined,
      accionSecundaria: !resuelto
        ? {
            etiqueta: "Avisar por WhatsApp",
            ejecutar: () =>
              abrirWhatsAppDesplazamiento({
                huespedNombre: nombre,
                telefonoDestino: telefono,
                habitacionNumero: a.habitacion_numero,
                fechaInicio: fechaInicio ?? null,
                fechaFin: fechaFin ?? null
              })
          }
        : undefined
    };
  }

  const accionUtil: ItemRevision["accionUtil"] =
    !resuelto && (a.habitacion_id || a.habitacion_numero != null)
      ? {
          etiqueta: "Ir a la pieza",
          ejecutar: () =>
            nav.onIrAPieza({
              habitacionId: a.habitacion_id ?? undefined,
              habitacionNumero: a.habitacion_numero ?? undefined
            })
        }
      : undefined;

  return {
    id: a.id,
    fuente: "aviso",
    color: resuelto ? "verde" : "amarillo",
    etiquetaEstado: resuelto ? "Ya revisado" : "Quedó distinto a lo pedido",
    quePaso: `${etiquetaPieza} estaba marcada en mantención, pero ya tenía un huésped adentro.`,
    comoQuedo: "Quedó ocupada. Revisa si hay que cambiarlo de pieza.",
    fechaHora: a.fecha_hora,
    revisadoEn: a.resuelto_en ?? null,
    resuelto,
    accionUtil
  };
}

export function RevisionScreen({
  usuarioId,
  usuarioRol,
  onVolver,
  onAbrirEstadoConexion,
  onIrAPieza,
  onReservarOtraCama,
  onVerTrabajador
}: {
  usuarioId: string;
  usuarioRol: string;
  onVolver: () => void;
  onAbrirEstadoConexion?: () => void;
} & NavegacionRevision) {
  const todosRechazos = useOperacionesRechazadas(false);
  const todosAvisos = useAvisosConflicto(false);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [marcandoTodo, setMarcandoTodo] = useState(false);
  const [errorUi, setErrorUi] = useState<string | null>(null);

  const esAdmin = usuarioRol === "administradora";

  const { pendientes, revisadasHoy } = useMemo(() => {
    const nav: NavegacionRevision = { onIrAPieza, onReservarOtraCama, onVerTrabajador };
    const items: ItemRevision[] = [
      ...todosRechazos.map((r) => construirItemDesdeRechazo(r, esAdmin, nav)),
      ...todosAvisos.map((a) => construirItemDesdeAviso(a, nav))
    ];

    const ordenarDesc = (a: ItemRevision, b: ItemRevision) => {
      if (Boolean(a.prioritario) !== Boolean(b.prioritario)) {
        return a.prioritario ? -1 : 1;
      }
      return b.fechaHora.replace("T", " ").localeCompare(a.fechaHora.replace("T", " "));
    };

    const pend = items.filter((i) => !i.resuelto).sort(ordenarDesc);
    const revHoy = items
      .filter((i) => i.resuelto && esDeHoySantiago(i.revisadoEn ?? i.fechaHora))
      .sort(ordenarDesc);

    return { pendientes: pend, revisadasHoy: revHoy };
  }, [todosRechazos, todosAvisos, esAdmin, onIrAPieza, onReservarOtraCama, onVerTrabajador]);

  async function handleMarcarUno(item: ItemRevision) {
    setErrorUi(null);
    setProcesandoId(item.id);
    try {
      if (item.fuente === "rechazo") {
        await resolverOperacionRechazada(item.id, usuarioId);
      } else {
        await marcarAvisoConflictoResuelto(item.id);
      }
    } catch {
      setErrorUi("No se pudo guardar la revisión. Intenta nuevamente.");
    } finally {
      setProcesandoId(null);
    }
  }

  async function handleMarcarTodo() {
    setErrorUi(null);
    setMarcandoTodo(true);
    try {
      await resolverTodasOperacionesRechazadas(usuarioId);
      await marcarTodosAvisosConflictoResueltos();
    } catch {
      setErrorUi("No se pudieron marcar todos los avisos. Intenta nuevamente.");
    } finally {
      setMarcandoTodo(false);
    }
  }

  const tituloPrincipal =
    pendientes.length === 0
      ? "Todo revisado"
      : pendientes.length === 1
      ? "Hay 1 cosa que revisar"
      : `Hay ${pendientes.length} cosas que revisar`;

  const textoRevisadas =
    revisadasHoy.length === 1 ? "1 ya revisada hoy" : `${revisadasHoy.length} ya revisadas hoy`;

  return (
    <div className="ui-operativa mx-auto w-full max-w-2xl space-y-5 pb-8">
      {/* Cabecera de la pantalla */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onVolver}
          className="inline-flex min-h-12 items-center gap-1.5 rounded-2xl border border-brand-border bg-brand-card px-4 py-2.5 text-base font-bold text-brand-ink shadow-sm active:scale-95"
        >
          <IconChevronLeft className="h-5 w-5 text-brand-terracotta-deep" />
          <span>Volver</span>
        </button>

        {onAbrirEstadoConexion && (
          <button
            type="button"
            onClick={onAbrirEstadoConexion}
            className="inline-flex min-h-12 items-center gap-1.5 rounded-2xl border border-brand-border bg-white px-3.5 py-2.5 text-sm font-bold text-brand-ink shadow-sm active:scale-95"
          >
            <IconRefresh className="h-4 w-4 text-brand-terracotta-deep" />
            <span>Estado de red</span>
          </button>
        )}
      </div>

      {/* Título grande y resumen */}
      <section className="rounded-3xl border border-brand-border/80 bg-brand-card p-5 shadow-card space-y-2">
        <h2 className="font-display text-2xl sm:text-3xl font-black text-brand-ink leading-tight">
          {tituloPrincipal}
        </h2>
        <p className="text-base font-semibold text-brand-ink/85">
          {pendientes.length} por revisar, {textoRevisadas}
        </p>
        <p className="text-sm leading-relaxed text-brand-ink/75">
          Puedes seguir anotando comidas, aseos y reservas mientras revisas. Nada se borra.
        </p>
      </section>

      {errorUi && <AvisoInterfaz tono="error">{errorUi}</AvisoInterfaz>}

      {/* Lista de pendientes */}
      {pendientes.length === 0 ? (
        <div className="rounded-3xl border border-emerald-400 bg-emerald-50/70 p-6 text-center space-y-2">
          <IconCheckCircle className="mx-auto h-10 w-10 text-emerald-700" />
          <p className="font-display text-xl font-bold text-emerald-950">
            No quedan cosas pendientes por revisar
          </p>
          <p className="text-base text-emerald-900/90">
            Todo lo registrado está revisado y al día en este celular.
          </p>
        </div>
      ) : (
        <section aria-label="Pendientes por revisar" className="space-y-4">
          {pendientes.map((item) => {
            const esAmarillo = item.color === "amarillo";
            const ocupado = marcandoTodo || procesandoId === item.id;
            return (
              <article
                key={`${item.fuente}-${item.id}`}
                className={`space-y-3.5 rounded-3xl border-2 p-5 shadow-card ${
                  esAmarillo
                    ? "border-amber-500 bg-amber-50/90"
                    : "border-red-400 bg-white"
                }`}
              >
                {/* 1. Ícono de color + etiqueta */}
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                      esAmarillo ? "bg-amber-200 text-amber-900" : "bg-red-100 text-red-700"
                    }`}
                  >
                    <IconAlertTriangle aria-hidden="true" className="h-5 w-5" />
                  </span>
                  <span
                    className={`text-sm font-black uppercase tracking-wide ${
                      esAmarillo ? "text-amber-950" : "text-red-800"
                    }`}
                  >
                    {item.etiquetaEstado}
                  </span>
                </div>

                {/* 2. Qué pasó / 3. Cómo quedó */}
                <div className="space-y-1.5 text-base leading-relaxed text-brand-ink">
                  <p>{item.quePaso}</p>
                  <p className="font-bold text-brand-ink">{item.comoQuedo}</p>
                </div>

                {/* 4. Hora */}
                <p className="text-sm font-medium text-brand-ink/75">
                  {formatearHoraSantiago(item.fechaHora)}
                </p>

                {/* 5. Hasta dos botones grandes */}
                <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
                  {item.accionUtil && (
                    <button
                      type="button"
                      disabled={ocupado}
                      onClick={item.accionUtil.ejecutar}
                      className={`min-h-12 w-full rounded-2xl px-4 py-3 text-base font-bold text-white shadow-sm active:scale-95 disabled:opacity-50 ${
                        esAmarillo ? "bg-amber-700" : "bg-brand-terracotta-deep"
                      }`}
                    >
                      {item.accionUtil.etiqueta}
                    </button>
                  )}
                  {item.accionSecundaria && (
                    <button
                      type="button"
                      disabled={ocupado}
                      onClick={item.accionSecundaria.ejecutar}
                      className="min-h-12 w-full rounded-2xl bg-emerald-700 px-4 py-3 text-base font-bold text-white shadow-sm active:scale-95 disabled:opacity-50"
                    >
                      {item.accionSecundaria.etiqueta}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => handleMarcarUno(item)}
                    className={`min-h-12 w-full rounded-2xl px-4 py-3 text-base font-bold active:scale-95 disabled:opacity-50 ${
                      item.accionUtil
                        ? "border-2 border-brand-border bg-white text-brand-ink"
                        : esAmarillo
                        ? "bg-amber-700 text-white sm:col-span-2"
                        : "bg-brand-terracotta-deep text-white sm:col-span-2"
                    }`}
                  >
                    {procesandoId === item.id ? "Guardando…" : "Entendido"}
                  </button>
                </div>
              </article>
            );
          })}

          {/* Botón grande al final: Ya revisé todo */}
          <button
            type="button"
            disabled={marcandoTodo}
            onClick={handleMarcarTodo}
            className="min-h-14 w-full rounded-2xl border-2 border-brand-ink/20 bg-brand-ink px-5 py-3.5 text-lg font-black text-white shadow-md active:scale-[0.98] disabled:opacity-50"
          >
            {marcandoTodo ? "Marcando todo como revisado…" : "Ya revisé todo"}
          </button>
        </section>
      )}

      {/* Sección verde: ya revisadas hoy */}
      {revisadasHoy.length > 0 && (
        <section aria-label="Ya revisadas hoy" className="space-y-3 pt-2">
          <h3 className="font-display text-lg font-bold text-emerald-950">
            Ya revisadas hoy ({revisadasHoy.length})
          </h3>
          {revisadasHoy.map((item) => (
            <article
              key={`rev-${item.fuente}-${item.id}`}
              className="space-y-2 rounded-2xl border border-emerald-400 bg-emerald-50/70 p-4"
            >
              <div className="flex items-center gap-2">
                <IconCheckCircle aria-hidden="true" className="h-5 w-5 shrink-0 text-emerald-700" />
                <span className="text-xs font-black uppercase tracking-wide text-emerald-900">
                  Ya revisado
                </span>
              </div>
              <p className="text-base text-brand-ink">{item.quePaso}</p>
              <p className="text-base font-semibold text-brand-ink">{item.comoQuedo}</p>
              <p className="text-xs font-medium text-brand-ink/70">
                {formatearHoraSantiago(item.revisadoEn ?? item.fechaHora)}
              </p>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
