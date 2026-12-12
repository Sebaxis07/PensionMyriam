import { useMemo } from "react";
import { useQuery } from "@powersync/react";
import { supabase } from "../../lib/supabase";
import { powersync } from "../../lib/powersync";
import {
  recalcularConciliacionLocal,
  conciliarPeriodoLocal,
  type ResultadoConciliacion
} from "./conciliacionLocal";

const TIMEOUT_RPC_CONCILIACION_MS = 4000;

function esErrorDeNegocioPostgres(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = String((err as { code?: string }).code ?? "");
  return code.startsWith("23") || code.startsWith("42") || code.startsWith("P0");
}

async function conTimeout<T>(promesa: PromiseLike<T>, ms = TIMEOUT_RPC_CONCILIACION_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promesa),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("timeout al contactar al servidor"));
        }, ms);
      })
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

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

export function estaSinConexion(): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (powersync.currentStatus && powersync.currentStatus.connected === false) return true;
  return false;
}

/** Detecta errores de red o servidor/túnel inalcanzable para hacer fallback local. */
export function esErrorDeRed(err: unknown): boolean {
  if (!err) return false;
  const e = err as { message?: string; status?: number; statusCode?: number; code?: string; name?: string };
  const statusRaw = e.status ?? e.statusCode;
  const status = statusRaw === undefined ? NaN : Number(statusRaw);
  const code = String(e.code ?? "");
  // Errores de negocio/permisos de Postgres nunca se enmascaran como falta de red.
  if (code.startsWith("23") || code.startsWith("42") || code.startsWith("P0")) return false;
  if (!Number.isNaN(status) && (status === 0 || (status >= 500 && status < 600))) return true;
  if (!code && (e instanceof TypeError || e.name === "AbortError")) return true;
  const msg = String(e.message ?? err).toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("err_internet_disconnected") ||
    msg.includes("network") ||
    msg.includes("offline") ||
    msg.includes("load failed") ||
    msg.includes("fetch failed") ||
    msg.includes("sin conexión") ||
    msg.includes("unable to") ||
    msg.includes("connection") ||
    msg.includes("timeout") ||
    msg.includes("aborted")
  );
}

/** HU-16/17: lectura offline reactiva — combina dos queries simples para garantizar
 *  refresco inmediato en PowerSync SQLite tras escrituras locales sin window functions. */
export function useConciliacion(contratoEmpresaId: string): ConciliacionRow[] {
  const { data: filasBase } = useQuery<{
    id: string;
    contrato_empresa_id: string;
    fecha: string;
    tipo: string;
    headcount_esperado: number;
    cantidad_esperada: number;
    cantidad_servida: number;
    estado: string;
  }>(
    `select id, contrato_empresa_id, fecha, tipo,
            headcount_esperado, cantidad_esperada, cantidad_servida, estado
       from conciliacion_diaria
      where contrato_empresa_id = ?
      order by fecha desc, tipo`,
    [contratoEmpresaId]
  );

  const { data: justificaciones } = useQuery<{
    conciliacion_diaria_id: string;
    motivo: string;
    supervisor_nombre: string;
    created_at: string;
  }>(
    `select j.conciliacion_diaria_id, j.motivo, j.supervisor_nombre, j.created_at
       from justificacion_descuadre j
       join conciliacion_diaria cd on cd.id = j.conciliacion_diaria_id
      where cd.contrato_empresa_id = ?
      order by j.created_at desc`,
    [contratoEmpresaId]
  );

  return useMemo(() => {
    const ultimaJustPorConc = new Map<
      string,
      { motivo: string; supervisor_nombre: string }
    >();
    for (const j of justificaciones ?? []) {
      if (!ultimaJustPorConc.has(j.conciliacion_diaria_id)) {
        ultimaJustPorConc.set(j.conciliacion_diaria_id, {
          motivo: j.motivo,
          supervisor_nombre: j.supervisor_nombre
        });
      }
    }

    return (filasBase ?? []).map((cd) => {
      const just = ultimaJustPorConc.get(cd.id);
      const estadoEfectivo =
        cd.cantidad_esperada === cd.cantidad_servida
          ? "conciliado"
          : just || cd.estado === "con_diferencia_justificada"
          ? "con_diferencia_justificada"
          : cd.estado;
      return {
        ...cd,
        estado: estadoEfectivo,
        motivo: just?.motivo ?? null,
        supervisor_nombre: just?.supervisor_nombre ?? null
      };
    });
  }, [filasBase, justificaciones]);
}

