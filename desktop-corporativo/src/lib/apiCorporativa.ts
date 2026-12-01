import { z } from "zod";
import { obtenerClienteSupabase } from "./supabaseDinamico";
import { rangoFechasAIsoSantiago, restarDiasFecha } from "../domain/fechasSemana";
import {
  MOTIVOS_DESCUADRE,
  type CamaConDisponibilidad,
  type CamaResumen,
  type ConciliacionDiaria,
  type CondicionTributaria,
  type ConsumoVigente,
  type ContratoEmpresa,
  type ContratoEmpresaAjuste,
  type DatosCorporativosEmpresa,
  type Empresa,
  type EstadiaTrabajador,
  type HabitacionResumen,
  type JustificacionDescuadre,
  type ProductoExtra,
  type Trabajador
} from "./tipos";

// =====================================================================
// Lectura corporativa (PostgREST + RLS)
// =====================================================================

export async function listarEmpresas(): Promise<Empresa[]> {
  const supabase = obtenerClienteSupabase();
  const { data, error } = await supabase
    .from("empresa")
    .select("id, razon_social, rut, contacto, created_at")
    .order("razon_social", { ascending: true });

  if (error) throw new Error(`Error al cargar empresas: ${error.message}`);
  return (data ?? []) as Empresa[];
}

export async function cargarDatosCorporativosEmpresa(
  empresa: Empresa,
  desdeFecha: string,
  hastaFecha: string
): Promise<DatosCorporativosEmpresa> {
  const supabase = obtenerClienteSupabase();

  // IMPORTANTE (migración 0026): siempre leer contratos desde `contrato_empresa_rest`
  // porque el SELECT directo a columnas económicas en `contrato_empresa` está revocado.
  const [contratosRes, productosRes, habitacionesRes, camasRes] = await Promise.all([
    supabase
      .from("contrato_empresa_rest")
      .select(
        "id, empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida, incluye_desayuno, incluye_almuerzo, incluye_cena, condicion_tributaria, creado_por, created_at"
      )
      .eq("empresa_id", empresa.id)
      .order("vigencia_desde", { ascending: false }),
    supabase
      .from("producto_extra")
      .select("id, nombre, precio_unitario, created_at")
      .order("nombre", { ascending: true }),
    supabase.from("habitacion").select("id, numero, estado"),
    supabase.from("cama").select("id, habitacion_id, numero")
  ]);

  if (contratosRes.error) {
    throw new Error(`Error al cargar contratos: ${contratosRes.error.message}`);
  }
  if (productosRes.error) {
    throw new Error(`Error al cargar productos extra: ${productosRes.error.message}`);
  }

  const contratos = (contratosRes.data ?? []) as ContratoEmpresa[];
  const productosExtra = (productosRes.data ?? []) as ProductoExtra[];
  const habitaciones = (habitacionesRes.data ?? []) as HabitacionResumen[];
  const camas = (camasRes.data ?? []) as CamaResumen[];

  const habPorId = new Map(habitaciones.map((h) => [h.id, h.numero]));
  const camaEtiquetaPorId = new Map(
    camas.map((c) => {
      const habNum = habPorId.get(c.habitacion_id);
      return [c.id, habNum ? `Pieza ${habNum} · Cama ${c.numero}` : `Cama ${c.numero}`];
    })
  );

  const contratoIds = contratos.map((c) => c.id);
  if (contratoIds.length === 0) {
    return {
      empresa,
      contratos: [],
      ajustes: [],
      trabajadores: [],
      productosExtra,
      consumos: [],
      conciliaciones: [],
      justificaciones: []
    };
  }

  const [trabajadoresRes, ajustesRes, conciliacionesRes] = await Promise.all([
    supabase
      .from("trabajador")
      .select("id, contrato_empresa_id, nombre, rut, cama_id, anonimizado_at, created_at")
      .in("contrato_empresa_id", contratoIds)
      .order("nombre", { ascending: true }),
    supabase
      .from("contrato_empresa_ajuste")
      .select(
        "id, contrato_anterior_id, contrato_nuevo_id, cantidad_anterior, cantidad_nueva, fecha_efectiva, motivo, registrado_por, created_at"
      )
      .in("contrato_nuevo_id", contratoIds)
      .order("fecha_efectiva", { ascending: false }),
    supabase
      .from("conciliacion_diaria")
      .select(
        "id, contrato_empresa_id, fecha, tipo, headcount_esperado, cantidad_esperada, cantidad_servida, estado, calculado_at"
      )
      .in("contrato_empresa_id", contratoIds)
      .gte("fecha", desdeFecha)
      .lte("fecha", hastaFecha)
      .order("fecha", { ascending: false })
  ]);

  if (trabajadoresRes.error) {
    throw new Error(`Error al cargar nómina: ${trabajadoresRes.error.message}`);
  }
  if (conciliacionesRes.error) {
    throw new Error(`Error al cargar conciliación: ${conciliacionesRes.error.message}`);
  }

  const trabajadores = ((trabajadoresRes.data ?? []) as Trabajador[]).map((t) => ({
    ...t,
    cama_etiqueta: t.cama_id ? (camaEtiquetaPorId.get(t.cama_id) ?? null) : null
  }));

  const ajustes = (ajustesRes.data ?? []) as ContratoEmpresaAjuste[];
  const conciliaciones = (conciliacionesRes.data ?? []) as ConciliacionDiaria[];

  const trabajadorIds = trabajadores.map((t) => t.id);
  const conciliacionIds = conciliaciones.map((c) => c.id);

  const { inicioIso, finIso } = rangoFechasAIsoSantiago(desdeFecha, hastaFecha);

  const [consumosRes, justificacionesRes] = await Promise.all([
    trabajadorIds.length > 0
      ? supabase
          .from("consumo")
          .select(
            "id, trabajador_id, tipo_consumo, recargo, producto_extra_id, fecha_hora, registrado_por, uuid_idempotente, consumo_corregido_id, justificacion_correccion, created_at"
          )
          .in("trabajador_id", trabajadorIds)
          .gte("fecha_hora", inicioIso)
          .lte("fecha_hora", finIso)
          .order("fecha_hora", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    conciliacionIds.length > 0
      ? supabase
          .from("justificacion_descuadre")
          .select(
            "id, conciliacion_diaria_id, motivo, supervisor_nombre, supervisor_anonimizado_at, registrado_por, created_at"
          )
          .in("conciliacion_diaria_id", conciliacionIds)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null })
  ]);

  if (consumosRes.error) {
    throw new Error(`Error al cargar consumos: ${consumosRes.error.message}`);
  }
  if (justificacionesRes.error) {
    throw new Error(`Error al cargar justificaciones: ${justificacionesRes.error.message}`);
  }

  // Excluir filas que fueron reemplazadas por una corrección (equivalente a v_consumo_vigente,
  // conservando producto_extra_id que no estaba en la vista original).
  const consumosCrudos = (consumosRes.data ?? []) as ConsumoVigente[];
  const idsCorregidos = new Set(
    consumosCrudos.map((c) => c.consumo_corregido_id).filter((id): id is string => Boolean(id))
  );
  const consumosVigentes = consumosCrudos.filter((c) => !idsCorregidos.has(c.id));

  return {
    empresa,
    contratos,
    ajustes,
    trabajadores,
    productosExtra,
    consumos: consumosVigentes,
    conciliaciones,
    justificaciones: (justificacionesRes.data ?? []) as JustificacionDescuadre[]
  };
}

