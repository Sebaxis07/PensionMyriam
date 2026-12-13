import { useCallback, useMemo } from "react";
import { useQuery } from "@powersync/react";
import { powersync } from "../../lib/powersync";
import { calcularCostoRealMedido, ConteoDeInsumo, CostoRealMedido } from "./consumoRealInsumo";
import { DIAS_ENTRE_CONTEOS } from "./umbralesMargen";
import { useUmbralesCostos } from "./useUmbralesCostos";
import { TIPOS_CONSUMO } from "../consumo/registrarConsumo";
import {
  fechaHoySantiago,
  sumarDiasYMD,
  diferenciaDiasYMD,
  inicioDiaSantiagoUTC,
  finDiaSantiagoUTC,
  sqlFechaHoraNormalizada
} from "../../lib/fechaNegocio";
import { inferirUnidadBase, resolverFactorConversion } from "./unidadesBase";

const TIPOS_RACION = TIPOS_CONSUMO.filter((t) => t !== "cama_noche");
const LISTA_SQL_TIPOS_RACION = TIPOS_RACION.map((t) => `'${t}'`).join(", ");

/**
 * Interruptor de la pantalla de conteo (migración 0030, punto 4.9 de la
 * propuesta). Vive aparte de `useConfigPension` a propósito: ese hook
 * expone un objeto que la pantalla de Ajustes recorre como campos de
 * texto/número, y meterle un booleano ahí rompe ese recorrido. Acá es
 * una sola bandera, con su propio lector y escritor.
 */
export function useConteoStockHabilitado() {
  const { data } = useQuery<{ conteo_stock_habilitado: number | null }>(
    "select conteo_stock_habilitado from config_negocio where id = 'singleton'"
  );

  const habilitado = Number(data?.[0]?.conteo_stock_habilitado ?? 0) === 1;

  const cambiar = useCallback(async (valor: boolean) => {
    await powersync.execute(
      "update config_negocio set conteo_stock_habilitado = ?, updated_at = ? where id = 'singleton'",
      [valor ? 1 : 0, new Date().toISOString()]
    );
  }, []);

  return { habilitado, cambiar };
}

export interface InsumoAContar {
  insumoId: string;
  nombre: string;
  unidad: string;
  /** Último conteo registrado, para mostrar "la vez pasada había X". */
  ultimaFecha: string | null;
  ultimaCantidad: number | null;
  /** Cantidad comprada (en `unidad`) desde el último conteo, o total si es el primer conteo. Solo disponible para Administradora. */
  compradoReferencia?: number | null;
  /** Máximo físico esperable (último conteo + compras posteriores) en `unidad`, para alertar errores de tipeo. */
  maximoEsperado?: number | null;
  /** Días desde el último conteo. null si nunca se contó. */
  diasDesdeUltimoConteo: number | null;
  /** true cuando toca contar de nuevo (o nunca se contó). */
  toca: boolean;
}

/**
 * Lista corta de insumos a contar esta semana. La usan los DOS roles:
 * no devuelve ni un peso, solo nombre, unidad y lo que se contó la vez
 * pasada. En el celular de la Administradora además cruza con
 * `compra_insumo` (cantidades, nunca precios) para avisar si alguien
 * escribe un número mayor a lo que realmente se compró.
 */
