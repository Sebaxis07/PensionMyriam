import type {
  ConciliacionDiaria,
  CondicionTributaria,
  ConsumoVigente,
  ContratoEmpresa,
  JustificacionDescuadre,
  ProductoExtra,
  TipoConsumo,
  Trabajador
} from "../lib/tipos";
import { extraerFechaSantiago, listarDiasRango, type RangoFechas } from "./fechasSemana";

export interface TramoFacturacionContrato {
  contratoId: string;
  desde: string;
  hasta: string;
  dias: number;
  headcount: number;
  tarifaDiaria: number;
  subtotal: number;
  condicionTributaria: CondicionTributaria;
}

export interface DetalleColacionExtra {
  productoId: string;
  nombre: string;
  cantidad: number;
  precioUnitario: number;
  recargos: number;
  subtotal: number;
}

export interface ResumenTrabajadorRango {
  trabajadorId: string;
  nombre: string;
  rut: string | null;
  camaEtiqueta: string | null;
  anonimizado: boolean;
  camaNoche: number;
  desayuno: number;
  almuerzo: number;
  cena: number;
  colaciones: number;
  totalServicios: number;
}

export interface SerieDiariaConciliacion {
  fecha: string;
  headcountVigente: number;
  esperadoTotal: number;
  servidoTotal: number;
  diferenciaTotal: number;
  pendientes: number;
}

export interface ResumenPorTipoServicio {
  tipo: TipoConsumo;
  esperado: number;
  servido: number;
  diferencia: number;
  cumplimientoPct: number;
}

export interface DescuadreDetalle {
  conciliacionId: string;
  fecha: string;
  tipo: TipoConsumo;
  esperado: number;
  servido: number;
  diferencia: number;
  estado: ConciliacionDiaria["estado"];
  motivo: string | null;
  supervisor: string | null;
  supervisorAnonimizado: boolean;
}

export interface ResumenCorporativoRango {
  rango: RangoFechas;
  diasTotales: number;
  diasCubiertosContrato: number;
  contratoPrincipal: ContratoEmpresa | null;
  tramosContrato: TramoFacturacionContrato[];
  colacionesDetalle: DetalleColacionExtra[];
  subtotalContratos: number;
  subtotalExtras: number;
  granTotalBase: number;
  condicionTributaria: CondicionTributaria;
  subtotalNeto: number;
  montoIva: number;
  totalFinalConIva: number;
  totalEsperadoServicios: number;
  totalServidoServicios: number;
  cumplimientoGlobalPct: number;
  descuadresPendientes: number;
  descuadresJustificados: number;
  diasCuadrados: number;
  serieDiaria: SerieDiariaConciliacion[];
  resumenPorTipo: ResumenPorTipoServicio[];
  trabajadoresResumen: ResumenTrabajadorRango[];
  descuadresDetalle: DescuadreDetalle[];
}

/**
 * Encuentra el contrato vigente para una fecha YYYY-MM-DD dada.
 * Si existen múltiples (caso anómalo), prioriza el de vigencia_desde más reciente.
 */
export function contratoVigenteEnFecha(
  contratos: ContratoEmpresa[],
  fechaYmd: string
): ContratoEmpresa | null {
  const candidatos = contratos.filter(
    (c) =>
      c.vigencia_desde <= fechaYmd && (c.vigencia_hasta === null || fechaYmd <= c.vigencia_hasta)
  );
  if (candidatos.length === 0) return null;
  candidatos.sort((a, b) => b.vigencia_desde.localeCompare(a.vigencia_desde));
  return candidatos[0];
}

const TIPOS_CONCILIABLES: TipoConsumo[] = ["cama_noche", "desayuno", "almuerzo", "cena"];

