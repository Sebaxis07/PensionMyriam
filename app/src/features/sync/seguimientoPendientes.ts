import { useEffect, useState } from "react";
import { powersync } from "../../lib/powersync";
import {
  asegurarInicioPendientes,
  leerInicioPendientes,
  limpiarInicioPendientes
} from "./avisoPendientesTiempo";

export interface EstadoPendientesCola {
  pendientes: number;
  desdeMs: number | null;
}

/** Subconjunto mínimo de PowerSync necesario para observar `ps_crud`. */
export interface FuenteColaPendientes {
  getUploadQueueStats?: (includeSize?: boolean) => Promise<{ count: number }>;
  getAll: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>;
  registerListener: (listener: { statusChanged?: () => void }) => () => void;
  onChange?: (
    callbacks: { onChange: () => void },
    options?: { signal?: AbortSignal; throttleMs?: number }
  ) => void;
}

let estadoActual: EstadoPendientesCola = {
  pendientes: 0,
  desdeMs: leerInicioPendientes()
};

const suscriptores = new Set<(estado: EstadoPendientesCola) => void>();

function emitir(nuevo: EstadoPendientesCola): void {
  if (estadoActual.pendientes === nuevo.pendientes && estadoActual.desdeMs === nuevo.desdeMs) {
    return;
  }
  estadoActual = nuevo;
  for (const avisar of suscriptores) {
    avisar(estadoActual);
  }
}

async function contarPendientes(db: FuenteColaPendientes): Promise<number> {
  try {
    if (typeof db.getUploadQueueStats === "function") {
      const stats = await db.getUploadQueueStats(false);
      return Number(stats?.count ?? 0);
    }
  } catch {
    // Fallback a consulta directa sobre ps_crud.
  }
  try {
    const crud = await db.getAll<{ n: number }>("select count(*) as n from ps_crud");
    return Number(crud?.[0]?.n ?? 0);
  } catch {
    return 0;
  }
}

/**
 * Ejecuta una lectura inmediata de la cola y actualiza `desdeMs`:
 * - `0 -> >0`: fija la marca de inicio (`asegurarInicioPendientes`).
 * - `>0 -> 0`: limpia la marca de inicio (`limpiarInicioPendientes`).
 *
 * Nunca modifica la cola `ps_crud`, el conector ni la idempotencia.
 */
export async function sincronizarEstadoPendientes(
  db: FuenteColaPendientes = powersync as unknown as FuenteColaPendientes,
  ahoraMs: () => number = () => Date.now()
): Promise<EstadoPendientesCola> {
  const n = await contarPendientes(db);
  if (n > 0) {
    const desde = asegurarInicioPendientes(ahoraMs());
    emitir({ pendientes: n, desdeMs: desde });
  } else {
    limpiarInicioPendientes();
    emitir({ pendientes: 0, desdeMs: null });
  }
  return estadoActual;
}

/**
 * Inicia el seguimiento global de pendientes mientras haya sesión abierta
 * (montado en `App.tsx`, independiente de la pantalla actual).
 * Devuelve la función de limpieza para el `useEffect`.
 */
export function iniciarSeguimientoPendientes(
  db: FuenteColaPendientes = powersync as unknown as FuenteColaPendientes,
  ahoraMs: () => number = () => Date.now()
): () => void {
  let activo = true;

  const refrescar = () => {
    if (!activo) return;
    void sincronizarEstadoPendientes(db, ahoraMs);
  };

  refrescar();

  const desuscribirStatus = db.registerListener({
    statusChanged: () => refrescar()
  });

  const abortController = new AbortController();
  if (typeof db.onChange === "function") {
    db.onChange(
      {
        onChange: () => refrescar()
      },
      { signal: abortController.signal, throttleMs: 50 }
    );
  }

  return () => {
    activo = false;
    desuscribirStatus();
    abortController.abort();
  };
}

export function obtenerEstadoPendientes(): EstadoPendientesCola {
  return estadoActual;
}

export function suscribirEstadoPendientes(
  avisar: (estado: EstadoPendientesCola) => void
): () => void {
  suscriptores.add(avisar);
  return () => {
    suscriptores.delete(avisar);
  };
}

/** Hook ligero para componentes de UI (como la franja en `Piezas`). */
export function useEstadoPendientes(): EstadoPendientesCola {
  const [estado, setEstado] = useState<EstadoPendientesCola>(obtenerEstadoPendientes);

  useEffect(() => {
    setEstado(obtenerEstadoPendientes());
    return suscribirEstadoPendientes(setEstado);
  }, []);

  return estado;
}

/** Solo para pruebas unitarias. */
export function reiniciarSeguimientoPendientesParaPruebas(): void {
  estadoActual = { pendientes: 0, desdeMs: null };
  suscriptores.clear();
}
