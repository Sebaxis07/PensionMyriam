import { powersync } from "../../lib/powersync";
import {
  inicioDiaSantiagoUTC,
  finDiaSantiagoUTC,
  sqlFechaHoraNormalizada,
  sumarDiasYMD
} from "../../lib/fechaNegocio";

const TIPOS_CONTRATO_COMPLETO_FALLBACK = ["cama_noche", "desayuno", "almuerzo", "cena"] as const;

function esVerdaderoSql(valor: unknown): boolean {
  if (valor === true || valor === 1) return true;
  if (typeof valor === "string") {
    const v = valor.trim().toLowerCase();
    return v === "1" || v === "true" || v === "t";
  }
  return false;
}

function normalizarYMD(fecha: string | null | undefined): string {
  return String(fecha ?? "").trim().slice(0, 10);
}

export interface ResultadoConciliacionLocal {
  modo: "local";
  diasProcesados: number;
}

export interface ResultadoConciliacion {
  modo: "servidor" | "local";
  diasProcesados: number;
}

/**
 * Interfaz mínima de base SQLite local (compatible con PowerSync y mocks de Vitest).
 */
export interface BaseLocalConciliacion {
  getAll<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  execute(sql: string, params?: unknown[]): Promise<unknown>;
  writeTransaction<T>(fn: (tx: {
    getAll<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<R[]>;
    execute(sql: string, params?: unknown[]): Promise<unknown>;
  }) => Promise<T>): Promise<T>;
}

/**
 * Recalcula `conciliacion_diaria` en SQLite local para un contrato y una fecha
 * (`YYYY-MM-DD`, día de negocio en `America/Santiago`).
 *
 * Replica exactamente la lógica de `public.recalcular_conciliacion` (0009):
 *   - Solo tipos con `factura_por_contrato_completo = 1` (colación queda fuera).
 *   - `cantidad_esperada = contrato.headcount`.
 *   - `cantidad_servida` excluye consumos que fueron corregidos por otra fila.
 *   - Para `cama_noche`, si todavía no hay filas generadas por `pg_cron`, estima
 *     con la cantidad de trabajadores con cama asignada SIN insertar filas en
 *     el ledger `consumo`.
 *   - Preserva justificaciones existentes (`justificacion_descuadre`).
 */
