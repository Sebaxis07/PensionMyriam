import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PowerSyncDatabase, Schema, Table, column } from "@powersync/node";

const { updateMock, eqMock, throwOnErrorMock } = vi.hoisted(() => {
  const throwOnErrorMock = vi.fn().mockResolvedValue({ data: null, error: null });
  const eqMock = vi.fn().mockReturnValue({ throwOnError: throwOnErrorMock });
  const updateMock = vi.fn().mockReturnValue({ eq: eqMock });
  return { updateMock, eqMock, throwOnErrorMock };
});

vi.mock("./supabase", () => ({
  supabase: {
    auth: { getSession: vi.fn() },
    from: vi.fn().mockReturnValue({ update: updateMock })
  }
}));

import { SupabaseConnector } from "./connector";

/**
 * Fase 1 v2 — Prueba de modo avión de punta a punta para `config_costos`:
 *   1. Sin conexión (sin `.connect()`), editar un umbral en SQLite local.
 *   2. Cerrar y reabrir la base para comprobar persistencia local + cola `ps_crud`.
 *   3. Reconectar: `SupabaseConnector.uploadData` sube el `PATCH` a `config_costos`
 *      y completa la transacción de la cola.
 */
const TestSchema = new Schema({
  config_costos: new Table({
    margen_objetivo_pct: column.real,
    margen_rojo_pct: column.real,
    varianza_aceptable_pct: column.real,
    varianza_alerta_pct: column.real,
    cobertura_minima_conteo_pct: column.real,
    supuesto_costo_diario: column.real,
    minimo_rendimiento_declarado_pct: column.real,
    updated_at: column.text
  })
});

let dir: string;
let dbPath: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pension-myriam-offline-costos-"));
  dbPath = join(dir, "test.db");
  updateMock.mockClear();
  eqMock.mockClear();
  throwOnErrorMock.mockClear();
});

afterEach(async () => {
  for (let intento = 0; intento < 5; intento++) {
    try {
      if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
});

describe("Modo avión — cambio de umbral en config_costos y sincronización al reconectar", () => {
  it("persiste el cambio offline en SQLite, sobrevive a reabrir y sube PATCH al reconectar", async () => {
    // 1. Sembrar fila inicial y simular modo avión (nunca llamamos .connect())
    const db1 = new PowerSyncDatabase({ schema: TestSchema, database: { dbFilename: dbPath } });
    await db1.execute(
      `insert into config_costos (
        id, margen_objetivo_pct, margen_rojo_pct, varianza_aceptable_pct,
        varianza_alerta_pct, cobertura_minima_conteo_pct, supuesto_costo_diario,
        minimo_rendimiento_declarado_pct, updated_at
      ) values ('singleton', 30, 15, 5, 10, 60, 14000, 50, '2026-11-26T00:00:00.000Z')`
    );
    // Limpiar el PUT de siembra para quedarnos solo con el PATCH del usuario offline
    const txSiembra = await db1.getNextCrudTransaction();
    await txSiembra?.complete();

    // 2. La Administradora cambia un umbral en modo avión
    await db1.execute(
      `update config_costos
          set margen_objetivo_pct = ?, supuesto_costo_diario = ?, updated_at = ?
        where id = 'singleton'`,
      [35, 16000, "2026-11-26T19:50:00.000Z"]
    );
    await db1.close();

    // 3. Reabrir app todavía offline: el valor nuevo persiste y está en cola
    const db2 = new PowerSyncDatabase({ schema: TestSchema, database: { dbFilename: dbPath } });
    const filaLocal = await db2.get<{ margen_objetivo_pct: number; supuesto_costo_diario: number }>(
      "select margen_objetivo_pct, supuesto_costo_diario from config_costos where id = 'singleton'"
    );
    expect(filaLocal.margen_objetivo_pct).toBe(35);
    expect(filaLocal.supuesto_costo_diario).toBe(16000);

    // 4. Al reconectar, SupabaseConnector.uploadData envía el PATCH a config_costos
    const connector = new SupabaseConnector();
    await connector.uploadData(db2 as any);

    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        margen_objetivo_pct: 35,
        supuesto_costo_diario: 16000
      }),
      { count: "exact" }
    );
    expect(eqMock).toHaveBeenCalledWith("id", "singleton");

    // Cola vacía después de sincronizar
    const txRestante = await db2.getNextCrudTransaction();
    expect(txRestante).toBeNull();
    await db2.close();
  });
});
