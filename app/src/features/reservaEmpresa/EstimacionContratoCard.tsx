import {
  serviciosIncluidosComoLista,
  type EstimacionContrato,
  type ServiciosIncluidosContrato,
  type CondicionTributariaContrato
} from "./estimacionContrato";
import { IconBed, IconUtensils, IconCalendar, IconUsers } from "../../components/Icons";

interface EstimacionContratoCardProps {
  headcount: number;
  tarifaConvenida: number;
  vigenciaDesde: string;
  vigenciaHasta: string | null;
  servicios: ServiciosIncluidosContrato;
  condicionTributaria: CondicionTributariaContrato;
  estimacion: EstimacionContrato;
  /** true para la tarjeta compacta del panel de nómina (sección 7: "sin duplicar todos los campos"). */
  compacta?: boolean;
  /** true cuando se muestra dentro del formulario de creación para evitar doble tarjeta en pantallas angostas. */
  embebida?: boolean;
}

const formatoCLP = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });

/** Convierte YYYY-MM-DD a formato chileno DD/MM/YYYY para lectura fácil. */
function formatearFechaCL(ymd: string): string {
  const partes = ymd.split("-");
  if (partes.length !== 3) return ymd;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function etiquetaIvaCorta(condicion: CondicionTributariaContrato): string {
  if (condicion === "neto") return "IVA se suma aparte";
  if (condicion === "con_iva") return "Con IVA incluido";
  return "IVA sin definir";
}

/**
 * Tarjeta de "Resumen de cobro" — misma fórmula en el
 * formulario de alta (tiempo real) y en la ficha de detalle del
 * contrato. Vocabulario simple y sin tecnicismos.
 */
export function EstimacionContratoCard({
  headcount,
  tarifaConvenida,
  vigenciaDesde,
  vigenciaHasta,
  servicios,
  condicionTributaria,
  estimacion,
  compacta = false,
  embebida = false
}: EstimacionContratoCardProps) {
  const desdeCL = formatearFechaCL(vigenciaDesde);
  const periodo = vigenciaHasta
    ? `Del ${desdeCL} al ${formatearFechaCL(vigenciaHasta)}`
    : `Desde el ${desdeCL} (sin fecha de término)`;

  if (compacta) {
    return (
      <div className="rounded-2xl border border-brand-border/80 bg-brand-sand/30 p-3.5 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <p className="font-bold text-brand-ink">
            {headcount} personas · {formatoCLP.format(tarifaConvenida)} / día c/u
          </p>
          <span className="text-xs font-semibold text-brand-muted">
            {vigenciaHasta ? `${estimacion.diasFacturables} días` : "Sin término"}
          </span>
        </div>
        <p className="mt-1 text-xs text-brand-ink/80">
          {estimacion.esAbierto
            ? `Cobro por día: ${formatoCLP.format(estimacion.costoDiario)}`
            : `Total aproximado (${estimacion.diasFacturables} días): ${formatoCLP.format(estimacion.totalEstimado ?? 0)}`}
        </p>
      </div>
    );
  }

  const listaServicios = serviciosIncluidosComoLista(servicios).map((s) =>
    s === "Alojamiento" ? "Pieza" : s
  );

  return (
    <section
      aria-label="Resumen de cobro del contrato"
      className={
        embebida
          ? "rounded-2xl border border-brand-border/80 bg-brand-sand/25 p-3.5 sm:p-5 space-y-3.5"
          : "rounded-2xl sm:rounded-3xl border border-brand-border/80 bg-brand-card p-4 sm:p-6 shadow-card space-y-4"
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-brand-border/60">
        <div className="min-w-0">
          <h3 className="font-display text-lg font-black text-brand-ink">
            Resumen de cobro
          </h3>
          <p className="text-xs sm:text-sm text-brand-ink/75">
            Así quedaría el contrato con los datos que pusiste
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-white border border-brand-border px-2.5 py-1 text-xs font-bold text-brand-ink">
          {etiquetaIvaCorta(condicionTributaria)}
        </span>
      </div>

      {/* Datos principales: 2 columnas solo para números cortos; fechas y comidas a ancho completo en celular */}
      <div className="grid grid-cols-2 gap-2.5 text-sm">
        <div className="min-w-0 rounded-xl border border-brand-border/70 bg-white p-3 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-brand-ink/70 mb-1">
            <IconUsers className="h-4 w-4 shrink-0 text-brand-terracotta-deep" />
            <span className="text-xs font-bold">Personas</span>
          </div>
          <p className="font-display text-2xl font-black text-brand-ink tabular-nums">
            {headcount}
          </p>
          <span className="text-xs text-brand-ink/70 mt-0.5">Contratadas</span>
        </div>

        <div className="min-w-0 rounded-xl border border-brand-border/70 bg-white p-3 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-brand-ink/70 mb-1">
            <IconBed className="h-4 w-4 shrink-0 text-brand-terracotta-deep" />
            <span className="text-xs font-bold">Por persona</span>
          </div>
          <p className="font-display text-xl sm:text-2xl font-black text-brand-ink tabular-nums break-words">
            {formatoCLP.format(tarifaConvenida)}
          </p>
          <span className="text-xs text-brand-ink/70 mt-0.5">Cada día</span>
        </div>

        <div className="col-span-2 sm:col-span-1 min-w-0 rounded-xl border border-brand-border/70 bg-white p-3 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-brand-ink/70 mb-1">
            <IconCalendar className="h-4 w-4 shrink-0 text-brand-terracotta-deep" />
            <span className="text-xs font-bold">Fechas</span>
          </div>
          <p className="font-bold text-brand-ink text-sm leading-snug break-words">
            {periodo}
          </p>
          <span className="text-xs text-brand-ink/70 mt-0.5">
            {estimacion.esAbierto
              ? "Contrato abierto"
              : `${estimacion.diasFacturables} ${estimacion.diasFacturables === 1 ? "día" : "días"} en total`}
          </span>
        </div>

        <div className="col-span-2 sm:col-span-1 min-w-0 rounded-xl border border-brand-border/70 bg-white p-3 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-brand-ink/70 mb-1">
            <IconUtensils className="h-4 w-4 shrink-0 text-brand-terracotta-deep" />
            <span className="text-xs font-bold">Qué incluye</span>
          </div>
          <p className="font-bold text-brand-ink text-sm leading-snug break-words">
            {listaServicios.join(", ")}
          </p>
          <span className="text-xs text-brand-ink/70 mt-0.5">Dentro del precio diario</span>
        </div>
      </div>

      {/* Caja Destacada de Cobro */}
      <div className="rounded-xl border border-brand-terracotta/40 bg-gradient-to-br from-white to-orange-50/60 p-4 shadow-sm">
        {estimacion.esAbierto ? (
          <>
            <span className="text-xs font-extrabold uppercase tracking-wider text-brand-terracotta-deep">
              Cobro por día (todas las personas)
            </span>
            <p className="font-display text-2xl sm:text-3xl font-black text-brand-terracotta-deep mt-1 tabular-nums break-words">
              {formatoCLP.format(estimacion.costoDiario)}
            </p>
            <p className="mt-2 text-xs sm:text-sm text-brand-ink/80 leading-relaxed">
              Son <strong>{headcount} personas × {formatoCLP.format(tarifaConvenida)}</strong> al día.
              Como todavía no tiene fecha de término, un mes (30 días) saldría aprox.{" "}
              <strong>{formatoCLP.format(estimacion.proyeccionMensual ?? 0)}</strong>.
            </p>
          </>
        ) : (
          <>
            <span className="text-xs font-extrabold uppercase tracking-wider text-brand-terracotta-deep">
              Total aproximado del contrato
            </span>
            <p className="font-display text-2xl sm:text-3xl font-black text-brand-terracotta-deep mt-1 tabular-nums break-words">
              {formatoCLP.format(estimacion.totalEstimado ?? 0)}
            </p>
            <p className="mt-2 text-xs sm:text-sm text-brand-ink/80 leading-relaxed">
              {headcount} personas × {estimacion.diasFacturables}{" "}
              {estimacion.diasFacturables === 1 ? "día" : "días"} × {formatoCLP.format(tarifaConvenida)} al día.
              Si después agregan colaciones extras o cambian la cantidad de personas, el total final se ajusta.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
