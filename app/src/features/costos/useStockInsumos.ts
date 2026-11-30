import { useMemo } from "react";
import { useQuery } from "@powersync/react";
import { useConversionesInsumo, useInsumos } from "./useInsumos";
import { usePlatos, useRecetaItems, useRecetasVersiones } from "./usePlatosYRecetas";
import { useUmbralesCostos } from "./useUmbralesCostos";
import { fechaHoySantiago, fechaSantiago, sumarDiasYMD } from "../../lib/fechaNegocio";
import type { MenuDiaRow, TipoComida } from "./recetas";
import {
  CompraAgregadaInsumoDia,
  ConsumoAgregadoDiaTipo,
  MovimientoStockRow,
  calcularStockYVarianzasInsumos
} from "./stockInsumos";

/**
 * Fase 3 (v2) — Hook de stock derivado por insumo y varianza por insumo.
 *
 * Rendimiento en celular:
 * - NO carga el ledger completo de `consumo` en memoria.
 * - Agrega en SQLite con `GROUP BY` por `(hora_utc, tipo_consumo)`
 *   excluyendo `cama_noche` y filas reemplazadas (`NOT EXISTS` sobre
 *   `consumo_corregido_id`, usando el índice de la migración 0029).
 * - Luego mapea cada bucket horario UTC a su fecha local `America/Santiago`
 *   con `fechaSantiago()` (ICU), exacto incluso en cambio de horario de Chile.
 * - También agrega `compra_insumo` en SQLite por `(insumo_id, fecha)`.
 */
export function useStockInsumos(ventanaDias: number = 90) {
  const hoy = useMemo(() => fechaHoySantiago(), []);
  const desde = useMemo(() => sumarDiasYMD(hoy, -ventanaDias), [hoy, ventanaDias]);

  const insumos = useInsumos();
  const conversiones = useConversionesInsumo();
  const platos = usePlatos();
  const versiones = useRecetasVersiones();
  const items = useRecetaItems();
  const { umbrales } = useUmbralesCostos();

  // 1. Consumos vigentes agregados en SQLite por hora UTC y tipo de comida.
  //    IMPORTANTE: `c.id not in (select consumo_corregido_id ...)` se
  //    materializa UNA vez en SQLite en O(N) (<5ms con 7.500 filas), a
  //    diferencia de `not exists` correlacionado que sin índice era O(N^2)
  //    y congelaba el worker WASM.
  const { data: consumosPorHora } = useQuery<{
    hora_utc: string;
    tipo_consumo: string;
    raciones: number;
  }>(
    `select substr(replace(c.fecha_hora, 'T', ' '), 1, 13) as hora_utc,
            c.tipo_consumo,
            count(*) as raciones
       from consumo c
      where c.tipo_consumo in ('desayuno', 'almuerzo', 'cena', 'colacion')
        and substr(replace(c.fecha_hora, 'T', ' '), 1, 10) >= ?
        and c.id not in (
          select consumo_corregido_id
            from consumo
           where consumo_corregido_id is not null
        )
      group by substr(replace(c.fecha_hora, 'T', ' '), 1, 13), c.tipo_consumo`,
    [sumarDiasYMD(desde, -1)]
  );

  // Reagrupar los pocos buckets horarios a fecha local America/Santiago
  const consumos: ConsumoAgregadoDiaTipo[] = useMemo(() => {
    const mapa = new Map<string, ConsumoAgregadoDiaTipo>();
    for (const row of consumosPorHora ?? []) {
      const iso = `${row.hora_utc.replace(" ", "T")}:00:00.000Z`;
      let fechaLocal: string;
      try {
        fechaLocal = fechaSantiago(iso);
      } catch {
        fechaLocal = row.hora_utc.slice(0, 10);
      }
      const tipo = row.tipo_consumo as TipoComida;
      const clave = `${fechaLocal}|${tipo}`;
      const actual = mapa.get(clave);
      if (actual) {
        actual.raciones += Number(row.raciones || 0);
      } else {
        mapa.set(clave, {
          fecha: fechaLocal,
          tipo_comida: tipo,
          raciones: Number(row.raciones || 0)
        });
      }
    }
    return Array.from(mapa.values());
  }, [consumosPorHora]);

  // 2. Compras en la ventana con su `created_at` para desempatar compras
  //    del mismo día que un conteo (antes del conteo = ya incluido, después = suma).
  const { data: comprasRaw } = useQuery<CompraAgregadaInsumoDia>(
    `select insumo_id, fecha, cantidad as cantidad_base, created_at
       from compra_insumo
      where fecha >= ?
      order by fecha asc, created_at asc`,
    [desde]
  );

  // 3. Movimientos de stock (conteos, ajustes, mermas)
  const { data: movimientosRaw } = useQuery<MovimientoStockRow>(
    `select id, insumo_id, tipo, cantidad, unidad, fecha, momento, motivo, uuid_idempotente, created_at
       from movimiento_stock
      where fecha >= ?
      order by fecha asc, created_at asc`,
    [desde]
  );

  // 4. Menús del día en la ventana
  const { data: menusRaw } = useQuery<MenuDiaRow>(
    `select id, fecha, tipo_comida, plato_id, registrado_por, uuid_idempotente, created_at
       from menu_dia
      where fecha >= ?
      order by fecha desc, created_at desc`,
    [desde]
  );

  return useMemo(() => {
    const resultado = calcularStockYVarianzasInsumos({
      insumos,
      conversiones,
      compras: comprasRaw ?? [],
      movimientos: movimientosRaw ?? [],
      consumos,
      menus: menusRaw ?? [],
      platos,
      versiones,
      items,
      umbrales
    });

    return {
      ...resultado,
      insumosEnAlerta: resultado.filas.filter((f) => f.enAlerta),
      haySugerenciasReceta: resultado.filas.some((f) => f.sugerirRevisarReceta)
    };
  }, [insumos, conversiones, comprasRaw, movimientosRaw, consumos, menusRaw, platos, versiones, items, umbrales]);
}
