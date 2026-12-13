import { describe, it, expect, vi, beforeEach } from "vitest";
import { UpdateType } from "@powersync/web";

const { rpcMock, upsertMock, selectConcMock, selectConcExisteMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  upsertMock: vi.fn(),
  selectConcMock: vi.fn(),
  selectConcExisteMock: vi.fn()
}));

vi.mock("./supabase", () => ({
  supabase: {
    auth: { getSession: vi.fn() },
    rpc: (...args: unknown[]) => rpcMock(...args),
    from: (tabla: string) => {
      if (tabla === "conciliacion_diaria") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: () => selectConcMock()
                }),
                limit: () => selectConcExisteMock()
              })
            })
          }),
          upsert: (...args: unknown[]) => ({
            throwOnError: () => upsertMock(tabla, ...args)
          })
        };
      }
      return {
        upsert: (...args: unknown[]) => ({
          throwOnError: () => upsertMock(tabla, ...args)
        })
      };
    }
  }
}));

import { SupabaseConnector } from "./connector";

describe("SupabaseConnector.uploadData — reconciliación offline de conciliacion_diaria y justificacion_descuadre", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpcMock.mockResolvedValue({ data: null, error: null });
    upsertMock.mockResolvedValue({ data: null, error: null });
    selectConcMock.mockResolvedValue({ data: { id: "conc-oficial-servidor" }, error: null });
    selectConcExisteMock.mockResolvedValue({ data: [], error: null });
  });

  it("reemplaza el PUT local de conciliacion_diaria por recalcular_conciliacion en Postgres sin hacer upsert ciego", async () => {
    const complete = vi.fn(async () => {});
    const db = {
      getNextCrudTransaction: vi.fn(async () => ({
        crud: [
          {
            table: "conciliacion_diaria",
            op: UpdateType.PUT,
            id: "conc-local-tmp-1",
            opData: {
              contrato_empresa_id: "cont-1",
              fecha: "2026-12-09",
              tipo: "almuerzo",
              cantidad_servida: 5
            }
          }
        ],
        complete
      })),
      getAll: vi.fn(async () => []),
      execute: vi.fn(async () => {})
    };

    await new SupabaseConnector().uploadData(db as any);

    expect(rpcMock).toHaveBeenCalledWith("generar_cama_noche", { p_fecha: "2026-12-09" });
    expect(rpcMock).toHaveBeenCalledWith("recalcular_conciliacion", {
      p_contrato_empresa_id: "cont-1",
      p_fecha: "2026-12-09"
    });
    expect(upsertMock).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("remapea conciliacion_diaria_id temporal offline al ID oficial de Postgres al subir justificacion_descuadre", async () => {
    const complete = vi.fn(async () => {});
    const db = {
      getNextCrudTransaction: vi.fn(async () => ({
        crud: [
          {
            table: "justificacion_descuadre",
            op: UpdateType.PUT,
            id: "just-1",
            opData: {
              conciliacion_diaria_id: "conc-local-tmp-99",
              motivo: "almuerzo_mina",
              supervisor_nombre: "Carlos Soto",
              registrado_por: "usr-1"
            }
          }
        ],
        complete
      })),
      getAll: vi.fn(async () => [
        { contrato_empresa_id: "cont-1", fecha: "2026-12-09", tipo: "almuerzo" }
      ]),
      execute: vi.fn(async () => {})
    };

    await new SupabaseConnector().uploadData(db as any);

    expect(rpcMock).toHaveBeenCalledWith("recalcular_conciliacion", {
      p_contrato_empresa_id: "cont-1",
      p_fecha: "2026-12-09"
    });
    expect(upsertMock).toHaveBeenCalledWith(
      "justificacion_descuadre",
      expect.objectContaining({
        id: "just-1",
        conciliacion_diaria_id: "conc-oficial-servidor",
        motivo: "almuerzo_mina",
        supervisor_nombre: "Carlos Soto"
      }),
      expect.any(Object)
    );
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("si el segundo celular sube un consumo de un día ya conciliado en Postgres, dispara recalcular_conciliacion", async () => {
    selectConcExisteMock.mockResolvedValueOnce({ data: [{ id: "conc-ya-existente" }], error: null });
    const complete = vi.fn(async () => {});
    const db = {
      getNextCrudTransaction: vi.fn(async () => ({
        crud: [
          {
            table: "consumo",
            op: UpdateType.PUT,
            id: "cons-cel-b-1",
            opData: {
              trabajador_id: "trab-1",
              tipo_consumo: "cena",
              // 22:30 en America/Santiago (UTC-3 en diciembre) -> corresponde al 2026-12-09, no al 2026-12-10
              fecha_hora: "2026-12-10T01:30:00.000Z"
            }
          }
        ],
        complete
      })),
      getAll: vi.fn(async () => [{ contrato_empresa_id: "cont-1" }]),
      execute: vi.fn(async () => {})
    };

    await new SupabaseConnector().uploadData(db as any);

    expect(upsertMock).toHaveBeenCalledWith(
      "consumo",
      expect.objectContaining({ id: "cons-cel-b-1" }),
      expect.any(Object)
    );
    expect(rpcMock).toHaveBeenCalledWith("recalcular_conciliacion", {
      p_contrato_empresa_id: "cont-1",
      p_fecha: "2026-12-09"
    });
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("si se sube un consumo de un día sin conciliación previa en Postgres, no crea conciliación prematura", async () => {
    selectConcExisteMock.mockResolvedValueOnce({ data: [], error: null });
    const complete = vi.fn(async () => {});
    const db = {
      getNextCrudTransaction: vi.fn(async () => ({
        crud: [
          {
            table: "consumo",
            op: UpdateType.PUT,
            id: "cons-cel-b-2",
            opData: {
              trabajador_id: "trab-1",
              tipo_consumo: "almuerzo",
              fecha_hora: "2026-12-09T16:00:00.000Z"
            }
          }
        ],
        complete
      })),
      getAll: vi.fn(async () => [{ contrato_empresa_id: "cont-1" }]),
      execute: vi.fn(async () => {})
    };

    await new SupabaseConnector().uploadData(db as any);

    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledTimes(1);
  });
});
