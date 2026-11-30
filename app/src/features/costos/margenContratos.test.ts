import { describe, it, expect } from "vitest";
import { calcularMargenAvanzado, type ContratoEconomico } from "./margenContratos";
import type { InsumoRow } from "./types";
import type { PlatoRow, RecetaItemRow, RecetaVersionRow } from "./recetas";
import type { RangoMes } from "./periodoMargen";

const RANGO_GOLDEN: RangoMes = {
  primerDia: "2026-11-01",
  ultimoDia: "2026-11-30",
  hoyEnMes: "2026-11-04",
  totalDiasMes: 30,
  diasTranscurridos: 4
};

const CONTRATO_GOLDEN: ContratoEconomico = {
  id: "ctr-norte",
  razon_social: "Minera Norte SpA",
  headcount: 10,
  tarifa_convenida: 25000,
  vigencia_desde: "2026-11-01",
  vigencia_hasta: null,
  incluye_desayuno: 1,
  incluye_almuerzo: 1,
  incluye_cena: 1
};

const INSUMO_CARNE: InsumoRow = {
  id: "ins-carne",
  nombre: "Carne de vacuno",
  categoria: "carnes",
  unidad_medida: "kg",
  unidad_base: "g",
  costo_promedio: 10, // $10/g ($10.000/kg)
  cantidad_total: 50000
};

const PLATOS_GOLDEN: PlatoRow[] = [
  {
    id: "p-des",
    nombre: "Desayuno completo",
    tipo_comida: "desayuno",
    activo: 1,
    es_estandar: 1,
    creado_por: "admin",
    uuid_idempotente: "u-p-des",
    created_at: "2026-11-01T00:00:00Z"
  },
  {
    id: "p-alm",
    nombre: "Cazuela de vacuno",
    tipo_comida: "almuerzo",
    activo: 1,
    es_estandar: 1,
    creado_por: "admin",
    uuid_idempotente: "u-p-alm",
    created_at: "2026-11-01T00:00:00Z"
  },
  {
    id: "p-cen",
    nombre: "Bistec a lo pobre",
    tipo_comida: "cena",
    activo: 1,
    es_estandar: 1,
    creado_por: "admin",
    uuid_idempotente: "u-p-cen",
    created_at: "2026-11-01T00:00:00Z"
  }
];

const VERSIONES_GOLDEN: RecetaVersionRow[] = PLATOS_GOLDEN.map((p) => ({
  id: `v-${p.id}`,
  plato_id: p.id,
  vigente_desde: "2026-11-01",
  creado_por: "admin",
  uuid_idempotente: `u-v-${p.id}`,
  created_at: "2026-11-01T00:00:00Z"
}));

// Cada plato usa 300 g a $10/g = $3.000 por ración (fácil de verificar con calculadora)
const ITEMS_GOLDEN: RecetaItemRow[] = VERSIONES_GOLDEN.map((v) => ({
  id: `it-${v.id}`,
  version_id: v.id,
  insumo_id: "ins-carne",
  cantidad_neta: 300,
  merma_pct: 0,
  uuid_idempotente: `u-it-${v.id}`
}));

