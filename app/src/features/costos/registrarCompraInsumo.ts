import { powersync } from "../../lib/powersync";
import { nuevoUuidIdempotente } from "../../lib/idempotencia";
import { CategoriaCompra, MedioPagoCompra, UnidadBase } from "./types";
import { fechaHoySantiago } from "../../lib/fechaNegocio";
import {
  convertirAUnidadBase,
  inferirUnidadBase,
  obtenerFactorEstandar
} from "./unidadesBase";

export interface RegistrarCompraParams {
  insumoId?: string | null;
  nombreInsumo: string;
  categoria: CategoriaCompra;
  /** Unidad de compra ingresada (ej. kg, saco, caja, litro, unidad). */
  unidadMedida: string;
  /** Unidad base explícita al crear un insumo nuevo (g, ml o unidad). Si se omite, se infiere. */
  unidadBase?: UnidadBase;
  /** Factor de conversión a unidad_base cuando la unidad de compra no tiene factor guardado. */
  factorConversionNuevo?: number | null;
  montoTotal: number;
  /** Cantidad en la unidad de compra ingresada (se convierte a unidad_base antes de guardar). */
  cantidad: number;
  rendimientoEstimado?: number | null;
  fecha?: string;
  registradoPor: string;
  /**
   * Detalle del comprobante real (boleta/factura de proveedor), todo
   * opcional: no toda compra trae este nivel de detalle. Ver migración
   * 0024_compra_insumo_detalle.sql.
   */
  proveedor?: string | null;
  descripcion?: string | null;
  medioPago?: MedioPagoCompra | null;
  referenciaComprobante?: string | null;
  montoNeto?: number | null;
  montoIva?: number | null;
  observaciones?: string | null;
}

export interface ResultadoCompraInsumo {
  compraId: string;
  insumoId: string;
  unidadBase: UnidadBase;
  cantidadBase: number;
  factorConversion: number;
  advertencias: string[];
}

export class FaltaFactorConversionError extends Error {
  readonly unidadCompra: string;
  readonly unidadBase: UnidadBase;
  readonly nombreInsumo: string;

  constructor(nombreInsumo: string, unidadCompra: string, unidadBase: UnidadBase) {
    super(
      `Falta definir cuántos ${unidadBase} trae cada "${unidadCompra}" de "${nombreInsumo}".`
    );
    this.name = "FaltaFactorConversionError";
    this.nombreInsumo = nombreInsumo;
    this.unidadCompra = unidadCompra;
    this.unidadBase = unidadBase;
  }
}

/**
 * Conservada por compatibilidad con llamadas anteriores; la Fase 1 v2
 * reemplaza el aviso pasivo por un factor de conversión obligatorio a
 * `unidad_base`.
 */
export function detectarConflictoUnidad(
  unidadGuardada: string | null | undefined,
  unidadIngresada: string,
  nombreInsumo: string
): string | null {
  const guardada = (unidadGuardada ?? "").trim().toLowerCase();
  const ingresada = unidadIngresada.trim().toLowerCase();
  if (!guardada || !ingresada || guardada === ingresada) return null;
  return (
    `"${nombreInsumo.trim()}" ya estaba anotado en ${unidadGuardada}, y esta compra ` +
    `vino en ${unidadIngresada}. Define cuántos ${guardada} trae cada ${unidadIngresada} para convertirla.`
  );
}

/**
 * HU-22, HU-23 y Fase 1 (v2): Registra una compra de insumos offline-first
 * convirtiendo la cantidad comprada a `unidad_base` (g, ml o unidad) y
 * recalculando el PMP (Promedio Móvil Ponderado) en SQLite y Postgres.
 */
