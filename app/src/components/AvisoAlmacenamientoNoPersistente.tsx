import { useEffect, useState } from "react";
import {
  resultadoPersistencia,
  suscribirPersistencia,
  type ResultadoPersistencia
} from "../lib/persistenciaAlmacenamiento";
import { IconAlertTriangle, IconClose } from "./Icons";

const CLAVE_OCULTO = "pension_myriam_aviso_persistencia_oculto_v1";

function yaEstaOculto(): boolean {
  try {
    return sessionStorage.getItem(CLAVE_OCULTO) === "true";
  } catch {
    return false;
  }
}

function recordarOculto(): void {
  try {
    sessionStorage.setItem(CLAVE_OCULTO, "true");
  } catch {
    // Si no se puede escribir, el aviso simplemente volverá a aparecer.
  }
}

/**
 * CP-13 — Aviso de que este navegador NO prometió guardar los datos.
 *
 * Solo aparece cuando el navegador negó la persistencia. Si la API no
 * existe en este navegador no se muestra nada: la usuaria no podría
 * hacer nada al respecto y un aviso que no se puede resolver solo
 * genera ruido. Ocultarlo dura la sesión.
 */
export function AvisoAlmacenamientoNoPersistente() {
  const [estado, setEstado] = useState<ResultadoPersistencia | null>(resultadoPersistencia());
  const [oculto, setOculto] = useState(yaEstaOculto);

  useEffect(() => {
    setEstado(resultadoPersistencia());
    return suscribirPersistencia(setEstado);
  }, []);

  if (estado !== "negada" || oculto) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="ui-operativa border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-xs sm:text-sm text-amber-950"
    >
      <div className="mx-auto flex max-w-[1550px] items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2 min-w-0">
          <IconAlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5 sm:mt-0" />
          <p className="font-semibold leading-snug">
            Este celular puede borrar lo anotado si se queda sin espacio. Instala la app en la
            pantalla de inicio y envía tus registros apenas tengas señal.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setOculto(true);
            recordarOculto();
          }}
          aria-label="Ocultar aviso de espacio en el celular"
          className="shrink-0 rounded-lg p-1.5 text-amber-900 hover:bg-amber-100"
        >
          <IconClose className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
