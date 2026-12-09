import { useQuery } from "@powersync/react";
import { supabase } from "../../lib/supabase";
import { powersync } from "../../lib/powersync";
import {
  recalcularConciliacionLocal,
  conciliarPeriodoLocal,
  type ResultadoConciliacion
} from "./conciliacionLocal";

export type { ResultadoConciliacion };

// Por (contrato, fecha, TIPO) — solo existen filas para los tipos que
// facturan por contrato completo (cama_noche/desayuno/almuerzo/cena);
// "colacion" no genera fila acá, se factura por consumo real.
export type ConciliacionRow = {
  id: string;
  contrato_empresa_id: string;
  fecha: string;
  tipo: string;
  headcount_esperado: number;
  cantidad_esperada: number;
  cantidad_servida: number;
  estado: string;
  motivo?: string | null;
  supervisor_nombre?: string | null;
};

function estaSinConexion(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** Detecta errores de red o servidor inalcanzable para hacer fallback local. */
export function esErrorDeRed(err: unknown): boolean {
  if (!err) return false;
  const e = err as { message?: string; status?: number; statusCode?: number; code?: string };
  const status = Number(e.status ?? e.statusCode ?? 0);
  if (status >= 500 && status < 600) return true;
  const code = String(e.code ?? "");
  // Errores de negocio/permisos de Postgres nunca se enmascaran como falta de red.
  if (code.startsWith("23") || code.startsWith("42") || code.startsWith("P0")) return false;
  const msg = String(e.message ?? err).toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    msg.includes("fetch failed") ||
    msg.includes("sin conexión") ||
    msg.includes("timeout") ||
    msg.includes("aborted")
  );
}

/** HU-16/17: lectura offline — se sincroniza igual que el resto. */
export function useConciliacion(contratoEmpresaId: string) {
  const { data } = useQuery<ConciliacionRow>(
    `select cd.id, cd.contrato_empresa_id, cd.fecha, cd.tipo,
            cd.headcount_esperado, cd.cantidad_esperada, cd.cantidad_servida,
            case
              when cd.cantidad_esperada = cd.cantidad_servida then 'conciliado'
              when jd.id is not null or cd.estado = 'con_diferencia_justificada' then 'con_diferencia_justificada'
              else cd.estado
            end as estado,
            jd.motivo,
            jd.supervisor_nombre
     from conciliacion_diaria cd
     left join (
       select conciliacion_diaria_id, id, motivo, supervisor_nombre,
              row_number() over (partition by conciliacion_diaria_id order by created_at desc) as rn
       from justificacion_descuadre
     ) jd on jd.conciliacion_diaria_id = cd.id and jd.rn = 1
     where cd.contrato_empresa_id = ?
     order by cd.fecha desc, cd.tipo`,
    [contratoEmpresaId]
  );
  return data ?? [];
}

/**
 * HU-16: recalcula todos los tipos de contrato completo para `(contrato, fecha)`.
 * Online llama al RPC oficial en Postgres (verdad combinada de ambos celulares).
 * Sin señal o ante fallo de red, calcula en SQLite local para no bloquear la
 * operación ni la justificación offline; al volver la señal `connector.ts`
 * dispara el recálculo oficial en Postgres.
 */
export async function recalcularConciliacion(
  contratoEmpresaId: string,
  fecha: string
): Promise<ResultadoConciliacion> {
  if (estaSinConexion()) {
    return recalcularConciliacionLocal(contratoEmpresaId, fecha);
  }
  try {
    const { error } = await supabase.rpc("recalcular_conciliacion", {
      p_contrato_empresa_id: contratoEmpresaId,
      p_fecha: fecha
    });
    if (error) {
      if (esErrorDeRed(error)) {
        return recalcularConciliacionLocal(contratoEmpresaId, fecha);
      }
      console.error("Error al recalcular conciliacion:", error);
      const mensaje = error.message || error.details || "No se pudo recalcular las raciones.";
      throw new Error(mensaje);
    }
    return { modo: "servidor", diasProcesados: 1 };
  } catch (err) {
    if (esErrorDeRed(err)) {
      return recalcularConciliacionLocal(contratoEmpresaId, fecha);
    }
    throw err;
  }
}

/**
 * HU-16 (cama_noche): genera las filas de cama-noche en Postgres.
 * Sin señal no falla ni inventa filas en el ledger `consumo`: devuelve 0
 * y deja que Postgres genere las filas oficiales al reconectar.
 */
export async function generarCamaNoche(fecha: string): Promise<number> {
  if (estaSinConexion()) return 0;
  try {
    const { data, error } = await supabase.rpc("generar_cama_noche", { p_fecha: fecha });
    if (error) {
      if (esErrorDeRed(error)) return 0;
      console.error("Error al generar cama-noche:", error);
      const mensaje = error.message || error.details || "No se pudo generar cama-noche.";
      throw new Error(mensaje);
    }
    return Number(data ?? 0);
  } catch (err) {
    if (esErrorDeRed(err)) return 0;
    throw err;
  }
}

/**
 * Busca el id de `conciliacion_diaria` para `(contrato, fecha, tipo)`.
 * Revisa primero SQLite local (funciona 100% offline e inmediato tras
 * `recalcularConciliacionLocal`), y si no existe aún y hay señal consulta
 * directo a PostgREST sin esperar el delta de PowerSync.
 */
export async function obtenerConciliacionDeHoy(
  contratoEmpresaId: string,
  fecha: string,
  tipo: string
): Promise<string | null> {
  try {
    const locales = await powersync.getAll<{ id: string }>(
      `select id from conciliacion_diaria
        where contrato_empresa_id = ? and fecha = ? and tipo = ?
        limit 1`,
      [contratoEmpresaId, fecha, tipo]
    );
    if (locales[0]?.id) return locales[0].id;
  } catch {
    // Si SQLite local no está disponible en algún entorno de prueba, continúa a PostgREST.
  }

  if (estaSinConexion()) return null;

  const { data, error } = await supabase
    .from("conciliacion_diaria")
    .select("id")
    .eq("contrato_empresa_id", contratoEmpresaId)
    .eq("fecha", fecha)
    .eq("tipo", tipo)
    .maybeSingle();
  if (error) {
    console.error("Error al buscar la conciliación de hoy:", error);
    return null;
  }
  return data?.id ?? null;
}

/**
 * Concilia un período completo `[desde, hasta]`.
 * Online llama al RPC `conciliar_periodo` en Postgres; sin señal o ante fallo
 * de red calcula todos los días en SQLite local.
 */
export async function conciliarPeriodo(
  contratoEmpresaId: string,
  desde: string,
  hasta: string
): Promise<ResultadoConciliacion> {
  if (estaSinConexion()) {
    return conciliarPeriodoLocal(contratoEmpresaId, desde, hasta);
  }
  try {
    const { data, error } = await supabase.rpc("conciliar_periodo", {
      p_contrato_empresa_id: contratoEmpresaId,
      p_desde: desde,
      p_hasta: hasta
    });
    if (error) {
      if (esErrorDeRed(error)) {
        return conciliarPeriodoLocal(contratoEmpresaId, desde, hasta);
      }
      console.error("Error al conciliar período:", error);
      const mensaje = error.message || error.details || "No se pudo conciliar el período.";
      throw new Error(mensaje);
    }
    return { modo: "servidor", diasProcesados: Number(data ?? 0) };
  } catch (err) {
    if (esErrorDeRed(err)) {
      return conciliarPeriodoLocal(contratoEmpresaId, desde, hasta);
    }
    throw err;
  }
}
