// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { MetricasMargen } from "../../features/costos/types";
import { TEXTO_SUPUESTOS_MARGEN } from "../../features/costos/umbralesMargen";
import { TarjetaGananciaMes } from "./TarjetaGananciaMes";
import { TarjetaCostoRacion } from "./TarjetaCostoRacion";
import { TarjetaDespensaEstimada } from "./TarjetaDespensaEstimada";
import { TarjetaTarifaSugerida } from "./TarjetaTarifaSugerida";
import { GraficoTacometroMargen } from "./GraficoTacometroMargen";

vi.mock("../../features/costos/useMargenProyectado", () => ({
  useMargenProyectado: vi.fn()
}));

import { AvisoCoberturaEncargada } from "./AvisoCoberturaEncargada";

const METRICAS_BASE: MetricasMargen = {
  ingresosTotales: 18000000,
  costosTotales: 9000000,
  margenNetoMonto: 9000000,
  margenPorcentaje: 50,
  estadoSemaforo: "verde",
  costoDiarioTrabajador: 10000,
  tarifaMinimaSugerida: 14286,
  totalComprasPeriodo: 8,
  recomendacion: "Minera Norte paga $13.000/día, por debajo de la tarifa mínima sugerida de $14.286.",

  ingresosDevengados: 6000000,
  comprasALaFecha: 3500000,
  diasTranscurridos: 10,
  totalDiasMes: 30,
  personasDiaMes: 900,
  personasDiaHastaHoy: 300,
  costoDiarioEsEstimado: false,

  costoPorRacion: 2500,
  racionesCompradas: 600,
  racionesServidas: 400,
  camasNocheServidas: 250,
  stockRacionesEstimado: 200,
  valorStockEstimado: 500000,
  costoServido: 1000000,
  racionesPorDia: 40,
  coberturaDias: 5,
  hayDescuadreStock: false,
  confiabilidadCostoRacion: "buena",
  porcentajeComprasConRendimiento: 0.85,

  costoNoRacionALaFecha: 500000,
  costoRealALaFecha: 1500000,
  margenRealMonto: 4500000,
  margenRealPorcentaje: 75,
  margenRealDisponible: true,
  estadoSemaforoReal: "verde"
};

describe("EP-04 UI — TarjetaGananciaMes (los dos márgenes separados)", () => {
  afterEach(() => cleanup());

  it("muestra por defecto el margen real a la fecha con porcentaje y pesos, nunca solo %", () => {
    render(<TarjetaGananciaMes metricas={METRICAS_BASE} />);

    expect(screen.getByText(/¿Cómo va la ganancia este mes\?/i)).toBeInTheDocument();
    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByText("$4.500.000")).toBeInTheDocument();
    expect(screen.getByText("$6.000.000")).toBeInTheDocument();
    expect(screen.getByText("$1.500.000")).toBeInTheDocument();
    expect(screen.getAllByText(/Por validar/i).length).toBeGreaterThanOrEqual(1);
    // Nunca mezcla ingresosTotales ($18.000.000) con comprasALaFecha ($3.500.000)
    expect(screen.queryByText("$3.500.000")).not.toBeInTheDocument();
  });

  it("permite alternar al margen proyectado del mes completo sin mezclar cortes", () => {
    render(<TarjetaGananciaMes metricas={METRICAS_BASE} />);

    fireEvent.click(screen.getByRole("button", { name: /Mes completo/i }));

    expect(screen.getByText(/¿Con estas tarifas, el mes cierra bien\?/i)).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByText("$18.000.000")).toBeInTheDocument();
    expect(screen.getAllByText("$9.000.000").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText("$3.500.000")).not.toBeInTheDocument();
  });

  it("cuando margenRealDisponible es false muestra mensaje de inicio de mes y nunca 0%", () => {
    render(
      <TarjetaGananciaMes
        metricas={{
          ...METRICAS_BASE,
          margenRealDisponible: false,
          margenRealPorcentaje: 0,
          ingresosDevengados: 0
        }}
      />
    );

    expect(
      screen.getByText(/Recién empieza el mes, aún no hay nada que calcular/i)
    ).toBeInTheDocument();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
  });

  it("muestra nota conservadora cuando confiabilidadCostoRacion es sin_datos", () => {
    render(
      <TarjetaGananciaMes
        metricas={{ ...METRICAS_BASE, confiabilidadCostoRacion: "sin_datos" }}
      />
    );

    expect(
      screen.getByText(/Este número es conservador: no has anotado cuántas raciones rinde/i)
    ).toBeInTheDocument();
  });

  it("muestra porcentaje de compras con rendimiento cuando confiabilidad es parcial", () => {
    render(
      <TarjetaGananciaMes
        metricas={{
          ...METRICAS_BASE,
          confiabilidadCostoRacion: "parcial",
          porcentajeComprasConRendimiento: 0.35
        }}
      />
    );

    expect(
      screen.getByText(/Solo 35% de tus compras dice cuántas raciones rinde/i)
    ).toBeInTheDocument();
  });

  it("expone TEXTO_SUPUESTOS_MARGEN al tocar el botón de explicación", () => {
    render(<TarjetaGananciaMes metricas={METRICAS_BASE} />);
    fireEvent.click(screen.getByRole("button", { name: /Explicación de Ganancia del mes/i }));
    expect(screen.getByText(TEXTO_SUPUESTOS_MARGEN)).toBeInTheDocument();
  });
});

