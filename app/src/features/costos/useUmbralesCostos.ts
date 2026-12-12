import { useCallback, useMemo } from "react";
import { useQuery } from "@powersync/react";
import { z } from "zod";
import { powersync } from "../../lib/powersync";
import {
  UMBRAL_MARGEN_VERDE,
  UMBRAL_MARGEN_AMARILLO,
  COSTO_DIARIO_TRABAJADOR_SUPUESTO,
  COBERTURA_RENDIMIENTO_CONFIABLE,
  UMBRAL_COBERTURA_CONTEO,
  VARIANZA_ACEPTABLE_PCT,
  VARIANZA_ALERTA_PCT
} from "./umbralesMargen";

/**
 * Fase 1 (v2): Umbrales financieros y supuestos leídos desde
 * `config_costos` (fila única, exclusiva de la Administradora).
 *
 * En el celular de la Encargada `config_costos` no se replica nunca
 * (bucket `costos_insumos`), así que cae silenciosamente a defaults
 * sin exponer ningún parámetro real.
 */
export interface UmbralesCostos {
  margenObjetivoPct: number;
  margenRojoPct: number;
  varianzaAceptablePct: number;
  varianzaAlertaPct: number;
  coberturaMinimaConteoPct: number;
  supuestoCostoDiario: number;
  minimoRendimientoDeclaradoPct: number;
}

export const UMBRALES_COSTOS_DEFAULT: UmbralesCostos = {
  margenObjetivoPct: UMBRAL_MARGEN_VERDE,
  margenRojoPct: UMBRAL_MARGEN_AMARILLO,
  varianzaAceptablePct: VARIANZA_ACEPTABLE_PCT,
  varianzaAlertaPct: VARIANZA_ALERTA_PCT,
  coberturaMinimaConteoPct: Math.round(UMBRAL_COBERTURA_CONTEO * 100),
  supuestoCostoDiario: COSTO_DIARIO_TRABAJADOR_SUPUESTO,
  minimoRendimientoDeclaradoPct: Math.round(COBERTURA_RENDIMIENTO_CONFIABLE * 100)
};

export const UmbralesCostosSchema = z
  .object({
    margenObjetivoPct: z
      .number({ invalid_type_error: "Escribe un porcentaje válido" })
      .gt(0, "El margen objetivo debe ser mayor a 0%")
      .lt(100, "El margen objetivo debe ser menor a 100%"),
    margenRojoPct: z
      .number({ invalid_type_error: "Escribe un porcentaje válido" })
      .min(0, "El umbral rojo no puede ser negativo")
      .lt(100, "El umbral rojo debe ser menor a 100%"),
    varianzaAceptablePct: z
      .number({ invalid_type_error: "Escribe un porcentaje válido" })
      .min(0, "La varianza aceptable no puede ser negativa")
      .lt(100, "La varianza aceptable debe ser menor a 100%"),
    varianzaAlertaPct: z
      .number({ invalid_type_error: "Escribe un porcentaje válido" })
      .gt(0, "La varianza de alerta debe ser mayor a 0%")
      .lt(100, "La varianza de alerta debe ser menor a 100%"),
    coberturaMinimaConteoPct: z
      .number({ invalid_type_error: "Escribe un porcentaje válido" })
      .gt(0, "La cobertura mínima debe ser mayor a 0%")
      .max(100, "La cobertura mínima no puede superar 100%"),
    supuestoCostoDiario: z
      .number({ invalid_type_error: "Escribe un monto en pesos" })
      .gt(0, "El costo diario de referencia debe ser mayor a $0")
      .max(500_000, "El costo diario de referencia no puede superar $500.000"),
    minimoRendimientoDeclaradoPct: z
      .number({ invalid_type_error: "Escribe un porcentaje válido" })
      .gt(0, "El mínimo de rendimiento debe ser mayor a 0%")
      .max(100, "El mínimo de rendimiento no puede superar 100%")
  })
  .refine((d) => d.margenRojoPct < d.margenObjetivoPct, {
    message: "El umbral de alerta roja debe ser menor que el margen objetivo",
    path: ["margenRojoPct"]
  })
  .refine((d) => d.varianzaAceptablePct < d.varianzaAlertaPct, {
    message: "La varianza aceptable debe ser menor que la varianza de alerta",
    path: ["varianzaAceptablePct"]
  });

export interface ConfigCostosRow {
  id: string;
  margen_objetivo_pct: number | null;
  margen_rojo_pct: number | null;
  varianza_aceptable_pct: number | null;
  varianza_alerta_pct: number | null;
  cobertura_minima_conteo_pct: number | null;
  supuesto_costo_diario: number | null;
  minimo_rendimiento_declarado_pct: number | null;
}

function numeroValido(valor: number | null | undefined, fallback: number): number {
  const n = Number(valor);
  return Number.isFinite(n) && valor !== null && valor !== undefined ? n : fallback;
}

