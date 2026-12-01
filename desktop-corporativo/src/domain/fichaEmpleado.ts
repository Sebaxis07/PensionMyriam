import type {
  ConsumoVigente,
  ContratoEmpresa,
  ProductoExtra,
  Trabajador
} from "../lib/tipos";
import { extraerFechaSantiago, listarDiasRango, type RangoFechas } from "./fechasSemana";

export interface MatrizDiaEmpleado {
  fecha: string;
  camaNoche: boolean;
  desayuno: boolean;
  almuerzo: boolean;
  cena: boolean;
  colacionesCount: number;
  colacionesMonto: number;
  totalServiciosDia: number;
}

export interface ConsumoDetalleEmpleado {
  id: string;
  fecha: string;
  fechaHora: string;
  tipoConsumo: ConsumoVigente["tipo_consumo"];
  productoExtraNombre: string | null;
  montoAdicional: number;
  justificacionCorreccion: string | null;
}

export interface DetalleFichaEmpleado {
  trabajador: Trabajador;
  contrato: ContratoEmpresa | null;
  rango: RangoFechas;
  diasRango: number;
  matrizDiaria: MatrizDiaEmpleado[];
  timelineConsumos: ConsumoDetalleEmpleado[];
  totalNoches: number;
  totalDesayunos: number;
  totalAlmuerzos: number;
  totalCenas: number;
  totalComidas: number;
  totalColaciones: number;
  montoExtras: number;
  diasConActividad: number;
  cumplimientoIndividualPct: number;
  tarifaDiariaContrato: number;
}

export function calcularDetalleFichaEmpleado(params: {
  trabajador: Trabajador;
  contratos: ContratoEmpresa[];
  consumos: ConsumoVigente[];
  productosExtra: ProductoExtra[];
  rango: RangoFechas;
}): DetalleFichaEmpleado {
  const { trabajador, contratos, consumos, productosExtra, rango } = params;

  const contrato =
    contratos.find((c) => c.id === trabajador.contrato_empresa_id) ?? contratos[0] ?? null;

  const prodPorId = new Map(productosExtra.map((p) => [p.id, p]));
  const consumosEmpleado = consumos.filter((c) => c.trabajador_id === trabajador.id);

  const dias = listarDiasRango(rango.desde, rango.hasta);
  const mapaDias = new Map<string, MatrizDiaEmpleado>();
  for (const fecha of dias) {
    mapaDias.set(fecha, {
      fecha,
      camaNoche: false,
      desayuno: false,
      almuerzo: false,
      cena: false,
      colacionesCount: 0,
      colacionesMonto: 0,
      totalServiciosDia: 0
    });
  }

  let totalNoches = 0;
  let totalDesayunos = 0;
  let totalAlmuerzos = 0;
  let totalCenas = 0;
  let totalColaciones = 0;
  let montoExtras = 0;

  const timelineConsumos: ConsumoDetalleEmpleado[] = [];

  for (const c of consumosEmpleado) {
    const fecha = extraerFechaSantiago(c.fecha_hora);
    const prod = c.producto_extra_id ? prodPorId.get(c.producto_extra_id) : undefined;
    const montoAdicional =
      (c.tipo_consumo === "colacion" ? Number(prod?.precio_unitario ?? 0) : 0) +
      Number(c.recargo ?? 0);

    timelineConsumos.push({
      id: c.id,
      fecha,
      fechaHora: c.fecha_hora,
      tipoConsumo: c.tipo_consumo,
      productoExtraNombre: prod?.nombre ?? null,
      montoAdicional,
      justificacionCorreccion: c.justificacion_correccion
    });

    if (c.tipo_consumo === "cama_noche") totalNoches += 1;
    if (c.tipo_consumo === "desayuno") totalDesayunos += 1;
    if (c.tipo_consumo === "almuerzo") totalAlmuerzos += 1;
    if (c.tipo_consumo === "cena") totalCenas += 1;
    if (c.tipo_consumo === "colacion") {
      totalColaciones += 1;
      montoExtras += montoAdicional;
    } else if (c.recargo > 0) {
      montoExtras += Number(c.recargo);
    }

    const fila = mapaDias.get(fecha);
    if (fila) {
      if (c.tipo_consumo === "cama_noche") fila.camaNoche = true;
      if (c.tipo_consumo === "desayuno") fila.desayuno = true;
      if (c.tipo_consumo === "almuerzo") fila.almuerzo = true;
      if (c.tipo_consumo === "cena") fila.cena = true;
      if (c.tipo_consumo === "colacion") {
        fila.colacionesCount += 1;
        fila.colacionesMonto += montoAdicional;
      }
      fila.totalServiciosDia += 1;
    }
  }

  timelineConsumos.sort((a, b) => b.fechaHora.localeCompare(a.fechaHora));

  const matrizDiaria = Array.from(mapaDias.values());
  const diasConActividad = matrizDiaria.filter((d) => d.totalServiciosDia > 0).length;
  const totalComidas = totalDesayunos + totalAlmuerzos + totalCenas;

  // Servicios esperados por día según condiciones del contrato (alojamiento + comidas incluidas)
  const serviciosPorDiaContrato = contrato
    ? 1 +
      (contrato.incluye_desayuno !== false ? 1 : 0) +
      (contrato.incluye_almuerzo !== false ? 1 : 0) +
      (contrato.incluye_cena !== false ? 1 : 0)
    : 4;
  const totalEsperadoBase = dias.length * serviciosPorDiaContrato;
  const totalServidoBase = totalNoches + totalComidas;
  const cumplimientoIndividualPct =
    totalEsperadoBase > 0 ? Math.min(100, Math.round((totalServidoBase / totalEsperadoBase) * 100)) : 0;

  return {
    trabajador,
    contrato,
    rango,
    diasRango: dias.length,
    matrizDiaria,
    timelineConsumos,
    totalNoches,
    totalDesayunos,
    totalAlmuerzos,
    totalCenas,
    totalComidas,
    totalColaciones,
    montoExtras,
    diasConActividad,
    cumplimientoIndividualPct,
    tarifaDiariaContrato: Number(contrato?.tarifa_convenida ?? 0)
  };
}
