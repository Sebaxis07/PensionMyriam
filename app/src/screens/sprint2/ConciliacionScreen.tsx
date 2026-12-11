import { describirErrorUi } from "../../components/MensajeInterfaz";
import { Dialogo } from "../../components/Dialogo";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@powersync/react";
import {
  useConciliacion,
  recalcularConciliacion,
  conciliarPeriodo,
  generarCamaNoche,
  type ConciliacionRow
} from "../../features/conciliacion/useConciliacion";
import {
  justificarDescuadre,
  MOTIVOS_DESCUADRE,
  ETIQUETAS_MOTIVO,
  type MotivoDescuadre
} from "../../features/conciliacion/justificarDescuadre";
import { fechaHoySantiago, sumarDiasYMD } from "../../lib/fechaNegocio";
import {
  IconCalendar,
  IconCheckCircle,
  IconChevronLeft,
  IconChevronRight,
  IconClipboardCheck,
  IconClose,
  IconRefresh
} from "../../components/Icons";

const METADATA_SERVICIOS: Record<
  string,
  { label: string; verbo: string; icon: string }
> = {
  cama_noche: { label: "Noche de cama", verbo: "Durmieron", icon: "🛏️" },
  desayuno: { label: "Desayuno", verbo: "Comieron", icon: "☕" },
  almuerzo: { label: "Almuerzo", verbo: "Comieron", icon: "🍲" },
  cena: { label: "Cena", verbo: "Comieron", icon: "🍽️" }
};

function formatearFechaLegible(fechaIso: string): string {
  try {
    const [y, m, d] = fechaIso.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    const texto = date.toLocaleDateString("es-CL", {
      weekday: "long",
      day: "numeric",
      month: "long"
    });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  } catch {
    return fechaIso;
  }
}

function formatearFechaCorta(fechaIso: string): string {
  const p = fechaIso.split("-");
  return p.length === 3 ? `${p[2]}/${p[1]}` : fechaIso;
}

