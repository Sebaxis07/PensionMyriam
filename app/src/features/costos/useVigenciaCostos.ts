import { useMemo } from "react";
import { useQuery } from "@powersync/react";
import { fechaHoySantiago } from "../../lib/fechaNegocio";
import { calcularVigenciaCostos, type EstadoVigenciaCostos } from "./vigenciaCostos";

/**
 * Lee la vigencia de costos desde SQLite local (compra_insumo + declaracion_sin_compras).
 * Cuando `habilitado === false` (perfil Día a día), no consulta ninguna tabla financiera.
 */
export function useVigenciaCostos(habilitado: boolean = true): {
  vigencia: EstadoVigenciaCostos;
  cargando: boolean;
} {
  const hoyYmd = fechaHoySantiago();

  const { data: compraMax, isLoading: cargandoCompra } = useQuery<{ ultima_fecha: string | null }>(
    habilitado
      ? "select max(fecha) as ultima_fecha from compra_insumo"
      : "select null as ultima_fecha where 1 = 0"
  );

  const { data: declMax, isLoading: cargandoDecl } = useQuery<{ ultima_hasta: string | null }>(
    habilitado
      ? "select max(fecha_hasta) as ultima_hasta from declaracion_sin_compras"
      : "select null as ultima_hasta where 1 = 0"
  );

  const ultimaCompraFecha = habilitado ? (compraMax?.[0]?.ultima_fecha ?? null) : null;
  const ultimaDeclaracionHasta = habilitado ? (declMax?.[0]?.ultima_hasta ?? null) : null;

  const vigencia = useMemo(
    () =>
      calcularVigenciaCostos({
        ultimaCompraFecha,
        ultimaDeclaracionHasta,
        hoyYmd
      }),
    [ultimaCompraFecha, ultimaDeclaracionHasta, hoyYmd]
  );

  return {
    vigencia,
    cargando: habilitado && (cargandoCompra || cargandoDecl)
  };
}
