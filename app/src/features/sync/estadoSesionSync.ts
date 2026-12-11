import { useEffect, useState } from "react";

/**
 * Estado liviano en memoria para avisar a la interfaz cuando la subida
 * de PowerSync se pausó por sesión vencida o faltante (Paquete A — A1).
 * Nunca descarta operaciones de `ps_crud`: solo informa a la usuaria
 * que vuelva a entrar con señal para reanudar el envío.
 */
let sesionBloqueadaActual = false;
const listeners = new Set<(bloqueada: boolean) => void>();

export function notificarSesionBloqueadaSync(bloqueada: boolean): void {
  if (sesionBloqueadaActual === bloqueada) return;
  sesionBloqueadaActual = bloqueada;
  for (const fn of listeners) {
    try {
      fn(bloqueada);
    } catch {
      // No propagar errores de listeners de UI al conector de sincronización.
    }
  }
}

export function obtenerSesionBloqueadaSync(): boolean {
  return sesionBloqueadaActual;
}

export function useEstadoSesionSync(): boolean {
  const [bloqueada, setBloqueada] = useState(sesionBloqueadaActual);

  useEffect(() => {
    setBloqueada(sesionBloqueadaActual);
    listeners.add(setBloqueada);
    return () => {
      listeners.delete(setBloqueada);
    };
  }, []);

  return bloqueada;
}
