import { useState } from "react";
import type { MetricasMargen, EstadoSemaforoMargen } from "../../features/costos/types";
import {
  TEXTO_SUPUESTOS_MARGEN,
  UMBRAL_MARGEN_AMARILLO,
  UMBRAL_MARGEN_VERDE
} from "../../features/costos/umbralesMargen";
import { BotonExplicacion } from "../../components/BotonExplicacion";
import { IconChevronRight, IconCircleDot } from "../../components/Icons";

interface TarjetaGananciaMesProps {
  metricas: MetricasMargen;
  onAbrirPlanAccion?: () => void;
}

const ESTILOS_SEMAFORO: Record<
  EstadoSemaforoMargen,
  {
    bg: string;
    badge: string;
    titulo: string;
    dot: string;
    texto: string;
  }
> = {
  verde: {
    bg: "bg-emerald-50 border-emerald-300",
    badge: "bg-emerald-100 text-emerald-900 border-emerald-300",
    titulo: "Ganancia sana",
    dot: "bg-emerald-500",
    texto: "text-emerald-800"
  },
  amarillo: {
    bg: "bg-amber-50 border-amber-300",
    badge: "bg-amber-100 text-amber-900 border-amber-300",
    titulo: "Ganancia justa",
    dot: "bg-amber-500",
    texto: "text-amber-800"
  },
  rojo: {
    bg: "bg-red-50 border-red-300",
    badge: "bg-red-100 text-red-900 border-red-300",
    titulo: "Ganancia baja",
    dot: "bg-red-500",
    texto: "text-red-800"
  },
  gris: {
    bg: "bg-stone-100 border-stone-300",
    badge: "bg-stone-200 text-stone-800 border-stone-400",
    titulo: "Provisional",
    dot: "bg-stone-500",
    texto: "text-stone-700"
  }
};

function formatoPesos(valor: number): string {
  const signo = valor < 0 ? "-" : "";
  return `${signo}$${Math.abs(valor).toLocaleString("es-CL")}`;
}

