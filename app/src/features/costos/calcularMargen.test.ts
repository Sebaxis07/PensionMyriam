import { describe, it, expect } from "vitest";
import { calcularMetricasMargen, EntradaMargen } from "./calcularMargen";
import { COSTO_DIARIO_TRABAJADOR_SUPUESTO } from "./umbralesMargen";

/**
 * ESCENARIO BASE — noviembre 2026 (30 días), mirado el día 10.
 *
 * Contratos:
 *  · Minera Paposo: 30 personas a $25.000, vigente todo el mes.
 *      mes:        30 días × 30 personas × $25.000 = $22.500.000
 *      a la fecha: 10 días × 30 personas × $25.000 =  $7.500.000
 *  · Contratista Sur: 10 personas a $20.000, PARTE EL DÍA 25.
 *      mes:         6 días × 10 personas × $20.000 =  $1.200.000
 *      a la fecha:  0 días (todavía no empieza)     =          $0
 *  · Turistas: 20 noches del mes, 8 ya transcurridas, a $15.000
 *      mes: $300.000 · a la fecha: $120.000
 *
 * Ingresos del mes:        $22.500.000 + $1.200.000 + $300.000 = $24.000.000
 * Ingresos devengados:      $7.500.000 +          $0 + $120.000 =  $7.620.000
 *
 * Persona-días del mes:    900 + 60 + 20 = 980
 * Persona-días a la fecha:  300 +  0 +  8 = 308
 *
 * Compras del mes: $3.080.000 en total, de los cuales $1.800.000 son
 * comida con rendimiento declarado (1.200 raciones) y $1.280.000 son
 * gas, aseo y otros.
 *
 * Costo por persona-día: $3.080.000 ÷ 308 = $10.000
 * Costo del mes proyectado: $10.000 × 980 = $9.800.000
 * Margen proyectado: ($24.000.000 − $9.800.000) ÷ $24.000.000 = 59,2% → 59%
 *
 * Costo por ración: $1.800.000 ÷ 1.200 = $1.500
 * Raciones servidas: 900 → costo servido $1.350.000
 * Stock estimado: 1.200 − 900 = 300 raciones ($450.000)
 * Costo real a la fecha: $1.350.000 + $1.280.000 = $2.630.000
 * Margen real: ($7.620.000 − $2.630.000) ÷ $7.620.000 = 65,5% → 65%
 */
function escenarioBase(): EntradaMargen {
  return {
    rango: {
      primerDia: "2026-11-01",
      ultimoDia: "2026-11-30",
      hoyEnMes: "2026-11-10",
      totalDiasMes: 30,
      diasTranscurridos: 10
    },
    contratos: [
      {
        razon_social: "Minera Paposo",
        headcount: 30,
        tarifa_convenida: 25000,
        vigencia_desde: "2026-11-01",
        vigencia_hasta: null
      },
      {
        razon_social: "Contratista Sur",
        headcount: 10,
        tarifa_convenida: 20000,
        vigencia_desde: "2026-11-25",
        vigencia_hasta: null
      }
    ],
    nochesTuristasMes: 20,
    nochesTuristasHastaHoy: 8,
    tarifaBaseNoche: 15000,
    compras: {
      totalMonto: 3080000,
      totalCompras: 12,
      montoConRendimiento: 1800000,
      racionesCompradas: 1200
    },
    consumos: { raciones: 900, camasNoche: 308 }
  };
}

