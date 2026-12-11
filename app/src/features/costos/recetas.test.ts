import { describe, it, expect, vi } from "vitest";
import {
  calcularCantidadBruta,
  calcularCostoReceta,
  resolverMenuDelDia,
  resolverPlatoEfectivo,
  resolverRecetaVigente,
  validarVigenteDesde,
  type MenuDiaRow,
  type PlatoRow,
  type RecetaVersionRow
} from "./recetas";
import { UpdateType } from "@powersync/web";

const { fromMock } = vi.hoisted(() => ({
  fromMock: vi.fn()
}));

vi.mock("../../lib/supabase", () => ({
  supabase: {
    auth: { getSession: vi.fn() },
    from: fromMock
  }
}));

import { SupabaseConnector } from "../../lib/connector";

describe("Fase 2 — Platos, recetas versionadas y menú del día", () => {
  it("calcula cantidad bruta aplicando merma % de limpieza/cocción", () => {
    // 180 g netos con 10% de merma => 180 / 0.9 = 200 g brutos
    expect(calcularCantidadBruta(180, 10)).toBe(200);
    expect(calcularCantidadBruta(150, 0)).toBe(150);
  });

  it("valida 'Aplicar desde': acepta hoy y fechas pasadas, rechaza fechas futuras", () => {
    expect(validarVigenteDesde("2026-11-26", "2026-11-26")).toBeNull();
    expect(validarVigenteDesde("2026-11-01", "2026-11-26")).toBeNull();
    expect(validarVigenteDesde("2026-11-27", "2026-11-26")).toMatch(/no puede ser futura/i);
  });

  it("versionado por fecha: los días pasados conservan la versión anterior cuando hoy se edita la receta", () => {
    const versiones: RecetaVersionRow[] = [
      {
        id: "v1",
        plato_id: "plato-cazuela",
        vigente_desde: "2026-11-01",
        creado_por: "admin",
        uuid_idempotente: "uuid-1",
        created_at: "2026-11-01T10:00:00Z"
      },
      {
        id: "v2",
        plato_id: "plato-cazuela",
        vigente_desde: "2026-11-20",
        creado_por: "admin",
        uuid_idempotente: "uuid-2",
        created_at: "2026-11-20T09:00:00Z"
      }
    ];

    expect(resolverRecetaVigente(versiones, "plato-cazuela", "2026-10-31")).toBeNull();
    expect(resolverRecetaVigente(versiones, "plato-cazuela", "2026-11-15")?.id).toBe("v1");
    expect(resolverRecetaVigente(versiones, "plato-cazuela", "2026-11-20")?.id).toBe("v2");
    expect(resolverRecetaVigente(versiones, "plato-cazuela", "2026-11-26")?.id).toBe("v2");
  });

  it("convergencia offline de 2 dispositivos: eligen menú en un orden y sincronizan en orden inverso — gana el toque más reciente", () => {
    const toqueDispositivoA: MenuDiaRow = {
      id: "m-a",
      fecha: "2026-11-26",
      tipo_comida: "almuerzo",
      plato_id: "plato-cazuela",
      registrado_por: "usuaria-2",
      uuid_idempotente: "zzzz-uuid-a",
      created_at: "2026-11-26T13:00:00.000Z" // tocó primero
    };

    const toqueDispositivoB: MenuDiaRow = {
      id: "m-b",
      fecha: "2026-11-26",
      tipo_comida: "almuerzo",
      plato_id: "plato-pollo",
      registrado_por: "admin",
      uuid_idempotente: "aaaa-uuid-b",
      created_at: "2026-11-26T13:05:00.000Z" // tocó 5 minutos después
    };

    // Orden de llegada 1: A primero, B después
    const resOrdenAB = resolverMenuDelDia([toqueDispositivoA, toqueDispositivoB], "2026-11-26", "almuerzo");
    // Orden de llegada 2 (inverso: B sincroniza antes que A)
    const resOrdenBA = resolverMenuDelDia([toqueDispositivoB, toqueDispositivoA], "2026-11-26", "almuerzo");

    expect(resOrdenAB?.plato_id).toBe("plato-pollo");
    expect(resOrdenBA?.plato_id).toBe("plato-pollo");
  });

  it("empate exacto en created_at: desempata determinísticamente por uuid_idempotente en cualquier orden", () => {
    const fila1: MenuDiaRow = {
      id: "m-1",
      fecha: "2026-11-26",
      tipo_comida: "cena",
      plato_id: "plato-1",
      registrado_por: "usuaria-2",
      uuid_idempotente: "11111111-1111-1111-1111-111111111111",
      created_at: "2026-11-26T20:00:00.000Z"
    };
    const fila2: MenuDiaRow = {
      id: "m-2",
      fecha: "2026-11-26",
      tipo_comida: "cena",
      plato_id: "plato-2",
      registrado_por: "admin",
      uuid_idempotente: "99999999-9999-9999-9999-999999999999",
      created_at: "2026-11-26T20:00:00.000Z"
    };

    expect(resolverMenuDelDia([fila1, fila2], "2026-11-26", "cena")?.plato_id).toBe("plato-2");
    expect(resolverMenuDelDia([fila2, fila1], "2026-11-26", "cena")?.plato_id).toBe("plato-2");
  });

  it("resolverPlatoEfectivo cae al plato estándar si no se eligió menú ese día", () => {
    const platos: PlatoRow[] = [
      {
        id: "p-est",
        nombre: "Desayuno clásico",
        tipo_comida: "desayuno",
        activo: 1,
        es_estandar: 1,
        creado_por: "admin",
        uuid_idempotente: "u-est",
        created_at: "2026-11-01T00:00:00Z"
      }
    ];

    const efectivo = resolverPlatoEfectivo([], platos, "2026-11-26", "desayuno");
    expect(efectivo?.origen).toBe("estandar");
    expect(efectivo?.plato.id).toBe("p-est");
    expect(resolverPlatoEfectivo([], platos, "2026-11-26", "almuerzo")).toBeNull();
  });

  it("calcula costo por ración con merma y marca 'incompleto' si algún insumo no tiene precio", () => {
    const insumos = new Map([
      ["carne", { id: "carne", nombre: "Carne de vacuno", costo_promedio: 6 }], // $6/g ($6.000/kg)
      ["papa", { id: "papa", nombre: "Papas", costo_promedio: 0 }] // sin precio aún
    ]);

    const res = calcularCostoReceta(
      [
        { insumo_id: "carne", cantidad_neta: 180, merma_pct: 10 }, // 200 g * $6 = $1.200
        { insumo_id: "papa", cantidad_neta: 200, merma_pct: 0 }
      ],
      insumos
    );

    expect(res.costoPorRacion).toBe(1200);
    expect(res.incompleto).toBe(true);
    expect(res.insumosSinPrecio).toEqual(["Papas"]);
  });

  it("connector: rechazo por plato_estandar_unico_por_tipo (23505) NO traba ps_crud, revierte local y registra aviso", async () => {
    fromMock.mockReset();

    const insertMenuMock = vi.fn().mockReturnValue({
      throwOnError: vi.fn().mockResolvedValue({ data: null, error: null })
    });

    fromMock.mockImplementation((tabla: string) => {
      if (tabla === "plato") {
        return {
          update: () => ({
            eq: () => ({
              throwOnError: vi.fn().mockRejectedValue({
                code: "23505",
                message: 'duplicate key value violates unique constraint "plato_estandar_unico_por_tipo"'
              })
            })
          }),
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { nombre: "Pollo", tipo_comida: "almuerzo", activo: true, es_estandar: false },
                error: null
              })
            })
          })
        };
      }
      if (tabla === "menu_dia") {
        return { insert: insertMenuMock, upsert: insertMenuMock };
      }
      return {};
    });

    const executeLocal = vi.fn().mockResolvedValue(undefined);
    const completeTx = vi.fn().mockResolvedValue(undefined);
    const fakeDb = {
      getNextCrudTransaction: vi.fn().mockResolvedValue({
        crud: [
          { table: "plato", op: UpdateType.PATCH, id: "plato-2", opData: { es_estandar: 1 } },
          {
            table: "menu_dia",
            op: UpdateType.PUT,
            id: "menu-1",
            opData: { fecha: "2026-11-26", tipo_comida: "almuerzo", plato_id: "plato-2" }
          }
        ],
        complete: completeTx
      }),
      execute: executeLocal
    };

    const connector = new SupabaseConnector();
    await connector.uploadData(fakeDb as any);

    // 1. La transacción se completó (no trabó la cola ps_crud)
    expect(completeTx).toHaveBeenCalledTimes(1);
    // 2. La operación siguiente (menu_dia) SÍ se subió
    expect(insertMenuMock).toHaveBeenCalledTimes(1);
    // 3. Se revirtió es_estandar en SQLite local y se dejó aviso claro en operacion_rechazada
    expect(executeLocal).toHaveBeenCalledWith(
      expect.stringMatching(/update plato set/i),
      ["Pollo", "almuerzo", 1, 0, "plato-2"]
    );
    expect(executeLocal).toHaveBeenCalledWith(
      expect.stringMatching(/insert into operacion_rechazada/i),
      expect.arrayContaining([expect.stringMatching(/otro celular ya marcó otro plato como estándar/i)])
    );
  });
});