export function useConteoSemanal() {
  const { data: filas, isLoading } = useQuery<{
    insumo_id: string;
    nombre_visible: string;
    unidad_medida: string;
    ultima_fecha: string | null;
    ultima_cantidad: number | null;
    unidad_base: string | null;
    compras_base_desde_ultimo: number | null;
    cantidad_compras_desde_ultimo: number | null;
  }>(
    `with conteos as (
       select insumo_id, fecha, cantidad,
              row_number() over (
                partition by insumo_id
                order by fecha desc, created_at desc
              ) as rn
         from movimiento_stock
        where tipo = 'conteo'
     )
     select cfg.insumo_id, cfg.nombre_visible, cfg.unidad_medida,
            ultimo.fecha as ultima_fecha,
            ultimo.cantidad as ultima_cantidad,
            i.unidad_base as unidad_base,
            (select coalesce(sum(ci.cantidad), 0)
               from compra_insumo ci
              where ci.insumo_id = cfg.insumo_id
                and (ultimo.fecha is null or ci.fecha >= ultimo.fecha)) as compras_base_desde_ultimo,
            (select count(*)
               from compra_insumo ci
              where ci.insumo_id = cfg.insumo_id
                and (ultimo.fecha is null or ci.fecha >= ultimo.fecha)) as cantidad_compras_desde_ultimo
       from conteo_insumo_config cfg
       left join insumo i on i.id = cfg.insumo_id
       left join conteos ultimo
              on ultimo.insumo_id = cfg.insumo_id and ultimo.rn = 1
      where cfg.activo = 1
      order by cfg.orden asc, cfg.nombre_visible asc`
  );

  return useMemo(() => {
    const hoy = fechaHoySantiago();
    const insumos: InsumoAContar[] = (filas ?? []).map((f) => {
      const dias = f.ultima_fecha ? diferenciaDiasYMD(f.ultima_fecha, hoy) : null;
      const ultimaCantidad = f.ultima_cantidad != null ? Number(f.ultima_cantidad) : null;

      // Convertir las compras en unidad_base (g/ml/unidad) a la unidad de conteo (kg/litro/unidad)
      const unidadBase =
        f.unidad_base === "g" || f.unidad_base === "ml" || f.unidad_base === "unidad"
          ? f.unidad_base
          : inferirUnidadBase(f.unidad_medida);
      const factor = resolverFactorConversion(f.unidad_medida, unidadBase) ?? 1;
      const tieneComprasRegistradas = Number(f.cantidad_compras_desde_ultimo ?? 0) > 0;
      const compradoReferencia = tieneComprasRegistradas
        ? Math.round((Number(f.compras_base_desde_ultimo ?? 0) / factor) * 100) / 100
        : null;

      let maximoEsperado: number | null = null;
      if (ultimaCantidad !== null && compradoReferencia !== null) {
        maximoEsperado = Math.round((ultimaCantidad + compradoReferencia) * 100) / 100;
      } else if (compradoReferencia !== null) {
        maximoEsperado = compradoReferencia;
      } else if (ultimaCantidad !== null && f.unidad_base !== null) {
        // Administradora con conteo previo y 0 compras nuevas desde entonces
        maximoEsperado = ultimaCantidad;
      }

      return {
        insumoId: f.insumo_id,
        nombre: f.nombre_visible,
        unidad: f.unidad_medida,
        ultimaFecha: f.ultima_fecha,
        ultimaCantidad,
        compradoReferencia,
        maximoEsperado,
        diasDesdeUltimoConteo: dias,
        toca: dias == null || dias >= DIAS_ENTRE_CONTEOS
      };
    });

    const pendientes = insumos.filter((i) => i.toca);
    const diasDelMasAtrasado = insumos.reduce<number | null>((peor, i) => {
      if (i.diasDesdeUltimoConteo == null) return peor;
      return peor == null || i.diasDesdeUltimoConteo > peor ? i.diasDesdeUltimoConteo : peor;
    }, null);

    return {
      insumos,
      isLoading,
      /** true cuando hay algo que contar: la pantalla puede avisar. */
      tocaContar: pendientes.length > 0,
      pendientes: pendientes.length,
      /** Días desde el conteo más viejo, para el aviso de "pasaron N días". */
      diasDelMasAtrasado,
      /** Nadie ha contado nunca: la pantalla muestra la invitación inicial. */
      nuncaSeHaContado: insumos.length > 0 && insumos.every((i) => i.ultimaFecha == null),
      /** La Administradora todavía no eligió qué contar. */
      sinListaDefinida: insumos.length === 0
    };
  }, [filas, isLoading]);
}

/**
 * Costo real medido y varianza. SOLO para la Administradora: cruza los
 * conteos con `insumo.costo_promedio`, que su celular es el único que
 * recibe. En el de la Encargada este hook devolvería costos en cero, y
 * por eso la pantalla que lo use va detrás del rol.
 */
