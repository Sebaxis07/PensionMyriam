import { useQuery } from "@powersync/react";
import { powersync } from "../../lib/powersync";

export type AvisoConflictoRow = {
  id: string;
  destinatario_id: string;
  tipo: string;
  severidad: string;
  habitacion_id: string | null;
  habitacion_numero: number | null;
  fecha_hora: string;
  detalle_json?: string | null;
  resuelto: number | null;
  resuelto_en: string | null;
};

/**
 * Migración 0038 (Fase 1 conflictos): lee los avisos amarillos generados
 * por el servidor para esta cuenta (por ejemplo, cuando una mantención
 * marcada sin señal fue desplazada por un check-in ocurrido antes).
 */
export function useAvisosConflicto(soloPendientes = true) {
  const { data } = useQuery<AvisoConflictoRow>(
    soloPendientes
      ? "select * from aviso_conflicto where resuelto is null or resuelto = 0 order by fecha_hora desc"
      : "select * from aviso_conflicto order by fecha_hora desc"
  );
  return data ?? [];
}

/** Marca un aviso amarillo como visto; PowerSync sincroniza el PATCH al servidor. */
export async function marcarAvisoConflictoResuelto(id: string): Promise<void> {
  await powersync.execute(
    "update aviso_conflicto set resuelto = 1, resuelto_en = ? where id = ?",
    [new Date().toISOString(), id]
  );
}

/** Fase 2: botón "Ya revisé todo" sobre todos los avisos amarillos pendientes. */
export async function marcarTodosAvisosConflictoResueltos(): Promise<void> {
  await powersync.execute(
    "update aviso_conflicto set resuelto = 1, resuelto_en = ? where resuelto is null or resuelto = 0",
    [new Date().toISOString()]
  );
}
