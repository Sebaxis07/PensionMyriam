import { describe, it, expect } from "vitest";
import {
  calcularConsumoTeorico,
  calcularStockYVarianzasInsumos,
  type CompraAgregadaInsumoDia,
  type ConsumoAgregadoDiaTipo,
  type MovimientoStockRow
} from "./stockInsumos";
import type { InsumoRow } from "./types";
import type { MenuDiaRow, PlatoRow, RecetaItemRow, RecetaVersionRow } from "./recetas";

const INSUMO_ARROZ: InsumoRow = {
  id: "ins-arroz",
  nombre: "Arroz Golden",
  categoria: "abarrotes",
  unidad_medida: "g",
  unidad_base: "g",
  costo_promedio: 2, // $2/g = $2.000/kg
  cantidad_total: 15000
};

const PLATO_ARROZ: PlatoRow = {
  id: "plato-arroz",
  nombre: "Arroz con pollo",
  tipo_comida: "almuerzo",
  activo: 1,
  es_estandar: 1,
  creado_por: "admin",
  uuid_idempotente: "u-plato-arroz",
  created_at: "2026-11-01T00:00:00Z"
};

const VERSION_V1: RecetaVersionRow = {
  id: "ver-v1",
  plato_id: "plato-arroz",
  vigente_desde: "2026-11-01",
  creado_por: "admin",
  uuid_idempotente: "u-ver-v1",
  created_at: "2026-11-01T08:00:00Z"
};

const ITEM_V1: RecetaItemRow = {
  id: "it-v1",
  version_id: "ver-v1",
  insumo_id: "ins-arroz",
  cantidad_neta: 150,
  merma_pct: 0,
  uuid_idempotente: "u-it-v1"
};

describe("Fase 3 — Golden Dataset (idéntico a db/pgtap/31_stock_teorico_y_varianza.sql)", () => {
  it("reproduce exactamente los mismos números esperados que Postgres (cero divergencia SQL/TS)", () => {
    // 20 almuerzos entre 2026-11-02 y 2026-11-05 (5 por día = 750 g/día, total 3.000 g)
    const consumos: ConsumoAgregadoDiaTipo[] = [
      { fecha: "2026-11-02", tipo_comida: "almuerzo", raciones: 5 },
      { fecha: "2026-11-03", tipo_comida: "almuerzo", raciones: 5 },
      { fecha: "2026-11-04", tipo_comida: "almuerzo", raciones: 5 },
      { fecha: "2026-11-05", tipo_comida: "almuerzo", raciones: 5 }
    ];

    const compras: CompraAgregadaInsumoDia[] = [
      { insumo_id: "ins-arroz", fecha: "2026-11-03", cantidad_base: 5000 }
    ];

    const movimientosSinConteo2: MovimientoStockRow[] = [
      {
        id: "m1",
        insumo_id: "ins-arroz",
        tipo: "conteo",
        cantidad: 10000,
        unidad: "g",
        fecha: "2026-11-01",
        momento: "cierre_de_dia",
        uuid_idempotente: "u-m1",
        created_at: "2026-11-01T22:00:00Z"
      },
      {
        id: "m-merma",
        insumo_id: "ins-arroz",
        tipo: "merma",
        cantidad: -200,
        unidad: "g",
        fecha: "2026-11-04",
        momento: "cierre_de_dia",
        motivo: "Bolsa rota",
        uuid_idempotente: "u-merma",
        created_at: "2026-11-04T15:00:00Z"
      }
    ];

    // A) Antes del Conteo 2: stock teórico y cobertura en días
    const resAntes = calcularStockYVarianzasInsumos({
      insumos: [INSUMO_ARROZ],
      conversiones: [],
      compras,
      movimientos: movimientosSinConteo2,
      consumos,
      menus: [],
      platos: [PLATO_ARROZ],
      versiones: [VERSION_V1],
      items: [ITEM_V1]
    });

    const filaAntes = resAntes.filas[0];
    expect(filaAntes.stockTeoricoBase).toBe(11800); // 10.000 + 5.000 - 3.000 - 200
    expect(filaAntes.consumoDiarioPromedioBase).toBe(750);
    expect(filaAntes.coberturaDias).toBe(15.7); // 11.800 / 750 = 15.73 -> 15.7
    expect(resAntes.resumenConsumo.porcentajeCoberturaRecetas).toBe(100);

    // B) Con Conteo 2 (2026-11-05 cierre_de_dia: 11.200 g) -> varianza
    const movimientosConConteo2: MovimientoStockRow[] = [
      ...movimientosSinConteo2,
      {
        id: "m2",
        insumo_id: "ins-arroz",
        tipo: "conteo",
        cantidad: 11200,
        unidad: "g",
        fecha: "2026-11-05",
        momento: "cierre_de_dia",
        uuid_idempotente: "u-m2",
        created_at: "2026-11-05T22:00:00Z"
      }
    ];

    const resConConteo2 = calcularStockYVarianzasInsumos({
      insumos: [INSUMO_ARROZ],
      conversiones: [],
      compras,
      movimientos: movimientosConConteo2,
      consumos,
      menus: [],
      platos: [PLATO_ARROZ],
      versiones: [VERSION_V1],
      items: [ITEM_V1]
    });

    const v = resConConteo2.filas[0].varianzaActual!;
    expect(v.consumoTeoricoBase).toBe(3000);
    expect(v.consumoRealBrutoBase).toBe(3800); // 10.000 + 5.000 - 11.200
    expect(v.mermaRegistradaBase).toBe(200);
    expect(v.consumoRealNetoBase).toBe(3600);  // 3.800 - 200
    expect(v.varianzaCantidadBase).toBe(600);  // 3.600 - 3.000
    expect(v.varianzaPesos).toBe(1200);        // 600 * $2
    expect(v.varianzaPct).toBe(20);            // +20.0%
    expect(v.estado).toBe("rojo");             // > 10%
  });
});

