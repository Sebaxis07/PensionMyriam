import { powersync } from "../../lib/powersync";
import { nuevoUuidIdempotente } from "../../lib/idempotencia";
import { fechaHoySantiago } from "../../lib/fechaNegocio";
import { inicioSemanaLunesYMD } from "./vigenciaCostos";

export interface ResultadoDeclaracionSinCompras {
  id: string;
  fechaDesde: string;
  fechaHasta: string;
}

/**
 * Registra offline-first la confirmación explícita de que no hubo compras
 * desde el lunes de la semana en curso hasta hoy (America/Santiago).
 * Append-only con uuid_idempotente; exclusivo del perfil Gestión.
 */
export async function registrarSemanaSinCompras(
  usuarioId: string,
  hoyYmd: string = fechaHoySantiago()
): Promise<ResultadoDeclaracionSinCompras> {
  if (!usuarioId) {
    throw new Error("No se pudo identificar tu cuenta para guardar la confirmación.");
  }

  const id = crypto.randomUUID();
  const uuidIdempotente = nuevoUuidIdempotente();
  const fechaDesde = inicioSemanaLunesYMD(hoyYmd);
  const fechaHasta = hoyYmd;
  const ahora = new Date().toISOString();

  await powersync.execute(
    `insert into declaracion_sin_compras
       (id, fecha_desde, fecha_hasta, registrado_por, uuid_idempotente, created_at)
     values (?, ?, ?, ?, ?, ?)`,
    [id, fechaDesde, fechaHasta, usuarioId, uuidIdempotente, ahora]
  );

  return { id, fechaDesde, fechaHasta };
}
