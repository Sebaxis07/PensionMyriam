import { describe, it, expect, vi, beforeEach } from "vitest";

const { throwOnError, from, updateFn, upsert } = vi.hoisted(() => {
  const throwOnError = vi.fn();
  const upsert = vi.fn(() => ({ throwOnError }));
  const eqFn = vi.fn(() => ({ throwOnError }));
  const updateFn = vi.fn(() => ({ eq: eqFn }));
  const from = vi.fn(() => ({ upsert, update: updateFn }));
  return { upsert, throwOnError, from, updateFn, eqFn };
});
vi.mock("./supabase", () => ({ supabase: { from } }));
vi.mock("./env", () => ({ POWERSYNC_URL: "http://test" }));

import { SupabaseConnector, TABLAS_PUT_IGNORAR_DUPLICADOS } from "./connector";
import { obtenerSesionBloqueadaSync, notificarSesionBloqueadaSync } from "../features/sync/estadoSesionSync";
import { UpdateType } from "@powersync/web";

/**
 * HU-42: "el dato local se revierte" — cuando el servidor rechaza una
 * reserva por 23P01 (EXCLUDE, cama ya ocupada por otro dispositivo),
 * uploadData() debe borrar esa reserva local y limpiar trabajador.cama_id
 * si todavía apunta a la cama rechazada, además de dejar evidencia en
 * operacion_rechazada. No hay test previo de uploadData() completo
 * (connector.test.ts solo prueba la función pura clasificarErrorSync).
 */