export async function registrarCompraInsumo(params: RegistrarCompraParams): Promise<ResultadoCompraInsumo> {
  const {
    insumoId: insumoIdParam,
    nombreInsumo,
    categoria,
    unidadMedida,
    unidadBase: unidadBaseParam,
    factorConversionNuevo = null,
    montoTotal,
    cantidad,
    rendimientoEstimado = null,
    fecha = fechaHoySantiago(),
    registradoPor,
    proveedor = null,
    descripcion = null,
    medioPago = null,
    referenciaComprobante = null,
    montoNeto = null,
    montoIva = null,
    observaciones = null
  } = params;

  if (montoTotal < 0) {
    throw new Error("El monto total pagado no puede ser negativo.");
  }
  if (cantidad <= 0) {
    throw new Error("La cantidad comprada debe ser mayor a 0.");
  }
  if (!nombreInsumo.trim()) {
    throw new Error("El nombre del producto o insumo es obligatorio.");
  }
  const hoySantiago = fechaHoySantiago();
  if (fecha > hoySantiago) {
    throw new Error("La fecha de la compra no puede ser futura. Anota el día en que compraste.");
  }
  const unidadCompraLimpia = unidadMedida.trim() || "unidad";
  if (factorConversionNuevo != null && (!Number.isFinite(factorConversionNuevo) || factorConversionNuevo <= 0)) {
    throw new Error("El factor de conversión debe ser un número mayor a 0.");
  }
  if (montoNeto != null && montoIva != null && Math.abs(montoNeto + montoIva - montoTotal) > 1) {
    throw new Error("El neto más el IVA del comprobante no coincide con el monto total pagado.");
  }

  const compraId = crypto.randomUUID();
  const idempotencia = nuevoUuidIdempotente();
  let insumoIdReal = insumoIdParam ?? null;
  let unidadBaseFinal: UnidadBase = unidadBaseParam ?? inferirUnidadBase(unidadCompraLimpia);
  let factorFinal = 1;
  let cantidadBaseFinal = cantidad;
  const advertencias: string[] = [];

  await powersync.writeTransaction(async (tx) => {
    // 1. Buscar insumo existente (por id o por nombre)
    const insumoExistente = insumoIdReal
      ? await tx.getOptional<{
          id: string;
          cantidad_total: number;
          costo_promedio: number;
          unidad_medida: string;
          unidad_base?: string | null;
        }>("select id, cantidad_total, costo_promedio, unidad_medida, unidad_base from insumo where id = ?", [
          insumoIdReal
        ])
      : await tx.getOptional<{
          id: string;
          cantidad_total: number;
          costo_promedio: number;
          unidad_medida: string;
          unidad_base?: string | null;
        }>(
          "select id, cantidad_total, costo_promedio, unidad_medida, unidad_base from insumo where lower(nombre) = lower(?)",
          [nombreInsumo.trim()]
        );

    if (insumoExistente) {
      insumoIdReal = insumoExistente.id;
      const baseGuardada = insumoExistente.unidad_base as UnidadBase | null | undefined;
      unidadBaseFinal =
        baseGuardada === "g" || baseGuardada === "ml" || baseGuardada === "unidad"
          ? baseGuardada
          : inferirUnidadBase(insumoExistente.unidad_medida);

      // Resolver factor: personalizado en BD -> estándar -> factorConversionNuevo
      const conversionGuardada = await tx.getOptional<{ factor_a_base: number }>(
        "select factor_a_base from insumo_unidad_conversion where insumo_id = ? and lower(trim(unidad_compra)) = lower(trim(?))",
        [insumoIdReal, unidadCompraLimpia]
      );

      let factor =
        conversionGuardada && Number(conversionGuardada.factor_a_base) > 0
          ? Number(conversionGuardada.factor_a_base)
          : obtenerFactorEstandar(unidadCompraLimpia, unidadBaseFinal);

      if (factor == null) {
        if (factorConversionNuevo != null && factorConversionNuevo > 0) {
          factor = factorConversionNuevo;
          await tx.execute(
            `insert into insumo_unidad_conversion (id, insumo_id, unidad_compra, factor_a_base, creado_por, uuid_idempotente, created_at)
             values (?, ?, ?, ?, ?, ?, ?)`,
            [
              crypto.randomUUID(),
              insumoIdReal,
              unidadCompraLimpia,
              factor,
              registradoPor,
              nuevoUuidIdempotente(),
              new Date().toISOString()
            ]
          );
        } else {
          throw new FaltaFactorConversionError(
            nombreInsumo.trim(),
            unidadCompraLimpia,
            unidadBaseFinal
          );
        }
      }

      factorFinal = factor;
      cantidadBaseFinal = convertirAUnidadBase(cantidad, factorFinal);

      const cantPrevia = Number(insumoExistente.cantidad_total || 0);
      const costoPrevio = Number(insumoExistente.costo_promedio || 0);
      const nuevaCant = cantPrevia + cantidadBaseFinal;
      const nuevoCostoPmp = nuevaCant > 0 ? (cantPrevia * costoPrevio + montoTotal) / nuevaCant : 0;

      await tx.execute(
        "update insumo set cantidad_total = ?, costo_promedio = ? where id = ?",
        [nuevaCant, nuevoCostoPmp, insumoIdReal]
      );
    } else {
      // Insumo nuevo: determinar unidad_base y factor
      unidadBaseFinal = unidadBaseParam ?? inferirUnidadBase(unidadCompraLimpia);
      let factor = obtenerFactorEstandar(unidadCompraLimpia, unidadBaseFinal);
      let guardarConversion = false;

      if (factor == null) {
        if (factorConversionNuevo != null && factorConversionNuevo > 0) {
          factor = factorConversionNuevo;
          guardarConversion = true;
        } else {
          // Si es insumo nuevo y la unidad es algo como "cilindros" con unidad_base = "unidad"
          // y el usuario no ingresó un factor personalizado, asumir 1 si eligió unidad_base "unidad"
          // solo cuando coincide con una compra unitaria; si es g o ml, exigir factor explícito.
          if (unidadBaseFinal === "unidad") {
            factor = 1;
            guardarConversion = true;
          } else {
            throw new FaltaFactorConversionError(
              nombreInsumo.trim(),
              unidadCompraLimpia,
              unidadBaseFinal
            );
          }
        }
      }

      factorFinal = factor;
      cantidadBaseFinal = convertirAUnidadBase(cantidad, factorFinal);
      insumoIdReal = crypto.randomUUID();
      const costoInicial = cantidadBaseFinal > 0 ? montoTotal / cantidadBaseFinal : 0;

      await tx.execute(
        "insert into insumo (id, nombre, categoria, unidad_medida, unidad_base, costo_promedio, cantidad_total) values (?, ?, ?, ?, ?, ?, ?)",
        [
          insumoIdReal,
          nombreInsumo.trim(),
          categoria,
          unidadCompraLimpia,
          unidadBaseFinal,
          costoInicial,
          cantidadBaseFinal
        ]
      );

      if (guardarConversion) {
        await tx.execute(
          `insert into insumo_unidad_conversion (id, insumo_id, unidad_compra, factor_a_base, creado_por, uuid_idempotente, created_at)
           values (?, ?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            insumoIdReal,
            unidadCompraLimpia,
            factorFinal,
            registradoPor,
            nuevoUuidIdempotente(),
            new Date().toISOString()
          ]
        );
      }
    }

    // 2. Registrar la compra inmutable en el historial (cantidad en unidad_base + trazabilidad)
    await tx.execute(
      `insert into compra_insumo (
        id, insumo_id, categoria, monto_total, cantidad, unidad_compra, cantidad_compra, factor_conversion,
        rendimiento_estimado, fecha, registrado_por, uuid_idempotente, created_at,
        proveedor, descripcion, medio_pago, referencia_comprobante, monto_neto, monto_iva, observaciones
      ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        compraId,
        insumoIdReal,
        categoria,
        montoTotal,
        cantidadBaseFinal,
        unidadCompraLimpia,
        cantidad,
        factorFinal,
        rendimientoEstimado,
        fecha,
        registradoPor,
        idempotencia,
        new Date().toISOString(),
        proveedor?.trim() || null,
        descripcion?.trim() || null,
        medioPago,
        referenciaComprobante?.trim() || null,
        montoNeto,
        montoIva,
        observaciones?.trim() || null
      ]
    );
  });

  return {
    compraId,
    insumoId: insumoIdReal!,
    unidadBase: unidadBaseFinal,
    cantidadBase: cantidadBaseFinal,
    factorConversion: factorFinal,
    advertencias
  };
}
