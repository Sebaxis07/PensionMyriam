import { useMemo } from "react";
import { z } from "zod";
import { useQuery } from "@powersync/react";
import { powersync } from "../../lib/powersync";
import { rangoHoySantiagoUTC, sqlFechaHoraNormalizada } from "../../lib/fechaNegocio";

export const TIPOS_VENTA_PARTICULAR = ["desayuno", "almuerzo", "cena", "colacion"] as const;
export type TipoVentaParticular = (typeof TIPOS_VENTA_PARTICULAR)[number];

export const VentaParticularSchema = z
  .object({
    tipoComida: z.enum(TIPOS_VENTA_PARTICULAR),
    cantidad: z
      .number({ invalid_type_error: "La cantidad debe ser un número" })
      .int("La cantidad debe ser un número entero")
      .min(1, "Debe registrar al menos 1 plato")
      .max(50, "Máximo 50 platos por registro"),
    montoUnitario: z
      .number({ invalid_type_error: "El precio debe ser un número" })
      .nonnegative("El precio no puede ser negativo")
      .max(500_000, "El precio unitario no puede superar $500.000"),
    productoExtraId: z.string().uuid().optional()
  })
  .refine((d) => d.tipoComida !== "colacion" || !!d.productoExtraId, {
    message: "Elige el producto de la colación o extra",
    path: ["productoExtraId"]
  })
  .refine((d) => d.tipoComida === "colacion" || !d.productoExtraId, {
    message: "Solo colación lleva producto extra asociado",
    path: ["productoExtraId"]
  });

export type VentaParticularInput = z.infer<typeof VentaParticularSchema>;

export interface VentaParticularRow {
  id: string;
  tipo_comida: TipoVentaParticular;
  cantidad: number;
  monto_unitario: number;
  producto_extra_id: string | null;
  producto_nombre?: string | null;
  fecha_hora: string;
  registrado_por: string;
}

/**
 * Registra una venta particular / al paso en la réplica local PowerSync
 * (offline-first, inmutable, sin datos personales).
 */
export async function registrarVentaParticular(
  usuarioId: string,
  input: VentaParticularInput
): Promise<string> {
  const datos = VentaParticularSchema.parse(input);
  const id = crypto.randomUUID();
  const ahora = new Date().toISOString();

  await powersync.execute(
    `insert into venta_particular (
       id, tipo_comida, cantidad, monto_unitario, producto_extra_id,
       fecha_hora, registrado_por, uuid_idempotente, created_at
     ) values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      datos.tipoComida,
      datos.cantidad,
      datos.montoUnitario,
      datos.productoExtraId ?? null,
      ahora,
      usuarioId,
      crypto.randomUUID(),
      ahora
    ]
  );

  return id;
}

/**
 * Anula una venta particular de forma inmutable (append-only): inserta una
 * fila compensatoria referenciando `venta_corregida_id` con justificación,
 * sin ejecutar UPDATE ni DELETE.
 */
export async function anularVentaParticular(
  usuarioId: string,
  venta: Pick<VentaParticularRow, "id" | "tipo_comida" | "cantidad" | "monto_unitario" | "producto_extra_id">,
  justificacion: string
): Promise<string> {
  const motivoLimpio = justificacion.trim();
  if (motivoLimpio.length < 3) {
    throw new Error("Indica brevemente por qué anulas este registro.");
  }

  const id = crypto.randomUUID();
  const ahora = new Date().toISOString();

  await powersync.execute(
    `insert into venta_particular (
       id, tipo_comida, cantidad, monto_unitario, producto_extra_id,
       fecha_hora, registrado_por, uuid_idempotente,
       venta_corregida_id, justificacion_correccion, created_at
     ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      venta.tipo_comida,
      venta.cantidad,
      venta.monto_unitario,
      venta.producto_extra_id ?? null,
      ahora,
      usuarioId,
      crypto.randomUUID(),
      venta.id,
      motivoLimpio,
      ahora
    ]
  );

  return id;
}

/**
 * Hook reactivo con las ventas particulares vigentes de hoy (America/Santiago).
 */
export function useVentasParticularesHoy() {
  const { desde, hasta } = useMemo(() => rangoHoySantiagoUTC(), []);

  const { data: filas } = useQuery<VentaParticularRow>(
    `select vp.id, vp.tipo_comida, vp.cantidad, vp.monto_unitario,
            vp.producto_extra_id, pe.nombre as producto_nombre,
            vp.fecha_hora, vp.registrado_por
       from venta_particular vp
       left join producto_extra pe on pe.id = vp.producto_extra_id
      where vp.venta_corregida_id is null
        and ${sqlFechaHoraNormalizada("vp.fecha_hora")} >= ${sqlFechaHoraNormalizada("?")}
        and ${sqlFechaHoraNormalizada("vp.fecha_hora")} < ${sqlFechaHoraNormalizada("?")}
        and vp.id not in (
          select venta_corregida_id
            from venta_particular
           where venta_corregida_id is not null
        )
      order by vp.fecha_hora desc`,
    [desde, hasta]
  );

  const ventas = filas ?? [];
  const totalPlatos = useMemo(
    () => ventas.reduce((acc, v) => acc + Number(v.cantidad || 0), 0),
    [ventas]
  );
  const totalMonto = useMemo(
    () => ventas.reduce((acc, v) => acc + Number(v.cantidad || 0) * Number(v.monto_unitario || 0), 0),
    [ventas]
  );

  return { ventas, totalPlatos, totalMonto };
}