describe("SupabaseConnector.uploadData — reversión local en rechazo 23P01 (HU-42)", () => {
  beforeEach(() => {
    throwOnError.mockReset();
    from.mockClear();
    updateFn.mockClear();
    upsert.mockClear();
  });

  function crearDatabaseFake(crud: any[]) {
    const txExecute = vi.fn().mockResolvedValue(undefined);
    const execute = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const writeTransaction = vi.fn(async (cb: (tx: { execute: typeof txExecute }) => Promise<void>) => {
      await cb({ execute: txExecute });
    });
    return {
      database: {
        getNextCrudTransaction: vi.fn().mockResolvedValue({ crud, complete }),
        execute,
        writeTransaction
      },
      txExecute,
      execute,
      complete
    };
  }

  it("borra la reserva local y limpia cama_id del trabajador cuando el rechazo es 23P01", async () => {
    throwOnError.mockRejectedValueOnce({
      code: "23P01",
      message: 'conflicting key value violates exclusion constraint "reserva_no_solapa_cama"'
    });

    const crud = [
      {
        table: "reserva",
        op: UpdateType.PUT,
        id: "reserva-rechazada",
        opData: { trabajador_id: "trabajador-1", cama_id: "cama-1" }
      }
    ];
    const { database, txExecute, execute, complete } = crearDatabaseFake(crud);

    const connector = new SupabaseConnector();
    await connector.uploadData(database as any);

    // Evidencia guardada (HU-42: no desaparece sin aviso).
    expect(execute).toHaveBeenCalledWith(
      expect.stringMatching(/insert into operacion_rechazada/i),
      expect.arrayContaining(["reserva", UpdateType.PUT])
    );

    // Reversión del dato local optimista.
    expect(txExecute).toHaveBeenCalledWith("delete from reserva where id = ?", ["reserva-rechazada"]);
    expect(txExecute).toHaveBeenCalledWith(
      "update trabajador set cama_id = null where id = ? and cama_id = ?",
      ["trabajador-1", "cama-1"]
    );

    // La transacción de PowerSync igual se completa: no se reintenta
    // para siempre un rechazo permanente.
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("el alta de contrato ignora duplicados sin sobrescribir tarifa ni cambiar otros upserts", async () => {
    throwOnError.mockResolvedValue(undefined);
    const { database, complete } = crearDatabaseFake([
      { table: "contrato_empresa", op: UpdateType.PUT, id: "contrato-1", opData: { tarifa_convenida: 25000 } },
      { table: "empresa", op: UpdateType.PUT, id: "empresa-1", opData: { razon_social: "Empresa de prueba" } }
    ]);
    await new SupabaseConnector().uploadData(database as any);
    expect(upsert).toHaveBeenCalledWith({ id:"contrato-1", tarifa_convenida:25000 }, {onConflict:"id",ignoreDuplicates:true});
    expect(upsert).toHaveBeenCalledWith({ id:"empresa-1", razon_social:"Empresa de prueba" }, {onConflict:"id"});
    expect(complete).toHaveBeenCalledOnce();
  });

  it("NO revierte nada para un rechazo permanente que no es el EXCLUDE de reserva (ej. check constraint en consumo)", async () => {
    throwOnError.mockRejectedValueOnce({ code: "23514", message: "check constraint violated" });

    const crud = [
      { table: "consumo", op: UpdateType.PUT, id: "consumo-1", opData: { trabajador_id: "trabajador-1" } }
    ];
    const { database, txExecute, execute } = crearDatabaseFake(crud);

    const connector = new SupabaseConnector();
    await connector.uploadData(database as any);

    expect(execute).toHaveBeenCalledWith(expect.stringMatching(/insert into operacion_rechazada/i), expect.anything());
    expect(txExecute).not.toHaveBeenCalled();
  });

  it("un rechazo duplicado_idempotente (reintento ya aplicado) no se guarda como rechazo ni revierte nada", async () => {
    throwOnError.mockRejectedValueOnce({
      code: "23505",
      message: 'duplicate key value violates unique constraint "checkin_uuid_idempotente_key"'
    });

    const crud = [{ table: "checkin", op: UpdateType.PUT, id: "checkin-1", opData: {} }];
    const { database, txExecute, execute, complete } = crearDatabaseFake(crud);

    const connector = new SupabaseConnector();
    await connector.uploadData(database as any);

    expect(execute).not.toHaveBeenCalled();
    expect(txExecute).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledTimes(1);
  });
});

/**
 * HU-22: insumo.costo_promedio/cantidad_total los recalcula EXCLUSIVAMENTE
 * el trigger de Postgres al insertar en compra_insumo (0001_init.sql); el
 * rol "authenticated" solo tiene GRANT select+insert en insumo, nunca
 * update. El PATCH local a insumo (espejo optimista en
 * registrarCompraInsumo.ts) nunca debe llegar a la red: si se enviara,
 * siempre sería rechazado (contaminando operacion_rechazada en cada
 * compra) y, si alguna vez se permitiera, el trigger duplicaría la compra
 * en el promedio ponderado.
 */
describe("SupabaseConnector.uploadData — insumo: el PATCH local nunca se sincroniza (HU-22)", () => {
  beforeEach(() => {
    throwOnError.mockReset();
    from.mockClear();
    updateFn.mockClear();
    upsert.mockClear();
  });

  function crearDatabaseFake(crud: any[]) {
    const txExecute = vi.fn().mockResolvedValue(undefined);
    const execute = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const writeTransaction = vi.fn(async (cb: (tx: { execute: typeof txExecute }) => Promise<void>) => {
      await cb({ execute: txExecute });
    });
    return {
      database: {
        getNextCrudTransaction: vi.fn().mockResolvedValue({ crud, complete }),
        execute,
        writeTransaction
      },
      complete
    };
  }

  it("un PATCH a insumo se omite por completo: ni se llama a supabase.from('insumo')", async () => {
    const crud = [
      {
        table: "insumo",
        op: UpdateType.PATCH,
        id: "insumo-1",
        opData: { cantidad_total: 20, costo_promedio: 1234.5 }
      }
    ];
    const { database, complete } = crearDatabaseFake(crud);

    const connector = new SupabaseConnector();
    await connector.uploadData(database as any);

    expect(from).not.toHaveBeenCalledWith("insumo");
    expect(updateFn).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("un INSERT nuevo en insumo (catálogo, PUT) SÍ se sincroniza normalmente — solo el PATCH se omite", async () => {
    throwOnError.mockResolvedValueOnce(undefined);
    const crud = [
      { table: "insumo", op: UpdateType.PUT, id: "insumo-nuevo", opData: { nombre: "Arroz" } }
    ];
    const { database } = crearDatabaseFake(crud);

    const connector = new SupabaseConnector();
    await connector.uploadData(database as any);

    expect(from).toHaveBeenCalledWith("insumo");
  });

  it("insumo NUEVO (PUT) junto con su compra en la MISMA transacción: se sincroniza con cantidad_total/costo_promedio en CERO, no con el valor ya calculado por el cliente", async () => {
    throwOnError.mockResolvedValue(undefined);
    const crud = [
      {
        table: "insumo",
        op: UpdateType.PUT,
        id: "insumo-nuevo",
        opData: { nombre: "Pollo entero", cantidad_total: 10, costo_promedio: 2000 }
      },
      {
        table: "compra_insumo",
        op: UpdateType.PUT,
        id: "compra-1",
        opData: { insumo_id: "insumo-nuevo", cantidad: 10, monto_total: 20000 }
      }
    ];
    const { database } = crearDatabaseFake(crud);

    const connector = new SupabaseConnector();
    await connector.uploadData(database as any);

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ nombre: "Pollo entero", cantidad_total: 0, costo_promedio: 0 }),
      expect.anything()
    );
  });

  it("la compra en sí (compra_insumo, PUT) se sincroniza normalmente en la misma transacción", async () => {
    throwOnError.mockResolvedValue(undefined);
    const crud = [
      { table: "insumo", op: UpdateType.PATCH, id: "insumo-1", opData: { cantidad_total: 20 } },
      { table: "compra_insumo", op: UpdateType.PUT, id: "compra-1", opData: { insumo_id: "insumo-1", cantidad: 10 } }
    ];
    const { database, complete } = crearDatabaseFake(crud);

    const connector = new SupabaseConnector();
    await connector.uploadData(database as any);

    expect(from).not.toHaveBeenCalledWith("insumo");
    expect(from).toHaveBeenCalledWith("compra_insumo");
    expect(complete).toHaveBeenCalledTimes(1);
  });
});

describe("SupabaseConnector.uploadData — Fase 1 conflictos (B05 y B06)", () => {
  beforeEach(() => {
    throwOnError.mockReset();
    from.mockClear();
    updateFn.mockClear();
    upsert.mockClear();
  });

  function crearDatabaseFake(crud: any[]) {
    const txExecute = vi.fn().mockResolvedValue(undefined);
    const execute = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const writeTransaction = vi.fn(async (cb: (tx: { execute: typeof txExecute }) => Promise<void>) => {
      await cb({ execute: txExecute });
    });
    return {
      database: {
        getNextCrudTransaction: vi.fn().mockResolvedValue({ crud, complete }),
        execute,
        writeTransaction
      },
      txExecute,
      execute,
      complete
    };
  }

  it("B06: si PUT reserva falla con 23P01 (reserva_no_solapa_trabajador), omite el PATCH trabajador acompañante y revierte", async () => {
    throwOnError.mockRejectedValueOnce({
      code: "23P01",
      message: 'conflicting key value violates exclusion constraint "reserva_no_solapa_trabajador"'
    });

    const crud = [
      {
        table: "reserva",
        op: UpdateType.PUT,
        id: "reserva-b06",
        opData: { trabajador_id: "trab-1", cama_id: "cama-2" }
      },
      {
        table: "trabajador",
        op: UpdateType.PATCH,
        id: "trab-1",
        opData: { cama_id: "cama-2" }
      }
    ];
    const { database, txExecute, execute, complete } = crearDatabaseFake(crud);

    await new SupabaseConnector().uploadData(database as any);

    // El PATCH trabajador acompañante NO debe enviarse al servidor.
    expect(updateFn).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledWith(
      expect.stringMatching(/insert into operacion_rechazada/i),
      expect.arrayContaining(["reserva", UpdateType.PUT])
    );
    expect(txExecute).toHaveBeenCalledWith("delete from reserva where id = ?", ["reserva-b06"]);
    expect(complete).toHaveBeenCalledTimes(1);
  });
});

describe("SupabaseConnector.uploadData — Paquete A (A1 sesión + A2 reenvío idempotente)", () => {
  beforeEach(() => {
    throwOnError.mockReset();
    from.mockClear();
    updateFn.mockClear();
    upsert.mockClear();
  });

  function crearDatabaseFake(crud: any[]) {
    const txExecute = vi.fn().mockResolvedValue(undefined);
    const execute = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const writeTransaction = vi.fn(async (cb: (tx: { execute: typeof txExecute }) => Promise<void>) => {
      await cb({ execute: txExecute });
    });
    return {
      database: {
        getNextCrudTransaction: vi.fn().mockResolvedValue({ crud, complete }),
        execute,
        writeTransaction
      },
      txExecute,
      execute,
      complete
    };
  }

  it("A2 (punto 2.3): envía PUT con ignoreDuplicates: true en las 14 tablas de TABLAS_PUT_IGNORAR_DUPLICADOS", async () => {
    throwOnError.mockResolvedValue(undefined);
    const tablas = Array.from(TABLAS_PUT_IGNORAR_DUPLICADOS);
    expect(tablas.length).toBe(14);

    const crud = tablas.map((table, i) => ({
      table,
      op: UpdateType.PUT,
      id: `id-${i}`,
      opData: table === "checkout" ? { checkin_id: `chk-${i}`, uuid_idempotente: `u-${i}` } : { uuid_idempotente: `u-${i}` }
    }));
    const { database, complete } = crearDatabaseFake(crud);

    await new SupabaseConnector().uploadData(database as any);

    expect(upsert).toHaveBeenCalledTimes(tablas.length);
    for (let i = 0; i < tablas.length; i++) {
      const tabla = tablas[i];
      const pk = tabla === "checkout" ? "checkin_id" : "id";
      expect(upsert).toHaveBeenNthCalledWith(
        i + 1,
        expect.any(Object),
        { onConflict: pk, ignoreDuplicates: true }
      );
    }
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("A1 (punto 2.4): ante 401 marca sesionBloqueada=true y una subida exitosa posterior la limpia a false", async () => {
    notificarSesionBloqueadaSync(false);
    throwOnError.mockRejectedValueOnce({ status: 401, code: "PGRST303", message: "JWT expired" });
    const crud = [
      {
        table: "consumo",
        op: UpdateType.PUT,
        id: "cons-1",
        opData: { uuid_idempotente: "u-cons-1" }
      }
    ];
    const { database, execute, complete } = crearDatabaseFake(crud);

    await expect(new SupabaseConnector().uploadData(database as any)).rejects.toMatchObject({
      status: 401
    });

    expect(obtenerSesionBloqueadaSync()).toBe(true);
    expect(complete).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();

    // Siguiente intento exitoso limpia el aviso de sesión bloqueada
    throwOnError.mockResolvedValueOnce(undefined);
    const { database: db2, complete: complete2 } = crearDatabaseFake(crud);
    await new SupabaseConnector().uploadData(db2 as any);

    expect(complete2).toHaveBeenCalledTimes(1);
    expect(obtenerSesionBloqueadaSync()).toBe(false);
  });

  it("A2 (punto 2.1): si el pre-check SELECT en checkin/reserva falla por red, se reintenta como transitorio sin rechazar", async () => {
    from.mockImplementationOnce(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: new TypeError("fetch failed") })
        }))
      })),
      upsert,
      update: updateFn
    }) as any);

    const crud = [{ table: "checkin", op: UpdateType.PUT, id: "chk-net", opData: { reserva_id: "r-1" } }];
    const { database, execute, complete } = crearDatabaseFake(crud);

    await expect(new SupabaseConnector().uploadData(database as any)).rejects.toThrow("fetch failed");
    expect(complete).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it("A2 (punto 2.1): si el pre-check SELECT en reserva responde 401, se clasifica como sesion y no descarta la cola", async () => {
    notificarSesionBloqueadaSync(false);
    from.mockImplementationOnce(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data: null,
            error: { status: 401, code: "PGRST303", message: "JWT expired" }
          })
        }))
      })),
      upsert,
      update: updateFn
    }) as any);

    const crud = [{ table: "reserva", op: UpdateType.PUT, id: "res-401", opData: { cama_id: "c-1" } }];
    const { database, execute, complete } = crearDatabaseFake(crud);

    await expect(new SupabaseConnector().uploadData(database as any)).rejects.toMatchObject({ status: 401 });
    expect(obtenerSesionBloqueadaSync()).toBe(true);
    expect(complete).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    notificarSesionBloqueadaSync(false);
  });

  it("TRANSITORIO (0050): descarta referencia_cliente al subir un PUT encolado de venta_particular", async () => {
    throwOnError.mockResolvedValueOnce(undefined);

    const crud = [
      {
        table: "venta_particular",
        op: UpdateType.PUT,
        id: "vp-legacy-1",
        opData: {
          tipo_comida: "almuerzo",
          cantidad: 2,
          monto_unitario: 7000,
          producto_extra_id: null,
          referencia_cliente: "Pieza 3",
          registrado_por: "admin-1",
          uuid_idempotente: "u-vp-1"
        }
      }
    ];
    const { database, complete } = crearDatabaseFake(crud);

    await new SupabaseConnector().uploadData(database as any);

    expect(from).toHaveBeenCalledWith("venta_particular");
    expect(upsert).toHaveBeenCalledTimes(1);
    const [payload] = upsert.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(payload).not.toHaveProperty("referencia_cliente");
    expect(payload).toMatchObject({
      id: "vp-legacy-1",
      tipo_comida: "almuerzo",
      cantidad: 2,
      monto_unitario: 7000,
      registrado_por: "admin-1",
      uuid_idempotente: "u-vp-1"
    });
    expect(complete).toHaveBeenCalledTimes(1);
  });
});
