/**
 * Cortes de tiempo del margen: el mes de negocio y los días que cada
 * contrato estuvo activo dentro de una ventana.
 *
 * Vive aparte del hook para poder probarse sin PowerSync: estas dos
 * funciones son aritmética de calendario pura y son las que deciden si
 * los ingresos y los costos se comparan al mismo corte o no.
 */

import { mesHoySantiago, fechaHoySantiago, diferenciaDiasYMD } from "../../lib/fechaNegocio";

export interface RangoMes {
  /** "YYYY-MM-01" */
  primerDia: string;
  /** Último día del mes, "YYYY-MM-28..31" */
  ultimoDia: string;
  /** Hoy, recortado para que nunca salga del mes que se está mirando. */
  hoyEnMes: string;
  totalDiasMes: number;
  /** Días del mes ya transcurridos, contando hoy (1 el día 1). */
  diasTranscurridos: number;
}

/**
 * Rango del mes de negocio actual, en Santiago (nunca en la zona del
 * dispositivo: un teléfono en UTC daría el mes equivocado la noche del
 * día 1 o del último día).
 */
export function obtenerRangoMesActual(hoyOverride?: string): RangoMes {
  const hoy = hoyOverride ?? fechaHoySantiago();
  const mesStr = hoyOverride ? hoyOverride.slice(0, 7) : mesHoySantiago();
  const [y, m] = mesStr.split("-").map(Number);
  const primerDia = `${mesStr}-01`;
  const ultimoDiaNum = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ultimoDia = `${mesStr}-${String(ultimoDiaNum).padStart(2, "0")}`;
  const hoyEnMes = hoy < primerDia ? primerDia : hoy > ultimoDia ? ultimoDia : hoy;
  return {
    primerDia,
    ultimoDia,
    hoyEnMes,
    totalDiasMes: ultimoDiaNum,
    diasTranscurridos: diferenciaDiasYMD(primerDia, hoyEnMes) + 1
  };
}

/**
 * Días que un contrato estuvo activo dentro de la ventana [desde, hasta],
 * ambos extremos incluidos.
 *
 * Devuelve 0 cuando el contrato todavía no empieza dentro de esa
 * ventana. La versión anterior forzaba `Math.max(1, ...)`, así que un
 * contrato que arranca el día 25 aportaba un día de ingreso cuando se
 * miraba el corte "hasta hoy" el día 10 — y, peor, su headcount
 * completo se multiplicaba por TODOS los días del mes para repartir los
 * costos, inflando el denominador y hundiendo el costo por persona.
 *
 * Usa `diferenciaDiasYMD` (aritmética de calendario) en vez de restar
 * objetos `Date` locales: lo segundo se desvía con el cambio de horario
 * de verano, que en Chile cae dentro de un mes de operación.
 */
export function diasActivosEnVentana(
  vigenciaDesde: string,
  vigenciaHasta: string | null,
  desde: string,
  hasta: string
): number {
  const inicio = vigenciaDesde > desde ? vigenciaDesde : desde;
  const fin = vigenciaHasta && vigenciaHasta < hasta ? vigenciaHasta : hasta;
  if (inicio > fin) return 0;
  return diferenciaDiasYMD(inicio, fin) + 1;
}