describe("EP-04 UI — TarjetaCostoRacion", () => {
  afterEach(() => cleanup());

  it("muestra costo por plato, platos servidos, comprados y valor de lo servido", () => {
    render(<TarjetaCostoRacion metricas={METRICAS_BASE} />);

    expect(screen.getAllByText(/\$2\.500/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/400 platos/i)).toBeInTheDocument();
    expect(screen.getByText("600")).toBeInTheDocument();
    expect(screen.getByText("$1.000.000")).toBeInTheDocument();
  });

  it("en estado vacío (costoPorRacion === 0) nunca muestra $0 y enlaza a anotar rendimiento", () => {
    const onAbrir = vi.fn();
    render(
      <TarjetaCostoRacion
        metricas={{ ...METRICAS_BASE, costoPorRacion: 0, racionesCompradas: 0 }}
        onAbrirCompraConRendimiento={onAbrir}
      />
    );

    expect(screen.queryByText("$0")).not.toBeInTheDocument();
    expect(
      screen.getByText(/Para saber cuánto te cuesta cada plato, anota en tus compras/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Anotar compra con rendimiento/i }));
    expect(onAbrir).toHaveBeenCalledTimes(1);
  });
});

describe("EP-04 UI — TarjetaDespensaEstimada", () => {
  afterEach(() => cleanup());

  it("prioridad 1: cuando faltan compras nunca muestra raciones negativas ni alarma roja", () => {
    render(
      <TarjetaDespensaEstimada
        metricas={{
          ...METRICAS_BASE,
          hayDescuadreStock: true,
          stockRacionesEstimado: -18,
          coberturaDias: -0.5
        }}
      />
    );

    expect(
      screen.getByText("Se sirvió más de lo que se registró como comprado")
    ).toBeInTheDocument();
    expect(screen.queryByText("-18 raciones")).not.toBeInTheDocument();
    expect(
      screen.getByText(/Es una estimación a partir de lo que anotaste, no un conteo de la despensa/i)
    ).toBeInTheDocument();
  });

  it("prioridad 2: con coberturaDias null no dice 0 días", () => {
    render(
      <TarjetaDespensaEstimada
        metricas={{
          ...METRICAS_BASE,
          hayDescuadreStock: false,
          coberturaDias: null,
          racionesPorDia: 0
        }}
      />
    );

    expect(
      screen.getByText(/Todavía no hay suficiente consumo registrado para estimar cuántos días alcanza/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/0 días/i)).not.toBeInTheDocument();
  });

  it("prioridad 3: con coberturaDias < 3 muestra aviso de cobertura baja", () => {
    render(
      <TarjetaDespensaEstimada
        metricas={{
          ...METRICAS_BASE,
          hayDescuadreStock: false,
          coberturaDias: 2.1
        }}
      />
    );

    expect(
      screen.getByText(/La despensa alcanzaría unos 2\.1 días al ritmo de esta semana/i)
    ).toBeInTheDocument();
  });

  it("prioridad 4: normal muestra raciones, valor, días y ritmo sin alarma", () => {
    render(<TarjetaDespensaEstimada metricas={METRICAS_BASE} />);

    expect(screen.getByText("200 raciones")).toBeInTheDocument();
    expect(screen.getByText("~5 días")).toBeInTheDocument();
    expect(screen.getByText("40 platos/día")).toBeInTheDocument();
  });
});

