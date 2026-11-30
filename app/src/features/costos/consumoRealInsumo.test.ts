import { describe, it, expect } from "vitest";
import {
  calcularConsumoReal,
  calcularRendimientoReal,
  calcularCostoRealMedido,
  ConteoDeInsumo
} from "./consumoRealInsumo";

/**
 * ESCENARIO BASE — dos conteos a 7 días, contado el mismo día.
 *
 * Carne (PMP $6.000/kg):
 *   conteo anterior 10 kg + compras 40 kg − conteo actual 8 kg = 42 kg
 *   costo medido = 42 × $6.000 = $252.000
 * Arroz (PMP $1.200/kg):
 *   conteo anterior 20 kg + compras 30 kg − conteo actual 15 kg = 35 kg
 *   costo medido = 35 × $1.200 = $42.000
 *
 * Costo medido total = $294.000
 * Gasto en comida del período = $420.000; lo contado son
 * $240.000 + $36.000 = $276.000 → cobertura 0,66 (sobre el umbral 0,6)
 *
 * Raciones servidas en la ventana = 300
 * Costo medido por ración = 294.000 ÷ 300 = $980
 * Costo estimado comparable = 300 × $1.400 × 0,66 = $277.200
 * Varianza = 294.000 − 277.200 = $16.800 → 6,1% (amarillo)
 */
function insumosBase(): ConteoDeInsumo[] {
  return [
    {
      insumoId: "11111111-1111-1111-1111-111111111111",
      nombre: "Carne de vacuno",
      unidad: "kg",
      costoPromedio: 6000,
      fechaAnterior: "2026-11-10",
      cantidadAnterior: 10,
      fechaActual: "2026-11-17",
      cantidadActual: 8,
      comprasPeriodo: 40,
      montoComprasPeriodo: 240000,
      rendimientoDeclaradoPeriodo: 160 // 4 raciones por kg declaradas
    },
    {
      insumoId: "22222222-2222-2222-2222-222222222222",
      nombre: "Arroz",
      unidad: "kg",
      costoPromedio: 1200,
      fechaAnterior: "2026-11-10",
      cantidadAnterior: 20,
      fechaActual: "2026-11-17",
      cantidadActual: 15,
      comprasPeriodo: 30,
      montoComprasPeriodo: 36000,
      rendimientoDeclaradoPeriodo: 300 // 10 raciones por kg declaradas
    }
  ];
}

describe("4.7(a) — consumo real entre dos conteos", () => {
  it("suma las compras del período y resta lo que quedó", () => {
    expect(calcularConsumoReal(10, 40, 8)).toBe(42);
  });

  it("da cero cuando no se consumió nada", () => {
    expect(calcularConsumoReal(10, 0, 10)).toBe(0);
  });

  it("devuelve negativo cuando el conteo nuevo es imposible, en vez de recortar", () => {
    // Quedó más de lo que podía haber: falta anotar una compra o alguien
    // contó mal. Recortarlo a cero borraría justo la señal.
    expect(calcularConsumoReal(10, 5, 30)).toBe(-15);
  });
});

describe("4.7(d) — rendimiento real", () => {
  it("calcula raciones por unidad consumida", () => {
    // 300 raciones con 42 kg = 7,14 raciones por kg.
    expect(calcularRendimientoReal(300, 42)).toBe(7.14);
  });

  it("devuelve null si no se consumió nada medible", () => {
    expect(calcularRendimientoReal(300, 0)).toBeNull();
    expect(calcularRendimientoReal(300, -5)).toBeNull();
  });
});

