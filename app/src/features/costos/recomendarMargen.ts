import { EstadoSemaforoMargen } from "./types";
import { UMBRAL_MARGEN_AMARILLO, UMBRAL_MARGEN_VERDE } from "./umbralesMargen";

export interface ContextoRecomendacion {
  margenPorcentaje: number;
  costoDiarioTrabajador: number;
  tarifaMinimaSugerida: number;
  contratosBajoMinimo?: Array<{ razonSocial: string; tarifa: number }>;
  umbralVerde?: number;
  umbralAmarillo?: number;
}

export function obtenerEstadoSemaforo(
  margenPorcentaje: number,
  umbralVerde: number = UMBRAL_MARGEN_VERDE,
  umbralAmarillo: number = UMBRAL_MARGEN_AMARILLO
): EstadoSemaforoMargen {
  if (margenPorcentaje >= umbralVerde) return "verde";
  if (margenPorcentaje >= umbralAmarillo) return "amarillo";
  return "rojo";
}

/**
 * HU-26: Genera una recomendación de negocio clara, humana y sin jerga técnica
 * adaptada a la baja alfabetización digital de la Señora Myriam.
 */
export function generarRecomendacionMargen(ctx: ContextoRecomendacion): string {
  const {
    margenPorcentaje,
    tarifaMinimaSugerida,
    contratosBajoMinimo = [],
    umbralVerde = UMBRAL_MARGEN_VERDE,
    umbralAmarillo = UMBRAL_MARGEN_AMARILLO
  } = ctx;

  if (contratosBajoMinimo.length > 0) {
    const primera = contratosBajoMinimo[0];
    const tarifaFormateada = Math.round(primera.tarifa).toLocaleString("es-CL");
    const sugeridaFormateada = Math.round(tarifaMinimaSugerida).toLocaleString("es-CL");
    return `Atención con ${primera.razonSocial}: Su tarifa convenida ($${tarifaFormateada}) está por debajo de lo necesario para ganar tu ${umbralVerde}% ($${sugeridaFormateada}). Te sugerimos renegociar en la próxima renovación.`;
  }

  if (margenPorcentaje >= umbralVerde) {
    return "¡Excelente noticia! Tu pensión tiene una ganancia saludable. Los pagos de las empresas cubren con holgura los alimentos, el gas y los artículos de aseo.";
  }

  if (margenPorcentaje >= umbralAmarillo) {
    return "Cuidado: La ganancia está un poco justa este período. Los precios de las compras de mercadería han subido. Vigila las compras de carne y verduras para que no se achique tu ganancia.";
  }

  return `¡Alerta importante! La ganancia del mes está muy baja (menos del ${umbralAmarillo}%). El costo de alimentar y alojar a los trabajadores está muy cerca de lo que te pagan. Te recomendamos comprar mercadería por mayor o subir la tarifa convenida.`;
}
