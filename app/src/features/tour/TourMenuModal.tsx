import { Dialogo } from "../../components/Dialogo";
import { IconHelpCircle, IconChartBar, IconWifi, IconDoorExit, IconCompass } from "../../components/Icons";
import type { TabType } from "../../components/Header";
import {
  LISTA_GUIAS_TAREAS,
  GUIAS_POR_TAREA,
  obtenerGuiaContextual,
  type GuiaTareaId
} from "./tourConfig";

interface TourMenuModalProps {
  onCerrar: () => void;
  tabActual: TabType;
  modoActual: "operativo" | "admin";
  onIniciarGuia: (guiaId: GuiaTareaId) => void;
  esAdmin: boolean;
}

export function TourMenuModal({
  onCerrar,
  tabActual,
  modoActual,
  onIniciarGuia,
  esAdmin
}: TourMenuModalProps) {
  const guiaContextual = obtenerGuiaContextual(tabActual, modoActual);
  const guiaAdmin = GUIAS_POR_TAREA.admin;

  function lanzar(id: GuiaTareaId) {
    onCerrar();
    onIniciarGuia(id);
  }

  return (
    <Dialogo
      titulo="Ayuda y guías rápidas"
      onCerrar={onCerrar}
      className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/60 p-3 sm:p-4 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl sm:rounded-3xl border border-brand-border bg-brand-card p-4 sm:p-6 shadow-2xl">
        {/* Encabezado */}
        <div className="flex items-start justify-between gap-2 pb-3.5 border-b border-brand-border/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sand-light text-brand-terracotta-deep border border-brand-border/60 shadow-xs">
              <IconHelpCircle className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-brand-terracotta-deep">
                Ayuda rápida paso a paso
              </p>
              <h2 className="font-display text-xl font-black text-brand-ink">
                ¿Qué quieres hacer hoy?
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-brand-ink/80 hover:bg-brand-sand hover:text-brand-ink transition-colors"
            aria-label="Cerrar ayuda"
            title="Cerrar ayuda"
          >
            <IconDoorExit className="h-5 w-5" />
          </button>
        </div>

        {/* 1. Ayuda contextual de la pantalla actual (? inteligente) */}
        <div className="mt-4">
          <button
            type="button"
            onClick={() => lanzar(guiaContextual.id)}
            className="w-full text-left flex items-center gap-3.5 p-3.5 sm:p-4 rounded-2xl border-2 border-brand-terracotta-deep bg-brand-terracotta-deep text-white shadow-brand active:scale-[0.98] transition-all"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-xl">
              <IconCompass className="h-6 w-6 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="block text-[11px] font-extrabold uppercase tracking-wider text-white/85">
                Guía de esta pantalla · {guiaContextual.etiquetaPasos}
              </span>
              <span className="block font-display text-base font-black leading-snug">
                {guiaContextual.emoji} {guiaContextual.titulo} →
              </span>
            </div>
          </button>
        </div>

        {/* 2. Micro-guías por tarea real (2 a 3 pasos cada una) */}
        <div className="mt-4">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-ink/70 mb-2">
            Otras guías cortas
          </p>
          <div className="space-y-2.5">
            {LISTA_GUIAS_TAREAS.map((guia) => (
              <button
                key={guia.id}
                type="button"
                onClick={() => lanzar(guia.id)}
                className="w-full min-h-[56px] text-left flex items-start gap-3 p-3.5 rounded-2xl border border-brand-border/80 bg-brand-sand-light/60 hover:bg-brand-sand-light hover:border-brand-terracotta/50 active:scale-[0.99] transition-all shadow-xs"
              >
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white border border-brand-border/60 text-xl"
                >
                  {guia.emoji}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-display text-sm sm:text-base font-extrabold text-brand-ink">
                      {guia.titulo}
                    </span>
                    <span className="rounded-full bg-brand-sand px-2.5 py-0.5 text-xs font-bold text-brand-terracotta-deep shrink-0">
                      {guia.etiquetaPasos}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-brand-ink/80 mt-0.5 leading-snug">
                    {guia.descripcion}
                  </p>
                </div>
              </button>
            ))}

            {/* Guía del Panel de Ganancias / Control */}
            {esAdmin && (
              <button
                type="button"
                onClick={() => lanzar(guiaAdmin.id)}
                className="w-full min-h-[56px] text-left flex items-start gap-3 p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50 active:scale-[0.99] transition-all shadow-xs"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-700 border border-emerald-200">
                  <IconChartBar className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-display text-sm sm:text-base font-extrabold text-brand-ink">
                      {guiaAdmin.titulo}
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 shrink-0">
                      {guiaAdmin.etiquetaPasos}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-brand-ink/80 mt-0.5 leading-snug">
                    {guiaAdmin.descripcion}
                  </p>
                </div>
              </button>
            )}
          </div>
        </div>

        {/* 3. Leyenda rápida de colores de las piezas (colores reales RNF-04) */}
        <div className="mt-4 rounded-2xl border border-brand-border/70 bg-white p-3.5 space-y-2">
          <p className="text-xs font-extrabold uppercase tracking-wider text-brand-ink/75">
            ¿Qué significa cada color de pieza?
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
            <li className="flex items-center gap-2.5">
              <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-estado-disponible" />
              <span className="text-brand-ink">
                <strong>Verde</strong>: Libre para ocupar
              </span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-estado-ocupada" />
              <span className="text-brand-ink">
                <strong>Amarillo</strong>: Ocupada
              </span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-estado-en_aseo" />
              <span className="text-brand-ink">
                <strong>Rojo</strong>: Falta hacer aseo
              </span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-estado-en_mantencion" />
              <span className="text-brand-ink">
                <strong>Gris</strong>: En mantención
              </span>
            </li>
          </ul>
        </div>

        {/* 4. Recordatorio de trabajo sin Internet */}
        <div className="mt-3 flex items-start gap-3 p-3.5 rounded-2xl border border-brand-border/60 bg-brand-sand/30 text-left">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-brand-ink border border-brand-border/60">
            <IconWifi className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="font-display text-sm font-bold text-brand-ink block">
              Trabajo sin señal en Paposo
            </span>
            <p className="text-xs sm:text-sm text-brand-ink/80 mt-0.5 leading-relaxed">
              Puedes anotar piezas, aseo y comidas sin Internet: se guarda en este celular y se sube solo al volver la señal. Sin señal, anota reservas nuevas solo en un celular.
            </p>
          </div>
        </div>

        {/* Pie de modal */}
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onCerrar}
            className="min-h-[44px] rounded-xl bg-brand-sand px-5 py-2.5 text-sm font-bold text-brand-ink hover:bg-brand-sand-light transition-all"
          >
            Cerrar
          </button>
        </div>
      </div>
    </Dialogo>
  );
}