describe("Margen proyectado — ingresos y costos al MISMO corte", () => {
  it("reproduce el escenario base completo contra el cálculo manual", () => {
    const m = calcularMetricasMargen(escenarioBase());

    expect(m.ingresosTotales).toBe(24000000);
    expect(m.ingresosDevengados).toBe(7620000);
    expect(m.personasDiaMes).toBe(980);
    expect(m.personasDiaHastaHoy).toBe(308);
    expect(m.costoDiarioTrabajador).toBe(10000);
    expect(m.costosTotales).toBe(9800000);
    expect(m.margenNetoMonto).toBe(14200000);
    expect(m.margenPorcentaje).toBe(59);
    expect(m.estadoSemaforo).toBe("verde");
    expect(m.costoDiarioEsEstimado).toBe(false);
  });

  it("no cobra días de un contrato que todavía no empieza", () => {
    // Error (b): antes `Math.max(1, ...)` le daba un día al contrato que
    // parte el 25 incluso mirando el corte del día 10, y su headcount
    // completo se multiplicaba por los 30 días del mes para repartir
    // costos. Acá: 300 persona-días a la fecha son solo de Minera
    // Paposo (+8 noches de turista), ninguno del contrato futuro.
    const m = calcularMetricasMargen(escenarioBase());
    expect(m.personasDiaHastaHoy).toBe(308); // 300 + 8, nada del contrato del día 25
    expect(m.ingresosDevengados).toBe(7620000); // sin un peso del contrato futuro
  });

  it("prorratea un contrato que termina a mitad de mes", () => {
    const entrada = escenarioBase();
    entrada.contratos = [
      {
        razon_social: "Minera Paposo",
        headcount: 10,
        tarifa_convenida: 20000,
        vigencia_desde: "2026-11-01",
        vigencia_hasta: "2026-11-15" // 15 días, no 30
      }
    ];
    entrada.nochesTuristasMes = 0;
    entrada.nochesTuristasHastaHoy = 0;

    const m = calcularMetricasMargen(entrada);
    expect(m.personasDiaMes).toBe(150); // 15 días × 10 personas
    expect(m.ingresosTotales).toBe(3000000); // 15 × 10 × 20.000
    expect(m.personasDiaHastaHoy).toBe(100); // 10 días transcurridos × 10
  });

  it("el margen proyectado no se dispara al principio del mes", () => {
    // La prueba del error original: con los ingresos del mes completo
    // contra las compras parciales, el día 1 el margen salía casi 100%.
    // Ahora el costo se proyecta al mismo corte, así que el margen del
    // día 1 es parecido al del día 10 con el mismo ritmo de gasto.
    const dia1 = escenarioBase();
    dia1.rango = { ...dia1.rango, hoyEnMes: "2026-11-01", diasTranscurridos: 1 };
    dia1.nochesTuristasHastaHoy = 1;
    // Un décimo del gasto, porque va un décimo del tiempo.
    dia1.compras = { ...dia1.compras, totalMonto: 308000, montoConRendimiento: 180000, racionesCompradas: 120 };
    dia1.consumos = { raciones: 90, camasNoche: 31 };

    const m1 = calcularMetricasMargen(dia1);
    const m10 = calcularMetricasMargen(escenarioBase());

    // 30 personas × 1 día + 1 noche de turista = 31 persona-días.
    expect(m1.personasDiaHastaHoy).toBe(31);
    expect(m1.costoDiarioTrabajador).toBe(9935); // 308.000 / 31
    expect(Math.abs(m1.margenPorcentaje - m10.margenPorcentaje)).toBeLessThanOrEqual(1);
  });
});

describe("Costo por persona cuando todavía no hay con qué calcularlo", () => {
  it("usa el supuesto declarado y lo avisa, sin inventar un piso", () => {
    // Error (c): el piso que convertía un costo bajo $8.000 en $12.000
    // era discontinuo y tapaba el caso real — que faltan compras
    // anotadas. Ahora eso se informa con una bandera.
    const entrada = escenarioBase();
    entrada.compras = { totalMonto: 0, totalCompras: 0, montoConRendimiento: 0, racionesCompradas: 0 };

    const m = calcularMetricasMargen(entrada);
    expect(m.costoDiarioTrabajador).toBe(COSTO_DIARIO_TRABAJADOR_SUPUESTO);
    expect(m.costoDiarioEsEstimado).toBe(true);
  });

  it("un costo por persona muy bajo se respeta tal cual, sin saltos", () => {
    const entrada = escenarioBase();
    entrada.compras = { ...entrada.compras, totalMonto: 2000000 }; // 2.000.000 / 308 = 6.494
    const m = calcularMetricasMargen(entrada);
    expect(m.costoDiarioTrabajador).toBe(6494);
    expect(m.costoDiarioEsEstimado).toBe(false);
  });
});

