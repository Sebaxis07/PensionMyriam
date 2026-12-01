import type { MetricasMargen } from "../../features/costos/types";
import { IconPlus, IconUtensils } from "../../components/Icons";

interface TarjetaCostoRacionProps {
  metricas: MetricasMargen;
  onAbrirCompraConRendimiento?: () => void;
}

export function TarjetaCostoRacion({
  metricas,
  onAbrirCompraConRendimiento
}: TarjetaCostoRacionProps) {
  const { costoPorRacion, racionesCompradas, racionesServidas, costoServido } = metricas;
  const sinDato = costoPorRacion === 0;

  return (
    <div className="flex flex-col justify-between rounded-3xl border border-brand-border/80 bg-brand-card p-5 shadow-card">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/80">
            Costo por ración
          </span>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand-border/60 bg-brand-sand-deep text-brand-terracotta-deep">
            <IconUtensils className="h-4 w-4" />
          </div>
        </div>

        {sinDato ? (
          <div className="mt-3 space-y-3">
            <p className="font-display text-base font-bold text-brand-ink leading-snug">
              Aún no podemos calcular el costo de cada plato
            </p>
            <p className="text-sm text-brand-ink/85 leading-relaxed">
              Para saber cuánto te cuesta cada plato, anota en tus compras cuántas raciones rinde la
              mercadería.
            </p>
            {onAbrirCompraConRendimiento && (
              <button
                type="button"
                onClick={onAbrirCompraConRendimiento}
                className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-4 py-2.5 text-sm font-bold text-white shadow-brand transition active:scale-95"
              >
                <IconPlus className="h-4 w-4" />
                <span>Anotar compra con rendimiento</span>
              </button>
            )}
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-3xl font-black text-brand-ink">
                ${costoPorRacion.toLocaleString("es-CL")}
              </span>
              <span className="text-sm font-semibold text-brand-ink/75">por plato servido</span>
            </div>

            <p className="text-sm text-brand-ink/90 leading-relaxed">
              Cada plato que sirves te está costando{" "}
              <strong>${costoPorRacion.toLocaleString("es-CL")}</strong>. Este mes has servido{" "}
              <strong>{racionesServidas} platos</strong>.
            </p>

            <div className="grid grid-cols-3 gap-2 pt-1 text-center">
              <div className="rounded-xl border border-brand-border/50 bg-brand-sand-deep p-2.5">
                <span className="block text-[11px] font-semibold text-brand-ink/75">
                  Raciones compradas
                </span>
                <span className="mt-0.5 block font-display text-sm font-black text-brand-ink">
                  {racionesCompradas}
                </span>
              </div>
              <div className="rounded-xl border border-brand-border/50 bg-brand-sand-deep p-2.5">
                <span className="block text-[11px] font-semibold text-brand-ink/75">
                  Raciones servidas
                </span>
                <span className="mt-0.5 block font-display text-sm font-black text-brand-ink">
                  {racionesServidas}
                </span>
              </div>
              <div className="rounded-xl border border-brand-border/50 bg-brand-sand-deep p-2.5">
                <span className="block text-[11px] font-semibold text-brand-ink/75">
                  Valor de lo servido
                </span>
                <span className="mt-0.5 block font-display text-sm font-black text-brand-terracotta-deep">
                  ${costoServido.toLocaleString("es-CL")}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