export function filaAUmbralesCostos(fila: Partial<ConfigCostosRow> | null | undefined): UmbralesCostos {
  if (!fila) return UMBRALES_COSTOS_DEFAULT;
  return {
    margenObjetivoPct: numeroValido(fila.margen_objetivo_pct, UMBRALES_COSTOS_DEFAULT.margenObjetivoPct),
    margenRojoPct: numeroValido(fila.margen_rojo_pct, UMBRALES_COSTOS_DEFAULT.margenRojoPct),
    varianzaAceptablePct: numeroValido(
      fila.varianza_aceptable_pct,
      UMBRALES_COSTOS_DEFAULT.varianzaAceptablePct
    ),
    varianzaAlertaPct: numeroValido(fila.varianza_alerta_pct, UMBRALES_COSTOS_DEFAULT.varianzaAlertaPct),
    coberturaMinimaConteoPct: numeroValido(
      fila.cobertura_minima_conteo_pct,
      UMBRALES_COSTOS_DEFAULT.coberturaMinimaConteoPct
    ),
    supuestoCostoDiario: numeroValido(
      fila.supuesto_costo_diario,
      UMBRALES_COSTOS_DEFAULT.supuestoCostoDiario
    ),
    minimoRendimientoDeclaradoPct: numeroValido(
      fila.minimo_rendimiento_declarado_pct,
      UMBRALES_COSTOS_DEFAULT.minimoRendimientoDeclaradoPct
    )
  };
}

export async function guardarUmbralesCostos(cambios: UmbralesCostos): Promise<UmbralesCostos> {
  const datos = UmbralesCostosSchema.parse(cambios);
  await powersync.execute(
    `update config_costos
        set margen_objetivo_pct = ?,
            margen_rojo_pct = ?,
            varianza_aceptable_pct = ?,
            varianza_alerta_pct = ?,
            cobertura_minima_conteo_pct = ?,
            supuesto_costo_diario = ?,
            minimo_rendimiento_declarado_pct = ?,
            updated_at = ?
      where id = 'singleton'`,
    [
      datos.margenObjetivoPct,
      datos.margenRojoPct,
      datos.varianzaAceptablePct,
      datos.varianzaAlertaPct,
      datos.coberturaMinimaConteoPct,
      datos.supuestoCostoDiario,
      datos.minimoRendimientoDeclaradoPct,
      new Date().toISOString()
    ]
  );
  return datos;
}

export function useUmbralesCostos() {
  const { data, isLoading } = useQuery<ConfigCostosRow>(
    "select * from config_costos where id = 'singleton'"
  );

  const umbrales = useMemo(() => filaAUmbralesCostos(data?.[0]), [data]);

  const guardar = useCallback(async (nuevos: UmbralesCostos) => guardarUmbralesCostos(nuevos), []);

  const restaurarDefectos = useCallback(
    async () => guardarUmbralesCostos(UMBRALES_COSTOS_DEFAULT),
    []
  );

  return { umbrales, isLoading, guardar, restaurarDefectos };
}

export interface InterruptoresCostos {
  conteoStockHabilitado: boolean;
  recetasHabilitado: boolean;
  /** Columna conservada por compatibilidad con el esquema (0031); ya no tiene interruptor en la interfaz. */
  comprasEncargadaHabilitado: boolean;
}

export type NombreInterruptor =
  | "conteo_stock_habilitado"
  | "recetas_habilitado"
  | "compras_encargada_habilitado";

let ultimoEstadoInterruptores: InterruptoresCostos = {
  conteoStockHabilitado: false,
  recetasHabilitado: false,
  comprasEncargadaHabilitado: false
};

export function useInterruptoresCostos() {
  const { data } = useQuery<{
    conteo_stock_habilitado: number | null;
    recetas_habilitado: number | null;
    compras_encargada_habilitado: number | null;
  }>(
    "select conteo_stock_habilitado, recetas_habilitado, compras_encargada_habilitado from config_negocio where id = 'singleton'"
  );

  const interruptores: InterruptoresCostos = useMemo(() => {
    if (!data || data.length === 0) return ultimoEstadoInterruptores;
    const siguiente: InterruptoresCostos = {
      conteoStockHabilitado: Number(data[0]?.conteo_stock_habilitado ?? 0) === 1,
      recetasHabilitado: Number(data[0]?.recetas_habilitado ?? 0) === 1,
      comprasEncargadaHabilitado: Number(data[0]?.compras_encargada_habilitado ?? 0) === 1
    };
    ultimoEstadoInterruptores = siguiente;
    return siguiente;
  }, [data]);

  const cambiarInterruptor = useCallback(async (campo: NombreInterruptor, valor: boolean) => {
    await powersync.execute(
      `update config_negocio set ${campo} = ?, updated_at = ? where id = 'singleton'`,
      [valor ? 1 : 0, new Date().toISOString()]
    );
  }, []);

  return { interruptores, cambiarInterruptor };
}