describe("Fase 4 — Golden Dataset de Márgenes por Contrato B2B (verificable con calculadora)", () => {
  it("calcula exactamente ingresos, costos, indirectos, margen, tarifa mínima e ingreso por no consumidos", () => {
    // 8 de 10 trabajadores consumen sus 3 comidas durante 4 días = 96 raciones (24 no consumidas = 20%)
    const consumos = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"].flatMap((fecha) => [
      { fecha, tipo_comida: "desayuno" as const, contrato_empresa_id: "ctr-norte", raciones: 8 },
      { fecha, tipo_comida: "almuerzo" as const, contrato_empresa_id: "ctr-norte", raciones: 8 },
      { fecha, tipo_comida: "cena" as const, contrato_empresa_id: "ctr-norte", raciones: 8 }
    ]);

    const res = calcularMargenAvanzado({
      rango: RANGO_GOLDEN,
      contratos: [CONTRATO_GOLDEN],
      nochesTuristasMes: 0,
      nochesTuristasHastaHoy: 0,
      tarifaBaseNoche: 15000,
      consumosPorContrato: consumos,
      costoPorRacionCapaA: 2500,
      costosIndirectosMes: 120000, // gas + aseo
      recetasHabilitado: true,
      menus: [],
      platos: PLATOS_GOLDEN,
      versiones: VERSIONES_GOLDEN,
      items: ITEMS_GOLDEN,
      insumos: [INSUMO_CARNE],
      hayConteoReciente8Dias: true,
      coberturaGastoConteoPct: 75
    });

    // 1. Jerarquía y confiabilidad
    expect(res.desgloseMetodos.pctPorReceta).toBe(100);
    expect(res.desgloseMetodos.pctPorRendimiento).toBe(0);
    expect(res.desgloseMetodos.pctPorSupuesto).toBe(0);
    expect(res.confiabilidad).toBe("alta");

    // 2. Contrato B2B (verificable con calculadora)
    const ctr = res.contratos[0];
    expect(ctr.ingresoDevengado).toBe(1000000);       // 10 x $25.000 x 4 días
    expect(ctr.racionesContratadasHastaHoy).toBe(120); // 10 x 3 x 4
    expect(ctr.racionesServidas).toBe(96);             // 8 x 3 x 4
    expect(ctr.racionesNoConsumidas).toBe(24);
    expect(ctr.ingresoPorNoConsumidos).toBe(200000);   // (24/120) x $1.000.000
    expect(ctr.costoRacionesServidas).toBe(288000);    // 96 x $3.000
    expect(ctr.indirectosAsignados).toBe(120000);      // 100% de $120.000
    expect(ctr.costoTotal).toBe(408000);               // $288.000 + $120.000
    expect(ctr.margenMonto).toBe(592000);              // $1.000.000 - $408.000
    expect(ctr.margenPct).toBe(59);                    // 59,2% -> 59%
    expect(ctr.estadoSemaforo).toBe("verde");
    expect(ctr.tarifaBajoMinimo).toBe(false);

    // 3. Costo diario proyectado por persona y tarifa mínima sugerida (indirectos sobre 300 personas-día del mes)
    //    Comida por persona-día contratada = $288.000 / 40 = $7.200
    //    Indirectos prorrateados mes completo = $120.000 / 300 = $400
    //    Costo diario proyectado = $7.600 -> Tarifa mínima (30% margen) = round($7.600 / 0,70) = $10.857
    expect(res.costoDiarioPorPersona).toBe(7600);
    expect(res.tarifaMinimaSugerida).toBe(10857);
    expect(res.costosIndirectosReal).toBe(120000);
    expect(res.costosIndirectosProyectados).toBe(900000); // ($120.000 / 40) * 300 personas-día mes
  });

  it("alerta tarifaBajoMinimo usando la tarifa mínima proyectada ($10.857) y no la inflada por indirectos completos", () => {
    const consumos = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"].flatMap((fecha) => [
      { fecha, tipo_comida: "desayuno" as const, contrato_empresa_id: "ctr-bajo", raciones: 8 },
      { fecha, tipo_comida: "almuerzo" as const, contrato_empresa_id: "ctr-bajo", raciones: 8 },
      { fecha, tipo_comida: "cena" as const, contrato_empresa_id: "ctr-bajo", raciones: 8 }
    ]);

    const resBajo = calcularMargenAvanzado({
      rango: RANGO_GOLDEN,
      contratos: [{ ...CONTRATO_GOLDEN, id: "ctr-bajo", tarifa_convenida: 10500 }],
      nochesTuristasMes: 0,
      nochesTuristasHastaHoy: 0,
      tarifaBaseNoche: 15000,
      consumosPorContrato: consumos,
      costoPorRacionCapaA: 2500,
      costosIndirectosMes: 120000,
      recetasHabilitado: true,
      menus: [],
      platos: PLATOS_GOLDEN,
      versiones: VERSIONES_GOLDEN,
      items: ITEMS_GOLDEN,
      insumos: [INSUMO_CARNE],
      hayConteoReciente8Dias: true,
      coberturaGastoConteoPct: 75
    });

    expect(resBajo.tarifaMinimaSugerida).toBe(10857);
    expect(resBajo.contratos[0].tarifaBajoMinimo).toBe(true);

    // Con tarifa $12.000 (sobre $10.857, aunque menor que la antigua $14.571 inflada) NO debe alertar
    const resSobre = calcularMargenAvanzado({
      rango: RANGO_GOLDEN,
      contratos: [{ ...CONTRATO_GOLDEN, id: "ctr-bajo", tarifa_convenida: 12000 }],
      nochesTuristasMes: 0,
      nochesTuristasHastaHoy: 0,
      tarifaBaseNoche: 15000,
      consumosPorContrato: consumos,
      costoPorRacionCapaA: 2500,
      costosIndirectosMes: 120000,
      recetasHabilitado: true,
      menus: [],
      platos: PLATOS_GOLDEN,
      versiones: VERSIONES_GOLDEN,
      items: ITEMS_GOLDEN,
      insumos: [INSUMO_CARNE],
      hayConteoReciente8Dias: true,
      coberturaGastoConteoPct: 75
    });

    expect(resSobre.tarifaMinimaSugerida).toBe(10857);
    expect(resSobre.contratos[0].tarifaBajoMinimo).toBe(false);
  });
});

