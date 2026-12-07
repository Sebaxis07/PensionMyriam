import { useMargenAvanzado } from "../../features/costos/useMargenAvanzado";
import type { NivelConfiabilidadMargen } from "../../features/costos/margenContratos";
import type { EstadoSemaforoMargen } from "../../features/costos/types";
import { BotonExplicacion } from "../../components/BotonExplicacion";
import { IconAlertTriangle, IconBriefcase, IconCheckCircle } from "../../components/Icons";

const ESTILO_CONFIABILIDAD: Record<
  NivelConfiabilidadMargen,
  { badge: string; label: string }
> = {
  alta: {
    badge: "bg-emerald-100 text-emerald-900 border-emerald-300",
    label: "Confiabilidad Alta"
  },
  media: {
    badge: "bg-amber-100 text-amber-900 border-amber-300",
    label: "Confiabilidad Media"
  },
  parcial: {
    badge: "bg-orange-100 text-orange-950 border-orange-300",
    label: "Confiabilidad Parcial"
  }
};

const ESTILO_SEMAFORO: Record<EstadoSemaforoMargen, string> = {
  verde: "bg-emerald-100 text-emerald-900 border-emerald-300",
  amarillo: "bg-amber-100 text-amber-900 border-amber-300",
  rojo: "bg-red-100 text-red-900 border-red-300",
  gris: "bg-stone-200 text-stone-800 border-stone-400"
};

function formatoPesos(valor: number): string {
  const signo = valor < 0 ? "-" : "";
  return `${signo}$${Math.abs(Math.round(valor)).toLocaleString("es-CL")}`;
}

/**
 * Fase 4 (v2) — Ganancia por contrato B2B, jerarquía de costo por ración,
 * insignia de confiabilidad, indirectos y bloque de turistas (parcial).
 * Exclusivo para la Administradora.
 */