describe("Tarifa del turista configurable (HU-39)", () => {
  it("usa la tarifa de la configuración del negocio, no un valor fijo", () => {
    // Error (d): $15.000 estaba escrito en el código, así que cambiarla
    // en Ajustes no movía el margen.
    const entrada = escenarioBase();
    entrada.contratos = [];
    entrada.compras = { totalMonto: 0, totalCompras: 0, montoConRendimiento: 0, racionesCompradas: 0 };
    entrada.tarifaBaseNoche = 18000;

    const m = calcularMetricasMargen(entrada);
    expect(m.ingresosTotales).toBe(20 * 18000);
    expect(m.ingresosDevengados).toBe(8 * 18000);
  });
});

describe("El libro de consumos alimenta el costo (error e)", () => {
  it("valoriza lo servido y descuenta el stock estimado", () => {
    const m = calcularMetricasMargen(escenarioBase());
    expect(m.costoPorRacion).toBe(1500);
    expect(m.racionesServidas).toBe(900);
    expect(m.costoServido).toBe(1350000);
    expect(m.stockRacionesEstimado).toBe(300);
    expect(m.valorStockEstimado).toBe(450000);
    expect(m.racionesPorDia).toBe(90);
    expect(m.coberturaDias).toBeCloseTo(3.3, 1);
    expect(m.camasNocheServidas).toBe(308);
  });

  it("avisa el descuadre cuando se sirvió más de lo comprado, sin bloquear", () => {
    const entrada = escenarioBase();
    entrada.consumos = { raciones: 1500, camasNoche: 308 }; // más que las 1.200 compradas
    const m = calcularMetricasMargen(entrada);
    expect(m.stockRacionesEstimado).toBe(-300);
    expect(m.hayDescuadreStock).toBe(true);
    // El cálculo sigue entregando todas las cifras: nada se interrumpe.
    expect(m.margenRealDisponible).toBe(true);
  });
});

describe("Margen real a la fecha", () => {
  it("cobra la comida servida y el gas/aseo completo, no la despensa", () => {
    const m = calcularMetricasMargen(escenarioBase());
    expect(m.costoNoRacionALaFecha).toBe(1280000); // 3.080.000 − 1.800.000
    expect(m.costoRealALaFecha).toBe(2630000); // 1.350.000 + 1.280.000
    expect(m.margenRealMonto).toBe(4990000);
    expect(m.margenRealPorcentaje).toBe(65);
    expect(m.estadoSemaforoReal).toBe("verde");
  });

  it("sin rendimientos declarados cobra TODAS las compras: conservador, nunca 100%", () => {
    const entrada = escenarioBase();
    entrada.compras = { ...entrada.compras, montoConRendimiento: 0, racionesCompradas: 0 };

    const m = calcularMetricasMargen(entrada);
    expect(m.confiabilidadCostoRacion).toBe("sin_datos");
    expect(m.costoRealALaFecha).toBe(3080000); // todas las compras del mes
    expect(m.margenRealPorcentaje).toBe(60); // (7.620.000 − 3.080.000) / 7.620.000
  });

  it("se oculta mientras no haya ingresos devengados", () => {
    const entrada = escenarioBase();
    entrada.contratos = [];
    entrada.nochesTuristasMes = 0;
    entrada.nochesTuristasHastaHoy = 0;

    const m = calcularMetricasMargen(entrada);
    expect(m.margenRealDisponible).toBe(false);
    expect(m.margenRealPorcentaje).toBe(0);
  });
});

describe("Tarifa mínima sugerida (HU-25)", () => {
  it("asegura el 30% sobre el precio de venta y detecta contratos bajo el mínimo", () => {
    const entrada = escenarioBase();
    // Costo por persona-día alto: 6.160.000 / 308 = 20.000
    entrada.compras = { ...entrada.compras, totalMonto: 6160000 };

    const m = calcularMetricasMargen(entrada);
    expect(m.costoDiarioTrabajador).toBe(20000);
    expect(m.tarifaMinimaSugerida).toBe(28571); // 20.000 / 0,7
    // Las dos tarifas convenidas ($25.000 y $20.000) quedan bajo el mínimo.
    expect(m.recomendacion).toContain("Minera Paposo");
    expect(m.recomendacion).toContain("28.571");
  });
});