export async function recalcularConciliacionLocal(
  contratoEmpresaId: string,
  fecha: string,
  db: BaseLocalConciliacion = powersync as unknown as BaseLocalConciliacion
): Promise<ResultadoConciliacionLocal> {
  const contratos = await db.getAll<{
    id: string;
    headcount: number;
    vigencia_desde: string;
    vigencia_hasta: string | null;
  }>(
    `select id, headcount, vigencia_desde, vigencia_hasta
       from contrato_empresa
      where id = ?`,
    [contratoEmpresaId]
  );

  const contrato = contratos[0];
  if (!contrato) {
    throw new Error("No se encontró el contrato en este celular.");
  }
  const vigDesde = normalizarYMD(contrato.vigencia_desde);
  const vigHasta = contrato.vigencia_hasta ? normalizarYMD(contrato.vigencia_hasta) : null;
  if (fecha < vigDesde || (vigHasta && fecha > vigHasta)) {
    throw new Error("Esta fecha está fuera de las fechas del contrato.");
  }

  const headcount = Number(contrato.headcount ?? 0);

  const configTipos = await db.getAll<{ tipo: string; factura_por_contrato_completo: unknown }>(
    `select tipo, factura_por_contrato_completo from tipo_consumo_config`
  );
  const tiposFiltrados = configTipos
    .filter((t) => esVerdaderoSql(t.factura_por_contrato_completo))
    .map((t) => t.tipo);
  const tiposContratoCompleto =
    tiposFiltrados.length > 0 ? tiposFiltrados : [...TIPOS_CONTRATO_COMPLETO_FALLBACK];

  const inicioIso = inicioDiaSantiagoUTC(fecha).toISOString();
  const finIso = finDiaSantiagoUTC(fecha).toISOString();

  // Contar consumos vigentes por tipo en la fecha de negocio (excluye los
  // originales que ya tienen una fila de corrección apuntándoles).
  const conteosConsumo = await db.getAll<{ tipo_consumo: string; n: number }>(
    `select c.tipo_consumo, count(*) as n
       from consumo c
       join trabajador t on t.id = c.trabajador_id
      where t.contrato_empresa_id = ?
        and ${sqlFechaHoraNormalizada("c.fecha_hora")} >= ${sqlFechaHoraNormalizada("?")}
        and ${sqlFechaHoraNormalizada("c.fecha_hora")} < ${sqlFechaHoraNormalizada("?")}
        and not exists (
          select 1 from consumo corr where corr.consumo_corregido_id = c.id
        )
      group by c.tipo_consumo`,
    [contratoEmpresaId, inicioIso, finIso]
  );

  const servidosPorTipo = new Map<string, number>();
  for (const fila of conteosConsumo) {
    servidosPorTipo.set(fila.tipo_consumo, Number(fila.n ?? 0));
  }

  // Para cama_noche offline: si todavía no existen filas generadas por el
  // servidor para esa fecha, estimar con trabajadores con cama asignada sin
  // escribir filas sintéticas en el ledger `consumo`.
  if (!servidosPorTipo.has("cama_noche")) {
    const camasAsignadas = await db.getAll<{ n: number }>(
      `select count(*) as n
         from trabajador
        where contrato_empresa_id = ?
          and cama_id is not null`,
      [contratoEmpresaId]
    );
    servidosPorTipo.set("cama_noche", Number(camasAsignadas[0]?.n ?? 0));
  }

  const ahoraIso = new Date().toISOString();

  await db.writeTransaction(async (tx) => {
    for (const tipo of tiposContratoCompleto) {
      const servido = servidosPorTipo.get(tipo) ?? 0;
      const esperado = headcount;

      const existentes = await tx.getAll<{ id: string }>(
        `select id from conciliacion_diaria
          where contrato_empresa_id = ? and fecha = ? and tipo = ?`,
        [contratoEmpresaId, fecha, tipo]
      );

      let conciliacionId = existentes[0]?.id ?? null;
      let tieneJustificacion = false;

      if (conciliacionId) {
        const justs = await tx.getAll<{ n: number }>(
          `select count(*) as n from justificacion_descuadre where conciliacion_diaria_id = ?`,
          [conciliacionId]
        );
        tieneJustificacion = Number(justs[0]?.n ?? 0) > 0;
      }

      const estado =
        esperado === servido
          ? "conciliado"
          : tieneJustificacion
          ? "con_diferencia_justificada"
          : "pendiente";

      if (conciliacionId) {
        await tx.execute(
          `update conciliacion_diaria
              set headcount_esperado = ?,
                  cantidad_esperada = ?,
                  cantidad_servida = ?,
                  estado = ?,
                  calculado_at = ?
            where id = ?`,
          [headcount, esperado, servido, estado, ahoraIso, conciliacionId]
        );
      } else {
        conciliacionId = crypto.randomUUID();
        await tx.execute(
          `insert into conciliacion_diaria
             (id, contrato_empresa_id, fecha, tipo, headcount_esperado, cantidad_esperada, cantidad_servida, estado, calculado_at)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [conciliacionId, contratoEmpresaId, fecha, tipo, headcount, esperado, servido, estado, ahoraIso]
        );
      }
    }
  });

  return { modo: "local", diasProcesados: 1 };
}

/**
 * Recalcula en SQLite local todos los días dentro de `[desde, hasta]` (inclusive)
 * acotados a la vigencia del contrato.
 */
export async function conciliarPeriodoLocal(
  contratoEmpresaId: string,
  desde: string,
  hasta: string,
  db: BaseLocalConciliacion = powersync as unknown as BaseLocalConciliacion
): Promise<ResultadoConciliacionLocal> {
  const contratos = await db.getAll<{
    vigencia_desde: string;
    vigencia_hasta: string | null;
  }>(
    `select vigencia_desde, vigencia_hasta from contrato_empresa where id = ?`,
    [contratoEmpresaId]
  );

  const contrato = contratos[0];
  if (!contrato) {
    throw new Error("No se encontró el contrato en este celular.");
  }

  const vigDesde = normalizarYMD(contrato.vigencia_desde);
  const vigHasta = contrato.vigencia_hasta ? normalizarYMD(contrato.vigencia_hasta) : null;
  const inicio = desde < vigDesde ? vigDesde : desde;
  const fin = vigHasta && hasta > vigHasta ? vigHasta : hasta;

  if (inicio > fin) {
    return { modo: "local", diasProcesados: 0 };
  }

  let cursor = inicio;
  let dias = 0;
  // Tope de seguridad (366 días) para evitar bucles infinitos ante fechas mal formadas.
  while (cursor <= fin && dias < 366) {
    await recalcularConciliacionLocal(contratoEmpresaId, cursor, db);
    dias += 1;
    cursor = sumarDiasYMD(cursor, 1);
  }

  return { modo: "local", diasProcesados: dias };
}
