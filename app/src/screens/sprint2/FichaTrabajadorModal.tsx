import { useState } from "react";
import { Dialogo } from "../../components/Dialogo";
import { useFichaTrabajador } from "../../features/nomina/useFichaTrabajador";
import {
  IconBed,
  IconBriefcase,
  IconClose,
  IconUser,
  IconUtensils
} from "../../components/Icons";

interface FichaTrabajadorModalProps {
  trabajadorId: string;
  onCerrar: () => void;
  onCambiarPieza: () => void;
  onQuitarPieza: () => Promise<void>;
  onEliminarTrabajador: () => Promise<void>;
}

function formatearFechaCorta(ymd: string | null): string {
  if (!ymd) return "Sin término";
  const partes = ymd.split("-");
  if (partes.length !== 3) return ymd;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

const ESTADO_PIEZA_LABEL: Record<string, { texto: string; clase: string }> = {
  disponible: { texto: "Disponible", clase: "bg-emerald-100 text-emerald-900 border-emerald-300" },
  ocupada: { texto: "Ocupada", clase: "bg-amber-100 text-amber-950 border-amber-300" },
  en_aseo: { texto: "En aseo", clase: "bg-red-100 text-red-900 border-red-300" },
  en_mantencion: { texto: "En mantención", clase: "bg-stone-200 text-stone-800 border-stone-400" }
};

export function FichaTrabajadorModal({
  trabajadorId,
  onCerrar,
  onCambiarPieza,
  onQuitarPieza,
  onEliminarTrabajador
}: FichaTrabajadorModalProps) {
  const { ficha, resumenConsumos, cargando } = useFichaTrabajador(trabajadorId);
  const [periodo, setPeriodo] = useState<"mes" | "todo">("mes");
  const [mostrarHistorial, setMostrarHistorial] = useState(false);
  const [confirmandoEliminar, setConfirmandoEliminar] = useState(false);
  const [ejecutando, setEjecutando] = useState(false);

  const conteo = periodo === "mes" ? resumenConsumos.esteMes : resumenConsumos.todoContrato;
  const serviciosIncluidos = ficha
    ? [
        ficha.incluye_desayuno !== 0 && "Desayuno",
        ficha.incluye_almuerzo !== 0 && "Almuerzo",
        ficha.incluye_cena !== 0 && "Cena"
      ].filter((s): s is string => Boolean(s))
    : [];

  async function handleQuitar() {
    setEjecutando(true);
    try {
      await onQuitarPieza();
    } finally {
      setEjecutando(false);
    }
  }

  async function handleEliminar() {
    setEjecutando(true);
    try {
      await onEliminarTrabajador();
    } finally {
      setEjecutando(false);
    }
  }

  return (
    <Dialogo
      titulo={ficha ? `Ficha de ${ficha.nombre}` : "Ficha del trabajador"}
      onCerrar={() => !ejecutando && onCerrar()}
      className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-3 sm:p-4 backdrop-blur-sm animate-fadeIn overflow-y-auto"
    >
      <div className="relative w-full max-w-lg rounded-3xl border border-brand-border/80 bg-brand-card p-5 sm:p-6 shadow-2xl my-auto max-h-[92vh] overflow-y-auto space-y-4">
        {/* Encabezado */}
        <div className="flex items-start justify-between gap-3 border-b border-brand-border/60 pb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-sand-deep text-brand-terracotta-deep border border-brand-border">
              <IconUser className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-xl font-black text-brand-ink leading-tight break-words">
                {ficha?.nombre ?? "Cargando..."}
              </h3>
              <p className="text-xs sm:text-sm font-semibold text-brand-muted truncate">
                {ficha?.empresa_razon_social ?? "Empresa"}
                {ficha?.rut ? ` · RUT ${ficha.rut}` : ""}
              </p>
              {ficha?.anonimizado_at && (
                <span className="mt-1 inline-block rounded-full border border-stone-300 bg-stone-100 px-2.5 py-0.5 text-[11px] font-bold text-stone-700">
                  Datos personales anonimizados (Ley 21.719)
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar ficha"
            className="rounded-xl p-2 text-brand-ink/80 hover:bg-brand-sand-deep shrink-0"
          >
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        {cargando || !ficha ? (
          <div className="py-10 text-center text-sm font-semibold text-brand-muted">
            Cargando ficha del trabajador…
          </div>
        ) : (
          <>
            {/* BLOQUE 1: PIEZA Y CAMA */}
            <section className="rounded-2xl border border-brand-border/80 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <IconBed className="h-5 w-5 text-brand-terracotta-deep" />
                  <h4 className="font-display text-sm font-black uppercase tracking-wider text-brand-ink">
                    Pieza y cama
                  </h4>
                </div>
                {Boolean(ficha.alojado_ahora) && (
                  <span className="rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-0.5 text-xs font-black text-emerald-900">
                    Alojado ahora
                  </span>
                )}
              </div>

              {ficha.cama_id ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-display text-lg font-black text-emerald-950">
                      Pieza #{ficha.habitacion_numero ?? "?"}
                      {ficha.cama_numero ? ` · Cama ${ficha.cama_numero}` : ""}
                    </p>
                    {ficha.habitacion_estado && ESTADO_PIEZA_LABEL[ficha.habitacion_estado] && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                          ESTADO_PIEZA_LABEL[ficha.habitacion_estado].clase
                        }`}
                      >
                        {ESTADO_PIEZA_LABEL[ficha.habitacion_estado].texto}
                      </span>
                    )}
                  </div>
                  {ficha.reserva_fecha_inicio && (
                    <p className="text-xs font-semibold text-emerald-900">
                      Estadía: {formatearFechaCorta(ficha.reserva_fecha_inicio)} hasta{" "}
                      {formatearFechaCorta(ficha.reserva_fecha_fin)}
                    </p>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-3.5">
                  <p className="font-display text-base font-black text-amber-950">
                    Sin pieza asignada
                  </p>
                  <p className="text-xs text-amber-900">
                    Toca «Dar pieza» para asignarle una cama disponible.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={ejecutando}
                  onClick={onCambiarPieza}
                  className="flex-1 min-h-12 rounded-xl bg-brand-terracotta-deep px-4 py-2.5 text-sm font-black text-white shadow-sm active:scale-95 transition"
                >
                  {ficha.cama_id ? "Cambiar pieza" : "Dar pieza"}
                </button>
                {ficha.cama_id && !ficha.alojado_ahora && (
                  <button
                    type="button"
                    disabled={ejecutando}
                    onClick={handleQuitar}
                    className="min-h-12 rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm font-bold text-brand-ink hover:bg-brand-sand active:scale-95 transition"
                  >
                    Quitar pieza
                  </button>
                )}
              </div>
            </section>

            {/* BLOQUE 2: CONTRATO */}
            <section className="rounded-2xl border border-brand-border/80 bg-white p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <IconBriefcase className="h-5 w-5 text-brand-terracotta-deep" />
                <h4 className="font-display text-sm font-black uppercase tracking-wider text-brand-ink">
                  Contrato
                </h4>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs sm:text-sm">
                <div className="rounded-xl bg-brand-sand/50 p-2.5">
                  <span className="block text-[11px] font-bold text-brand-muted">Empresa</span>
                  <strong className="font-black text-brand-ink break-words">
                    {ficha.empresa_razon_social ?? "—"}
                  </strong>
                </div>
                <div className="rounded-xl bg-brand-sand/50 p-2.5">
                  <span className="block text-[11px] font-bold text-brand-muted">Tarifa diaria</span>
                  <strong className="font-black text-brand-terracotta-deep">
                    {ficha.tarifa_convenida != null
                      ? `$${ficha.tarifa_convenida.toLocaleString("es-CL")}/día`
                      : "—"}
                  </strong>
                </div>
                <div className="rounded-xl bg-brand-sand/50 p-2.5">
                  <span className="block text-[11px] font-bold text-brand-muted">Vigencia</span>
                  <strong className="font-bold text-brand-ink">
                    {formatearFechaCorta(ficha.vigencia_desde)} –{" "}
                    {formatearFechaCorta(ficha.vigencia_hasta)}
                  </strong>
                </div>
                <div className="rounded-xl bg-brand-sand/50 p-2.5">
                  <span className="block text-[11px] font-bold text-brand-muted">Contratados</span>
                  <strong className="font-bold text-brand-ink">
                    {ficha.headcount ?? "—"} personas
                  </strong>
                </div>
              </div>

              {serviciosIncluidos.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-xs font-bold text-brand-muted">Incluye:</span>
                  {serviciosIncluidos.map((s) => (
                    <span
                      key={s}
                      className="rounded-full border border-brand-border bg-brand-sand/60 px-2.5 py-0.5 text-xs font-bold text-brand-ink"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              )}
            </section>

            {/* BLOQUE 3: CONSUMOS */}
            <section className="rounded-2xl border border-brand-border/80 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <IconUtensils className="h-5 w-5 text-brand-terracotta-deep" />
                  <h4 className="font-display text-sm font-black uppercase tracking-wider text-brand-ink">
                    Consumos
                  </h4>
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-brand-border bg-brand-sand/50 p-1">
                  <button
                    type="button"
                    onClick={() => setPeriodo("mes")}
                    className={`min-h-9 rounded-lg px-2.5 text-xs font-black transition ${
                      periodo === "mes"
                        ? "bg-brand-terracotta-deep text-white"
                        : "text-brand-ink/80"
                    }`}
                  >
                    Este mes
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodo("todo")}
                    className={`min-h-9 rounded-lg px-2.5 text-xs font-black transition ${
                      periodo === "todo"
                        ? "bg-brand-terracotta-deep text-white"
                        : "text-brand-ink/80"
                    }`}
                  >
                    Todo
                  </button>
                </div>
              </div>

              {/* 5 contadores grandes */}
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-center">
                {[
                  { label: "Desayunos", valor: conteo.desayuno },
                  { label: "Almuerzos", valor: conteo.almuerzo },
                  { label: "Cenas", valor: conteo.cena },
                  { label: "Colaciones", valor: conteo.colacion },
                  { label: "Noches", valor: conteo.cama_noche }
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-2xl border border-brand-border/60 bg-brand-sand-deep/50 p-2.5"
                  >
                    <span className="block font-display text-xl font-black text-brand-ink">
                      {item.valor}
                    </span>
                    <span className="block text-[11px] font-bold text-brand-muted">
                      {item.label}
                    </span>
                  </div>
                ))}
              </div>

              {/* Historial diario desplegable */}
              {resumenConsumos.historialDiario.length > 0 ? (
                <div className="border-t border-brand-border/50 pt-2">
                  <button
                    type="button"
                    onClick={() => setMostrarHistorial((v) => !v)}
                    className="flex w-full min-h-10 items-center justify-between text-xs font-black text-brand-terracotta-deep"
                  >
                    <span>
                      Ver detalle por día ({resumenConsumos.historialDiario.length}{" "}
                      {resumenConsumos.historialDiario.length === 1 ? "día" : "días"})
                    </span>
                    <span>{mostrarHistorial ? "Ocultar ▲" : "Abrir ▼"}</span>
                  </button>

                  {mostrarHistorial && (
                    <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {resumenConsumos.historialDiario.slice(0, 15).map((dia) => (
                        <div
                          key={dia.fechaYmd}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-border/60 bg-brand-sand/30 px-3 py-2 text-xs"
                        >
                          <span className="font-black text-brand-ink">
                            {formatearFechaCorta(dia.fechaYmd)}
                          </span>
                          <span className="font-semibold text-brand-ink/85">
                            {dia.items.map((i) => i.etiqueta).join(", ")}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-brand-muted text-center py-1">
                  Todavía no tiene consumos registrados.
                </p>
              )}
            </section>

            {/* ZONA SEGURA: ELIMINAR CON CONFIRMACIÓN */}
            <div className="border-t border-brand-border/60 pt-3">
              {!confirmandoEliminar ? (
                <button
                  type="button"
                  disabled={ejecutando}
                  onClick={() => setConfirmandoEliminar(true)}
                  className="w-full min-h-11 rounded-xl border border-red-200 bg-red-50/70 px-4 py-2 text-xs sm:text-sm font-bold text-red-800 hover:bg-red-100 transition"
                >
                  Eliminar persona de la nómina
                </button>
              ) : (
                <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-3.5 space-y-2.5">
                  <p className="text-xs sm:text-sm font-black text-red-950">
                    ¿Seguro que quieres sacar a {ficha.nombre} de la nómina?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={ejecutando}
                      onClick={handleEliminar}
                      className="flex-1 min-h-11 rounded-xl bg-red-700 px-3 py-2 text-sm font-black text-white active:scale-95"
                    >
                      {ejecutando ? "Eliminando..." : "Sí, eliminar"}
                    </button>
                    <button
                      type="button"
                      disabled={ejecutando}
                      onClick={() => setConfirmandoEliminar(false)}
                      className="min-h-11 rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-bold text-brand-ink"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Dialogo>
  );
}