// =====================================================================
// Mutaciones corporativas (respetando RLS, versionado y append-only)
// =====================================================================

const EmpresaSchema = z.object({
  razonSocial: z.string().trim().min(2, "Ingresa la razón social de la empresa"),
  rut: z.string().trim().optional(),
  contacto: z.string().trim().optional()
});

export async function crearEmpresaCorporativa(input: {
  razonSocial: string;
  rut?: string;
  contacto?: string;
}): Promise<Empresa> {
  const datos = EmpresaSchema.parse(input);
  const supabase = obtenerClienteSupabase();
  const id = crypto.randomUUID();
  const row = {
    id,
    razon_social: datos.razonSocial,
    rut: datos.rut || null,
    contacto: datos.contacto || null,
    created_at: new Date().toISOString()
  };
  const { error } = await supabase.from("empresa").insert(row);
  if (error) throw new Error(`No se pudo crear la empresa: ${error.message}`);
  return row;
}

const ContratoSchema = z.object({
  empresaId: z.string().uuid(),
  vigenciaDesde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inicio inválida"),
  vigenciaHasta: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  headcount: z.number().int().min(1, "La dotación debe ser al menos 1 empleado"),
  tarifaConvenida: z.number().min(0, "La tarifa diaria debe ser mayor o igual a 0"),
  incluyeDesayuno: z.boolean(),
  incluyeAlmuerzo: z.boolean(),
  incluyeCena: z.boolean(),
  condicionTributaria: z.enum(["neto", "con_iva"]).nullable()
});

