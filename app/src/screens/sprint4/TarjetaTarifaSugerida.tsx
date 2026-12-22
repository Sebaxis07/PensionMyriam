import type { MetricasMargen } from "../../features/costos/types";
import type { ResultadoMargenAvanzado } from "../../features/costos/margenContratos";
import { MARGEN_META_TARIFA, TEXTO_SUPUESTOS_MARGEN } from "../../features/costos/umbralesMargen";
import { generarRecomendacionMargen } from "../../features/costos/recomendarMargen";
import { BotonExplicacion } from "../../components/BotonExplicacion";

interface TarjetaTarifaSugeridaProps {
  /** Fuente única de verdad (Fase 4): tarifa mínima proyectada. */
  margenAvanzado?: ResultadoMargenAvanzado;
  /** Compatibilidad para tests/llamadores antiguos; si viene margenAvanzado, manda este. */
  metricas?: MetricasMargen;
  /** Si los costos están desactualizados (>14 días), se oculta la tarifa para evitar decisiones con datos viejos. */
  esProvisional?: boolean;
  etiquetaFechaAlDia?: string;
  onAnotarCompra?: () => void;
}

export function TarjetaTarifaSugerida({
  margenAvanzado,
  metricas,
  esProvisional = false,
  etiquetaFechaAlDia,
  onAnotarCompra
}: TarjetaTarifaSugeridaProps) {
  const tarifaMinimaSugerida =
    margenAvanzado?.tarifaMinimaSugerida ?? metricas?.tarifaMinimaSugerida ?? 0;
  const costoDiarioTrabajador =
    margenAvanzado?.costoDiarioPorPersona ?? metricas?.costoDiarioTrabajador ?? 0;
  const totalRacionesMetodos = margenAvanzado
    ? margenAvanzado.desgloseMetodos.racionesPorReceta +
      margenAvanzado.desgloseMetodos.racionesPorRendimiento +
      margenAvanzado.desgloseMetodos.racionesPorSupuesto
    : 0;
  const costoDiarioEsEstimado = margenAvanzado
    ? totalRacionesMetodos === 0
    : Boolean(metricas?.costoDiarioEsEstimado);

  const contratosBajoMinimo = margenAvanzado
    ? margenAvanzado.contratos.filter((c) => c.tarifaBajoMinimo)
    : [];

  const recomendacion =
    contratosBajoMinimo.length > 0
      ? contratosBajoMinimo
          .map(
            (c) =>
              `${c.razonSocial} paga $${c.tarifaConvenida.toLocaleString("es-CL")}/día, bajo la tarifa mínima sugerida de $${tarifaMinimaSugerida.toLocaleString("es-CL")}.`
          )
          .join(" ")
      : margenAvanzado
        ? margenAvanzado.estadoSemaforoReal === "amarillo" || margenAvanzado.estadoSemaforoReal === "rojo"
          ? generarRecomendacionMargen({
              margenPorcentaje: margenAvanzado.margenRealPct,
              costoDiarioTrabajador,
              tarifaMinimaSugerida
            })
          : "Todos los contratos activos cubren la tarifa mínima sugerida."
        : (metricas?.recomendacion ?? "");

  const porcentajeMeta = Math.round(MARGEN_META_TARIFA * 100);

  if (esProvisional) {
    return (
      <div
        id="tour-card-tarifa-minima"
        className="rounded-3xl border border-stone-300 bg-stone-100/90 p-5 md:p-6 shadow-card space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-stone-700">
            Tarifa mínima sugerida
          </span>
          <span className="rounded-full border border-stone-400 bg-stone-200 px-3 py-0.5 text-xs font-black text-stone-800">
            No confiable · Provisional
          </span>
        </div>

        <h3 className="font-display text-lg font-black text-stone-900">
          Oculta mientras falten compras recientes
        </h3>
        <p className="text-sm text-stone-700 leading-relaxed">
          {etiquetaFechaAlDia
            ? `${etiquetaFechaAlDia}. `
            : "Los costos de compras están desactualizados. "}
          Para evitar negociar precios con datos viejos, esta cifra se muestra solo cuando las
          compras están al día.
        </p>

        {onAnotarCompra && (
          <button
            type="button"
            onClick={onAnotarCompra}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-terracotta-deep px-4 py-2 text-sm font-black text-white shadow-brand active:scale-95"
          >
            Anotar compra
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      id="tour-card-tarifa-minima"
      className="rounded-3xl border border-brand-border/80 bg-brand-card p-5 md:p-6 shadow-card"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-2.5 max-w-xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/80">
              Tarifa mínima sugerida
            </span>
            <BotonExplicacion
              titulo="Tarifa Mínima Sugerida"
              queEs={TEXTO_SUPUESTOS_MARGEN}
              comoSeUsa={`Usa el costo proyectado por persona al día (comidas + gastos prorrateados del mes completo) buscando al menos un ${porcentajeMeta}% de ganancia. Puedes editar la meta en Metas.`}
              ejemplo={`Con un costo proyectado de $${costoDiarioTrabajador.toLocaleString("es-CL")} diarios por persona, la tarifa sugerida es $${tarifaMinimaSugerida.toLocaleString("es-CL")}.`}
            />
          </div>

          <h3 className="font-display text-lg font-black text-brand-ink">
            Referencia por persona al día
          </h3>

          {costoDiarioEsEstimado ? (
            <p className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold leading-relaxed text-amber-950">
              Todavía no hay consumos suficientes este mes, así que esto usa un valor de referencia (
              <strong>${costoDiarioTrabajador.toLocaleString("es-CL")}</strong> por persona al día).
            </p>
          ) : (
            <p className="text-sm text-brand-ink/90 leading-relaxed">
              Con el costo proyectado del mes, cada persona te cuesta{" "}
              <strong>${costoDiarioTrabajador.toLocaleString("es-CL")} al día</strong>.
            </p>
          )}

          {recomendacion && (
            <p className="text-sm text-brand-ink/90 leading-relaxed">{recomendacion}</p>
          )}
        </div>

        <div className="rounded-2xl bg-amber-50 p-4 border border-amber-200 text-center shrink-0 min-w-[200px]">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-900">
            Tarifa sugerida
          </p>
          <p className="font-display text-2xl font-black text-amber-950 mt-0.5">
            ${tarifaMinimaSugerida.toLocaleString("es-CL")}
          </p>
          <p className="text-xs text-amber-800 font-semibold mt-1">
            por persona / día completo
          </p>
        </div>
      </div>
    </div>
  );
}