/**
 * HU-16: recalcula todos los tipos de contrato completo para `(contrato, fecha)`.
 * Online llama al RPC oficial en Postgres (verdad combinada de ambos celulares)
 * con timeout corto (4 s). Sin señal o ante cualquier fallo que no sea error de
 * negocio Postgres, calcula en SQLite local para no bloquear nunca la operación.
 */
export async function recalcularConciliacion(
  contratoEmpresaId: string,
  fecha: string
): Promise<ResultadoConciliacion> {
  if (estaSinConexion()) {
    return recalcularConciliacionLocal(contratoEmpresaId, fecha);
  }
  try {
    const { error } = await conTimeout(
      supabase.rpc("recalcular_conciliacion", {
        p_contrato_empresa_id: contratoEmpresaId,
        p_fecha: fecha
      })
    );
    if (error) {
      if (!esErrorDeNegocioPostgres(error)) {
        return recalcularConciliacionLocal(contratoEmpresaId, fecha);
      }
      console.error("Error al recalcular conciliacion:", error);
      const mensaje = error.message || error.details || "No se pudo recalcular las raciones.";
      throw new Error(mensaje);
    }
    return { modo: "servidor", diasProcesados: 1 };
  } catch (err) {
    if (!esErrorDeNegocioPostgres(err)) {
      return recalcularConciliacionLocal(contratoEmpresaId, fecha);
    }
    throw err;
  }
}

/**
 * HU-16 (cama_noche): genera las filas de cama-noche en Postgres.
 * Sin señal o ante timeout/fallo de red devuelve 0 y deja que Postgres genere
 * las filas oficiales al reconectar.
 */
export async function generarCamaNoche(fecha: string): Promise<number> {
  if (estaSinConexion()) return 0;
  try {
    const { data, error } = await conTimeout(
      supabase.rpc("generar_cama_noche", { p_fecha: fecha })
    );
    if (error) {
      if (!esErrorDeNegocioPostgres(error)) return 0;
      console.error("Error al generar cama-noche:", error);
      const mensaje = error.message || error.details || "No se pudo generar cama-noche.";
      throw new Error(mensaje);
    }
    return Number(data ?? 0);
  } catch (err) {
    if (!esErrorDeNegocioPostgres(err)) return 0;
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
 * Online llama al RPC `conciliar_periodo` en Postgres (con timeout de 4 s);
 * sin señal o ante cualquier fallo que no sea de negocio Postgres, calcula
 * todos los días en SQLite local.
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
    const { data, error } = await conTimeout(
      supabase.rpc("conciliar_periodo", {
        p_contrato_empresa_id: contratoEmpresaId,
        p_desde: desde,
        p_hasta: hasta
      })
    );
    if (error) {
      if (!esErrorDeNegocioPostgres(error)) {
        return conciliarPeriodoLocal(contratoEmpresaId, desde, hasta);
      }
      console.error("Error al conciliar período:", error);
      const mensaje = error.message || error.details || "No se pudo conciliar el período.";
      throw new Error(mensaje);
    }
    return { modo: "servidor", diasProcesados: Number(data ?? 0) };
  } catch (err) {
    if (!esErrorDeNegocioPostgres(err)) {
      return conciliarPeriodoLocal(contratoEmpresaId, desde, hasta);
    }
    throw err;
  }
}