export async function crearContratoEmpresa(
  usuarioId: string,
  input: z.infer<typeof ContratoSchema>
): Promise<string> {
  const datos = ContratoSchema.parse(input);
  const supabase = obtenerClienteSupabase();
  const id = crypto.randomUUID();

  const { error } = await supabase.from("contrato_empresa").insert({
    id,
    empresa_id: datos.empresaId,
    vigencia_desde: datos.vigenciaDesde,
    vigencia_hasta: datos.vigenciaHasta ?? null,
    headcount: datos.headcount,
    tarifa_convenida: datos.tarifaConvenida,
    incluye_desayuno: datos.incluyeDesayuno,
    incluye_almuerzo: datos.incluyeAlmuerzo,
    incluye_cena: datos.incluyeCena,
    condicion_tributaria: datos.condicionTributaria,
    creado_por: usuarioId
  });

  if (error) throw new Error(`No se pudo crear el contrato: ${error.message}`);
  return id;
}

const AjusteDotacionSchema = z.object({
  nuevaCantidad: z.number().int().min(1, "La dotación debe ser al menos 1 empleado"),
  nuevaTarifa: z.number().min(0, "La tarifa no puede ser negativa"),
  fechaEfectiva: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha efectiva inválida"),
  motivo: z.string().trim().min(3, "Indica el motivo del ajuste (mínimo 3 caracteres)"),
  incluyeDesayuno: z.boolean(),
  incluyeAlmuerzo: z.boolean(),
  incluyeCena: z.boolean(),
  condicionTributaria: z.enum(["neto", "con_iva"]).nullable()
});

/**
 * Versiona el contrato vigente sin sobrescribir el historial:
 * 1. Cierra `vigencia_hasta` del contrato anterior al día previo de `fechaEfectiva`.
 * 2. Inserta nueva versión de `contrato_empresa` vigente desde `fechaEfectiva`.
 * 3. Inserta fila append-only en `contrato_empresa_ajuste` como auditoría.
 */
export async function ajustarDotacionContrato(
  usuarioId: string,
  contratoAnterior: ContratoEmpresa,
  input: {
    nuevaCantidad: number;
    nuevaTarifa: number;
    fechaEfectiva: string;
    motivo: string;
    incluyeDesayuno: boolean;
    incluyeAlmuerzo: boolean;
    incluyeCena: boolean;
    condicionTributaria: CondicionTributaria;
  }
): Promise<string> {
  const datos = AjusteDotacionSchema.parse(input);
  if (datos.fechaEfectiva <= contratoAnterior.vigencia_desde) {
    throw new Error(
      `La fecha efectiva debe ser posterior al inicio del contrato actual (${contratoAnterior.vigencia_desde}).`
    );
  }

  const supabase = obtenerClienteSupabase();
  const diaAnterior = restarDiasFecha(datos.fechaEfectiva, 1);
  const nuevoContratoId = crypto.randomUUID();

  const { error: updateErr } = await supabase
    .from("contrato_empresa")
    .update({ vigencia_hasta: diaAnterior })
    .eq("id", contratoAnterior.id);

  if (updateErr) {
    throw new Error(`Error al cerrar vigencia del contrato anterior: ${updateErr.message}`);
  }

  const { error: insertContratoErr } = await supabase.from("contrato_empresa").insert({
    id: nuevoContratoId,
    empresa_id: contratoAnterior.empresa_id,
    vigencia_desde: datos.fechaEfectiva,
    vigencia_hasta: contratoAnterior.vigencia_hasta,
    headcount: datos.nuevaCantidad,
    tarifa_convenida: datos.nuevaTarifa,
    incluye_desayuno: datos.incluyeDesayuno,
    incluye_almuerzo: datos.incluyeAlmuerzo,
    incluye_cena: datos.incluyeCena,
    condicion_tributaria: datos.condicionTributaria,
    creado_por: usuarioId
  });

  if (insertContratoErr) {
    throw new Error(`Error al crear nueva versión de contrato: ${insertContratoErr.message}`);
  }

  const { error: ajusteErr } = await supabase.from("contrato_empresa_ajuste").insert({
    id: crypto.randomUUID(),
    contrato_anterior_id: contratoAnterior.id,
    contrato_nuevo_id: nuevoContratoId,
    cantidad_anterior: contratoAnterior.headcount,
    cantidad_nueva: datos.nuevaCantidad,
    fecha_efectiva: datos.fechaEfectiva,
    motivo: datos.motivo,
    registrado_por: usuarioId
  });

  if (ajusteErr) {
    throw new Error(
      `El contrato se versionó, pero falló el registro de auditoría del ajuste: ${ajusteErr.message}`
    );
  }

  return nuevoContratoId;
}