describe("4.7(b)(c)(e) — costo medido, costo por ración y varianza", () => {
  it("reproduce el escenario base completo contra el cálculo manual", () => {
    const r = calcularCostoRealMedido({
      insumos: insumosBase(),
      racionesServidasPeriodo: 300,
      costoEstimadoPorRacion: 1400,
      montoComidaPeriodo: 420000
    });

    expect(r.insumosMedidos).toBe(2);
    expect(r.insumosPendientes).toBe(0);
    expect(r.ventanaDesde).toBe("2026-11-10");
    expect(r.ventanaHasta).toBe("2026-11-17");
    expect(r.ventanasDesalineadas).toBe(false);

    expect(r.mediciones[0].consumoReal).toBe(42);
    expect(r.mediciones[0].costoRealMedido).toBe(252000);
    expect(r.mediciones[0].rendimientoDeclarado).toBe(4);
    expect(r.mediciones[1].consumoReal).toBe(35);
    expect(r.mediciones[1].costoRealMedido).toBe(42000);

    expect(r.costoRealMedidoTotal).toBe(294000);
    expect(r.costoRealPorRacion).toBe(980);
    expect(r.coberturaGasto).toBe(0.66);
    expect(r.costoEstimadoComparable).toBe(277200);

    expect(r.varianza).not.toBeNull();
    expect(r.varianza!.costoReal).toBe(294000);
    expect(r.varianza!.varianzaMonto).toBe(16800);
    expect(r.varianza!.varianzaPorcentaje).toBe(6.1);
    expect(r.estadoVarianza).toBe("amarillo");
  });

  it("el costo real de la varianza coincide con la suma de los costos medidos", () => {
    // Los tres términos (inicial, compras, final) se valorizan al mismo
    // PMP, así que no puede haber diferencia entre las dos formas de
    // calcularlo. Si este test falla, una de las dos derivó.
    const r = calcularCostoRealMedido({
      insumos: insumosBase(),
      racionesServidasPeriodo: 300,
      costoEstimadoPorRacion: 1400,
      montoComidaPeriodo: 420000
    });
    expect(r.varianza!.costoReal).toBe(r.costoRealMedidoTotal);
  });

  it("marca verde cuando lo medido coincide con lo estimado", () => {
    const r = calcularCostoRealMedido({
      insumos: insumosBase(),
      racionesServidasPeriodo: 300,
      // 294.000 ÷ (300 × 0,66) = 1.484,8 → estimado comparable ≈ medido
      costoEstimadoPorRacion: 1485,
      montoComidaPeriodo: 420000
    });
    expect(r.estadoVarianza).toBe("verde");
    expect(r.mensaje).toContain("coincide");
  });

  it("marca rojo y explica merma cuando se gastó mucho más de lo estimado", () => {
    const r = calcularCostoRealMedido({
      insumos: insumosBase(),
      racionesServidasPeriodo: 300,
      costoEstimadoPorRacion: 1000, // estimado comparable = 198.000
      montoComidaPeriodo: 420000
    });
    expect(r.varianza!.varianzaMonto).toBe(96000);
    expect(r.estadoVarianza).toBe("rojo");
    expect(r.mensaje).toContain("merma");
  });

  it("explica el caso inverso sin llamarlo ganancia", () => {
    const r = calcularCostoRealMedido({
      insumos: insumosBase(),
      racionesServidasPeriodo: 300,
      costoEstimadoPorRacion: 2500, // estimado comparable = 495.000
      montoComidaPeriodo: 420000
    });
    expect(r.varianza!.varianzaMonto).toBeLessThan(0);
    expect(r.mensaje).toContain("error de conteo");
  });
});

describe("Conteo parcial: no se muestra varianza sin cobertura suficiente", () => {
  it("calcula el costo medido pero oculta la varianza bajo el umbral", () => {
    const r = calcularCostoRealMedido({
      insumos: insumosBase(),
      racionesServidasPeriodo: 300,
      costoEstimadoPorRacion: 1400,
      // Mismo conteo, pero el gasto en comida fue mucho mayor: lo
      // contado cubre solo el 28%.
      montoComidaPeriodo: 1000000
    });
    expect(r.coberturaGasto).toBe(0.28);
    expect(r.varianza).toBeNull();
    expect(r.costoRealMedidoTotal).toBe(294000); // el costo medido sí se calcula
    expect(r.mensaje).toContain("Conteo parcial");
    expect(r.mensaje).toContain("28%");
  });

  it("respeta un umbral distinto si la clienta define otro", () => {
    const r = calcularCostoRealMedido({
      insumos: insumosBase(),
      racionesServidasPeriodo: 300,
      costoEstimadoPorRacion: 1400,
      montoComidaPeriodo: 1000000,
      umbralCobertura: 0.25 // bajo este umbral, 0,28 ya alcanza
    });
    expect(r.varianza).not.toBeNull();
  });
});

