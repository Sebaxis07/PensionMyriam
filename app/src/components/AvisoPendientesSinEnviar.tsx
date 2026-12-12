import { useEffect, useState } from "react";
import { IconAlertTriangle, IconClock, IconWifiOff } from "./Icons";
import {
  calcularNivelAvisoPendientes,
  formatearTextoAvisoPendientes
} from "../features/sync/avisoPendientesTiempo";
import {
  sincronizarEstadoPendientes,
  useEstadoPendientes
} from "../features/sync/seguimientoPendientes";

const INTERVALO_RELOJ_MS = 60_000;

/**
 * Mitigación de limitación 3 (cambio 3.1): franja informativa escalonada por
 * tiempo cuando existen operaciones pendientes en la cola local (`ps_crud`),
 * sin depender de `navigator.onLine` ni de `connected`.
 *
 * Lee el estado `{ pendientes, desdeMs }` mantenido globalmente por
 * `iniciarSeguimientoPendientes` en `App.tsx`, de modo que la marca de inicio
 * se fija y limpia sin importar en qué pantalla esté la usuaria.
 */
export function AvisoPendientesSinEnviar() {
  const { pendientes, desdeMs } = useEstadoPendientes();
  const [ahoraMs, setAhoraMs] = useState(() => Date.now());

  // Re-evaluar el tiempo transcurrido cada minuto SOLO mientras haya
  // pendientes en la cola, evitando gasto de batería cuando está al día.
  useEffect(() => {
    if (pendientes <= 0) return;

    setAhoraMs(Date.now());
    const id = window.setInterval(() => {
      setAhoraMs(Date.now());
      void sincronizarEstadoPendientes();
    }, INTERVALO_RELOJ_MS);

    return () => window.clearInterval(id);
  }, [pendientes]);

  const nivel = calcularNivelAvisoPendientes({
    pendientes,
    desdeMs,
    ahoraMs
  });

  if (nivel === 0) return null;

  const texto = formatearTextoAvisoPendientes(nivel, pendientes);

  const estilos =
    nivel === 3
      ? {
          contenedor: "border-red-400 bg-red-100 text-red-950",
          iconoClase: "text-red-700",
          etiqueta: "Urgente (+24 h):",
          Icono: IconWifiOff,
          role: "alert" as const
        }
      : nivel === 2
      ? {
          contenedor: "border-orange-400 bg-orange-100 text-orange-950",
          iconoClase: "text-orange-700",
          etiqueta: "Más de 2 horas:",
          Icono: IconAlertTriangle,
          role: "status" as const
        }
      : {
          contenedor: "border-amber-300 bg-amber-50 text-amber-950",
          iconoClase: "text-amber-700",
          etiqueta: "Pendiente de envío:",
          Icono: IconClock,
          role: "status" as const
        };

  const IconoNivel = estilos.Icono;

  return (
    <div
      role={estilos.role}
      aria-live={nivel === 3 ? "assertive" : "polite"}
      data-testid="aviso-pendientes-tiempo"
      data-nivel={nivel}
      className={`ui-operativa border-b px-3.5 py-2 text-xs sm:text-sm ${estilos.contenedor}`}
    >
      <div className="mx-auto flex max-w-[1550px] items-start sm:items-center gap-2">
        <IconoNivel className={`h-4 w-4 shrink-0 mt-0.5 sm:mt-0 ${estilos.iconoClase}`} />
        <p className="font-semibold leading-snug">
          <strong>{estilos.etiqueta}</strong> {texto}
        </p>
      </div>
    </div>
  );
}