describe("Fase 3 — Reglas de negocio, momento, cobertura y convergencia", () => {
  it("sin conteo previo devuelve estado 'sin_base_conteo' sin inventar stock", () => {
    const res = calcularStockYVarianzasInsumos({
      insumos: [INSUMO_ARROZ],
      conversiones: [],
      compras: [{ insumo_id: "ins-arroz", fecha: "2026-11-02", cantidad_base: 5000 }],
      movimientos: [],
      consumos: [{ fecha: "2026-11-02", tipo_comida: "almuerzo", raciones: 10 }],
      menus: [],
      platos: [PLATO_ARROZ],
      versiones: [VERSION_V1],
      items: [ITEM_V1]
    });

    expect(res.filas[0].estadoStock).toBe("sin_base_conteo");
    expect(res.filas[0].stockTeoricoBase).toBeNull();
    expect(res.filas[0].coberturaDias).toBeNull();
  });

  it("momento inicio_de_dia vs cierre_de_dia delimita correctamente compras y consumos del mismo día", () => {
    const consumos: ConsumoAgregadoDiaTipo[] = [
      { fecha: "2026-11-10", tipo_comida: "almuerzo", raciones: 10 }, // 1.500 g
      { fecha: "2026-11-11", tipo_comida: "almuerzo", raciones: 10 }  // 1.500 g
    ];
    const compras: CompraAgregadaInsumoDia[] = [
      { insumo_id: "ins-arroz", fecha: "2026-11-10", cantidad_base: 2000 }
    ];

    // Conteo el 2026-11-10 ANTES de empezar el día -> incluye compras y consumos del 2026-11-10
    const resInicio = calcularStockYVarianzasInsumos({
      insumos: [INSUMO_ARROZ],
      conversiones: [],
      compras,
      movimientos: [
        {
          id: "c-ini",
          insumo_id: "ins-arroz",
          tipo: "conteo",
          cantidad: 5000,
          unidad: "g",
          fecha: "2026-11-10",
          momento: "inicio_de_dia",
          uuid_idempotente: "u-ini",
          created_at: "2026-11-10T07:00:00Z"
        }
      ],
      consumos,
      menus: [],
      platos: [PLATO_ARROZ],
      versiones: [VERSION_V1],
      items: [ITEM_V1]
    });
    // 5000 + 2000 (compra del 10) - 1500 (día 10) - 1500 (día 11) = 4000 g
    expect(resInicio.filas[0].stockTeoricoBase).toBe(4000);

    // Conteo el 2026-11-10 AL TERMINAR el día -> solo incluye día 11 en adelante
    const resCierre = calcularStockYVarianzasInsumos({
      insumos: [INSUMO_ARROZ],
      conversiones: [],
      compras,
      movimientos: [
        {
          id: "c-cie",
          insumo_id: "ins-arroz",
          tipo: "conteo",
          cantidad: 5000,
          unidad: "g",
          fecha: "2026-11-10",
          momento: "cierre_de_dia",
          uuid_idempotente: "u-cie",
          created_at: "2026-11-10T22:00:00Z"
        }
      ],
      consumos,
      menus: [],
      platos: [PLATO_ARROZ],
      versiones: [VERSION_V1],
      items: [ITEM_V1]
    });
    // 5000 - 1500 (solo día 11) = 3500 g
    expect(resCierre.filas[0].stockTeoricoBase).toBe(3500);
  });

  it("mismo día del conteo: compra ANTES del conteo 'inicio_de_dia' NO se cuenta doble; compra DESPUÉS SÍ se suma", () => {
    const conteoManana: MovimientoStockRow = {
      id: "c-0800",
      insumo_id: "ins-arroz",
      tipo: "conteo",
      cantidad: 10000, // 10 kg contados a las 08:00 (ya incluye la compra de las 07:00)
      unidad: "g",
      fecha: "2026-11-10",
      momento: "inicio_de_dia",
      uuid_idempotente: "u-0800",
      created_at: "2026-11-10T11:00:00Z" // 08:00 Chile
    };

    const comprasMismoDia: CompraAgregadaInsumoDia[] = [
      {
        insumo_id: "ins-arroz",
        fecha: "2026-11-10",
        cantidad_base: 5000,
        created_at: "2026-11-10T10:00:00Z" // 07:00 Chile -> ANTES del conteo (no debe sumarse)
      },
      {
        insumo_id: "ins-arroz",
        fecha: "2026-11-10",
        cantidad_base: 3000,
        created_at: "2026-11-10T14:00:00Z" // 11:00 Chile -> DESPUÉS del conteo (sí debe sumarse)
      }
    ];

    const res = calcularStockYVarianzasInsumos({
      insumos: [INSUMO_ARROZ],
      conversiones: [],
      compras: comprasMismoDia,
      movimientos: [conteoManana],
      consumos: [{ fecha: "2026-11-10", tipo_comida: "almuerzo", raciones: 4 }], // 600 g
      menus: [],
      platos: [PLATO_ARROZ],
      versiones: [VERSION_V1],
      items: [ITEM_V1]
    });

    // 10.000 (conteo) + 3.000 (compra posterior) - 600 (consumo del día) = 12.400 g (NO 17.400 g)
    expect(res.filas[0].stockTeoricoBase).toBe(12400);
  });

  it("receta que cambia de versión a mitad de período: días previos usan v1 y días nuevos usan v2", () => {
    const versionV2: RecetaVersionRow = {
      id: "ver-v2",
      plato_id: "plato-arroz",
      vigente_desde: "2026-11-04",
      creado_por: "admin",
      uuid_idempotente: "u-ver-v2",
      created_at: "2026-11-04T08:00:00Z"
    };
    const itemV2: RecetaItemRow = {
      id: "it-v2",
      version_id: "ver-v2",
      insumo_id: "ins-arroz",
      cantidad_neta: 200, // subió de 150 g a 200 g
      merma_pct: 0,
      uuid_idempotente: "u-it-v2"
    };

    const resumen = calcularConsumoTeorico({
      consumos: [
        { fecha: "2026-11-02", tipo_comida: "almuerzo", raciones: 10 }, // v1: 1.500 g
        { fecha: "2026-11-04", tipo_comida: "almuerzo", raciones: 10 }  // v2: 2.000 g
      ],
      menus: [],
      platos: [PLATO_ARROZ],
      versiones: [VERSION_V1, versionV2],
      items: [ITEM_V1, itemV2]
    });

    const mapa = resumen.porInsumoYDia.get("ins-arroz")!;
    expect(mapa.get("2026-11-02")).toBe(1500);
    expect(mapa.get("2026-11-04")).toBe(2000);
  });

  it("stock negativo levanta aviso de descuadre sin bloquear; < 3 días con datos devuelve 'datos_insuficientes'", () => {
    const res = calcularStockYVarianzasInsumos({
      insumos: [INSUMO_ARROZ],
      conversiones: [],
      compras: [],
      movimientos: [
        {
          id: "c1",
          insumo_id: "ins-arroz",
          tipo: "conteo",
          cantidad: 1000,
          unidad: "g",
          fecha: "2026-11-01",
          momento: "cierre_de_dia",
          uuid_idempotente: "u-c1",
          created_at: "2026-11-01T22:00:00Z"
        }
      ],
      consumos: [
        { fecha: "2026-11-02", tipo_comida: "almuerzo", raciones: 10 }, // 1.500 g -> stock -500 g
        { fecha: "2026-11-03", tipo_comida: "almuerzo", raciones: 5 }   // solo 2 días con datos (< 3)
      ],
      menus: [],
      platos: [PLATO_ARROZ],
      versiones: [VERSION_V1],
      items: [ITEM_V1]
    });

    expect(res.filas[0].stockTeoricoBase).toBe(-1250);
    expect(res.filas[0].hayDescuadre).toBe(true);
    expect(res.filas[0].estadoStock).toBe("rojo");
    expect(res.filas[0].estadoCobertura).toBe("datos_insuficientes");
    expect(res.filas[0].coberturaDias).toBeNull();
  });

  it("consumo_teorico = 0 no calcula porcentaje (varianzaPct = null, sin base de comparación)", () => {
    const res = calcularStockYVarianzasInsumos({
      insumos: [INSUMO_ARROZ],
      conversiones: [],
      compras: [],
      movimientos: [
        {
          id: "c1",
          insumo_id: "ins-arroz",
          tipo: "conteo",
          cantidad: 5000,
          unidad: "g",
          fecha: "2026-11-01",
          momento: "cierre_de_dia",
          uuid_idempotente: "u-1",
          created_at: "2026-11-01T22:00:00Z"
        },
        {
          id: "c2",
          insumo_id: "ins-arroz",
          tipo: "conteo",
          cantidad: 4500,
          unidad: "g",
          fecha: "2026-11-05",
          momento: "cierre_de_dia",
          uuid_idempotente: "u-2",
          created_at: "2026-11-05T22:00:00Z"
        }
      ],
      consumos: [], // 0 almuerzos -> consumo teórico = 0
      menus: [],
      platos: [PLATO_ARROZ],
      versiones: [VERSION_V1],
      items: [ITEM_V1]
    });

    expect(res.filas[0].varianzaActual?.varianzaCantidadBase).toBe(500);
    expect(res.filas[0].varianzaActual?.varianzaPct).toBeNull();
    expect(res.filas[0].varianzaActual?.estado).toBe("sin_base");
  });

  it("sugiere 'Revisar la receta' tras 2 períodos seguidos (3 conteos) con varianza y cobertura >= 80%, pero NO si cobertura < 80%", () => {
    // 3 conteos consecutivos => 2 períodos: [Nov 2..Nov 4] y [Nov 5..Nov 7]
    const movimientos3Conteos: MovimientoStockRow[] = [
      {
        id: "c1",
        insumo_id: "ins-arroz",
        tipo: "conteo",
        cantidad: 10000,
        unidad: "g",
        fecha: "2026-11-01",
        momento: "cierre_de_dia",
        uuid_idempotente: "u-c1",
        created_at: "2026-11-01T22:00:00Z"
      },
      {
        id: "c2",
        insumo_id: "ins-arroz",
        tipo: "conteo",
        cantidad: 8000, // consumo real 2.000 vs teórico 1.500 (+33% rojo)
        unidad: "g",
        fecha: "2026-11-04",
        momento: "cierre_de_dia",
        uuid_idempotente: "u-c2",
        created_at: "2026-11-04T22:00:00Z"
      },
      {
        id: "c3",
        insumo_id: "ins-arroz",
        tipo: "conteo",
        cantidad: 6000, // consumo real 2.000 vs teórico 1.500 (+33% rojo)
        unidad: "g",
        fecha: "2026-11-07",
        momento: "cierre_de_dia",
        uuid_idempotente: "u-c3",
        created_at: "2026-11-07T22:00:00Z"
      }
    ];

    // A) Cobertura 100% (>= 80%) -> SÍ sugiere revisar receta
    const resConfiable = calcularStockYVarianzasInsumos({
      insumos: [INSUMO_ARROZ],
      conversiones: [],
      compras: [],
      movimientos: movimientos3Conteos,
      consumos: [
        { fecha: "2026-11-02", tipo_comida: "almuerzo", raciones: 10 }, // 1.500 g
        { fecha: "2026-11-05", tipo_comida: "almuerzo", raciones: 10 }  // 1.500 g
      ],
      menus: [],
      platos: [PLATO_ARROZ],
      versiones: [VERSION_V1],
      items: [ITEM_V1]
    });
    expect(resConfiable.filas[0].sugerirRevisarReceta).toBe(true);
    expect(resConfiable.filas[0].platosRelacionados[0].nombre).toBe("Arroz con pollo");

    // B) Cobertura < 80% en el segundo período (muchas cenas sin plato/receta) -> NO sugiere y marca parcial
    const resBajaCobertura = calcularStockYVarianzasInsumos({
      insumos: [INSUMO_ARROZ],
      conversiones: [],
      compras: [],
      movimientos: movimientos3Conteos,
      consumos: [
        { fecha: "2026-11-02", tipo_comida: "almuerzo", raciones: 10 },
        { fecha: "2026-11-05", tipo_comida: "almuerzo", raciones: 10 },
        { fecha: "2026-11-05", tipo_comida: "cena", raciones: 20 }, // sin receta -> cobertura 33%
        { fecha: "2026-11-06", tipo_comida: "cena", raciones: 20 }
      ],
      menus: [],
      platos: [PLATO_ARROZ],
      versiones: [VERSION_V1],
      items: [ITEM_V1]
    });
    expect(resBajaCobertura.filas[0].varianzaActual?.estado).toBe("parcial");
    expect(resBajaCobertura.filas[0].varianzaActual?.diasSinMenu).toBe(2);
    expect(resBajaCobertura.filas[0].sugerirRevisarReceta).toBe(false);
  });

  it("convergencia offline: dos dispositivos registran consumos y conteos en distinto orden y producen el mismo resultado", () => {
    const movA: MovimientoStockRow = {
      id: "m-a",
      insumo_id: "ins-arroz",
      tipo: "conteo",
      cantidad: 10, // en kg -> convierte a 10.000 g
      unidad: "kg",
      fecha: "2026-11-01",
      momento: "cierre_de_dia",
      uuid_idempotente: "u-a",
      created_at: "2026-11-01T21:00:00Z"
    };
    const movB: MovimientoStockRow = {
      id: "m-b",
      insumo_id: "ins-arroz",
      tipo: "conteo",
      cantidad: 8, // en kg -> convierte a 8.000 g
      unidad: "kg",
      fecha: "2026-11-05",
      momento: "cierre_de_dia",
      uuid_idempotente: "u-b",
      created_at: "2026-11-05T21:00:00Z"
    };
    const c1: ConsumoAgregadoDiaTipo = { fecha: "2026-11-02", tipo_comida: "almuerzo", raciones: 6 };
    const c2: ConsumoAgregadoDiaTipo = { fecha: "2026-11-03", tipo_comida: "almuerzo", raciones: 4 };
    const menu1: MenuDiaRow = {
      id: "md-1",
      fecha: "2026-11-02",
      tipo_comida: "almuerzo",
      plato_id: "plato-arroz",
      registrado_por: "usuaria-2",
      uuid_idempotente: "u-md-1",
      created_at: "2026-11-02T12:00:00Z"
    };

    const resOrden1 = calcularStockYVarianzasInsumos({
      insumos: [INSUMO_ARROZ],
      conversiones: [],
      compras: [],
      movimientos: [movA, movB],
      consumos: [c1, c2],
      menus: [menu1],
      platos: [PLATO_ARROZ],
      versiones: [VERSION_V1],
      items: [ITEM_V1]
    });

    // Orden inverso de llegada al sincronizar
    const resOrden2 = calcularStockYVarianzasInsumos({
      insumos: [INSUMO_ARROZ],
      conversiones: [],
      compras: [],
      movimientos: [movB, movA],
      consumos: [c2, c1],
      menus: [menu1],
      platos: [PLATO_ARROZ],
      versiones: [VERSION_V1],
      items: [ITEM_V1]
    });

    expect(resOrden1.filas[0].stockTeoricoBase).toBe(resOrden2.filas[0].stockTeoricoBase);
    expect(resOrden1.filas[0].varianzaActual).toEqual(resOrden2.filas[0].varianzaActual);
  });
});