const TrabajadorSchema = z.object({
  contratoEmpresaId: z.string().uuid(),
  nombre: z.string().trim().min(2, "Ingresa el nombre del trabajador"),
  rut: z.string().trim().optional()
});

export async function crearTrabajadorNomina(input: {
  contratoEmpresaId: string;
  nombre: string;
  rut?: string;
}): Promise<string> {
  const datos = TrabajadorSchema.parse(input);
  const supabase = obtenerClienteSupabase();
  const id = crypto.randomUUID();
  const { error } = await supabase.from("trabajador").insert({
    id,
    contrato_empresa_id: datos.contratoEmpresaId,
    nombre: datos.nombre,
    rut: datos.rut || null
  });
  if (error) throw new Error(`No se pudo agregar el trabajador: ${error.message}`);
  return id;
}

export async function recalcularConciliacionPeriodo(
  contratoEmpresaId: string,
  desdeFecha: string,
  hastaFecha: string
): Promise<number> {
  const supabase = obtenerClienteSupabase();
  const { data, error } = await supabase.rpc("conciliar_periodo", {
    p_contrato_empresa_id: contratoEmpresaId,
    p_desde: desdeFecha,
    p_hasta: hastaFecha
  });
  if (error) {
    throw new Error(`No se pudo recalcular la conciliación: ${error.message}`);
  }
  return Number(data ?? 0);
}

const JustificacionSchema = z.object({
  conciliacionDiariaId: z.string().uuid(),
  motivo: z.enum(MOTIVOS_DESCUADRE),
  supervisorNombre: z.string().trim().min(2, "Ingresa el nombre del supervisor que autorizó")
});

export async function registrarJustificacionDescuadre(
  usuarioId: string,
  input: z.infer<typeof JustificacionSchema>
): Promise<void> {
  const datos = JustificacionSchema.parse(input);
  const supabase = obtenerClienteSupabase();

  const { error: insertErr } = await supabase.from("justificacion_descuadre").insert({
    id: crypto.randomUUID(),
    conciliacion_diaria_id: datos.conciliacionDiariaId,
    motivo: datos.motivo,
    supervisor_nombre: datos.supervisorNombre,
    registrado_por: usuarioId
  });

  if (insertErr) {
    throw new Error(`No se pudo guardar la justificación: ${insertErr.message}`);
  }

  const { error: updateErr } = await supabase
    .from("conciliacion_diaria")
    .update({ estado: "con_diferencia_justificada" })
    .eq("id", datos.conciliacionDiariaId);

  if (updateErr) {
    throw new Error(`Justificación guardada, pero falló el estado: ${updateErr.message}`);
  }
}

// =====================================================================
// Ficha Completa de Empleado (edición, camas y estadías)
// =====================================================================

const ActualizarTrabajadorSchema = z.object({
  nombre: z.string().trim().min(2, "Ingresa el nombre del trabajador"),
  rut: z.string().trim().optional(),
  contratoEmpresaId: z.string().uuid(),
  camaId: z.string().uuid().nullable()
});

export async function actualizarTrabajadorNomina(
  trabajadorId: string,
  input: {
    nombre: string;
    rut?: string;
    contratoEmpresaId: string;
    camaId: string | null;
  }
): Promise<void> {
  const datos = ActualizarTrabajadorSchema.parse(input);
  const supabase = obtenerClienteSupabase();

  const { error } = await supabase
    .from("trabajador")
    .update({
      nombre: datos.nombre,
      rut: datos.rut || null,
      contrato_empresa_id: datos.contratoEmpresaId,
      cama_id: datos.camaId
    })
    .eq("id", trabajadorId);

  if (error) {
    if (error.message.includes("trabajador_contrato_empresa_id_cama_id_key")) {
      throw new Error(
        "Esa cama ya está asignada a otro trabajador del mismo contrato. Elige otra cama disponible."
      );
    }
    throw new Error(`No se pudo actualizar el trabajador: ${error.message}`);
  }
}