export function ConciliacionScreen({
  usuarioId,
  contratoEmpresaId,
  fechaInicial,
  onAbrirCierre
}: {
  usuarioId: string;
  contratoEmpresaId: string;
  fechaInicial?: string;
  onAbrirCierre?: () => void;
}) {
  const hoy = fechaHoySantiago();
  const diasRaw = useConciliacion(contratoEmpresaId);

  const { data: contratosInfo } = useQuery<{
    id: string;
    empresa_id: string;
    vigencia_desde: string;
    vigencia_hasta: string | null;
    headcount: number;
  }>(
    "select id, empresa_id, vigencia_desde, vigencia_hasta, headcount from contrato_empresa where id = ?",
    [contratoEmpresaId]
  );
  const contrato = contratosInfo?.[0];

  const [fechaSeleccionada, setFechaSeleccionada] = useState(fechaInicial || hoy);
  const [mostrarOtrosDias, setMostrarOtrosDias] = useState(false);

  useEffect(() => {
    if (fechaInicial) {
      setFechaSeleccionada(fechaInicial);
    }
  }, [fechaInicial]);

  useEffect(() => {
    if (!contrato) return;
    setFechaSeleccionada((actual) => {
      if (contrato.vigencia_hasta && actual > contrato.vigencia_hasta) {
        return contrato.vigencia_hasta;
      }
      if (actual < contrato.vigencia_desde) {
        return contrato.vigencia_desde;
      }
      return actual;
    });
  }, [contrato]);

  const [diaJustificando, setDiaJustificando] = useState<ConciliacionRow | null>(null);
  const [motivo, setMotivo] = useState<MotivoDescuadre>("ausencia_justificada");
  const [supervisorNombre, setSupervisorNombre] = useState("");

  const [actualizandoDia, setActualizandoDia] = useState(false);
  const [procesandoPeriodo, setProcesandoPeriodo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  const estaFueraDeVigencia = useMemo(() => {
    if (!contrato) return false;
    if (fechaSeleccionada < contrato.vigencia_desde) return true;
    if (contrato.vigencia_hasta && fechaSeleccionada > contrato.vigencia_hasta) return true;
    return false;
  }, [contrato, fechaSeleccionada]);

  const puedeRetroceder = useMemo(() => {
    if (!contrato) return true;
    return fechaSeleccionada > contrato.vigencia_desde;
  }, [contrato, fechaSeleccionada]);

  const puedeAvanzar = useMemo(() => {
    if (fechaSeleccionada >= hoy) return false;
    if (contrato?.vigencia_hasta && fechaSeleccionada >= contrato.vigencia_hasta) return false;
    return true;
  }, [contrato, fechaSeleccionada, hoy]);

  const conciliacionesPorFecha = useMemo(() => {
    const mapa = new Map<string, ConciliacionRow[]>();
    diasRaw.forEach((d) => {
      const list = mapa.get(d.fecha) || [];
      list.push(d);
      mapa.set(d.fecha, list);
    });
    return mapa;
  }, [diasRaw]);

  const todasLasFechas = useMemo(
    () => Array.from(conciliacionesPorFecha.keys()).sort().reverse(),
    [conciliacionesPorFecha]
  );

  const diasConPendientes = useMemo(
    () =>
      todasLasFechas.filter((f) => {
        const rows = conciliacionesPorFecha.get(f) || [];
        return rows.some((r) => r.estado === "pendiente" && r.cantidad_esperada !== r.cantidad_servida);
      }),
    [todasLasFechas, conciliacionesPorFecha]
  );

  const serviciosDia = useMemo(() => {
    const filas = conciliacionesPorFecha.get(fechaSeleccionada) || [];
    const tipos = ["cama_noche", "desayuno", "almuerzo", "cena"];
    return tipos.map((t) => {
      const fila = filas.find((f) => f.tipo === t);
      return {
        tipo: t,
        meta: METADATA_SERVICIOS[t] || { label: t, verbo: "Usaron", icon: "📌" },
        fila,
        servida: fila?.cantidad_servida ?? 0,
        esperada: fila?.cantidad_esperada ?? (contrato?.headcount ?? 0),
        estado: fila?.estado ?? "sin_datos",
        motivo: fila?.motivo,
        supervisor: fila?.supervisor_nombre
      };
    });
  }, [conciliacionesPorFecha, fechaSeleccionada, contrato?.headcount]);

  async function handleActualizarDia() {
    setError(null);
    setMensajeExito(null);
    setActualizandoDia(true);
    try {
      if (estaFueraDeVigencia) {
        throw new Error("Esta fecha está fuera de las fechas del contrato.");
      }
      // Nunca bloquear la revisión del día si cama_noche no puede contactar al servidor.
      try {
        await generarCamaNoche(fechaSeleccionada);
      } catch {
        // Sin conexión o timeout: recalcularConciliacion usa SQLite local.
      }
      const res = await recalcularConciliacion(contratoEmpresaId, fechaSeleccionada);
      setMensajeExito(
        res.modo === "local"
          ? `¡Listo! Se revisó el ${formatearFechaLegible(fechaSeleccionada)} ahora mismo en este celular (no necesita internet).`
          : `¡Listo! Se revisó el ${formatearFechaLegible(fechaSeleccionada)}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo revisar este día.");
    } finally {
      setActualizandoDia(false);
    }
  }

  async function handleConciliarMes() {
    setError(null);
    setMensajeExito(null);
    setProcesandoPeriodo(true);
    try {
      const mesInicio = `${fechaSeleccionada.slice(0, 7)}-01`;
      let desde = mesInicio;
      let hasta = hoy;
      if (contrato) {
        if (desde < contrato.vigencia_desde) desde = contrato.vigencia_desde;
        if (contrato.vigencia_hasta && hasta > contrato.vigencia_hasta) hasta = contrato.vigencia_hasta;
      }
      if (desde > hasta) {
        throw new Error("Este contrato no tiene días activos en este mes.");
      }
      const res = await conciliarPeriodo(contratoEmpresaId, desde, hasta);
      setMensajeExito(
        res.modo === "local"
          ? `¡Listo! Se revisaron ${res.diasProcesados} días ahora mismo en este celular (no necesita internet).`
          : `¡Listo! Se revisaron ${res.diasProcesados} días del mes.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo revisar el mes.");
    } finally {
      setProcesandoPeriodo(false);
    }
  }

  async function handleGuardarJustificacion(e: React.FormEvent) {
    e.preventDefault();
    if (!diaJustificando || !supervisorNombre.trim()) return;
    setError(null);
    try {
      await justificarDescuadre(usuarioId, {
        conciliacionDiariaId: diaJustificando.id,
        motivo,
        supervisorNombre: supervisorNombre.trim()
      });
      setDiaJustificando(null);
      setSupervisorNombre("");
      setMensajeExito("¡Explicación guardada! El cobro del contrato sigue completo.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la explicación.");
    }
  }

  const esHoy = fechaSeleccionada === hoy;

  return (
    <div className="ui-operativa mx-auto flex w-full max-w-4xl flex-col gap-4 pb-8">
      {/* 1. Cabecera clara en lenguaje de casa */}
      <div className="rounded-3xl border border-brand-border/80 bg-brand-card p-4 sm:p-5 shadow-card space-y-3">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sand-deep text-brand-terracotta-deep border border-brand-border">
            <IconClipboardCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-xl font-black text-brand-ink leading-tight">
              Revisar comidas y camas del día
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-brand-muted leading-snug">
              Si alguien faltó a comer o dormir, anota el motivo.{" "}
              <strong>El monto del contrato se cobra completo igual.</strong>
            </p>
          </div>
        </div>

        {/* Atajo si hay días con diferencias pendientes */}
        {diasConPendientes.length > 0 && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-xs sm:text-sm font-black text-amber-950">
              Tienes {diasConPendientes.length}{" "}
              {diasConPendientes.length === 1 ? "día" : "días"} con diferencias por explicar.
            </p>
            {!diasConPendientes.includes(fechaSeleccionada) && (
              <button
                type="button"
                onClick={() => setFechaSeleccionada(diasConPendientes[0])}
                className="min-h-10 rounded-xl bg-amber-700 px-3.5 py-2 text-xs font-black text-white active:scale-95"
              >
                Ir al día pendiente
              </button>
            )}
          </div>
        )}
      </div>

      {/* 2. Selector de día gigante y fácil de tocar */}
      <div className="rounded-3xl border border-brand-border/80 bg-brand-card p-4 shadow-card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={!puedeRetroceder || actualizandoDia}
            onClick={() => setFechaSeleccionada(sumarDiasYMD(fechaSeleccionada, -1))}
            aria-label="Día anterior"
            className="flex min-h-12 min-w-12 items-center justify-center gap-1 rounded-2xl border border-brand-border bg-white px-3 text-sm font-black text-brand-ink active:scale-95 disabled:opacity-35"
          >
            <IconChevronLeft className="h-5 w-5" />
            <span className="hidden sm:inline">Anterior</span>
          </button>

          <div className="text-center min-w-0 flex-1 px-1">
            <p className="font-display text-base sm:text-lg font-black text-brand-ink leading-tight">
              {formatearFechaLegible(fechaSeleccionada)}
            </p>
            <div className="mt-1 flex items-center justify-center gap-2">
              {esHoy ? (
                <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[11px] font-black text-emerald-900">
                  Hoy
                </span>
              ) : (
                !estaFueraDeVigencia && (
                  <button
                    type="button"
                    onClick={() => setFechaSeleccionada(hoy)}
                    className="text-xs font-black text-brand-terracotta-deep underline"
                  >
                    Volver a Hoy
                  </button>
                )
              )}
              {contrato && (
                <span className="text-xs font-semibold text-brand-muted">
                  · {contrato.headcount} contratados
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={!puedeAvanzar || actualizandoDia}
            onClick={() => setFechaSeleccionada(sumarDiasYMD(fechaSeleccionada, 1))}
            aria-label="Día siguiente"
            className="flex min-h-12 min-w-12 items-center justify-center gap-1 rounded-2xl border border-brand-border bg-white px-3 text-sm font-black text-brand-ink active:scale-95 disabled:opacity-35"
          >
            <span className="hidden sm:inline">Siguiente</span>
            <IconChevronRight className="h-5 w-5" />
          </button>
        </div>

        {/* 2 botones claros de actualización */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleActualizarDia}
            disabled={actualizandoDia || estaFueraDeVigencia}
            className="min-h-12 flex items-center justify-center gap-2 rounded-2xl bg-brand-ink px-4 py-2.5 text-sm font-black text-white shadow-sm active:scale-95 disabled:opacity-50"
          >
            <IconRefresh className={`h-4 w-4 ${actualizandoDia ? "motion-safe:animate-spin" : ""}`} />
            <span>{actualizandoDia ? "Revisando día…" : "Revisar este día"}</span>
          </button>

          <button
            type="button"
            onClick={handleConciliarMes}
            disabled={procesandoPeriodo}
            className="min-h-12 flex items-center justify-center gap-2 rounded-2xl border border-brand-border bg-brand-sand/60 px-4 py-2.5 text-sm font-black text-brand-ink active:scale-95 disabled:opacity-50"
          >
            <IconCalendar className="h-4 w-4 text-brand-terracotta-deep" />
            <span>{procesandoPeriodo ? "Revisando mes…" : "Revisar todo el mes"}</span>
          </button>
        </div>
      </div>

      {/* Avisos */}
      {mensajeExito && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm font-bold text-emerald-950"
        >
          <div className="flex items-center gap-2 min-w-0">
            <IconCheckCircle className="h-5 w-5 text-emerald-700 shrink-0" />
            <span>{mensajeExito}</span>
          </div>
          <button
            type="button"
            onClick={() => setMensajeExito(null)}
            className="p-1 font-bold text-emerald-800 shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-3.5 text-sm font-bold text-red-800">
          ⚠️ {describirErrorUi(error)}
        </div>
      )}

      {/* 3. Las 4 tarjetas simples de servicios del día */}
      {serviciosDia.some((s) => s.fila) ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {serviciosDia.map((s) => {
            const fila = s.fila;
            const diferencia = fila ? fila.cantidad_esperada - fila.cantidad_servida : 0;
            const esConciliado = fila?.estado === "conciliado";
            const esJustificado = fila?.estado === "con_diferencia_justificada";
            const esPendiente = !esConciliado && !esJustificado && Boolean(fila);

            return (
              <div
                key={s.tipo}
                className={`flex flex-col justify-between rounded-3xl border p-4 sm:p-5 shadow-card space-y-3 ${
                  esConciliado
                    ? "border-emerald-200 bg-white"
                    : esJustificado
                    ? "border-sky-200 bg-sky-50/40"
                    : "border-amber-300 bg-amber-50/50"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">{s.meta.icon}</span>
                      <h4 className="font-display text-lg font-black text-brand-ink">
                        {s.meta.label}
                      </h4>
                    </div>
                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-black shrink-0 ${
                        esConciliado
                          ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                          : esJustificado
                          ? "bg-sky-100 text-sky-900 border-sky-300"
                          : "bg-amber-100 text-amber-950 border-amber-300"
                      }`}
                    >
                      {!fila
                        ? "Sin revisar"
                        : esConciliado
                        ? "✓ Todo bien"
                        : esJustificado
                        ? "✓ Explicado"
                        : "Falta explicar"}
                    </span>
                  </div>

                  {fila ? (
                    <div className="grid grid-cols-2 gap-2 rounded-2xl border border-brand-border/60 bg-brand-sand/40 p-3 text-center">
                      <div>
                        <span className="block text-xs font-bold text-brand-muted">
                          {s.meta.verbo}
                        </span>
                        <span className="font-display text-3xl font-black text-brand-ink">
                          {s.servida}
                        </span>
                      </div>
                      <div className="border-l border-brand-border/60">
                        <span className="block text-xs font-bold text-brand-muted">
                          Contratados
                        </span>
                        <span className="font-display text-3xl font-black text-brand-terracotta-deep">
                          {s.esperada}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-brand-muted">
                      Toca «Revisar este día» arriba para contar este servicio.
                    </p>
                  )}

                  {esJustificado && (
                    <div className="rounded-2xl border border-sky-200 bg-white p-3 text-xs text-sky-950 space-y-0.5">
                      <p className="font-black">
                        Motivo: {ETIQUETAS_MOTIVO[s.motivo as MotivoDescuadre] || s.motivo}
                      </p>
                      <p className="text-sky-900">
                        Autorizó: <strong>{s.supervisor || "Supervisor"}</strong>
                      </p>
                    </div>
                  )}
                </div>

                <div className="pt-1">
                  {esPendiente && fila && (
                    <button
                      type="button"
                      onClick={() => {
                        setDiaJustificando(fila);
                        setError(null);
                      }}
                      className="w-full min-h-12 rounded-2xl bg-brand-terracotta-deep px-4 py-3 text-sm sm:text-base font-black text-white shadow-sm active:scale-95 transition"
                    >
                      Explicar diferencia ({Math.abs(diferencia)})
                    </button>
                  )}

                  {esJustificado && fila && (
                    <button
                      type="button"
                      onClick={() => {
                        setDiaJustificando(fila);
                        if (fila.motivo) setMotivo(fila.motivo as MotivoDescuadre);
                        if (fila.supervisor_nombre) setSupervisorNombre(fila.supervisor_nombre);
                        setError(null);
                      }}
                      className="w-full min-h-11 rounded-2xl border border-brand-border bg-white px-4 py-2 text-xs sm:text-sm font-bold text-brand-ink active:scale-95"
                    >
                      Cambiar explicación
                    </button>
                  )}

                  {esConciliado && (
                    <p className="text-center text-xs font-black text-emerald-800 py-1">
                      ✓ Coincide con lo contratado
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-3xl border border-dashed border-brand-border bg-brand-card p-8 text-center space-y-3 shadow-card">
          <p className="font-display text-lg font-black text-brand-ink">
            Este día todavía no se ha revisado
          </p>
          <p className="text-sm text-brand-muted max-w-sm mx-auto">
            Toca el botón de abajo para comparar las comidas registradas con el contrato.
          </p>
          <button
            type="button"
            onClick={handleActualizarDia}
            disabled={actualizandoDia || estaFueraDeVigencia}
            className="min-h-12 rounded-2xl bg-brand-terracotta-deep px-6 py-3 text-base font-black text-white shadow-brand active:scale-95 disabled:opacity-50"
          >
            {actualizandoDia ? "Revisando…" : "Revisar este día"}
          </button>
        </div>
      )}

      {/* 4. Otros días del mes (colapsado para no llenar la pantalla) */}
      {todasLasFechas.length > 1 && (
        <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-3.5 shadow-2xs space-y-2.5">
          <button
            type="button"
            onClick={() => setMostrarOtrosDias((v) => !v)}
            className="flex w-full min-h-10 items-center justify-between text-sm font-black text-brand-ink"
          >
            <span>Ver otros días del mes ({todasLasFechas.length})</span>
            <span className="text-xs text-brand-terracotta-deep">
              {mostrarOtrosDias ? "Ocultar ▲" : "Abrir ▼"}
            </span>
          </button>
          {mostrarOtrosDias && (
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 pt-1 max-h-48 overflow-y-auto">
              {todasLasFechas.map((f) => {
                const tienePendiente = diasConPendientes.includes(f);
                const seleccionada = f === fechaSeleccionada;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFechaSeleccionada(f)}
                    className={`min-h-11 flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-black transition ${
                      seleccionada
                        ? "border-brand-terracotta bg-orange-50 text-brand-terracotta-deep"
                        : "border-brand-border bg-white text-brand-ink"
                    }`}
                  >
                    <span>{formatearFechaCorta(f)}</span>
                    <span
                      className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                        tienePendiente ? "bg-amber-500" : "bg-emerald-600"
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Botón grande al pie para pasar al Cobro del mes */}
      {onAbrirCierre && (
        <button
          type="button"
          onClick={onAbrirCierre}
          className="w-full min-h-14 rounded-2xl bg-brand-terracotta-deep px-5 py-3.5 text-base font-black text-white shadow-brand active:scale-[0.99] transition"
        >
          Ir a Cobrar el mes →
        </button>
      )}

      {/* 5. Modal táctil para explicar diferencia (botones grandes de motivos) */}
      {diaJustificando && (
        <Dialogo
          titulo="Explicar diferencia"
          onCerrar={() => setDiaJustificando(null)}
          className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-3 sm:p-4 backdrop-blur-xs animate-fadeIn overflow-y-auto"
        >
          <div className="w-full max-w-md rounded-3xl border border-brand-border bg-brand-card p-5 sm:p-6 shadow-2xl space-y-4 my-auto">
            <div className="flex items-start justify-between pb-3 border-b border-brand-border/60">
              <div>
                <h3 className="font-display text-lg font-black text-brand-ink">
                  {METADATA_SERVICIOS[diaJustificando.tipo]?.label || diaJustificando.tipo}
                </h3>
                <p className="text-xs font-semibold text-brand-muted">
                  {formatearFechaLegible(diaJustificando.fecha)} · Diferencia de{" "}
                  {Math.abs(diaJustificando.cantidad_esperada - diaJustificando.cantidad_servida)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDiaJustificando(null)}
                aria-label="Cerrar diálogo"
                className="rounded-xl p-2 text-brand-muted hover:bg-brand-sand"
              >
                <IconClose className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleGuardarJustificacion} className="space-y-4">
              <div>
                <p className="mb-2 text-sm font-black text-brand-ink">1. Toca el motivo</p>
                <div className="grid grid-cols-1 gap-2">
                  {MOTIVOS_DESCUADRE.map((m) => {
                    const activo = motivo === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMotivo(m)}
                        className={`min-h-11 rounded-xl border px-3.5 py-2.5 text-left text-sm font-bold transition active:scale-[0.99] ${
                          activo
                            ? "border-brand-terracotta-deep bg-brand-terracotta-deep text-white shadow-sm"
                            : "border-brand-border bg-white text-brand-ink hover:bg-brand-sand/50"
                        }`}
                      >
                        {ETIQUETAS_MOTIVO[m]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="supervisor-nombre"
                  className="mb-1.5 block text-sm font-black text-brand-ink"
                >
                  2. ¿Qué supervisor autorizó?
                </label>
                <input
                  id="supervisor-nombre"
                  type="text"
                  placeholder="Ej: Juan Pérez"
                  value={supervisorNombre}
                  onChange={(e) => setSupervisorNombre(e.target.value)}
                  className="w-full min-h-12 rounded-2xl border-2 border-brand-border bg-white px-4 py-2.5 text-base font-bold text-brand-ink focus:border-brand-terracotta focus:outline-none"
                  required
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDiaJustificando(null)}
                  className="min-h-12 rounded-2xl border border-brand-border bg-white px-4 py-2.5 text-sm font-bold text-brand-ink"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!supervisorNombre.trim()}
                  className="flex-1 min-h-12 rounded-2xl bg-brand-terracotta-deep px-4 py-2.5 text-base font-black text-white shadow-brand disabled:opacity-50"
                >
                  Guardar explicación
                </button>
              </div>
            </form>
          </div>
        </Dialogo>
      )}
    </div>
  );
}