describe("Un solo conteo: falta el segundo para medir", () => {
  it("no calcula consumo y lo dice sin mostrar ceros como dato", () => {
    const insumos = insumosBase().map((i) => ({
      ...i,
      fechaAnterior: null,
      cantidadAnterior: null
    }));

    const r = calcularCostoRealMedido({
      insumos,
      racionesServidasPeriodo: 300,
      costoEstimadoPorRacion: 1400,
      montoComidaPeriodo: 420000
    });

    expect(r.insumosMedidos).toBe(0);
    expect(r.insumosPendientes).toBe(2);
    expect(r.varianza).toBeNull();
    expect(r.ventanaDesde).toBeNull();
    expect(r.mensaje).toContain("Falta un conteo más");
  });

  it("mide los insumos que sí tienen dos conteos y deja pendientes los otros", () => {
    const insumos = insumosBase();
    insumos[1] = { ...insumos[1], fechaAnterior: null, cantidadAnterior: null };

    const r = calcularCostoRealMedido({
      insumos,
      racionesServidasPeriodo: 300,
      costoEstimadoPorRacion: 1400,
      montoComidaPeriodo: 420000
    });

    expect(r.insumosMedidos).toBe(1);
    expect(r.insumosPendientes).toBe(1);
    expect(r.costoRealMedidoTotal).toBe(252000); // solo la carne
  });
});

describe("Avisos de calidad del dato", () => {
  it("avisa cuando un conteo es inconsistente y no muestra la varianza como firme", () => {
    const insumos = insumosBase();
    insumos[0] = { ...insumos[0], cantidadActual: 80 }; // más de lo posible

    const r = calcularCostoRealMedido({
      insumos,
      racionesServidasPeriodo: 300,
      costoEstimadoPorRacion: 1400,
      montoComidaPeriodo: 420000
    });

    expect(r.mediciones[0].hayInconsistencia).toBe(true);
    expect(r.mensaje).toContain("más alto de lo posible");
  });

  it("avisa cuando los conteos no se hicieron todos el mismo día", () => {
    const insumos = insumosBase();
    insumos[1] = { ...insumos[1], fechaActual: "2026-11-21" }; // 4 días después

    const r = calcularCostoRealMedido({
      insumos,
      racionesServidasPeriodo: 300,
      costoEstimadoPorRacion: 1400,
      montoComidaPeriodo: 420000
    });

    expect(r.ventanasDesalineadas).toBe(true);
    expect(r.mensaje).toContain("mismo día");
  });

  it("tolera un día de desfase sin alarmar", () => {
    const insumos = insumosBase();
    insumos[1] = { ...insumos[1], fechaActual: "2026-11-18" };

    const r = calcularCostoRealMedido({
      insumos,
      racionesServidasPeriodo: 300,
      costoEstimadoPorRacion: 1400,
      montoComidaPeriodo: 420000
    });

    expect(r.ventanasDesalineadas).toBe(false);
  });

  it("no revienta cuando la lista de conteo está vacía", () => {
    const r = calcularCostoRealMedido({
      insumos: [],
      racionesServidasPeriodo: 0,
      costoEstimadoPorRacion: 0,
      montoComidaPeriodo: 0
    });
    expect(r.insumosMedidos).toBe(0);
    expect(r.coberturaGasto).toBe(0);
    expect(r.costoRealPorRacion).toBe(0);
    expect(r.mensaje).toContain("Todavía no hay insumos elegidos");
  });

  it("devuelve costos en cero cuando no hay PMP (celular de la Encargada)", () => {
    // Su celular no recibe `insumo`, así que costoPromedio llega en 0.
    // El cálculo no debe romperse: simplemente no hay plata que mostrar.
    const insumos = insumosBase().map((i) => ({ ...i, costoPromedio: 0 }));
    const r = calcularCostoRealMedido({
      insumos,
      racionesServidasPeriodo: 300,
      costoEstimadoPorRacion: 0,
      montoComidaPeriodo: 0
    });
    expect(r.costoRealMedidoTotal).toBe(0);
    expect(r.varianza).toBeNull();
    // Las cantidades consumidas SÍ se calculan: no dependen del precio.
    expect(r.mediciones[0].consumoReal).toBe(42);
  });
});
