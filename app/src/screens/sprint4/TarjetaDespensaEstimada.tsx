import type { MetricasMargen } from "../../features/costos/types";
import { IconAlertTriangle, IconPackage } from "../../components/Icons";

interface TarjetaDespensaEstimadaProps {
  metricas: MetricasMargen;
}

function formatoPesos(valor: number): string {
  const signo = valor < 0 ? "-" : "";
  return `${signo}$${Math.abs(valor).toLocaleString("es-CL")}`;
}

export function TarjetaDespensaEstimada({ metricas }: TarjetaDespensaEstimadaProps) {
  const {
    stockRacionesEstimado,
    valorStockEstimado,
    coberturaDias,
    racionesPorDia,
    racionesCompradas,
    hayDescuadreStock
  } = metricas;

  const consumoSobreCompras = hayDescuadreStock || stockRacionesEstimado < 0;
  const faltanCompras = !consumoSobreCompras && racionesCompradas <= 0;

  const estado = consumoSobreCompras
    ? "consumo_sobre_compras"
    : faltanCompras
      ? "faltan_compras"
      : coberturaDias === null
        ? "sin_ritmo"
        : coberturaDias < 3
          ? "cobertura_baja"
          : "normal";

  const bordeTarjeta =
    estado === "consumo_sobre_compras"
      ? "border-orange-300 bg-orange-50/70"
      : estado === "cobertura_baja"
        ? "border-amber-300 bg-amber-50/60"
        : "border-brand-border/80 bg-brand-card";

  return (
    <div className={`flex flex-col justify-between rounded-3xl border p-5 shadow-card ${bordeTarjeta}`}>
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/80">
            Despensa estimada
          </span>
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
              estado === "cobertura_baja"
                ? "border-amber-300 bg-amber-100 text-amber-800"
                : "border-brand-border/60 bg-brand-sand-deep text-brand-terracotta-deep"
            }`}
          >
            {estado === "cobertura_baja" ? (
              <IconAlertTriangle className="h-4 w-4" />
            ) : (
              <IconPackage className="h-4 w-4" />
            )}
          </div>
        </div>

        {estado === "consumo_sobre_compras" ? (
          <div className="mt-3 rounded-2xl border border-orange-300 bg-orange-100/80 p-4 space-y-1.5">
            <p className="font-display text-base font-black text-orange-950">
              Se sirvió más de lo que se registró como comprado
            </p>
            <p className="text-xs leading-relaxed text-orange-950/90">
              Se sirvieron <strong>{metricas.racionesServidas}</strong> platos, pero las compras
              anotadas cubren <strong>{racionesCompradas}</strong>. Anota las compras faltantes con
              su fecha real.
            </p>
          </div>
        ) : estado === "faltan_compras" ? (
          <div className="mt-3 rounded-2xl border border-brand-border/70 bg-brand-sand-deep/60 p-4 space-y-1">
            <p className="font-display text-lg font-black text-brand-ink">
              Faltan compras por anotar
            </p>
            <p className="text-xs leading-relaxed text-brand-ink/80">
              Anota tus compras de mercadería para calcular cuántas raciones quedan en despensa.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-baseline gap-2">
              <span className="font-display text-3xl font-black text-brand-ink">
                {stockRacionesEstimado} raciones
              </span>
              {valorStockEstimado > 0 && (
                <span className="text-sm font-bold text-brand-ink/80">
                  ({formatoPesos(valorStockEstimado)})
                </span>
              )}
            </div>

            {estado === "sin_ritmo" && (
              <p className="mt-3 rounded-2xl border border-brand-border/60 bg-brand-sand-deep/70 p-3 text-xs leading-relaxed text-brand-ink/85">
                Todavía no hay suficiente consumo registrado para estimar cuántos días alcanza.
              </p>
            )}

            {estado === "cobertura_baja" && (
              <div className="mt-3 rounded-2xl border border-amber-300 bg-amber-100/80 p-3 text-xs font-semibold leading-relaxed text-amber-950">
                La despensa alcanzaría unos {coberturaDias} días al ritmo de esta semana.
              </div>
            )}

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-brand-border/50 bg-white/80 p-2.5">
                <span className="block font-semibold text-brand-ink/75">Alcanza para</span>
                <span className="mt-0.5 block font-display text-sm font-black text-brand-ink">
                  {coberturaDias === null ? "Sin ritmo aún" : `~${coberturaDias} días`}
                </span>
              </div>
              <div className="rounded-xl border border-brand-border/50 bg-white/80 p-2.5">
                <span className="block font-semibold text-brand-ink/75">Ritmo de consumo</span>
                <span className="mt-0.5 block font-display text-sm font-black text-brand-ink">
                  {racionesPorDia} platos/día
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      <p className="mt-3 border-t border-brand-border/40 pt-2.5 text-xs text-brand-ink/75">
        Es una estimación a partir de lo que anotaste, no un conteo de la despensa.
      </p>
    </div>
  );
}
