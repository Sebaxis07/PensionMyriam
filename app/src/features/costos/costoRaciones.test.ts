import { describe, it, expect } from "vitest";
import {
  calcularCostoPorRacion,
  calcularStockRaciones,
  calcularCoberturaDias,
  calcularMetricasRaciones,
  calcularVarianzaConteo
} from "./costoRaciones";

describe("Capa A — costo por ración", () => {
  it("divide la plata gastada por las raciones que rinde esa mercadería", () => {
    // $300.000 de mercadería que rinde 200 raciones = $1.500 por ración.
    expect(calcularCostoPorRacion(300000, 200)).toBe(1500);
  });

  it("no divide por cero cuando ninguna compra declaró rendimiento", () => {
    expect(calcularCostoPorRacion(300000, 0)).toBe(0);
  });

  it("deja el costo en pesos enteros (no hay medio peso en caja)", () => {
    // 100000 / 3 = 33333,33...
    expect(calcularCostoPorRacion(100000, 3)).toBe(33333);
  });

  it("solo considera las compras con rendimiento declarado, no el gasto total", () => {
    // Si se sumara el gas y el aseo al numerador sin que aporten
    // raciones al denominador, cada ración se vería más cara de lo que
    // es. Acá entran solo los $300.000 de comida.
    const metricas = calcularMetricasRaciones({
      montoComprasConRendimiento: 300000,
      racionesCompradas: 200,
      montoComprasTotal: 450000, // los otros $150.000 son gas y aseo
      racionesServidas: 150,
      diasTranscurridos: 10
    });
    expect(metricas.costoPorRacion).toBe(1500);
    expect(metricas.porcentajeComprasConRendimiento).toBe(0.67);
  });
});

describe("Capa A — stock estimado en raciones", () => {
  it("resta del libro de consumos lo que las compras habían sumado", () => {
    expect(calcularStockRaciones(200, 150)).toBe(50);
  });

  it("deja el stock negativo visible en vez de recortarlo a cero", () => {
    // Se sirvió más de lo comprado: o falta anotar una compra o el
    // rendimiento quedó mal estimado. Es un aviso, no un error, y
    // esconderlo con un Math.max(0, ...) borraría justo la señal útil.
    const metricas = calcularMetricasRaciones({
      montoComprasConRendimiento: 150000,
      racionesCompradas: 100,
      montoComprasTotal: 150000,
      racionesServidas: 130,
      diasTranscurridos: 10
    });
    expect(metricas.stockRacionesEstimado).toBe(-30);
    expect(metricas.hayDescuadreStock).toBe(true);
  });

  it("no marca descuadre cuando el stock alcanza justo", () => {
    const metricas = calcularMetricasRaciones({
      montoComprasConRendimiento: 150000,
      racionesCompradas: 100,
      montoComprasTotal: 150000,
      racionesServidas: 100,
      diasTranscurridos: 10
    });
    expect(metricas.stockRacionesEstimado).toBe(0);
    expect(metricas.hayDescuadreStock).toBe(false);
  });
});

describe("Capa A — cobertura en días", () => {
  it("estima cuántos días alcanza la despensa al ritmo observado", () => {
    // 150 raciones servidas en 10 días = 15 por día. 50 de stock => 3,3 días.
    const metricas = calcularMetricasRaciones({
      montoComprasConRendimiento: 300000,
      racionesCompradas: 200,
      montoComprasTotal: 300000,
      racionesServidas: 150,
      diasTranscurridos: 10
    });
    expect(metricas.racionesPorDia).toBe(15);
    expect(metricas.coberturaDias).toBe(3.3);
  });

  it("devuelve null, no cero, cuando todavía no hay ritmo de consumo", () => {
    // "No se puede estimar todavía" y "alcanza para 0 días" son dos
    // mensajes distintos en pantalla.
    expect(calcularCoberturaDias(50, 0)).toBeNull();
  });
});