describe("EP-04 UI — TarjetaTarifaSugerida y Velocímetro", () => {
  afterEach(() => cleanup());

  it("muestra recomendacion y avisa cuando costoDiarioEsEstimado es true (sin etiqueta Por validar)", () => {
    render(
      <TarjetaTarifaSugerida
        metricas={{ ...METRICAS_BASE, costoDiarioEsEstimado: true }}
      />
    );

    expect(screen.getByText(METRICAS_BASE.recomendacion)).toBeInTheDocument();
    expect(
      screen.getByText(/Todavía no hay consumos suficientes este mes, así que esto usa un valor de referencia/i)
    ).toBeInTheDocument();
    expect(screen.getByText("$14.286")).toBeInTheDocument();
    expect(screen.queryByText(/Por validar/i)).not.toBeInTheDocument();
  });

  it("GraficoTacometroMargen muestra pesos proyectados, etiqueta Por validar y sin rotular Compras Insumos", () => {
    render(
      <GraficoTacometroMargen
        margenPorcentaje={50}
        margenNetoMonto={9000000}
        estadoSemaforo="verde"
        ingresosTotales={18000000}
        costosTotales={9000000}
      />
    );

    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByText("($9.000.000)")).toBeInTheDocument();
    expect(screen.getByText("Costo proyectado")).toBeInTheDocument();
    expect(screen.queryByText(/Compras Insumos/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Por validar/i).length).toBeGreaterThanOrEqual(1);
  });
});

describe("EP-04 UI — AvisoCoberturaEncargada (Sección 6)", () => {
  afterEach(() => cleanup());

  it("muestra solo el aviso sin ninguna cifra de dinero cuando cobertura < 3", () => {
    const { container } = render(
      <AvisoCoberturaEncargada
        datosPrueba={{
          racionesCompradas: 100,
          hayDescuadreStock: false,
          coberturaDias: 2
        }}
      />
    );

    expect(
      screen.getByText("Queda poca mercadería según lo anotado. Avísale a María.")
    ).toBeInTheDocument();
    expect(container.textContent).not.toContain("$");
    expect(container.textContent).not.toContain("%");
  });

  it("se dispara cuando hay descuadre con racionesCompradas > 0", () => {
    render(
      <AvisoCoberturaEncargada
        datosPrueba={{
          racionesCompradas: 50,
          hayDescuadreStock: true,
          coberturaDias: -1
        }}
      />
    );

    expect(
      screen.getByText("Queda poca mercadería según lo anotado. Avísale a María.")
    ).toBeInTheDocument();
  });

  it("no genera falsa alarma si racionesCompradas es 0 (tabla compra_insumo vacía en rol encargada)", () => {
    const { container } = render(
      <AvisoCoberturaEncargada
        datosPrueba={{
          racionesCompradas: 0,
          hayDescuadreStock: true,
          coberturaDias: -2
        }}
      />
    );

    expect(container.firstChild).toBeNull();
  });

  it("no se muestra cuando la cobertura es normal (>= 3 días)", () => {
    const { container } = render(
      <AvisoCoberturaEncargada
        datosPrueba={{
          racionesCompradas: 300,
          hayDescuadreStock: false,
          coberturaDias: 6
        }}
      />
    );

    expect(container.firstChild).toBeNull();
  });
});
