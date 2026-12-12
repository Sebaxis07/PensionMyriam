import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("../../lib/powersync", () => ({ powersync: {} }));
vi.mock("../../lib/supabase", () => ({ supabase: {} }));

import {
  recalcularConciliacionLocal,
  conciliarPeriodoLocal,
  type BaseLocalConciliacion
} from "./conciliacionLocal";
import { esErrorDeRed } from "./useConciliacion";

interface EstadoMock {
  contrato: { id: string; headcount: number; vigencia_desde: string; vigencia_hasta: string | null };
  consumosPorTipo: Array<{ tipo_consumo: string; n: number }>;
  trabajadoresConCama: number;
  conciliaciones: Array<{
    id: string;
    contrato_empresa_id: string;
    fecha: string;
    tipo: string;
    headcount_esperado: number;
    cantidad_esperada: number;
    cantidad_servida: number;
    estado: string;
  }>;
  justificaciones: Array<{ conciliacion_diaria_id: string }>;
  insertsEnConsumo: number;
}

function crearDbMock(estado: EstadoMock): BaseLocalConciliacion {
  const getAll = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> => {
    const q = sql.toLowerCase();
    if (q.includes("from contrato_empresa")) {
      return (params[0] === estado.contrato.id ? [estado.contrato] : []) as unknown as T[];
    }
    if (q.includes("from tipo_consumo_config")) {
      return [
        { tipo: "cama_noche", factura_por_contrato_completo: 1 },
        { tipo: "desayuno", factura_por_contrato_completo: 1 },
        { tipo: "almuerzo", factura_por_contrato_completo: 1 },
        { tipo: "cena", factura_por_contrato_completo: 1 },
        { tipo: "colacion", factura_por_contrato_completo: 0 }
      ] as unknown as T[];
    }
    if (q.includes("from consumo c")) {
      return estado.consumosPorTipo as unknown as T[];
    }
    if (q.includes("from trabajador")) {
      return [{ n: estado.trabajadoresConCama }] as unknown as T[];
    }
    if (q.includes("from conciliacion_diaria")) {
      const [cid, fecha, tipo] = params as [string, string, string];
      return estado.conciliaciones.filter(
        (c) => c.contrato_empresa_id === cid && c.fecha === fecha && c.tipo === tipo
      ) as unknown as T[];
    }
    if (q.includes("from justificacion_descuadre")) {
      const [cid] = params as [string];
      const n = estado.justificaciones.filter((j) => j.conciliacion_diaria_id === cid).length;
      return [{ n }] as unknown as T[];
    }
    return [];
  };

  const execute = async (sql: string, params: unknown[] = []): Promise<void> => {
    const q = sql.toLowerCase();
    if (q.includes("insert into consumo")) {
      estado.insertsEnConsumo += 1;
      return;
    }
    if (q.includes("insert into conciliacion_diaria")) {
      const [id, cid, fecha, tipo, hc, esp, serv, est] = params as [
        string,
        string,
        string,
        string,
        number,
        number,
        number,
        string
      ];
      estado.conciliaciones.push({
        id,
        contrato_empresa_id: cid,
        fecha,
        tipo,
        headcount_esperado: hc,
        cantidad_esperada: esp,
        cantidad_servida: serv,
        estado: est
      });
      return;
    }
    if (q.includes("update conciliacion_diaria")) {
      const [hc, esp, serv, est, _calc, id] = params as [
        number,
        number,
        number,
        string,
        string,
        string
      ];
      const fila = estado.conciliaciones.find((c) => c.id === id);
      if (fila) {
        fila.headcount_esperado = hc;
        fila.cantidad_esperada = esp;
        fila.cantidad_servida = serv;
        fila.estado = est;
      }
    }
  };

  return {
    getAll,
    execute,
    writeTransaction: async (fn) => fn({ getAll, execute })
  };
}

