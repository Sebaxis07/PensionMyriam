import { IconChevronLeft } from "../../components/Icons";

export type PasoComidas = 1 | 2 | 3 | 4;

export interface ResumenPasoSeleccionado {
  empresaNombre?: string;
  comidaIcon?: string;
  comidaLabel?: string;
  menuNombre?: string;
}

interface ComidasStepperHeaderProps {
  paso: PasoComidas;
  titulo: string;
  subtitulo?: string;
  resumen: ResumenPasoSeleccionado;
  onVolver: () => void;
  onIrAPaso: (destino: PasoComidas) => void;
}

const NOMBRES_PASO: Record<PasoComidas, string> = {
  1: "Empresa",
  2: "Comida",
  3: "Menú",
  4: "Quién comió"
};

/**
 * Cabecera guiada del módulo de Comidas (4 pasos).
 * Muestra siempre en qué paso está la usuaria, un botón grande de Volver
 * y chips tocables con lo que ya eligió para corregir en 1 toque.
 */
export function ComidasStepperHeader({
  paso,
  titulo,
  subtitulo,
  resumen,
  onVolver,
  onIrAPaso
}: ComidasStepperHeaderProps) {
  const porcentaje = (paso / 4) * 100;

  return (
    <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-3.5 sm:p-4 shadow-card space-y-3">
      {/* Fila superior: Volver + Paso X de 4 */}
      <div className="flex items-center justify-between gap-2">
        {paso > 1 ? (
          <button
            type="button"
            onClick={onVolver}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-brand-border bg-brand-sand/60 px-3.5 py-2 text-sm font-bold text-brand-ink hover:bg-brand-sand active:scale-95 transition"
          >
            <IconChevronLeft className="h-4 w-4 text-brand-terracotta-deep" />
            <span>Volver</span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-terracotta-deep/12 px-3 py-1 text-xs font-black uppercase tracking-wider text-brand-terracotta-deep">
            Registro de comidas
          </span>
        )}

        <span
          aria-live="polite"
          className="rounded-full bg-brand-sand-deep px-3 py-1 text-xs font-black text-brand-ink"
        >
          Paso {paso} de 4 · {NOMBRES_PASO[paso]}
        </span>
      </div>

      {/* Barra de progreso en 4 segmentos claros */}
      <div
        role="progressbar"
        aria-valuenow={paso}
        aria-valuemin={1}
        aria-valuemax={4}
        aria-label={`Paso ${paso} de 4: ${NOMBRES_PASO[paso]}`}
        className="h-2 w-full overflow-hidden rounded-full bg-brand-sand-deep"
      >
        <div
          className="h-full rounded-full bg-brand-terracotta-deep transition-all duration-300"
          style={{ width: `${porcentaje}%` }}
        />
      </div>

      {/* Título principal del paso actual */}
      <div>
        <h2 className="font-display text-xl sm:text-2xl font-black text-brand-ink leading-tight">
          {titulo}
        </h2>
        {subtitulo && (
          <p className="mt-0.5 text-sm text-brand-muted leading-snug">{subtitulo}</p>
        )}
      </div>

      {/* Resumen compacto de elecciones previas (tocables para volver a corregir) */}
      {paso > 1 && (resumen.empresaNombre || resumen.comidaLabel || resumen.menuNombre) && (
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-brand-border/50">
          {resumen.empresaNombre && (
            <button
              type="button"
              onClick={() => onIrAPaso(1)}
              title="Tocar para cambiar de empresa"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-brand-border/80 bg-brand-sand/50 px-2.5 py-1 text-xs font-bold text-brand-ink hover:bg-brand-sand active:scale-95 transition"
            >
              <span aria-hidden="true">🏢</span>
              <span className="max-w-[180px] truncate">{resumen.empresaNombre}</span>
            </button>
          )}

          {paso > 2 && resumen.comidaLabel && (
            <button
              type="button"
              onClick={() => onIrAPaso(2)}
              title="Tocar para cambiar la comida"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-brand-terracotta/30 bg-brand-terracotta-deep/10 px-2.5 py-1 text-xs font-bold text-brand-terracotta-deep hover:bg-brand-terracotta-deep/15 active:scale-95 transition"
            >
              {resumen.comidaIcon && <span aria-hidden="true">{resumen.comidaIcon}</span>}
              <span>{resumen.comidaLabel}</span>
            </button>
          )}

          {paso > 3 && resumen.menuNombre && (
            <button
              type="button"
              onClick={() => onIrAPaso(3)}
              title="Tocar para cambiar el menú o colación"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-950 hover:bg-emerald-100 active:scale-95 transition"
            >
              <span aria-hidden="true">✓</span>
              <span className="max-w-[180px] truncate">{resumen.menuNombre}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