export function TablaMargenContratos() {
  const m = useMargenAvanzado();
  const badgeConf = ESTILO_CONFIABILIDAD[m.confiabilidad];

  return (
    <div className="rounded-3xl border border-brand-border/80 bg-brand-card p-5 md:p-6 shadow-card space-y-5">
      {/* Cabecera + insignia de confiabilidad */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sand-deep border border-brand-border text-brand-terracotta-deep">
            <IconBriefcase className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg font-black text-brand-ink leading-tight">
                Ganancia por empresa contratista
              </h3>
              <BotonExplicacion
                titulo="Cómo se calcula la ganancia por contrato"
                queEs="Cada empresa paga por todos sus trabajadores contratados, aunque algunos no coman todos los días. El costo usa las comidas realmente servidas (por receta si existe, si no por rendimiento o supuesto) más su parte de gas, aseo y otros gastos."
                comoSeUsa="Los gastos de gas, aseo y otros se cargan completos en la ganancia hasta hoy, y se reparten entre las personas-día del mes completo para proyectar el mes y calcular la tarifa mínima sugerida (así comprar gas a principio de mes no infla la tarifa). Los costos usan el precio promedio vigente hoy (no el histórico de cada día pasado), y las metas de colores son valores iniciales que puedes editar en Metas."
                ejemplo="Si una empresa contrata 10 personas y comen 8, el dinero de las 2 personas que no comieron aparece como 'Ingreso por contratados que no consumieron'."
              />
            </div>
            <p className="text-xs sm:text-sm text-brand-ink/80 mt-0.5">
              {m.desgloseMetodos.etiquetaResumen}
            </p>
          </div>
        </div>

        <span
          className={`shrink-0 rounded-full border px-3 py-1 text-xs font-black ${badgeConf.badge}`}
        >
          {badgeConf.label}
        </span>
      </div>

      {/* Resumen Real a la fecha vs Proyectado del mes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-2xl border border-brand-border/80 bg-white p-3.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-brand-ink/75">
              Ganancia real a la fecha
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-xs font-black ${
                ESTILO_SEMAFORO[m.estadoSemaforoReal]
              }`}
            >
              {m.margenRealPct}%
            </span>
          </div>
          <p className="mt-1 font-display text-xl font-black text-brand-ink">
            {formatoPesos(m.margenRealMonto)}
          </p>
          <p className="mt-0.5 text-xs text-brand-ink/75">
            Ingresos {formatoPesos(m.ingresosDevengadosTotal)} − Costos{" "}
            {formatoPesos(m.costoRealTotal)} (indirectos completos)
          </p>
        </div>

        <div className="rounded-2xl border border-brand-border/80 bg-white p-3.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-brand-ink/75">
              Ganancia proyectada del mes
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-xs font-black ${
                ESTILO_SEMAFORO[m.estadoSemaforoProyectado]
              }`}
            >
              {m.margenProyectadoPct}%
            </span>
          </div>
          <p className="mt-1 font-display text-xl font-black text-brand-ink">
            {formatoPesos(m.margenProyectadoMonto)}
          </p>
          <p className="mt-0.5 text-xs text-brand-ink/75">
            Ingresos {formatoPesos(m.ingresosProyectadosMes)} − Costos{" "}
            {formatoPesos(m.costoProyectadoMes)} (indirectos prorrateados)
          </p>
        </div>
      </div>

      {/* Explicación de confiabilidad e indirectos */}
      <div className="rounded-2xl border border-brand-border/70 bg-brand-sand-deep/50 p-3.5 text-xs text-brand-ink/85 space-y-1">
        <p>{m.motivoConfiabilidad}</p>
        <p>
          <strong>Gas, aseo y otros gastos:</strong>{" "}
          {formatoPesos(m.costosIndirectosReal)} cargados completos en lo que va del mes (y{" "}
          {formatoPesos(m.costosIndirectosProyectados)} proyectados por persona-día para el mes
          completo).
        </p>
        {m.desgloseMetodos.insumosSinPrecioEnRecetas.length > 0 && (
          <p className="text-amber-900 font-semibold">
            Insumos en recetas sin precio registrado todavía:{" "}
            {m.desgloseMetodos.insumosSinPrecioEnRecetas.join(", ")}.
          </p>
        )}
      </div>

      {/* Lista de contratos B2B */}
      {m.contratos.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-brand-border p-6 text-center text-sm text-brand-ink/75">
          Todavía no hay contratos de empresas vigentes este mes.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {m.contratos.map((c) => (
            <div
              key={c.contratoId}
              className="rounded-2xl border border-brand-border/80 bg-white p-4 shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-display text-base font-black text-brand-ink">
                    {c.razonSocial}
                  </h4>
                  <p className="text-xs text-brand-ink/75">
                    {c.headcount} trabajadores · ${c.tarifaConvenida.toLocaleString("es-CL")}/día ·{" "}
                    {c.diasActivosHastaHoy} días
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-black ${
                    ESTILO_SEMAFORO[c.estadoSemaforo]
                  }`}
                >
                  {c.margenPct}%
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-brand-sand-deep/60 p-2.5">
                  <span className="block text-brand-ink/75">Corresponde cobrar</span>
                  <span className="font-display text-sm font-black text-brand-ink">
                    {formatoPesos(c.ingresoDevengado)}
                  </span>
                </div>
                <div className="rounded-xl bg-brand-sand-deep/60 p-2.5">
                  <span className="block text-brand-ink/75">Costo real (comidas + gastos)</span>
                  <span className="font-display text-sm font-black text-brand-ink">
                    {formatoPesos(c.costoTotal)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-sm pt-1 border-t border-brand-border/50">
                <span className="font-bold text-brand-ink/80">Ganancia hasta hoy:</span>
                <span className="font-display text-base font-black text-brand-terracotta-deep">
                  {formatoPesos(c.margenMonto)}
                </span>
              </div>

              {/* Métrica clave del negocio: ingreso por contratados que no consumieron */}
              <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950">
                <div className="flex items-center gap-1.5">
                  <IconCheckCircle className="h-4 w-4 shrink-0 text-emerald-700" />
                  <span>Ingreso por contratados que no consumieron:</span>
                </div>
                <strong className="font-black shrink-0 ml-2">
                  {formatoPesos(c.ingresoPorNoConsumidos)}
                </strong>
              </div>

              {c.tarifaBajoMinimo && (
                <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950">
                  <IconAlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    Tarifa bajo la mínima sugerida (${m.tarifaMinimaSugerida.toLocaleString("es-CL")}
                    /día).
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Bloque Turistas — siempre marcado como Parcial */}
      <div className="rounded-2xl border border-brand-border/70 bg-brand-sand-deep/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="font-display text-sm font-black text-brand-ink">Turistas</span>
            <span className="rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-950">
              Margen parcial
            </span>
          </div>
          <p className="text-xs text-brand-ink/80">
            {m.turistas.nochesHastaHoy} noches hasta hoy × $
            {m.turistas.tarifaBaseNoche.toLocaleString("es-CL")}/noche. {m.turistas.nota}
          </p>
        </div>
        <p className="font-display text-lg font-black text-brand-ink shrink-0">
          {formatoPesos(m.turistas.ingresoDevengado)}
        </p>
      </div>
    </div>
  );
}