export async function listarCamasConDisponibilidad(
  trabajadoresEmpresa: Trabajador[]
): Promise<CamaConDisponibilidad[]> {
  const supabase = obtenerClienteSupabase();
  const [habRes, camaRes] = await Promise.all([
    supabase
      .from("habitacion")
      .select("id, numero, estado")
      .order("numero", { ascending: true }),
    supabase
      .from("cama")
      .select("id, habitacion_id, numero")
      .order("numero", { ascending: true })
  ]);

  if (habRes.error) throw new Error(`Error al cargar habitaciones: ${habRes.error.message}`);
  if (camaRes.error) throw new Error(`Error al cargar camas: ${camaRes.error.message}`);

  const habPorId = new Map(
    ((habRes.data ?? []) as HabitacionResumen[]).map((h) => [h.id, h])
  );
  const trabPorCama = new Map<string, Trabajador>();
  for (const t of trabajadoresEmpresa) {
    if (t.cama_id) trabPorCama.set(t.cama_id, t);
  }

  const resultado: CamaConDisponibilidad[] = [];
  for (const c of (camaRes.data ?? []) as CamaResumen[]) {
    const hab = habPorId.get(c.habitacion_id);
    if (!hab) continue;
    const ocupante = trabPorCama.get(c.id);
    resultado.push({
      id: c.id,
      habitacionId: hab.id,
      habitacionNumero: hab.numero,
      habitacionEstado: hab.estado,
      camaNumero: c.numero,
      etiqueta: `Pieza ${hab.numero} · Cama ${c.numero}`,
      ocupadaPorTrabajadorId: ocupante?.id ?? null,
      ocupadaPorNombre: ocupante
        ? ocupante.anonimizado_at
          ? "Trabajador anonimizado"
          : ocupante.nombre
        : null
    });
  }

  resultado.sort(
    (a, b) => a.habitacionNumero - b.habitacionNumero || a.camaNumero - b.camaNumero
  );
  return resultado;
}

export async function cargarEstadiasTrabajador(
  trabajadorId: string
): Promise<EstadiaTrabajador[]> {
  const supabase = obtenerClienteSupabase();

  const [resReservas, resHab, resCamas] = await Promise.all([
    supabase
      .from("reserva")
      .select("id, cama_id, fecha_inicio, fecha_fin, estado, cupo_numero, motivo_cancelacion")
      .eq("trabajador_id", trabajadorId)
      .order("fecha_inicio", { ascending: false }),
    supabase.from("habitacion").select("id, numero, estado"),
    supabase.from("cama").select("id, habitacion_id, numero")
  ]);

  if (resReservas.error) {
    throw new Error(`Error al cargar reservas del trabajador: ${resReservas.error.message}`);
  }

  const reservas = (resReservas.data ?? []) as {
    id: string;
    cama_id: string;
    fecha_inicio: string;
    fecha_fin: string | null;
    estado: string;
    cupo_numero: number | null;
    motivo_cancelacion: string | null;
  }[];

  if (reservas.length === 0) return [];

  const habPorId = new Map(
    ((resHab.data ?? []) as HabitacionResumen[]).map((h) => [h.id, h.numero])
  );
  const camaEtiquetaPorId = new Map(
    ((resCamas.data ?? []) as CamaResumen[]).map((c) => {
      const habNum = habPorId.get(c.habitacion_id);
      return [c.id, habNum ? `Pieza ${habNum} · Cama ${c.numero}` : `Cama ${c.numero}`];
    })
  );

  const reservaIds = reservas.map((r) => r.id);
  const { data: checkinsData, error: checkinErr } = await supabase
    .from("checkin")
    .select("id, reserva_id, fecha_hora")
    .in("reserva_id", reservaIds);

  if (checkinErr) {
    throw new Error(`Error al cargar check-ins: ${checkinErr.message}`);
  }

  const checkins = (checkinsData ?? []) as {
    id: string;
    reserva_id: string;
    fecha_hora: string;
  }[];
  const checkinPorReserva = new Map(checkins.map((c) => [c.reserva_id, c]));

  const checkinIds = checkins.map((c) => c.id);
  const checkoutPorCheckin = new Map<string, string>();

  if (checkinIds.length > 0) {
    const { data: checkoutsData, error: checkoutErr } = await supabase
      .from("checkout")
      .select("checkin_id, fecha_hora")
      .in("checkin_id", checkinIds);

    if (checkoutErr) {
      throw new Error(`Error al cargar check-outs: ${checkoutErr.message}`);
    }
    for (const co of (checkoutsData ?? []) as { checkin_id: string; fecha_hora: string }[]) {
      checkoutPorCheckin.set(co.checkin_id, co.fecha_hora);
    }
  }

  return reservas.map((r) => {
    const ci = checkinPorReserva.get(r.id);
    const co = ci ? (checkoutPorCheckin.get(ci.id) ?? null) : null;
    return {
      reservaId: r.id,
      fechaInicio: r.fecha_inicio,
      fechaFin: r.fecha_fin,
      estado: r.estado,
      cupoNumero: r.cupo_numero,
      camaEtiqueta: camaEtiquetaPorId.get(r.cama_id) ?? "Sin cama",
      checkinAt: ci?.fecha_hora ?? null,
      checkoutAt: co,
      motivoCancelacion: r.motivo_cancelacion
    };
  });
}
