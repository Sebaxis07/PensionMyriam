import { z } from "zod";
import { powersync } from "../../lib/powersync";
import { nuevoUuidIdempotente } from "../../lib/idempotencia";
import { fechaHoySantiago } from "../../lib/fechaNegocio";

/**
 * FASE 2 — registro de conteos, ajustes y mermas (migración 0030).
 *
 * Escribe en `movimiento_stock`, que es un libro de SOLO INSERCIÓN. Una
 * corrección no edita el movimiento anterior: se registra un ajuste
 * nuevo. Igual que `consumo` y `aseo`.
 *
 * POR QUÉ SE GUARDA UN DELTA Y NO UN TOTAL
 *
 * En un conteo, `cantidad` es lo que la persona contó. En un ajuste, es
 * la diferencia con signo. En ningún caso el cliente calcula "el total
 * que debería haber" y lo escribe: si los dos celulares hicieran eso
 * sin conexión, el último en sincronizar borraría el trabajo del otro.
 * Guardando filas que se suman, el orden de llegada da igual — que es
 * justo lo que la documentación de PowerSync recomienda para
 * inventarios.
 *
 * Funciona sin señal: escribe en la réplica local y PowerSync lo sube
 * cuando haya red. El `uuid_idempotente` hace que un reenvío no
 * duplique (RNF-06).
 */

export const TIPOS_MOVIMIENTO_STOCK = ["conteo", "ajuste", "merma"] as const;
export type TipoMovimientoStock = (typeof TIPOS_MOVIMIENTO_STOCK)[number];

export const MOMENTOS_CONTEO = ["inicio_de_dia", "cierre_de_dia"] as const;
export type MomentoConteo = (typeof MOMENTOS_CONTEO)[number];

export const MovimientoStockSchema = z
  .object({
    insumoId: z.string().uuid(),
    tipo: z.enum(TIPOS_MOVIMIENTO_STOCK),
    cantidad: z.number({ invalid_type_error: "Escribe cuánto contaste" }).finite(),
    unidad: z.string().trim().min(1, "Falta la unidad del producto"),
    fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    momento: z.enum(MOMENTOS_CONTEO).optional(),
    motivo: z.string().trim().min(1).optional()
  })
  // Mismos límites que los CHECK de la tabla: si la pantalla fuera más
  // laxa que la base, la fila se aceptaría local y el servidor la
  // rechazaría al sincronizar, y la usuaria creería que guardó algo.
  .refine((d) => d.tipo !== "conteo" || d.cantidad >= 0, {
    message: "La cantidad contada no puede ser negativa",
    path: ["cantidad"]
  })
  .refine((d) => d.tipo !== "ajuste" || d.cantidad !== 0, {
    message: "Un ajuste de cero no cambia nada",
    path: ["cantidad"]
  })
  .refine((d) => d.tipo !== "merma" || d.cantidad < 0, {
    message: "Una pérdida se anota como cantidad negativa",
    path: ["cantidad"]
  })
  .refine((d) => d.tipo === "conteo" || !!d.motivo, {
    message: "Escribe el motivo del ajuste",
    path: ["motivo"]
  });

export type MovimientoStockInput = z.input<typeof MovimientoStockSchema>;

export async function registrarMovimientoStock(
  usuarioId: string,
  input: MovimientoStockInput
): Promise<string> {
  const datos = MovimientoStockSchema.parse(input);
  const id = crypto.randomUUID();

  await powersync.execute(
    `insert into movimiento_stock
       (id, insumo_id, tipo, cantidad, unidad, fecha, momento, registrado_por, motivo, uuid_idempotente, created_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      datos.insumoId,
      datos.tipo,
      datos.cantidad,
      datos.unidad.trim(),
      datos.fecha ?? fechaHoySantiago(),
      datos.momento ?? "cierre_de_dia",
      usuarioId,
      datos.motivo?.trim() ?? null,
      nuevoUuidIdempotente(),
      new Date().toISOString()
    ]
  );

  return id;
}

/**
 * Registra de una vez el conteo de varios insumos (la pantalla de
 * "Conteo de la semana" guarda la lista completa con un botón).
 *
 * Va todo en UNA transacción local para que la cola de subida la trate
 * como una sola unidad: o llegan todos los conteos de esa semana, o
 * ninguno queda a medias. Cada fila lleva su propio
 * `uuid_idempotente`, así que un reintento tampoco duplica.
 */
export async function registrarConteoSemanal(
  usuarioId: string,
  conteos: Array<{ insumoId: string; cantidad: number; unidad: string }>,
  fecha: string = fechaHoySantiago(),
  momento: MomentoConteo = "cierre_de_dia"
): Promise<string[]> {
  if (conteos.length === 0) {
    throw new Error("No hay ningún producto contado para guardar.");
  }

  const validados = conteos.map((c) =>
    MovimientoStockSchema.parse({
      insumoId: c.insumoId,
      tipo: "conteo",
      cantidad: c.cantidad,
      unidad: c.unidad,
      fecha,
      momento
    })
  );

  const ids: string[] = [];

  await powersync.writeTransaction(async (tx) => {
    for (const d of validados) {
      const id = crypto.randomUUID();
      ids.push(id);
      await tx.execute(
        `insert into movimiento_stock
           (id, insumo_id, tipo, cantidad, unidad, fecha, momento, registrado_por, motivo, uuid_idempotente, created_at)
         values (?, ?, 'conteo', ?, ?, ?, ?, ?, null, ?, ?)`,
        [
          id,
          d.insumoId,
          d.cantidad,
          d.unidad.trim(),
          d.fecha ?? fecha,
          d.momento ?? momento,
          usuarioId,
          nuevoUuidIdempotente(),
          new Date().toISOString()
        ]
      );
    }
  });

  return ids;
}
