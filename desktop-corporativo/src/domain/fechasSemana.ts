export type PresetRango =
  | "esta_semana"
  | "semana_pasada"
  | "mes_actual"
  | "mes_anterior"
  | "personalizado";

export interface RangoFechas {
  desde: string; // YYYY-MM-DD
  hasta: string; // YYYY-MM-DD
}

const TZ_SANTIAGO = "America/Santiago";

const MESES_CORTOS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic"
];

/**
 * Devuelve la fecha actual (YYYY-MM-DD) en zona horaria America/Santiago.
 */
export function hoySantiago(ahora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ_SANTIAGO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(ahora);

  const y = partes.find((p) => p.type === "year")?.value ?? "2026";
  const m = partes.find((p) => p.type === "month")?.value ?? "01";
  const d = partes.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

/**
 * Extrae YYYY-MM-DD en zona horaria America/Santiago desde un timestamp ISO.
 */
export function extraerFechaSantiago(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp.slice(0, 10);
  }
  return hoySantiago(date);
}

/**
 * Formatea fecha y hora legible en America/Santiago.
 */
export function formatearFechaHoraSantiago(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat("es-CL", {
    timeZone: TZ_SANTIAGO,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date);
}

function parsearYmdUtc(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatearYmdUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function sumarDiasFecha(ymd: string, dias: number): string {
  const dt = parsearYmdUtc(ymd);
  dt.setUTCDate(dt.getUTCDate() + dias);
  return formatearYmdUtc(dt);
}

export function restarDiasFecha(ymd: string, dias: number): string {
  return sumarDiasFecha(ymd, -dias);
}

/**
 * Devuelve el rango lunes..domingo de la semana ISO que contiene `fechaYmd`.
 */
export function rangoSemanaDesdeFecha(fechaYmd: string): RangoFechas {
  const dt = parsearYmdUtc(fechaYmd);
  // getUTCDay(): 0=domingo, 1=lunes, ..., 6=sábado
  const diaSemana = dt.getUTCDay();
  const offsetLunes = diaSemana === 0 ? -6 : 1 - diaSemana;
  const lunes = sumarDiasFecha(fechaYmd, offsetLunes);
  const domingo = sumarDiasFecha(lunes, 6);
  return { desde: lunes, hasta: domingo };
}

export function desplazarSemana(rango: RangoFechas, deltaSemanas: number): RangoFechas {
  const base = rangoSemanaDesdeFecha(rango.desde);
  const nuevoDesde = sumarDiasFecha(base.desde, deltaSemanas * 7);
  return {
    desde: nuevoDesde,
    hasta: sumarDiasFecha(nuevoDesde, 6)
  };
}

/**
 * Número de semana ISO 8601 (1..53).
 */
export function numeroSemanaIso(fechaYmd: string): number {
  const dt = parsearYmdUtc(fechaYmd);
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  return Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

export function obtenerRangoPorPreset(preset: PresetRango, hoy: string = hoySantiago()): RangoFechas {
  if (preset === "esta_semana") {
    return rangoSemanaDesdeFecha(hoy);
  }
  if (preset === "semana_pasada") {
    return desplazarSemana(rangoSemanaDesdeFecha(hoy), -1);
  }
  const [anio, mes] = hoy.split("-").map(Number);
  if (preset === "mes_actual") {
    const ultimoDia = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    return {
      desde: `${anio}-${String(mes).padStart(2, "0")}-01`,
      hasta: `${anio}-${String(mes).padStart(2, "0")}-${String(ultimoDia).padStart(2, "0")}`
    };
  }
  if (preset === "mes_anterior") {
    const fechaMesAnt = new Date(Date.UTC(anio, mes - 2, 1));
    const yAnt = fechaMesAnt.getUTCFullYear();
    const mAnt = fechaMesAnt.getUTCMonth() + 1;
    const ultimoDia = new Date(Date.UTC(yAnt, mAnt, 0)).getUTCDate();
    return {
      desde: `${yAnt}-${String(mAnt).padStart(2, "0")}-01`,
      hasta: `${yAnt}-${String(mAnt).padStart(2, "0")}-${String(ultimoDia).padStart(2, "0")}`
    };
  }
  return rangoSemanaDesdeFecha(hoy);
}

export function listarDiasRango(desde: string, hasta: string): string[] {
  if (!desde || !hasta || desde > hasta) return [];
  const dias: string[] = [];
  let actual = desde;
  // Tope defensivo de 400 días
  let guard = 0;
  while (actual <= hasta && guard < 400) {
    dias.push(actual);
    actual = sumarDiasFecha(actual, 1);
    guard += 1;
  }
  return dias;
}

/**
 * Obtiene el offset horario de America/Santiago (ej. "-03:00" o "-04:00") para una fecha dada.
 */
function offsetSantiagoParaFecha(ymd: string): string {
  const refUtc = new Date(`${ymd}T12:00:00Z`);
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ_SANTIAGO,
    timeZoneName: "shortOffset"
  }).formatToParts(refUtc);

  const tzName = partes.find((p) => p.type === "timeZoneName")?.value ?? "GMT-3";
  const match = tzName.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!match) return "-03:00";
  const signo = match[1];
  const horas = match[2].padStart(2, "0");
  const mins = (match[3] ?? "00").padStart(2, "0");
  return `${signo}${horas}:${mins}`;
}

/**
 * Convierte un rango de fechas locales de Santiago (YYYY-MM-DD..YYYY-MM-DD)
 * a timestamps ISO con offset exacto para filtrar `consumo.fecha_hora` en Postgres.
 */
export function rangoFechasAIsoSantiago(
  desde: string,
  hasta: string
): { inicioIso: string; finIso: string } {
  const offInicio = offsetSantiagoParaFecha(desde);
  const offFin = offsetSantiagoParaFecha(hasta);
  return {
    inicioIso: `${desde}T00:00:00.000${offInicio}`,
    finIso: `${hasta}T23:59:59.999${offFin}`
  };
}

export function formatearFechaCorta(ymd: string): string {
  const [anio, mes, dia] = ymd.split("-").map(Number);
  if (!anio || !mes || !dia) return ymd;
  return `${String(dia).padStart(2, "0")} ${MESES_CORTOS[mes - 1]} ${anio}`;
}

export function formatearDiaMes(ymd: string): string {
  const [, mes, dia] = ymd.split("-").map(Number);
  if (!mes || !dia) return ymd;
  return `${String(dia).padStart(2, "0")} ${MESES_CORTOS[mes - 1]}`;
}

export function formatearEtiquetaRango(rango: RangoFechas): string {
  const dias = listarDiasRango(rango.desde, rango.hasta);
  if (dias.length === 7 && rangoSemanaDesdeFecha(rango.desde).desde === rango.desde) {
    const sem = numeroSemanaIso(rango.desde);
    return `Semana ${sem} · ${formatearDiaMes(rango.desde)} – ${formatearFechaCorta(rango.hasta)}`;
  }
  return `${formatearFechaCorta(rango.desde)} – ${formatearFechaCorta(rango.hasta)} (${dias.length} días)`;
}

export function formatearCLP(monto: number): string {
  const redondeado = Math.round(monto);
  return `$${redondeado.toLocaleString("es-CL")}`;
}
