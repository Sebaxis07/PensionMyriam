import { diferenciaDiasYMD, sumarDiasYMD } from "../../lib/fechaNegocio";
import { DIAS_CICLO_COMPRAS, DIAS_RECORDATORIO_COMPRAS } from "./umbralesMargen";

const MESES_LARGO_ES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre"
];

/** Formatea YYYY-MM-DD como "30 de noviembre" (sin jerga ni año si no hace falta). */
export function formatearFechaLargaEs(ymd: string): string {
  const partes = ymd.split("-").map(Number);
  if (partes.length !== 3 || partes.some((n) => Number.isNaN(n))) return ymd;
  const [, mes, dia] = partes;
  const nombreMes = MESES_LARGO_ES[mes - 1];
  if (!nombreMes) return ymd;
  return `${dia} de ${nombreMes}`;
}

/**
 * Calcula el lunes (YYYY-MM-DD) de la semana que contiene `hoyYmd`.
 * Usa aritmética en UTC puro sobre YYYY-MM-DD para no depender del huso del dispositivo.
 */
export function inicioSemanaLunesYMD(hoyYmd: string): string {
  const [y, m, d] = hoyYmd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const diaSemana = dt.getUTCDay(); // 0=domingo, 1=lunes, ..., 6=sábado
  const diasDesdeLunes = diaSemana === 0 ? 6 : diaSemana - 1;
  return sumarDiasYMD(hoyYmd, -diasDesdeLunes);
}

export interface EntradaVigenciaCostos {
  ultimaCompraFecha: string | null;
  ultimaDeclaracionHasta: string | null;
  hoyYmd: string;
  diasRecordatorio?: number;
  diasCiclo?: number;
}

export interface EstadoVigenciaCostos {
  /** Mayor fecha entre última compra y última declaración sin compras. */
  fechaAlDia: string | null;
  /** Ej: "Costos al día hasta el 30 de noviembre" o "Sin compras registradas todavía". */
  etiquetaFechaAlDia: string;
  /** Días calendario transcurridos desde `fechaAlDia` hasta `hoyYmd` (null si nunca hubo). */
  diasSinRegistrar: number | null;
  /** true cuando no hay fechaAlDia o pasaron más de `diasCiclo` días (15+ días -> gris Provisional). */
  esProvisional: boolean;
  /** true cuando pasaron >= `diasRecordatorio` días (7+) o nunca se registraron compras. */
  mostrarRecordatorio: boolean;
  /** Ej: "Hace 7 días sin registrar compras". */
  mensajeRecordatorio: string | null;
  /** true si ya existe una declaración de "esta semana no hubo compras" que cubre hoy. */
  yaDeclaroEstaSemana: boolean;
  /** Rango [lunes, hoy] para el texto explícito de la declaración semanal. */
  semanaActualDesde: string;
  semanaActualHasta: string;
  /** Texto explícito que confirma la usuaria al declarar semana sin compras. */
  textoConfirmacionSinCompras: string;
}

export function calcularVigenciaCostos(entrada: EntradaVigenciaCostos): EstadoVigenciaCostos {
  const {
    ultimaCompraFecha,
    ultimaDeclaracionHasta,
    hoyYmd,
    diasRecordatorio = DIAS_RECORDATORIO_COMPRAS,
    diasCiclo = DIAS_CICLO_COMPRAS
  } = entrada;

  const semanaActualDesde = inicioSemanaLunesYMD(hoyYmd);
  const semanaActualHasta = hoyYmd;
  const textoConfirmacionSinCompras =
    semanaActualDesde === semanaActualHasta
      ? `Confirmo que no compré nada hoy (${formatearFechaLargaEs(semanaActualHasta)}).`
      : `Confirmo que no compré nada del lunes ${formatearFechaLargaEs(semanaActualDesde)} a hoy (${formatearFechaLargaEs(semanaActualHasta)}).`;

  const fechaAlDia = (() => {
    if (ultimaCompraFecha && ultimaDeclaracionHasta) {
      return ultimaCompraFecha >= ultimaDeclaracionHasta
        ? ultimaCompraFecha
        : ultimaDeclaracionHasta;
    }
    return ultimaCompraFecha ?? ultimaDeclaracionHasta ?? null;
  })();

  const yaDeclaroEstaSemana =
    ultimaDeclaracionHasta !== null && ultimaDeclaracionHasta >= semanaActualDesde;

  if (!fechaAlDia) {
    return {
      fechaAlDia: null,
      etiquetaFechaAlDia: "Sin compras registradas todavía",
      diasSinRegistrar: null,
      esProvisional: true,
      mostrarRecordatorio: true,
      mensajeRecordatorio: "Aún no hay compras registradas",
      yaDeclaroEstaSemana,
      semanaActualDesde,
      semanaActualHasta,
      textoConfirmacionSinCompras
    };
  }

  const diasRaw = diferenciaDiasYMD(fechaAlDia, hoyYmd);
  const diasSinRegistrar = Math.max(0, diasRaw);
  const esProvisional = diasSinRegistrar > diasCiclo;
  const mostrarRecordatorio = diasSinRegistrar >= diasRecordatorio;

  const mensajeRecordatorio = mostrarRecordatorio
    ? `Hace ${diasSinRegistrar} días sin registrar compras`
    : null;

  return {
    fechaAlDia,
    etiquetaFechaAlDia: `Costos al día hasta el ${formatearFechaLargaEs(fechaAlDia)}`,
    diasSinRegistrar,
    esProvisional,
    mostrarRecordatorio,
    mensajeRecordatorio,
    yaDeclaroEstaSemana,
    semanaActualDesde,
    semanaActualHasta,
    textoConfirmacionSinCompras
  };
}
