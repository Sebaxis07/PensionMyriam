import { useEffect, useState } from "react";
import { useConexionInterfaz } from "./useConexionInterfaz";
import { IconAlertTriangle, IconClose } from "./Icons";

/**
 * Aviso visible cuando el celular pierde conexión a Internet.
 * Recomienda concentrar la operación en un solo celular mientras dure
 * el corte para minimizar conflictos al reconectar.
 */
export function AvisoSinConexionCelular() {
  const online = useConexionInterfaz();
  const [oculto, setOculto] = useState(false);

  // Si vuelve la señal, reiniciar el estado para volver a avisar en un corte futuro.
  useEffect(() => {
    if (online) setOculto(false);
  }, [online]);

  if (online || oculto) return null;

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
            <strong>Sin señal:</strong> puedes seguir trabajando normal. Para evitar choques al
            reconectar, usa un solo celular mientras dure el corte.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOculto(true)}
          aria-label="Ocultar aviso de sin señal"
          className="shrink-0 rounded-lg p-1.5 text-amber-900 hover:bg-amber-100"
        >
          <IconClose className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
