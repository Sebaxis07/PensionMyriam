import { useMemo } from "react";
import { z } from "zod";
import { useQuery } from "@powersync/react";
import { powersync } from "../../lib/powersync";
import {
  fechaHoySantiago,
  inicioDiaSantiagoUTC,
  rangoHoySantiagoUTC,
  sqlFechaHoraNormalizada,
  sumarDiasYMD
} from "../../lib/fechaNegocio";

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
    productoExtraId: z.string().uuid().optional(),
    referenciaCliente: z
      .string()
      .trim()
      .max(80, "La referencia no puede superar 80 caracteres")
      .optional()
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
  referencia_cliente?: string | null;
  fecha_hora: string;
  registrado_por: string;
  registrado_por_nombre?: string | null;
}

/**
 * Registra una venta particular / al paso en la réplica local PowerSync
 * (offline-first, inmutable, sin datos personales obligatorios).
 */
export async function registrarVentaParticular(
  usuarioId: string,
  input: VentaParticularInput
): Promise<string> {
  const datos = VentaParticularSchema.parse(input);
  const id = crypto.randomUUID();
  const ahora = new Date().toISOString();
  const refLimpia = datos.referenciaCliente?.trim() ? datos.referenciaCliente.trim() : null;

  await powersync.execute(
    `insert into venta_particular (
       id, tipo_comida, cantidad, monto_unitario, producto_extra_id,
       referencia_cliente, fecha_hora, registrado_por, uuid_idempotente, created_at
     ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      datos.tipoComida,
      datos.cantidad,
      datos.montoUnitario,
      datos.productoExtraId ?? null,
      refLimpia,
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
  venta: Pick<
    VentaParticularRow,
    "id" | "tipo_comida" | "cantidad" | "monto_unitario" | "producto_extra_id" | "referencia_cliente"
  >,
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
       referencia_cliente, fecha_hora, registrado_por, uuid_idempotente,
       venta_corregida_id, justificacion_correccion, created_at
     ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      venta.tipo_comida,
      venta.cantidad,
      venta.monto_unitario,
      venta.producto_extra_id ?? null,
      venta.referencia_cliente ?? null,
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

export type FiltroPeriodoHistorialVP = "hoy" | "7dias" | "mes" | "todo";

export interface VentaParticularHistorialRow extends VentaParticularRow {
  anulada: number; // 0 | 1 en SQLite
  motivo_anulacion: string | null;
  anulada_en: string | null;
}

export function calcularDesdePeriodoVP(filtro: FiltroPeriodoHistorialVP, hoyYMD?: string): string | null {
  const hoy = hoyYMD ?? fechaHoySantiago();
  if (filtro === "todo") return null;
  if (filtro === "hoy") return inicioDiaSantiagoUTC(hoy).toISOString();
  if (filtro === "7dias") return inicioDiaSantiagoUTC(sumarDiasYMD(hoy, -6)).toISOString();
  // "mes": desde el día 1 del mes actual en America/Santiago
  const primerDiaMes = `${hoy.slice(0, 7)}-01`;
  return inicioDiaSantiagoUTC(primerDiaMes).toISOString();
}

export function resumirHistorialVentasParticulares(filas: ReadonlyArray<VentaParticularHistorialRow>) {
  let totalPlatosVigentes = 0;
  let totalMontoVigentes = 0;
  let totalAnuladas = 0;

  for (const v of filas) {
    if (Number(v.anulada) === 1) {
      totalAnuladas += 1;
    } else {
      const cant = Number(v.cantidad || 0);
      const precio = Number(v.monto_unitario || 0);
      totalPlatosVigentes += cant;
      totalMontoVigentes += cant * precio;
    }
  }

  return { totalPlatosVigentes, totalMontoVigentes, totalAnuladas };
}

/**
 * Historial completo de ventas particulares / al paso (turistas y público general),
 * con fecha, hora, tipo de comida, cantidad, precio unitario, total y estado
 * (vigente o anulada con su motivo). Funciona 100% offline desde SQLite local.
 */
export function useHistorialVentasParticulares(filtro: FiltroPeriodoHistorialVP) {
  const desdeIso = useMemo(() => calcularDesdePeriodoVP(filtro), [filtro]);

  const sql = desdeIso
    ? `select vp.id, vp.tipo_comida, vp.cantidad, vp.monto_unitario,
              vp.producto_extra_id, pe.nombre as producto_nombre,
              vp.referencia_cliente,
              vp.fecha_hora, vp.registrado_por, u.nombre as registrado_por_nombre,
              case when an.id is not null then 1 else 0 end as anulada,
              an.justificacion_correccion as motivo_anulacion,
              an.fecha_hora as anulada_en
         from venta_particular vp
         left join producto_extra pe on pe.id = vp.producto_extra_id
         left join usuario u on u.id = vp.registrado_por
         left join venta_particular an on an.venta_corregida_id = vp.id
        where vp.venta_corregida_id is null
          and ${sqlFechaHoraNormalizada("vp.fecha_hora")} >= ${sqlFechaHoraNormalizada("?")}
        order by vp.fecha_hora desc
        limit 200`
    : `select vp.id, vp.tipo_comida, vp.cantidad, vp.monto_unitario,
              vp.producto_extra_id, pe.nombre as producto_nombre,
              vp.referencia_cliente,
              vp.fecha_hora, vp.registrado_por, u.nombre as registrado_por_nombre,
              case when an.id is not null then 1 else 0 end as anulada,
              an.justificacion_correccion as motivo_anulacion,
              an.fecha_hora as anulada_en
         from venta_particular vp
         left join producto_extra pe on pe.id = vp.producto_extra_id
         left join usuario u on u.id = vp.registrado_por
         left join venta_particular an on an.venta_corregida_id = vp.id
        where vp.venta_corregida_id is null
        order by vp.fecha_hora desc
        limit 200`;

  const params = useMemo(() => (desdeIso ? [desdeIso] : []), [desdeIso]);
  const { data: filas } = useQuery<VentaParticularHistorialRow>(sql, params);

  const ventas = filas ?? [];
  const resumen = useMemo(() => resumirHistorialVentasParticulares(ventas), [ventas]);

  return {
    ventas,
    ...resumen
  };
}
