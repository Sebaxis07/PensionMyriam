import type { PiezaRow } from "../lib/queries";
import {
  IconBell,
  IconBroom,
  IconCheck,
  IconCheckCircle,
  IconChevronRight,
  IconUser,
  IconUsers,
  IconWrench
} from "./Icons";

// RNF-04: codificación por color de estado. Colores fijos por regla de
// negocio — NO se reemplazan por la paleta de marca. El color nunca es
// la única señal: siempre va con ícono + texto (accesibilidad).
interface EstadoConfig {
  label: string;
  cardBg: string;
  divider: string;
  badgeBg: string;
  numeroColor: string;
  renderIcon: (className: string) => JSX.Element;
}

const CONFIG_POR_ESTADO: Record<string, EstadoConfig> = {
  disponible: {
    label: "Disponible",
    cardBg: "bg-emerald-50 border-emerald-400/80 border-t-[6px] border-t-estado-disponible hover:bg-emerald-100/70",
    divider: "border-emerald-200/90",
    badgeBg: "bg-estado-disponible text-white shadow-sm",
    numeroColor: "text-emerald-950",
    renderIcon: (cls) => <IconCheckCircle className={cls} />
  },
  ocupada: {
    label: "Ocupada",
    cardBg: "bg-amber-50 border-amber-400/85 border-t-[6px] border-t-estado-ocupada hover:bg-amber-100/70",
    divider: "border-amber-200/90",
    badgeBg: "bg-estado-ocupada text-amber-950 shadow-sm",
    numeroColor: "text-amber-950",
    renderIcon: (cls) => <IconUser className={cls} />
  },
  en_aseo: {
    label: "En aseo",
    cardBg: "bg-red-50 border-red-400/85 border-t-[6px] border-t-estado-en_aseo hover:bg-red-100/70",
    divider: "border-red-200/90",
    badgeBg: "bg-estado-en_aseo text-white shadow-sm",
    numeroColor: "text-red-950",
    renderIcon: (cls) => <IconBroom className={cls} />
  },
  en_mantencion: {
    label: "Mantención",
    cardBg: "bg-stone-200/85 border-stone-400/85 border-t-[6px] border-t-estado-en_mantencion hover:bg-stone-200",
    divider: "border-stone-300/90",
    badgeBg: "bg-estado-en_mantencion text-white shadow-sm",
    numeroColor: "text-stone-800",
    renderIcon: (cls) => <IconWrench className={cls} />
  }
};

export function RoomCard({ pieza, onTap }: { pieza: PiezaRow; onTap: () => void }) {
  const config = CONFIG_POR_ESTADO[pieza.estado] ?? CONFIG_POR_ESTADO.disponible;
  const aseoPendiente = pieza.estado === "ocupada" && pieza.aseo_hoy_count === 0;

  return (
    <button
      type="button"
      onClick={onTap}
      className={`ui-operativa group relative flex min-h-[148px] md:min-h-[164px] flex-col justify-between rounded-2xl border ${config.cardBg} p-4 md:p-4.5 text-left shadow-card hover:shadow-card-hover transition-all duration-150 active:scale-[0.985]`}
    >
      {/* Fila Superior: Número de pieza + Insignia de estado bien visible */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-baseline gap-1.5">
          <span className={`font-display text-2xl md:text-3xl font-extrabold tracking-tight ${config.numeroColor}`}>
            #{pieza.numero}
          </span>
          <span className="text-[11px] font-bold text-brand-ink/70 uppercase tracking-wider">
            Pieza
          </span>
        </div>

        <div className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-extrabold leading-tight ${config.badgeBg}`}>
          {config.renderIcon("h-3.5 w-3.5 shrink-0")}
          <span>{config.label}</span>
        </div>
      </div>

      {/* Cuerpo Central: Información Contextual del Pasajero y Operativa */}
      <div className="my-2 flex flex-col gap-1 min-w-0">
        {/* Caso: Ocupada */}
        {pieza.estado === "ocupada" && (
          <>
            <div className="flex items-center gap-1.5 min-w-0">
              <IconUser className="h-4 w-4 shrink-0 text-brand-terracotta" />
              <p className="truncate text-sm font-bold text-brand-ink">
                {pieza.huesped_actual ?? "Huésped alojado"}
              </p>
            </div>
            {aseoPendiente ? (
              <span className="inline-flex w-fit items-center gap-1 rounded-md bg-amber-100/90 px-2 py-0.5 text-xs font-bold text-amber-900 border border-amber-300/60">
                <IconBroom className="h-3 w-3 text-amber-800" />
                <span>Aseo hoy pendiente</span>
              </span>
            ) : (
              <span className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-emerald-800">
                <IconCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Aseo de hoy al día</span>
              </span>
            )}
          </>
        )}

        {/* Caso: Disponible con Reserva para hoy */}
        {pieza.estado === "disponible" && pieza.reserva_id && (
          <>
            <div className="flex items-center gap-1.5 min-w-0">
              <IconBell className="h-4 w-4 shrink-0 text-brand-terracotta" />
              <p className="truncate text-sm font-bold text-brand-ink">
                {pieza.reserva_nombre}
              </p>
            </div>
            <span className="text-xs font-semibold text-brand-terracotta-deep">
              {pieza.reserva_sin_identificar ? "Cama reservada · Falta nombre" : `Ingreso pendiente (${pieza.reserva_tipo === "empresa" ? "Empresa" : "Turista"})`}
            </span>
          </>
        )}

        {/* Caso: Disponible limpia sin reserva */}
        {pieza.estado === "disponible" && !pieza.reserva_id && (
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-emerald-800">
              Lista para recibir pasajeros
            </p>
            <p className="text-xs text-brand-muted hidden md:block">
              Sin reserva asignada para hoy
            </p>
          </div>
        )}

        {/* Caso: En aseo */}
        {pieza.estado === "en_aseo" && (
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-rose-800 font-bold text-sm">
              <IconBroom className="h-3.5 w-3.5 shrink-0" />
              <span>Aseo post-salida</span>
            </div>
            <p className="text-xs text-brand-muted">
              Pendiente cambio de sábanas
            </p>
          </div>
        )}

        {/* Caso: En mantención */}
        {pieza.estado === "en_mantencion" && (
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-stone-700 font-bold text-sm">
              <IconWrench className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Motivo: {pieza.motivo_mantencion ?? "Bloqueada"}</span>
            </div>
            <p className="text-xs text-brand-muted">
              Fuera de servicio
            </p>
          </div>
        )}
      </div>

      {/* Pie de la tarjeta: Capacidad y Llamado a la acción */}
      <div className={`flex items-center justify-between border-t ${config.divider} pt-2 text-xs text-brand-ink/80`}>
        <div className="inline-flex items-center gap-1.5 font-semibold text-brand-ink/90">
          <IconUsers className="h-3.5 w-3.5 text-brand-ink/60" />
          <span>{pieza.capacidad} {pieza.capacidad === 1 ? "cama" : "camas"}</span>
        </div>

        <span className="inline-flex items-center gap-0.5 font-bold text-brand-terracotta-deep group-hover:translate-x-0.5 transition-all">
          <span>Abrir</span>
          <IconChevronRight className="h-3 w-3" />
        </span>
      </div>
    </button>
  );
}