describe("Fase 4 — Mezcla de métodos, insumo sin precio, confiabilidad y turistas", () => {
  it("mezcla receta + rendimiento Capa A + supuesto y cae fuera de receta si falta precio en un insumo", () => {
    const insumoSinPrecio: InsumoRow = {
      ...INSUMO_CARNE,
      id: "ins-sin-precio",
      nombre: "Condimento X",
      costo_promedio: 0
    };

    const itemsConSinPrecio: RecetaItemRow[] = [
      ...ITEMS_GOLDEN.filter((it) => it.version_id !== "v-p-cen"),
      {
        id: "it-cen-sin-precio",
        version_id: "v-p-cen",
        insumo_id: "ins-sin-precio",
        cantidad_neta: 50,
        merma_pct: 0,
        uuid_idempotente: "u-it-cen-sp"
      }
    ];

    const res = calcularMargenAvanzado({
      rango: RANGO_GOLDEN,
      contratos: [CONTRATO_GOLDEN],
      nochesTuristasMes: 10,
      nochesTuristasHastaHoy: 4,
      tarifaBaseNoche: 15000,
      consumosPorContrato: [
        // 6 almuerzos -> por receta ($3.000 c/u = $18.000)
        { fecha: "2026-11-02", tipo_comida: "almuerzo", contrato_empresa_id: "ctr-norte", raciones: 6 },
        // 4 cenas -> receta incompleta (insumo sin precio) => cae a Capa A ($2.500 c/u = $10.000)
        { fecha: "2026-11-02", tipo_comida: "cena", contrato_empresa_id: "ctr-norte", raciones: 4 }
      ],
      costoPorRacionCapaA: 2500,
      costosIndirectosMes: 0,
      recetasHabilitado: true,
      menus: [],
      platos: PLATOS_GOLDEN,
      versiones: VERSIONES_GOLDEN,
      items: itemsConSinPrecio,
      insumos: [INSUMO_CARNE, insumoSinPrecio],
      hayConteoReciente8Dias: false,
      coberturaGastoConteoPct: 0
    });

    expect(res.desgloseMetodos.pctPorReceta).toBe(60);
    expect(res.desgloseMetodos.pctPorRendimiento).toBe(40);
    expect(res.desgloseMetodos.pctPorSupuesto).toBe(0);
    expect(res.desgloseMetodos.costoServidoTotal).toBe(28000); // 18.000 + 10.000
    expect(res.desgloseMetodos.insumosSinPrecioEnRecetas).toEqual(["Condimento X"]);
    expect(res.confiabilidad).toBe("media"); // 100% cubierto (>=50%), pero sin conteo reciente
    expect(res.turistas.estado).toBe("parcial");
    expect(res.turistas.ingresoDevengado).toBe(60000); // 4 x $15.000
  });

  it("con recetas apagadas y sin rendimiento Capa A cae 100% a supuesto y marca confiabilidad 'parcial'", () => {
    const res = calcularMargenAvanzado({
      rango: RANGO_GOLDEN,
      contratos: [CONTRATO_GOLDEN],
      nochesTuristasMes: 0,
      nochesTuristasHastaHoy: 0,
      tarifaBaseNoche: 15000,
      consumosPorContrato: [
        { fecha: "2026-11-02", tipo_comida: "almuerzo", contrato_empresa_id: "ctr-norte", raciones: 10 }
      ],
      costoPorRacionCapaA: 0,
      costosIndirectosMes: 0,
      recetasHabilitado: false,
      menus: [],
      platos: PLATOS_GOLDEN,
      versiones: VERSIONES_GOLDEN,
      items: ITEMS_GOLDEN,
      insumos: [INSUMO_CARNE],
      hayConteoReciente8Dias: false,
      coberturaGastoConteoPct: 0,
      umbrales: { supuestoCostoDiario: 15000 } // $5.000/ración
    });

    expect(res.desgloseMetodos.pctPorSupuesto).toBe(100);
    expect(res.desgloseMetodos.costoServidoTotal).toBe(50000); // 10 x $5.000
    expect(res.confiabilidad).toBe("parcial");
  });
});