describe("conciliacionLocal — cálculo offline de conciliación diaria y por período", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calcula los 4 tipos de contrato completo, excluye colación y estima cama_noche sin escribir en consumo", async () => {
    const estado: EstadoMock = {
      contrato: { id: "cont-1", headcount: 10, vigencia_desde: "2026-12-01", vigencia_hasta: "2026-12-31" },
      consumosPorTipo: [
        { tipo_consumo: "desayuno", n: 10 },
        { tipo_consumo: "almuerzo", n: 7 },
        { tipo_consumo: "colacion", n: 4 }
      ],
      trabajadoresConCama: 8,
      conciliaciones: [],
      justificaciones: [],
      insertsEnConsumo: 0
    };
    const db = crearDbMock(estado);

    const res = await recalcularConciliacionLocal("cont-1", "2026-12-09", db);
    expect(res).toEqual({ modo: "local", diasProcesados: 1 });
    expect(estado.insertsEnConsumo).toBe(0);
    expect(estado.conciliaciones).toHaveLength(4);
    expect(estado.conciliaciones.some((c) => c.tipo === "colacion")).toBe(false);

    const porTipo = new Map(estado.conciliaciones.map((c) => [c.tipo, c]));
    expect(porTipo.get("desayuno")).toMatchObject({ cantidad_esperada: 10, cantidad_servida: 10, estado: "conciliado" });
    expect(porTipo.get("almuerzo")).toMatchObject({ cantidad_esperada: 10, cantidad_servida: 7, estado: "pendiente" });
    expect(porTipo.get("cena")).toMatchObject({ cantidad_esperada: 10, cantidad_servida: 0, estado: "pendiente" });
    expect(porTipo.get("cama_noche")).toMatchObject({ cantidad_esperada: 10, cantidad_servida: 8, estado: "pendiente" });
  });

  it("preserva el estado 'con_diferencia_justificada' al recalcular un día que ya tiene justificación", async () => {
    const estado: EstadoMock = {
      contrato: { id: "cont-1", headcount: 10, vigencia_desde: "2026-12-01", vigencia_hasta: "2026-12-31" },
      consumosPorTipo: [{ tipo_consumo: "almuerzo", n: 6 }],
      trabajadoresConCama: 10,
      conciliaciones: [
        {
          id: "conc-almuerzo-1",
          contrato_empresa_id: "cont-1",
          fecha: "2026-12-09",
          tipo: "almuerzo",
          headcount_esperado: 10,
          cantidad_esperada: 10,
          cantidad_servida: 5,
          estado: "con_diferencia_justificada"
        }
      ],
      justificaciones: [{ conciliacion_diaria_id: "conc-almuerzo-1" }],
      insertsEnConsumo: 0
    };
    const db = crearDbMock(estado);

    await recalcularConciliacionLocal("cont-1", "2026-12-09", db);
    const almuerzo = estado.conciliaciones.find((c) => c.tipo === "almuerzo");
    expect(almuerzo?.id).toBe("conc-almuerzo-1");
    expect(almuerzo?.cantidad_servida).toBe(6);
    expect(almuerzo?.estado).toBe("con_diferencia_justificada");
  });

  it("recalcula un período completo acotado a la vigencia del contrato", async () => {
    const estado: EstadoMock = {
      contrato: { id: "cont-1", headcount: 5, vigencia_desde: "2026-12-03", vigencia_hasta: "2026-12-05" },
      consumosPorTipo: [],
      trabajadoresConCama: 5,
      conciliaciones: [],
      justificaciones: [],
      insertsEnConsumo: 0
    };
    const db = crearDbMock(estado);

    const res = await conciliarPeriodoLocal("cont-1", "2026-12-01", "2026-12-10", db);
    expect(res).toEqual({ modo: "local", diasProcesados: 3 });
    const fechas = new Set(estado.conciliaciones.map((c) => c.fecha));
    expect([...fechas].sort()).toEqual(["2026-12-03", "2026-12-04", "2026-12-05"]);
  });

  it("rechaza una fecha fuera de vigencia del contrato", async () => {
    const estado: EstadoMock = {
      contrato: { id: "cont-1", headcount: 5, vigencia_desde: "2026-12-10", vigencia_hasta: "2026-12-20" },
      consumosPorTipo: [],
      trabajadoresConCama: 5,
      conciliaciones: [],
      justificaciones: [],
      insertsEnConsumo: 0
    };
    const db = crearDbMock(estado);

    await expect(recalcularConciliacionLocal("cont-1", "2026-12-05", db)).rejects.toThrow(
      /fuera de las fechas del contrato/
    );
  });

  it("corta el día en America/Santiago: un consumo a las 22:30 Chile (01:30 UTC del día siguiente) pertenece al día chileno", async () => {
    // 2026-12-10T01:30:00.000Z equivale a 2026-12-09 22:30 en America/Santiago (UTC-3).
    const consumoNocturnoChile = "2026-12-10T01:30:00.000Z";
    const rangosConsultados: Array<{ inicio: string; fin: string }> = [];

    const estado: EstadoMock = {
      contrato: { id: "cont-1", headcount: 1, vigencia_desde: "2026-12-01", vigencia_hasta: "2026-12-31" },
      consumosPorTipo: [],
      trabajadoresConCama: 1,
      conciliaciones: [],
      justificaciones: [],
      insertsEnConsumo: 0
    };
    const dbBase = crearDbMock(estado);
    const db: BaseLocalConciliacion = {
      ...dbBase,
      getAll: async <T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> => {
        if (sql.toLowerCase().includes("from consumo c")) {
          const inicio = String(params[1]);
          const fin = String(params[2]);
          rangosConsultados.push({ inicio, fin });
          const dentroDelDia = consumoNocturnoChile >= inicio && consumoNocturnoChile < fin;
          return (dentroDelDia ? [{ tipo_consumo: "cena", n: 1 }] : []) as unknown as T[];
        }
        return dbBase.getAll<T>(sql, params);
      }
    };

    await recalcularConciliacionLocal("cont-1", "2026-12-09", db);
    await recalcularConciliacionLocal("cont-1", "2026-12-10", db);

    expect(rangosConsultados[0]).toEqual({
      inicio: "2026-12-09T03:00:00.000Z",
      fin: "2026-12-10T03:00:00.000Z"
    });
    const cena09 = estado.conciliaciones.find((c) => c.fecha === "2026-12-09" && c.tipo === "cena");
    const cena10 = estado.conciliaciones.find((c) => c.fecha === "2026-12-10" && c.tipo === "cena");
    expect(cena09?.cantidad_servida).toBe(1);
    expect(cena10?.cantidad_servida).toBe(0);
  });

  it("genera siempre los 4 tipos si tipo_consumo_config trae booleanos como texto ('t'/'true') o vacíos", async () => {
    const estado: EstadoMock = {
      contrato: {
        id: "cont-1",
        headcount: 4,
        vigencia_desde: "2026-12-01T00:00:00.000Z",
        vigencia_hasta: "2026-12-31T00:00:00.000Z"
      },
      consumosPorTipo: [],
      trabajadoresConCama: 4,
      conciliaciones: [],
      justificaciones: [],
      insertsEnConsumo: 0
    };
    const dbBase = crearDbMock(estado);
    const dbTexto: BaseLocalConciliacion = {
      ...dbBase,
      getAll: async <T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> => {
        if (sql.toLowerCase().includes("from tipo_consumo_config")) {
          return [
            { tipo: "cama_noche", factura_por_contrato_completo: "t" },
            { tipo: "desayuno", factura_por_contrato_completo: "true" },
            { tipo: "almuerzo", factura_por_contrato_completo: true },
            { tipo: "cena", factura_por_contrato_completo: "1" },
            { tipo: "colacion", factura_por_contrato_completo: "f" }
          ] as unknown as T[];
        }
        return dbBase.getAll<T>(sql, params);
      }
    };

    await recalcularConciliacionLocal("cont-1", "2026-12-09", dbTexto);
    expect(estado.conciliaciones.map((c) => c.tipo).sort()).toEqual([
      "almuerzo",
      "cama_noche",
      "cena",
      "desayuno"
    ]);
  });

  it("clasifica errores de red vs errores de negocio Postgres para el fallback", () => {
    expect(esErrorDeRed(new TypeError("Failed to fetch"))).toBe(true);
    expect(esErrorDeRed({ status: 503, message: "Service Unavailable" })).toBe(true);
    expect(esErrorDeRed({ status: 530, message: "Cloudflare Tunnel error" })).toBe(true);
    expect(esErrorDeRed({ status: 0, message: "" })).toBe(true);
    expect(esErrorDeRed({ message: "ERR_INTERNET_DISCONNECTED" })).toBe(true);
    expect(esErrorDeRed({ code: "42501", message: "permission denied" })).toBe(false);
    expect(esErrorDeRed({ code: "23505", message: "duplicate key" })).toBe(false);
    expect(esErrorDeRed({ code: "P0001", message: "No hay contrato vigente" })).toBe(false);
  });
});