export function useCostoRealMedido(costoEstimadoPorRacion: number): CostoRealMedido {
  const { umbrales } = useUmbralesCostos();
  // 1. Conteos, compras y PMP por insumo de la lista.
  const { data: filas } = useQuery<{
    insumo_id: string;
    nombre: string;
    unidad: string;
    costo_promedio: number | null;
    fecha_anterior: string | null;
    cantidad_anterior: number | null;
    fecha_actual: string | null;
    cantidad_actual: number | null;
    compras_periodo: number | null;
    monto_compras_periodo: number | null;
    rendimiento_declarado_periodo: number | null;
  }>(
    `with conteos as (
       select insumo_id, fecha, cantidad,
              row_number() over (
                partition by insumo_id
                order by fecha desc, created_at desc
              ) as rn
         from movimiento_stock
        where tipo = 'conteo'
     ),
     actual as (select insumo_id, fecha, cantidad from conteos where rn = 1),
     anterior as (select insumo_id, fecha, cantidad from conteos where rn = 2)
     select cfg.insumo_id,
            cfg.nombre_visible as nombre,
            cfg.unidad_medida as unidad,
            i.costo_promedio,
            ant.fecha as fecha_anterior,
            ant.cantidad as cantidad_anterior,
            act.fecha as fecha_actual,
            act.cantidad as cantidad_actual,
            (select coalesce(sum(ci.cantidad), 0) from compra_insumo ci
              where ci.insumo_id = cfg.insumo_id
                and ci.fecha > ant.fecha and ci.fecha <= act.fecha) as compras_periodo,
            (select coalesce(sum(ci.monto_total), 0) from compra_insumo ci
              where ci.insumo_id = cfg.insumo_id
                and ci.fecha > ant.fecha and ci.fecha <= act.fecha) as monto_compras_periodo,
            (select coalesce(sum(ci.rendimiento_estimado), 0) from compra_insumo ci
              where ci.insumo_id = cfg.insumo_id
                and ci.fecha > ant.fecha and ci.fecha <= act.fecha
                and ci.rendimiento_estimado > 0) as rendimiento_declarado_periodo
       from conteo_insumo_config cfg
       left join insumo i on i.id = cfg.insumo_id
       left join actual act on act.insumo_id = cfg.insumo_id
       left join anterior ant on ant.insumo_id = cfg.insumo_id
      where cfg.activo = 1
      order by cfg.orden asc, cfg.nombre_visible asc`
  );

  const insumos: ConteoDeInsumo[] = useMemo(
    () =>
      (filas ?? []).map((f) => ({
        insumoId: f.insumo_id,
        nombre: f.nombre,
        unidad: f.unidad,
        costoPromedio: Number(f.costo_promedio ?? 0),
        fechaAnterior: f.fecha_anterior,
        cantidadAnterior: f.cantidad_anterior != null ? Number(f.cantidad_anterior) : null,
        fechaActual: f.fecha_actual,
        cantidadActual: f.cantidad_actual != null ? Number(f.cantidad_actual) : null,
        comprasPeriodo: Number(f.compras_periodo ?? 0),
        montoComprasPeriodo: Number(f.monto_compras_periodo ?? 0),
        rendimientoDeclaradoPeriodo: Number(f.rendimiento_declarado_periodo ?? 0)
      })),
    [filas]
  );

  // 2. Ventana común de medición: la más amplia que cubre a todos los
  //    insumos con dos conteos. Si todavía no hay ninguno medible, se
  //    usa un rango vacío para que las consultas no queden sin
  //    parámetros (SQLite no acepta null en una comparación de rango).
  const { ventanaDesde, ventanaHasta } = useMemo(() => {
    const medibles = insumos.filter((i) => i.fechaAnterior && i.fechaActual);
    if (medibles.length === 0) return { ventanaDesde: null, ventanaHasta: null };
    return {
      ventanaDesde: medibles.map((i) => i.fechaAnterior!).sort()[0],
      ventanaHasta: medibles.map((i) => i.fechaActual!).sort().slice(-1)[0]
    };
  }, [insumos]);

  // Las raciones del período son las servidas DESPUÉS del conteo
  // anterior y hasta el día del conteo actual inclusive — misma
  // convención de bordes que las compras (lo del día del conteo
  // anterior ya está contado en lo que esa persona contó).
  const desdeRaciones = ventanaDesde ? sumarDiasYMD(ventanaDesde, 1) : fechaHoySantiago();
  const hastaRaciones = ventanaHasta ?? fechaHoySantiago();
  const hayVentana = ventanaDesde != null && ventanaHasta != null;

  const { data: raciones } = useQuery<{ raciones: number }>(
    `select coalesce(sum(case when tipo_consumo in (${LISTA_SQL_TIPOS_RACION}) then 1 else 0 end), 0) as raciones
       from consumo
      where ${sqlFechaHoraNormalizada("fecha_hora")} >= ${sqlFechaHoraNormalizada("?")}
        and ${sqlFechaHoraNormalizada("fecha_hora")} < ${sqlFechaHoraNormalizada("?")}
        and consumo_corregido_id is null`,
    [
      inicioDiaSantiagoUTC(desdeRaciones).toISOString(),
      finDiaSantiagoUTC(hastaRaciones).toISOString()
    ]
  );

  // 3. Gasto total en comida del período: el denominador de la
  //    cobertura. Solo las categorías de alimentos — el gas y el aseo
  //    no se cuentan en la despensa, así que incluirlos haría ver la
  //    cobertura peor de lo que es.
  const { data: comida } = useQuery<{ monto: number }>(
    `select coalesce(sum(monto_total), 0) as monto
       from compra_insumo
      where categoria in ('carnes', 'verduras', 'abarrotes')
        and fecha > ? and fecha <= ?`,
    [ventanaDesde ?? fechaHoySantiago(), hastaRaciones]
  );

  return useMemo(
    () =>
      calcularCostoRealMedido({
        insumos,
        racionesServidasPeriodo: hayVentana ? Number(raciones?.[0]?.raciones ?? 0) : 0,
        costoEstimadoPorRacion,
        montoComidaPeriodo: hayVentana ? Number(comida?.[0]?.monto ?? 0) : 0,
        umbralCobertura: umbrales.coberturaMinimaConteoPct / 100,
        varianzaAceptablePct: umbrales.varianzaAceptablePct,
        varianzaAlertaPct: umbrales.varianzaAlertaPct
      }),
    [insumos, raciones, comida, costoEstimadoPorRacion, hayVentana, umbrales]
  );
}
