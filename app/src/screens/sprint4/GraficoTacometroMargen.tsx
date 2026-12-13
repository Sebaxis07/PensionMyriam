import { BotonExplicacion } from "../../components/BotonExplicacion";
import {
  TEXTO_SUPUESTOS_MARGEN,
  UMBRAL_MARGEN_AMARILLO,
  UMBRAL_MARGEN_VERDE
} from "../../features/costos/umbralesMargen";

interface GraficoTacometroMargenProps {
  margenPorcentaje: number;
  margenNetoMonto?: number;
  estadoSemaforo: "verde" | "amarillo" | "rojo" | "gris";
  ingresosTotales: number;
  costosTotales: number;
  esProvisional?: boolean;
  etiquetaFechaAlDia?: string;
}

export function GraficoTacometroMargen({
  margenPorcentaje,
  margenNetoMonto,
  estadoSemaforo,
  ingresosTotales,
  costosTotales,
  esProvisional = false,
  etiquetaFechaAlDia
}: GraficoTacometroMargenProps) {
  const estadoEfectivo = esProvisional ? "gris" : estadoSemaforo;
  // Limitar el valor visual entre 0 y 100
  const valorClamped = Math.max(0, Math.min(100, margenPorcentaje));

  // Geometría del tacómetro
  const cx = 110;
  const cy = 96;
  const radio = 70;

  // Conversión polar a cartesiana (y decrece hacia arriba)
  const polarACartesiana = (r: number, anguloDeg: number) => {
    const rad = (anguloDeg * Math.PI) / 180;
    return {
      x: Number((cx + r * Math.cos(rad)).toFixed(2)),
      y: Number((cy - r * Math.sin(rad)).toFixed(2))
    };
  };

  // Generador de comando de arco SVG para semicírculo superior (en sentido horario)
  const crearArco = (r: number, anguloInicio: number, anguloFin: number) => {
    const inicio = polarACartesiana(r, anguloInicio);
    const fin = polarACartesiana(r, anguloFin);
    return `M ${inicio.x} ${inicio.y} A ${r} ${r} 0 0 1 ${fin.x} ${fin.y}`;
  };

  // Los cortes de color se DERIVAN de los mismos umbrales que usa la
  // lógica del semáforo (umbralesMargen.ts). Antes estaban dibujados a
  // mano en 20% y 35% mientras la lógica decidía con 15% y 30%: con un
  // margen de 32% la etiqueta decía "saludable" y la aguja caía sobre
  // el arco amarillo. Ahora es imposible que se desalineen.
  const anguloDePorcentaje = (p: number) => 180 - (Math.max(0, Math.min(100, p)) * 180) / 100;
  const INSET_EXTREMOS = 4; // los extremos no llegan al borde exacto
  const HOLGURA = 2; // separación visual entre un color y el siguiente

  const arcoRojo = crearArco(
    radio,
    anguloDePorcentaje(0) - INSET_EXTREMOS,
    anguloDePorcentaje(UMBRAL_MARGEN_AMARILLO) + HOLGURA
  );
  const arcoAmarillo = crearArco(
    radio,
    anguloDePorcentaje(UMBRAL_MARGEN_AMARILLO) - HOLGURA,
    anguloDePorcentaje(UMBRAL_MARGEN_VERDE) + HOLGURA
  );
  const arcoVerde = crearArco(
    radio,
    anguloDePorcentaje(UMBRAL_MARGEN_VERDE) - HOLGURA,
    anguloDePorcentaje(100) + INSET_EXTREMOS
  );

  // Cálculo del ángulo de la aguja: 0% = 180°, 100% = 0°
  const anguloAgujaDeg = 180 - (valorClamped / 100) * 180;
  const anguloAgujaRad = (anguloAgujaDeg * Math.PI) / 180;

  // Punta de la aguja
  const largoAguja = 56;
  const puntaX = Number((cx + largoAguja * Math.cos(anguloAgujaRad)).toFixed(2));
  const puntaY = Number((cy - largoAguja * Math.sin(anguloAgujaRad)).toFixed(2));

  // Base de la aguja (ancho 4.5px a cada lado)
  const anguloPerp = anguloAgujaRad + Math.PI / 2;
  const base1X = Number((cx + 4.5 * Math.cos(anguloPerp)).toFixed(2));
  const base1Y = Number((cy - 4.5 * Math.sin(anguloPerp)).toFixed(2));
  const base2X = Number((cx - 4.5 * Math.cos(anguloPerp)).toFixed(2));
  const base2Y = Number((cy + 4.5 * Math.sin(anguloPerp)).toFixed(2));

  // Cola trasera de contrapeso
  const colaX = Number((cx - 10 * Math.cos(anguloAgujaRad)).toFixed(2));
  const colaY = Number((cy + 10 * Math.sin(anguloAgujaRad)).toFixed(2));

  const puntosAguja = `${puntaX},${puntaY} ${base1X},${base1Y} ${colaX},${colaY} ${base2X},${base2Y}`;

  const configSemaforo = {
    verde: {
      colorStroke: "#10b981", // Emerald 500
      colorTexto: "text-emerald-700",
      colorBadge: "bg-emerald-100 text-emerald-900 border-emerald-300",
      etiqueta: "Ganancia sana",
      mensaje: "Con estas tarifas y el ritmo actual de compras, el mes cierra con buena holgura."
    },
    amarillo: {
      colorStroke: "#f59e0b", // Amber 500
      colorTexto: "text-amber-700",
      colorBadge: "bg-amber-100 text-amber-900 border-amber-300",
      etiqueta: "Ganancia justa",
      mensaje: "El costo de mercadería subió. Conviene revisar compras de carnes, gas o tarifas."
    },
    rojo: {
      colorStroke: "#ef4444", // Red 500
      colorTexto: "text-red-700",
      colorBadge: "bg-red-100 text-red-900 border-red-300",
      etiqueta: "Ganancia baja",
      mensaje: "Con el ritmo actual el mes cerraría muy apretado. Revisa tus compras y la tarifa del contrato."
    },
    gris: {
      colorStroke: "#a8a29e", // Stone 400
      colorTexto: "text-stone-700",
      colorBadge: "bg-stone-200 text-stone-800 border-stone-400",
      etiqueta: "Provisional",
      mensaje: "Faltan compras recientes para confirmar esta ganancia. Anota tus compras o confirma si esta semana no hubo compras."
    }
  }[estadoEfectivo];

  const gananciaPesos = margenNetoMonto ?? ingresosTotales - costosTotales;
  const signoGanancia = gananciaPesos < 0 ? "-" : "";

  return (
    <div className="ui-operativa flex flex-col items-center justify-between rounded-3xl border border-brand-border/80 bg-brand-card p-5 md:p-6 shadow-card">
      {/* Cabecera limpia */}
      <div className="w-full text-center">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/80">
              Proyección del mes completo
            </span>
            <BotonExplicacion
              titulo="Velocímetro de Ganancia Proyectada"
              queEs={TEXTO_SUPUESTOS_MARGEN}
              comoSeUsa="Muestra cómo cerraría el mes completo si mantienes las tarifas actuales y el mismo ritmo de compras. Sirve para conversar precios con empresas."
              ejemplo={`Zona verde desde ${UMBRAL_MARGEN_VERDE}%, amarilla entre ${UMBRAL_MARGEN_AMARILLO}% y ${UMBRAL_MARGEN_VERDE - 1}%, roja bajo ${UMBRAL_MARGEN_AMARILLO}% (por validar).`}
            />
          </div>
          <span className="text-xs font-bold text-brand-ink/80 bg-brand-sand-deep px-2.5 py-0.5 rounded-full border border-brand-border/60">
            Por validar
          </span>
        </div>
        <h3 className="font-display text-base md:text-lg font-black text-brand-ink mt-1">
          ¿Con estas tarifas, el mes cierra bien?
        </h3>
        <p className="text-sm text-brand-ink/80">
          Ingresos pactados del mes frente al costo proyectado
        </p>
        {etiquetaFechaAlDia && (
          <p className="mt-1 inline-block rounded-full border border-stone-300 bg-stone-100 px-3 py-0.5 text-xs font-bold text-stone-700">
            {etiquetaFechaAlDia}
          </p>
        )}
      </div>

      {/* Tacómetro Instrumentado SVG con aguja limpia y espacio totalmente libre */}
      <div className="relative my-2 w-full max-w-[280px] flex flex-col items-center justify-center">
        <svg role="img" aria-label={`Margen estimado: ${margenPorcentaje} por ciento. Escala orientativa pendiente de validar.`} viewBox="0 0 220 118" className="w-full overflow-visible text-brand-ink">
          {/* Pista base suave */}
          <path
            d="M 38 96 A 72 72 0 0 1 182 96"
            fill="none"
            stroke="currentColor" className="text-brand-border"
            strokeWidth="12"
            strokeLinecap="round"
          />

          {/* Segmento 1: Crítico / Rojo (o gris si Provisional) */}
          <path
            d={arcoRojo}
            fill="none"
            stroke={estadoEfectivo === "gris" ? "#d6d3d1" : "#ef4444"}
            strokeWidth="10"
            strokeLinecap="round"
          />

          {/* Segmento 2: Precaución / Amarillo (o gris si Provisional) */}
          <path
            d={arcoAmarillo}
            fill="none"
            stroke={estadoEfectivo === "gris" ? "#a8a29e" : "#f59e0b"}
            strokeWidth="10"
            strokeLinecap="round"
          />

          {/* Segmento 3: Saludable / Verde (o gris si Provisional) */}
          <path
            d={arcoVerde}
            fill="none"
            stroke={estadoEfectivo === "gris" ? "#d6d3d1" : "#10b981"}
            strokeWidth="10"
            strokeLinecap="round"
          />

          {/* Ticks y Marcas de escala en los extremos */}
          <text x="26" y="108" textAnchor="middle" className="text-xs font-bold fill-brand-muted">
            0%
          </text>
          <text x="194" y="108" textAnchor="middle" className="text-xs font-bold fill-brand-muted">
            100%
          </text>

          {/* Aguja indicadora cónica estilizada tipo instrumento */}
          <g className="transition-all duration-700 ease-out">
            {/* Polígono estilizado de la aguja */}
            <polygon
              points={puntosAguja}
              fill="currentColor"
              className="drop-shadow-sm"
            />
            {/* Casquillo central (pivote) */}
            <circle cx={cx} cy={cy} r="8" fill="#1e293b" />
            <circle cx={cx} cy={cy} r="3.5" fill="currentColor" className="text-brand-card" />
          </g>
        </svg>

        {/* Marcador de meta 35% como etiqueta flotante sutil */}
        <div className="relative mt-2 text-xs font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 shadow-sm pointer-events-none">
          Referencia {UMBRAL_MARGEN_VERDE}% · Por validar
        </div>
      </div>

      {/* Lectura Digital Destacada: siempre el porcentaje junto a los pesos */}
      <div className="text-center my-1">
        <div className="flex flex-wrap items-baseline justify-center gap-2">
          <span
            className={`font-display text-4xl md:text-5xl font-black tracking-tight ${configSemaforo.colorTexto} leading-none`}
          >
            {margenPorcentaje}%
          </span>
          <span className="font-display text-lg font-black text-brand-ink">
            ({signoGanancia}${Math.abs(gananciaPesos).toLocaleString("es-CL")})
          </span>
        </div>
        <p className="text-sm text-brand-ink/80 font-medium mt-1">
          Ganancia proyectada del mes completo
        </p>
      </div>

      {/* Insignia / Estado dinámico con explicación */}
      <div className="mt-2 w-full text-center">
        <span
          className={`inline-block px-3.5 py-1 text-sm font-black rounded-full border ${configSemaforo.colorBadge}`}
        >
          {configSemaforo.etiqueta}
        </span>
        <p className="text-sm text-brand-ink/90 mt-2 px-2 leading-relaxed">
          {configSemaforo.mensaje}
        </p>
      </div>

      {/* Datos clave de apoyo financiero (mismo corte: mes completo) */}
      <div className="mt-4 grid grid-cols-2 gap-2 w-full pt-3 border-t border-brand-border/60 text-sm">
        <div className="text-center p-2.5 rounded-xl bg-brand-sand-deep border border-brand-border/50">
          <span className="text-xs font-semibold text-brand-ink/80 block uppercase">
            Ingresos del mes
          </span>
          <span className="font-display text-sm font-bold text-brand-ink block mt-0.5">
            ${ingresosTotales.toLocaleString("es-CL")}
          </span>
        </div>
        <div className="text-center p-2.5 rounded-xl bg-brand-sand-deep border border-brand-border/50">
          <span className="text-xs font-semibold text-brand-ink/80 block uppercase">
            Costo proyectado
          </span>
          <span className="font-display text-sm font-bold text-brand-terracotta-deep block mt-0.5">
            ${costosTotales.toLocaleString("es-CL")}
          </span>
        </div>
      </div>
    </div>
  );
}