export function calcularResumenCorporativo(params: {
  rango: RangoFechas;
  contratos: ContratoEmpresa[];
  trabajadores: Trabajador[];
  consumos: ConsumoVigente[];
  productosExtra: ProductoExtra[];
  conciliaciones: ConciliacionDiaria[];
  justificaciones: JustificacionDescuadre[];
}): ResumenCorporativoRango {
  const {
    rango,
    contratos,
    trabajadores,
    consumos,
    productosExtra,
    conciliaciones,
    justificaciones
  } = params;

  const dias = listarDiasRango(rango.desde, rango.hasta);

  // 1. Tramos de facturación por contrato completo (prorrateo día a día por versión vigente)
  const tramosContrato: TramoFacturacionContrato[] = [];
  let diasCubiertosContrato = 0;

  for (const dia of dias) {
    const contrato = contratoVigenteEnFecha(contratos, dia);
    if (!contrato) continue;
    diasCubiertosContrato += 1;

    const tarifa = Number(contrato.tarifa_convenida ?? 0);
    const ultimo = tramosContrato[tramosContrato.length - 1];
    if (ultimo && ultimo.contratoId === contrato.id) {
      ultimo.hasta = dia;
      ultimo.dias += 1;
      ultimo.subtotal = ultimo.headcount * ultimo.tarifaDiaria * ultimo.dias;
    } else {
      tramosContrato.push({
        contratoId: contrato.id,
        desde: dia,
        hasta: dia,
        dias: 1,
        headcount: contrato.headcount,
        tarifaDiaria: tarifa,
        subtotal: contrato.headcount * tarifa,
        condicionTributaria: contrato.condicion_tributaria
      });
    }
  }

  const contratoPrincipal =
    contratoVigenteEnFecha(contratos, rango.hasta) ??
    contratoVigenteEnFecha(contratos, rango.desde) ??
    contratos[0] ??
    null;

  const subtotalContratos = tramosContrato.reduce((acc, t) => acc + t.subtotal, 0);

  // 2. Colaciones extras (facturan por consumo real)
  const prodPorId = new Map(productosExtra.map((p) => [p.id, p]));
  const extrasMap = new Map<string, DetalleColacionExtra>();

  for (const c of consumos) {
    if (c.tipo_consumo !== "colacion") continue;
    const prod = c.producto_extra_id ? prodPorId.get(c.producto_extra_id) : undefined;
    const key = prod?.id ?? "sin-catalogo";
    const precio = Number(prod?.precio_unitario ?? 0);
    const recargo = Number(c.recargo ?? 0);
    const existente = extrasMap.get(key);
    if (existente) {
      existente.cantidad += 1;
      existente.recargos += recargo;
      existente.subtotal += precio + recargo;
    } else {
      extrasMap.set(key, {
        productoId: key,
        nombre: prod?.nombre ?? "Colación especial",
        cantidad: 1,
        precioUnitario: precio,
        recargos: recargo,
        subtotal: precio + recargo
      });
    }
  }

  const colacionesDetalle = Array.from(extrasMap.values()).sort((a, b) =>
    a.nombre.localeCompare(b.nombre)
  );
  const subtotalExtras = colacionesDetalle.reduce((acc, e) => acc + e.subtotal, 0);

  // 3. Desglose tributario (misma regla que generarPreFacturaPdf.ts)
  const granTotalBase = subtotalContratos + subtotalExtras;
  const condicionTributaria: CondicionTributaria = contratoPrincipal?.condicion_tributaria ?? null;

  let subtotalNeto: number;
  let montoIva: number;
  let totalFinalConIva: number;

  if (condicionTributaria === "con_iva") {
    subtotalNeto = Math.round(granTotalBase / 1.19);
    montoIva = granTotalBase - subtotalNeto;
    totalFinalConIva = granTotalBase;
  } else {
    subtotalNeto = granTotalBase;
    montoIva = Math.round(subtotalNeto * 0.19);
    totalFinalConIva = subtotalNeto + montoIva;
  }

  // 4. Conciliación y justificaciones
  const justPorConciliacion = new Map<string, JustificacionDescuadre>();
  for (const j of justificaciones) {
    if (!justPorConciliacion.has(j.conciliacion_diaria_id)) {
      justPorConciliacion.set(j.conciliacion_diaria_id, j);
    }
  }

  let descuadresPendientes = 0;
  let descuadresJustificados = 0;
  let diasCuadrados = 0;

  const descuadresDetalle: DescuadreDetalle[] = [];

  for (const c of conciliaciones) {
    if (c.estado === "cuadrado") {
      diasCuadrados += 1;
    } else if (c.estado === "con_diferencia_pendiente") {
      descuadresPendientes += 1;
    } else if (c.estado === "con_diferencia_justificada") {
      descuadresJustificados += 1;
    }

    const diff = c.cantidad_servida - c.cantidad_esperada;
    const just = justPorConciliacion.get(c.id);
    if (c.estado !== "cuadrado" || diff !== 0 || just) {
      descuadresDetalle.push({
        conciliacionId: c.id,
        fecha: c.fecha,
        tipo: c.tipo,
        esperado: c.cantidad_esperada,
        servido: c.cantidad_servida,
        diferencia: diff,
        estado: c.estado,
        motivo: just?.motivo ?? null,
        supervisor: just
          ? just.supervisor_anonimizado_at
            ? "Supervisor anonimizado (Ley 21.719)"
            : just.supervisor_nombre
          : null,
        supervisorAnonimizado: Boolean(just?.supervisor_anonimizado_at)
      });
    }
  }

  descuadresDetalle.sort(
    (a, b) => b.fecha.localeCompare(a.fecha) || a.tipo.localeCompare(b.tipo)
  );

  // 5. Serie diaria (usa conciliacion_diaria si existe, o cae al conteo de consumos reales + headcount)
  const concPorFecha = new Map<string, ConciliacionDiaria[]>();
  for (const c of conciliaciones) {
    const arr = concPorFecha.get(c.fecha) ?? [];
    arr.push(c);
    concPorFecha.set(c.fecha, arr);
  }

  const consumosPorFecha = new Map<string, ConsumoVigente[]>();
  for (const c of consumos) {
    const fecha = extraerFechaSantiago(c.fecha_hora);
    const arr = consumosPorFecha.get(fecha) ?? [];
    arr.push(c);
    consumosPorFecha.set(fecha, arr);
  }

  const serieDiaria: SerieDiariaConciliacion[] = dias.map((fecha) => {
    const contratoDia = contratoVigenteEnFecha(contratos, fecha);
    const filasConc = concPorFecha.get(fecha) ?? [];

    if (filasConc.length > 0) {
      const esperadoTotal = filasConc.reduce((s, f) => s + f.cantidad_esperada, 0);
      const servidoTotal = filasConc.reduce((s, f) => s + f.cantidad_servida, 0);
      const pendientes = filasConc.filter((f) => f.estado === "con_diferencia_pendiente").length;
      return {
        fecha,
        headcountVigente: contratoDia?.headcount ?? filasConc[0].headcount_esperado,
        esperadoTotal,
        servidoTotal,
        diferenciaTotal: servidoTotal - esperadoTotal,
        pendientes
      };
    }

    const headcount = contratoDia?.headcount ?? 0;
    const serviciosActivos = contratoDia
      ? 1 +
        (contratoDia.incluye_desayuno !== false ? 1 : 0) +
        (contratoDia.incluye_almuerzo !== false ? 1 : 0) +
        (contratoDia.incluye_cena !== false ? 1 : 0)
      : 0;
    const esperadoFallback = headcount * serviciosActivos;
    const servidosDia = (consumosPorFecha.get(fecha) ?? []).filter(
      (c) => c.tipo_consumo !== "colacion"
    ).length;

    return {
      fecha,
      headcountVigente: headcount,
      esperadoTotal: esperadoFallback,
      servidoTotal: servidosDia,
      diferenciaTotal: servidosDia - esperadoFallback,
      pendientes: 0
    };
  });

  // 6. Resumen por tipo de servicio
  const resumenPorTipo: ResumenPorTipoServicio[] = TIPOS_CONCILIABLES.map((tipo) => {
    const filasTipo = conciliaciones.filter((c) => c.tipo === tipo);
    let esperado = 0;
    let servido = 0;
    if (filasTipo.length > 0) {
      esperado = filasTipo.reduce((s, f) => s + f.cantidad_esperada, 0);
      servido = filasTipo.reduce((s, f) => s + f.cantidad_servida, 0);
    } else {
      for (const dia of dias) {
        const c = contratoVigenteEnFecha(contratos, dia);
        if (!c) continue;
        const incluido =
          tipo === "cama_noche" ||
          (tipo === "desayuno" && c.incluye_desayuno !== false) ||
          (tipo === "almuerzo" && c.incluye_almuerzo !== false) ||
          (tipo === "cena" && c.incluye_cena !== false);
        if (incluido) esperado += c.headcount;
      }
      servido = consumos.filter((x) => x.tipo_consumo === tipo).length;
    }
    const cumplimientoPct = esperado > 0 ? Math.round((servido / esperado) * 100) : 0;
    return {
      tipo,
      esperado,
      servido,
      diferencia: servido - esperado,
      cumplimientoPct
    };
  });

  const totalEsperadoServicios = resumenPorTipo.reduce((s, r) => s + r.esperado, 0);
  const totalServidoServicios = resumenPorTipo.reduce((s, r) => s + r.servido, 0);
  const cumplimientoGlobalPct =
    totalEsperadoServicios > 0
      ? Math.round((totalServidoServicios / totalEsperadoServicios) * 100)
      : 0;

  // 7. Matriz de consumos por trabajador
  const conteoTrab = new Map<
    string,
    { cama_noche: number; desayuno: number; almuerzo: number; cena: number; colacion: number }
  >();
  for (const c of consumos) {
    const cur = conteoTrab.get(c.trabajador_id) ?? {
      cama_noche: 0,
      desayuno: 0,
      almuerzo: 0,
      cena: 0,
      colacion: 0
    };
    cur[c.tipo_consumo] += 1;
    conteoTrab.set(c.trabajador_id, cur);
  }

  const trabajadoresResumen: ResumenTrabajadorRango[] = trabajadores.map((t) => {
    const cnt = conteoTrab.get(t.id) ?? {
      cama_noche: 0,
      desayuno: 0,
      almuerzo: 0,
      cena: 0,
      colacion: 0
    };
    const anonimizado = Boolean(t.anonimizado_at);
    return {
      trabajadorId: t.id,
      nombre: anonimizado ? "Trabajador anonimizado (Ley 21.719)" : t.nombre,
      rut: anonimizado ? null : t.rut,
      camaEtiqueta: t.cama_etiqueta ?? null,
      anonimizado,
      camaNoche: cnt.cama_noche,
      desayuno: cnt.desayuno,
      almuerzo: cnt.almuerzo,
      cena: cnt.cena,
      colaciones: cnt.colacion,
      totalServicios: cnt.cama_noche + cnt.desayuno + cnt.almuerzo + cnt.cena + cnt.colacion
    };
  });

  return {
    rango,
    diasTotales: dias.length,
    diasCubiertosContrato,
    contratoPrincipal,
    tramosContrato,
    colacionesDetalle,
    subtotalContratos,
    subtotalExtras,
    granTotalBase,
    condicionTributaria,
    subtotalNeto,
    montoIva,
    totalFinalConIva,
    totalEsperadoServicios,
    totalServidoServicios,
    cumplimientoGlobalPct,
    descuadresPendientes,
    descuadresJustificados,
    diasCuadrados,
    serieDiaria,
    resumenPorTipo,
    trabajadoresResumen,
    descuadresDetalle
  };
}
