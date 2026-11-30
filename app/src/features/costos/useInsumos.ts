import { useQuery } from "@powersync/react";
import { InsumoRow, CompraInsumoRow } from "./types";
import type { InsumoConversionRow } from "./unidadesBase";

export function useInsumos(): InsumoRow[] {
  const { data } = useQuery<InsumoRow>(
    "select id, nombre, categoria, unidad_medida, unidad_base, costo_promedio, cantidad_total from insumo order by categoria asc, nombre asc"
  );
  return data ?? [];
}

export function useConversionesInsumo(): InsumoConversionRow[] {
  const { data } = useQuery<InsumoConversionRow>(
    "select id, insumo_id, unidad_compra, factor_a_base from insumo_unidad_conversion order by unidad_compra asc"
  );
  return data ?? [];
}

export function useComprasRecientes(limite: number = 20): CompraInsumoRow[] {
  const { data } = useQuery<CompraInsumoRow>(
    `select ci.id, ci.insumo_id, i.nombre as insumo_nombre, ci.categoria,
            ci.monto_total, ci.cantidad, ci.unidad_compra, ci.cantidad_compra, ci.factor_conversion,
            ci.rendimiento_estimado, ci.fecha,
            ci.registrado_por, ci.uuid_idempotente, ci.created_at,
            ci.proveedor, ci.descripcion, ci.medio_pago, ci.referencia_comprobante,
            ci.monto_neto, ci.monto_iva, ci.observaciones
     from compra_insumo ci
     left join insumo i on i.id = ci.insumo_id
     order by ci.fecha desc, ci.created_at desc
     limit ?`,
    [limite]
  );
  return data ?? [];
}