export function TarjetaGananciaMes({ metricas, onAbrirPlanAccion }: TarjetaGananciaMesProps) {
  // Por defecto siempre se muestra el margen REAL a la fecha ("¿Cuánto llevo ganado hasta hoy?").
  // El margen proyectado vive detrás de un toque y nunca mezcla cortes.
  const [vista, setVista] = useState<"real" | "proyectado">("real");

  const esReal = vista === "real";
  const semaforoActivo = esReal
    ? metricas.margenRealDisponible
      ? ESTILOS_SEMAFORO[metricas.estadoSemaforoReal]
      : null
    : ESTILOS_SEMAFORO[metricas.estadoSemaforo];

  const porcentajeConRendimiento = Math.round(metricas.porcentajeComprasConRendimiento * 100);

  return (
    <div
      id="tour-kpi-semaforo"
      className={`flex flex-col justify-between rounded-3xl border p-5 shadow-card transition-all ${
        semaforoActivo ? semaforoActivo.bg : "border-brand-border/80 bg-brand-card"
      }`}
    >
      <div>
        {/* Cabecera + selector de corte */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/80">
              {esReal ? "¿Cómo va la ganancia este mes?" : "Proyección del mes completo"}
            </span>
            <BotonExplicacion
              titulo="Ganancia del mes y supuestos"
              queEs={TEXTO_SUPUESTOS_MARGEN}
              comoSeUsa="La vista 'Hasta hoy' compara lo que ya corresponde cobrar con lo que ya costó lo servido. La vista 'Mes completo' proyecta el mes entero para ayudarte a conversar tarifas. Nota: los turistas se calculan por noche de alojamiento; sus comidas no se descuentan del stock teórico y aparecerán como diferencia en el conteo semanal."
              ejemplo={`Con referencia sana desde ${UMBRAL_MARGEN_VERDE}% y justa desde ${UMBRAL_MARGEN_AMARILLO}% (ajustables en Metas y avisos).`}
            />
          </div>
          <span className="shrink-0 rounded-full border border-brand-border/70 bg-white/80 px-2.5 py-0.5 text-xs font-bold text-brand-ink/80">
            Por validar
          </span>
        </div>

        {/* Selector claro entre los DOS márgenes (sin mezclar nunca los cortes) */}
        <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-2xl border border-brand-border/60 bg-white/70 p-1">
          <button
            type="button"
            onClick={() => setVista("real")}
            className={`min-h-10 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
              esReal
                ? "bg-brand-terracotta-deep text-white shadow-sm"
                : "text-brand-ink/80 hover:text-brand-ink"
            }`}
          >
            Hasta hoy (día {metricas.diasTranscurridos} de {metricas.totalDiasMes})
          </button>
          <button
            type="button"
            onClick={() => setVista("proyectado")}
            className={`min-h-10 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
              !esReal
                ? "bg-brand-terracotta-deep text-white shadow-sm"
                : "text-brand-ink/80 hover:text-brand-ink"
            }`}
          >
            Mes completo
          </button>
        </div>

        {/* VISTA 1: MARGEN REAL A LA FECHA */}
        {esReal ? (
          metricas.margenRealDisponible ? (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className={`font-display text-3xl font-black ${semaforoActivo?.texto}`}>
                  {metricas.margenRealPorcentaje}%
                </span>
                <span className="font-display text-lg font-black text-brand-ink">
                  {formatoPesos(metricas.margenRealMonto)}
                </span>
                {semaforoActivo && (
                  <span
                    className={`rounded-full border px-2 py-0.5 text-xs font-bold ${semaforoActivo.badge}`}
                  >
                    {semaforoActivo.titulo}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border border-brand-border/50 bg-white/80 p-2.5">
                  <span className="block font-semibold text-brand-ink/75">Lo que ya cobró</span>
                  <span className="mt-0.5 block font-display text-sm font-black text-brand-ink">
                    {formatoPesos(metricas.ingresosDevengados)}
                  </span>
                </div>
                <div className="rounded-xl border border-brand-border/50 bg-white/80 p-2.5">
                  <span className="block font-semibold text-brand-ink/75">Lo que ya le costó</span>
                  <span className="mt-0.5 block font-display text-sm font-black text-brand-terracotta-deep">
                    {formatoPesos(metricas.costoRealALaFecha)}
                  </span>
                </div>
              </div>

              {metricas.confiabilidadCostoRacion === "sin_datos" && (
                <p className="rounded-xl border border-amber-300/80 bg-white/80 p-2.5 text-xs leading-relaxed text-amber-950">
                  Este número es conservador: no has anotado cuántas raciones rinde la mercadería,
                  así que se cuenta toda la compra como gasto del mes.
                </p>
              )}

              {metricas.confiabilidadCostoRacion === "parcial" && (
                <p className="rounded-xl border border-amber-300/80 bg-white/80 p-2.5 text-xs leading-relaxed text-amber-950">
                  Solo {porcentajeConRendimiento}% de tus compras dice cuántas raciones rinde, así
                  que esto es una estimación gruesa.
                </p>
              )}
            </div>
          ) : (
            <div className="mt-4 rounded-2xl border border-brand-border/60 bg-brand-sand-deep/60 p-4">
              <p className="font-display text-base font-bold text-brand-ink">
                Recién empieza el mes, aún no hay nada que calcular
              </p>
              <p className="mt-1 text-xs text-brand-ink/80">
                Día {metricas.diasTranscurridos} de {metricas.totalDiasMes}. A medida que corran los
                días y haya estadías activas verás aquí cuánto llevas ganado.
              </p>
            </div>
          )
        ) : (
          /* VISTA 2: MARGEN PROYECTADO DEL MES COMPLETO */
          <div className="mt-3 space-y-3">
            <p className="text-xs font-semibold text-brand-ink/80">
              ¿Con estas tarifas, el mes cierra bien?
            </p>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className={`font-display text-3xl font-black ${semaforoActivo?.texto}`}>
                {metricas.margenPorcentaje}%
              </span>
              <span className="font-display text-lg font-black text-brand-ink">
                {formatoPesos(metricas.margenNetoMonto)}
              </span>
              {semaforoActivo && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-xs font-bold ${semaforoActivo.badge}`}
                >
                  {semaforoActivo.titulo}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-brand-border/50 bg-white/80 p-2.5">
                <span className="block font-semibold text-brand-ink/75">Ingresos del mes</span>
                <span className="mt-0.5 block font-display text-sm font-black text-brand-ink">
                  {formatoPesos(metricas.ingresosTotales)}
                </span>
              </div>
              <div className="rounded-xl border border-brand-border/50 bg-white/80 p-2.5">
                <span className="block font-semibold text-brand-ink/75">Costo proyectado</span>
                <span className="mt-0.5 block font-display text-sm font-black text-brand-terracotta-deep">
                  {formatoPesos(metricas.costosTotales)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Pie con referencia y acción */}
      <div className="mt-3 pt-2.5 border-t border-brand-border/40 space-y-2">
        {semaforoActivo && (
          <div className="flex items-center gap-1.5 text-xs text-brand-ink/80">
            <IconCircleDot className={`h-3 w-3 shrink-0 ${semaforoActivo.texto}`} />
            <span>
              Referencia: sana desde {UMBRAL_MARGEN_VERDE}% · justa desde {UMBRAL_MARGEN_AMARILLO}%
              (por validar)
            </span>
          </div>
        )}

        {onAbrirPlanAccion && (
          <button
            type="button"
            onClick={onAbrirPlanAccion}
            className="flex w-full min-h-10 items-center justify-between border-t border-brand-border/40 pt-2 text-xs font-bold text-brand-terracotta-deep hover:underline"
          >
            <span>¿Qué hacer? Ver plan de acción</span>
            <IconChevronRight className="h-3.5 w-3.5 text-brand-terracotta-deep" />
          </button>
        )}
      </div>
    </div>
  );
}
