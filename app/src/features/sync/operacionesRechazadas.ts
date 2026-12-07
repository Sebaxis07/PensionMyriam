import { useQuery } from "@powersync/react";
import { powersync } from "../../lib/powersync";
export {
  clasificarMetaConflicto,
  type TipoConflicto,
  type AccionSugerida
} from "./clasificarConflicto";

export type OperacionRechazadaRow = {
  id: string;
  tabla: string;
  operacion: string;
  motivo: string;
  datos_json: string;
  fecha_hora: string;
  tipo_conflicto?: string | null;
  mensaje_simple?: string | null;
  accion_sugerida?: string | null;
  resuelta: number | null;
  resuelta_por: string | null;
  resuelta_en: string | null;
  revisado_en?: string | null;
};

/**
 * HU-42 / Fase 2: lee la tabla local-only que llena connector.ts cuando
 * el servidor rechaza una operación de forma permanente.
 */
export function useOperacionesRechazadas(soloPendientes = true) {
  const { data } = useQuery<OperacionRechazadaRow>(
    soloPendientes
      ? "select * from operacion_rechazada where resuelta is null or resuelta = 0 order by fecha_hora desc"
      : "select * from operacion_rechazada order by fecha_hora desc"
  );
  return data ?? [];
}

/** Marca una tarjeta como revisada. Nunca toca consumo ni aseo. */
export async function resolverOperacionRechazada(id: string, usuarioId: string): Promise<void> {
  const ahora = new Date().toISOString();
  await powersync.execute(
    "update operacion_rechazada set resuelta = 1, resuelta_por = ?, resuelta_en = ?, revisado_en = ? where id = ?",
    [usuarioId, ahora, ahora, id]
  );
}

/** Fase 2: botón "Ya revisé todo" sobre todos los rechazos locales pendientes. */
export async function resolverTodasOperacionesRechazadas(usuarioId: string): Promise<void> {
  const ahora = new Date().toISOString();
  await powersync.execute(
    "update operacion_rechazada set resuelta = 1, resuelta_por = ?, resuelta_en = ?, revisado_en = ? where resuelta is null or resuelta = 0",
    [usuarioId, ahora, ahora]
  );
}