describe("Capa A — confiabilidad del costo por ración", () => {
  it("marca sin_datos cuando ninguna compra trae rendimiento", () => {
    const metricas = calcularMetricasRaciones({
      montoComprasConRendimiento: 0,
      racionesCompradas: 0,
      montoComprasTotal: 400000,
      racionesServidas: 120,
      diasTranscurridos: 8
    });
    expect(metricas.confiabilidad).toBe("sin_datos");
    expect(metricas.costoPorRacion).toBe(0);
    expect(metricas.costoServido).toBe(0);
  });

  it("marca parcial cuando menos de la mitad del gasto trae rendimiento", () => {
    const metricas = calcularMetricasRaciones({
      montoComprasConRendimiento: 100000,
      racionesCompradas: 80,
      montoComprasTotal: 400000, // solo el 25% del gasto
      racionesServidas: 60,
      diasTranscurridos: 8
    });
    expect(metricas.confiabilidad).toBe("parcial");
  });

  it("marca buena cuando la mayor parte del gasto trae rendimiento", () => {
    const metricas = calcularMetricasRaciones({
      montoComprasConRendimiento: 320000,
      racionesCompradas: 200,
      montoComprasTotal: 400000, // el 80% del gasto
      racionesServidas: 150,
      diasTranscurridos: 8
    });
    expect(metricas.confiabilidad).toBe("buena");
  });
});

describe("Capa A — costo de lo servido y stock valorizado", () => {
  it("valoriza las raciones servidas al costo por ración", () => {
    const metricas = calcularMetricasRaciones({
      montoComprasConRendimiento: 300000,
      racionesCompradas: 200,
      montoComprasTotal: 300000,
      racionesServidas: 150,
      diasTranscurridos: 10
    });
    expect(metricas.costoServido).toBe(225000); // 150 × 1500
    expect(metricas.valorStockEstimado).toBe(75000); // 50 × 1500
  });

  it("lo servido más lo que queda en despensa cuadra con lo comprado", () => {
    // Sin conteo físico, esta igualdad SIEMPRE se cumple por
    // construcción: la diferencia entre comprado y servido es, por
    // definición, el stock estimado. Por eso la varianza real necesita
    // el conteo de la Fase 2 — este test deja esa limitación escrita.
    const metricas = calcularMetricasRaciones({
      montoComprasConRendimiento: 300000,
      racionesCompradas: 200,
      montoComprasTotal: 300000,
      racionesServidas: 150,
      diasTranscurridos: 10
    });
    expect(metricas.costoServido + metricas.valorStockEstimado).toBe(300000);
  });
});

describe("Fase 2 — varianza contra conteo físico", () => {
  it("calcula el costo real con inventario y lo compara con el teórico", () => {
    // Despensa inicial $80.000 + compras $300.000 − despensa final
    // $60.000 = $320.000 de costo real. Lo servido valorizado fue
    // $300.000 => faltan $20.000 (merma o consumo sin registrar).
    const varianza = calcularVarianzaConteo({
      inventarioInicial: 80000,
      compras: 300000,
      inventarioFinal: 60000,
      costoServido: 300000
    });
    expect(varianza.costoReal).toBe(320000);
    expect(varianza.costoTeorico).toBe(300000);
    expect(varianza.varianzaMonto).toBe(20000);
    expect(varianza.varianzaPorcentaje).toBe(6.7);
  });

  it("una varianza negativa indica error de conteo o de rendimiento, no ganancia", () => {
    const varianza = calcularVarianzaConteo({
      inventarioInicial: 50000,
      compras: 200000,
      inventarioFinal: 90000,
      costoServido: 200000
    });
    expect(varianza.varianzaMonto).toBe(-40000);
  });

  it("no divide por cero cuando no se sirvió nada en el período", () => {
    const varianza = calcularVarianzaConteo({
      inventarioInicial: 0,
      compras: 100000,
      inventarioFinal: 100000,
      costoServido: 0
    });
    expect(varianza.varianzaMonto).toBe(0);
    expect(varianza.varianzaPorcentaje).toBeNull();
  });
});
