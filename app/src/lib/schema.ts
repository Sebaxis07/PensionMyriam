import { Schema, Table, column } from "@powersync/web";

// Sprint 1: ciclo de vida completo de habitaciones (EP-02) + reserva de
// turista (HU-01). No incluye trabajador/contrato_empresa/consumo — esas
// llegan con Sprint 2 (EP-03), junto con sus propias reglas de
// sincronización (infra/powersync/config.yaml). Los nombres y tipos
// siguen 1:1 a db/migrations/0001_init.sql; los uuid/fecha/timestamp de
// Postgres se replican como texto (PowerSync/SQLite no tiene esos tipos
// nativos).
// En el celular de la Encargada llega EXACTAMENTE su propia fila (para
// resolver su usuario.id al escribir realizado_por/responsable); en el de
// la Administradora llega el directorio completo, que es lo que muestra
// la pestaña Cuentas de HU-36. Eso lo deciden dos buckets excluyentes por
// rol en infra/powersync/config.yaml — hasta el Sprint 5 un `select *`
// global replicaba la tabla entera a los dos celulares.
const usuario = new Table({
  auth_uid: column.text,
  rol: column.text,
  nombre: column.text,
  // HU-36 pide mostrar el correo; vive acá (y no solo en auth.users)
  // porque auth.users no se replica — ver 0017_seguridad_cuentas.sql.
  email: column.text,
  created_at: column.text,
  // Migración 0037: una cuenta inactiva no recibe datos ni puede operar.
  activa: column.integer,
  desactivada_en: column.text
});

const habitacion = new Table({
  numero: column.integer,
  capacidad: column.integer,
  estado: column.text,
  motivo_mantencion: column.text,
  // Migración 0038 (B05): trazabilidad de cuándo y quién marcó mantención
  // para resolver conflictos offline con "gana el que ocurrió primero".
  mantencion_desde: column.text,
  mantencion_por: column.text,
  // CAMBIO-01: CRUD de habitaciones en Ajustes (solo Administradora).
  activa: column.integer, // SQLite: boolean como 0/1
  creado_por: column.text,
  created_at: column.text
});

const cama = new Table({
  habitacion_id: column.text,
  numero: column.integer
});

const reserva = new Table({
  cupo_numero: column.integer,
  uuid_identificacion: column.text,
  motivo_cancelacion: column.text,
  cancelada_por: column.text,
  cancelada_en: column.text,
  uuid_cancelacion: column.text,
  tipo_cliente: column.text,
  cama_id: column.text,
  huesped_nombre: column.text,
  // Migración 0044: contacto opcional del turista para avisarle por WhatsApp
  // si su reserva es desplazada por prioridad comercial de empresa contratista.
  huesped_telefono: column.text,
  trabajador_id: column.text,
  contrato_empresa_id: column.text,
  fecha_inicio: column.text,
  fecha_fin: column.text,
  estado: column.text,
  creado_por: column.text,
  uuid_idempotente: column.text,
  created_at: column.text
});

const checkin = new Table({
  reserva_id: column.text,
  realizado_por: column.text,
  fecha_hora: column.text,
  uuid_idempotente: column.text
});

// PK real en Postgres es checkin_id (sin columna "id" propia); el select
// de infra/powersync/config.yaml alias ese valor como "id" para
// PowerSync, y lo deja también disponible acá como columna normal para
// poder buscar/filtrar por él.
const checkout = new Table({
  checkin_id: column.text,
  realizado_por: column.text,
  fecha_hora: column.text,
  uuid_idempotente: column.text
});

// 0027_aseo_detallado.sql: bitácora opcional de aseo por habitación y
// cama, ADICIONAL al flujo de `tipo` (diario/post_checkout) de arriba
// — ninguna columna nueva es obligatoria. `pendiente` es boolean en
// Postgres; PowerSync/SQLite no tiene boolean nativo, así que llega
// como 0/1 (column.integer), igual que cualquier otro boolean de
// PowerSync. `tareas` es un array de claves de tarea codificado como
// JSON en un solo `text` (no jsonb/text[]), para replicarse 1:1 igual
// que el resto de este esquema.
const aseo = new Table({
  habitacion_id: column.text,
  tipo: column.text,
  responsable: column.text,
  fecha_hora: column.text,
  uuid_idempotente: column.text,
  cama_id: column.text,
  modalidad: column.text,
  tareas: column.text,
  observaciones: column.text,
  pendiente: column.integer,
  responsable_declarado: column.text,
  aseo_corregido_id: column.text,
  justificacion_correccion: column.text
});

// Sprint 2 (EP-03): empresas, nómina y libro de consumos.
const empresa = new Table({
  razon_social: column.text,
  rut: column.text,
  contacto: column.text,
  created_at: column.text
});

// tarifa_convenida llega SOLO al dispositivo de administradora (bucket
// empresa_tarifas, ver infra/powersync/config.yaml) — en el celular de
// la Encargada esta columna queda simplemente vacía, nunca se
// sincroniza. No asumir que siempre tiene valor. Migración 0026: los
// servicios incluidos y la condición tributaria son la misma condición
// económica confidencial que tarifa_convenida, así que siguen el mismo
// tratamiento (solo administradora).
const contrato_empresa = new Table({
  empresa_id: column.text,
  vigencia_desde: column.text,
  vigencia_hasta: column.text,
  headcount: column.integer,
  tarifa_convenida: column.real,
  incluye_desayuno: column.integer, // SQLite: boolean como 0/1
  incluye_almuerzo: column.integer,
  incluye_cena: column.integer,
  condicion_tributaria: column.text, // 'neto' | 'con_iva' | null
  creado_por: column.text,
  created_at: column.text
});

// Auditoría de ajustes de cantidad contratada (migración 0026). No
// lleva montos ($) — solo cantidades y el motivo tipificado — así que,
// a diferencia de tarifa_convenida, SÍ se replica a ambos roles (igual
// que justificacion_descuadre): la RLS en Postgres solo restringe
// quién puede INSERTAR (administradora), no quién puede leerlo.
const contrato_empresa_ajuste = new Table({
  contrato_anterior_id: column.text,
  contrato_nuevo_id: column.text,
  cantidad_anterior: column.integer,
  cantidad_nueva: column.integer,
  fecha_efectiva: column.text,
  motivo: column.text,
  registrado_por: column.text,
  created_at: column.text
});

const trabajador = new Table({
  contrato_empresa_id: column.text,
  nombre: column.text,
  rut: column.text,
  cama_id: column.text,
  anonimizado_at: column.text,
  created_at: column.text
});

// tipo_consumo: cama_noche | desayuno | almuerzo | cena | colacion
// (0008_ledger_tipos.sql). producto_extra_id solo se llena cuando
// tipo_consumo = 'colacion' (constraint colacion_requiere_producto).
// registrado_por puede quedar vacío SOLO para cama_noche — es el único
// tipo que se genera sin un clic humano detrás (pg_cron, ver
// 0009_conciliacion_por_tipo.sql).
const consumo = new Table(
  {
    trabajador_id: column.text,
    tipo_consumo: column.text,
    recargo: column.real,
    producto_extra_id: column.text,
    fecha_hora: column.text,
    registrado_por: column.text,
    uuid_idempotente: column.text,
    consumo_corregido_id: column.text,
    justificacion_correccion: column.text,
    created_at: column.text
  },
  {
    indexes: {
      corregido: ["consumo_corregido_id"]
    }
  }
);

// Catálogo de extras con tarifa diferencial (HU-15) — la Administradora
// lo administra, el resto solo lo lee para mostrar nombre/precio.
const producto_extra = new Table({
  nombre: column.text,
  precio_unitario: column.real,
  created_at: column.text
});

// Qué tipos facturan por contrato completo (headcount) vs por consumo
// real — hoy: todos menos "colacion" (marcada como supuesto pendiente
// de confirmar, ver 0009_conciliacion_por_tipo.sql). Tabla chica, de
// solo lectura para la app.
const tipo_consumo_config = new Table({
  tipo: column.text,
  factura_por_contrato_completo: column.integer, // SQLite: boolean como 0/1
  nota: column.text
});

// Ahora por (contrato, fecha, TIPO) — antes era un solo agregado del
// día. "esperado" siempre es el headcount del contrato vigente, nunca
// el conteo de trabajadores realmente asignados/registrados.
const conciliacion_diaria = new Table({
  contrato_empresa_id: column.text,
  fecha: column.text,
  tipo: column.text,
  headcount_esperado: column.integer,
  cantidad_esperada: column.integer,
  cantidad_servida: column.integer,
  estado: column.text,
  calculado_at: column.text
});

const justificacion_descuadre = new Table({
  conciliacion_diaria_id: column.text,
  motivo: column.text,
  supervisor_nombre: column.text,
  supervisor_anonimizado_at: column.text,
  registrado_por: column.text,
  created_at: column.text
});

// Sprint 4 (EP-04) + Migración 0031 (Fase 1 v2): Control de costos de
// insumos, unidad base (g, ml, unidad), factores de conversión y PMP.
const insumo = new Table({
  nombre: column.text,
  categoria: column.text,
  unidad_medida: column.text,
  unidad_base: column.text, // 'g' | 'ml' | 'unidad'
  costo_promedio: column.real,
  cantidad_total: column.real
});

const insumo_unidad_conversion = new Table({
  insumo_id: column.text,
  unidad_compra: column.text,
  factor_a_base: column.real,
  creado_por: column.text,
  uuid_idempotente: column.text,
  created_at: column.text
});

const compra_insumo = new Table({
  insumo_id: column.text,
  categoria: column.text,
  monto_total: column.real,
  cantidad: column.real,
  unidad_compra: column.text,
  cantidad_compra: column.real,
  factor_conversion: column.real,
  rendimiento_estimado: column.real,
  fecha: column.text,
  registrado_por: column.text,
  uuid_idempotente: column.text,
  created_at: column.text,
  // Migración 0024: detalle real del comprobante (proveedor, medio de
  // pago, N° de boleta/factura, desglose neto/IVA). Todos opcionales:
  // no toda compra trae un comprobante con ese nivel de detalle.
  proveedor: column.text,
  descripcion: column.text,
  medio_pago: column.text,
  referencia_comprobante: column.text,
  monto_neto: column.real,
  monto_iva: column.real,
  observaciones: column.text
});

// Migración 0031 (Fase 1 v2): umbrales financieros y supuestos de
// costeo (fila única, id = 'singleton'). Exclusiva de la Administradora
// (bucket costos_insumos); nunca se replica al celular de la Encargada.
const config_costos = new Table({
  margen_objetivo_pct: column.real,
  margen_rojo_pct: column.real,
  varianza_aceptable_pct: column.real,
  varianza_alerta_pct: column.real,
  cobertura_minima_conteo_pct: column.real,
  supuesto_costo_diario: column.real,
  minimo_rendimiento_declarado_pct: column.real,
  actualizado_por: column.text,
  updated_at: column.text
});

// Sprint 5 (HU-39): parámetros del negocio que la Administradora edita
// (contacto, tarifa base por noche, datos de transferencia) más el plazo
// de gracia de anonimización de HU-33. Fila única, id = 'singleton'.
// Replicada a los DOS celulares porque el voucher PDF y el mensaje de
// WhatsApp se arman desde la réplica local, también sin señal; editarla
// sigue siendo exclusivo de la Administradora (RLS config_negocio_update).
const config_negocio = new Table({
  nombre_pension: column.text,
  whatsapp_contacto: column.text,
  correo_contacto_arco: column.text,
  banco_nombre: column.text,
  tipo_cuenta: column.text,
  titular_nombre: column.text,
  rut_titular: column.text,
  tarifa_base_noche: column.real,
  // Migración 0048: precios rápidos para venta particular / al paso en comedor.
  precio_desayuno_particular: column.real,
  precio_almuerzo_particular: column.real,
  precio_cena_particular: column.real,
  precio_cena_especial_particular: column.real,
  dias_gracia_anonimizacion: column.integer,
  // Migración 0030: interruptor de la pantalla de conteo semanal
  // (Fase 2). SQLite: boolean como 0/1. Apagado oculta la pantalla sin
  // borrar ningún conteo ya registrado.
  conteo_stock_habilitado: column.integer,
  // Migración 0031 (Fase 1 v2): interruptor de recetas (apagado por defecto).
  recetas_habilitado: column.integer,
  // Columna conservada por compatibilidad con el esquema de 0031: el rol
  // único retiró el interruptor de la interfaz, pero la columna sigue en Postgres.
  compras_encargada_habilitado: column.integer,
  actualizado_por: column.text,
  updated_at: column.text
});

// Migración 0030 (Fase 2 de EP-04) — conteo físico de insumos.
//
// Las dos tablas llegan a los DOS celulares porque no tienen ni un
// peso: `movimiento_stock` guarda cantidades contadas y
// `conteo_insumo_config` guarda qué contar, con nombre y unidad
// copiados de `insumo` (que sigue siendo solo de la Administradora,
// porque lleva costo_promedio). El costo del consumo medido se calcula
// cruzando las dos cosas, y ese cruce solo lo puede hacer el celular de
// la Administradora: es el único que tiene la otra mitad.
//
// `movimiento_stock` es append-only, igual que `consumo` y `aseo`: una
// corrección es un movimiento nuevo de tipo "ajuste", nunca un UPDATE.
// El conector descarta PATCH/DELETE sobre esta tabla y la sube con un
// INSERT plano (ver connector.ts).
const movimiento_stock = new Table({
  insumo_id: column.text,
  tipo: column.text, // conteo | ajuste | merma
  // En un conteo: lo que hay. En un ajuste o merma: la diferencia CON
  // SIGNO. Nunca un total recalculado por el cliente — guardar deltas
  // es lo que evita que dos celulares sin conexión se sobrescriban.
  cantidad: column.real,
  unidad: column.text,
  fecha: column.text,
  // Migración 0033 (Fase 3 v2): inicio_de_dia | cierre_de_dia
  momento: column.text,
  registrado_por: column.text,
  motivo: column.text,
  uuid_idempotente: column.text,
  created_at: column.text
});

const conteo_insumo_config = new Table({
  insumo_id: column.text,
  nombre_visible: column.text,
  unidad_medida: column.text,
  orden: column.integer,
  activo: column.integer, // SQLite: boolean como 0/1
  creado_por: column.text,
  created_at: column.text
});

// Migración 0032 (Fase 2 v2): platos, recetas versionadas y menú del día.
// `plato` y `menu_dia` llegan a ambos roles (cero pesos); `receta_version`
// y `receta_item` solo a la Administradora (bucket `costos_insumos`).
const plato = new Table({
  nombre: column.text,
  tipo_comida: column.text, // desayuno | almuerzo | cena | colacion
  activo: column.integer, // SQLite: boolean como 0/1
  es_estandar: column.integer, // SQLite: boolean como 0/1
  creado_por: column.text,
  uuid_idempotente: column.text,
  created_at: column.text
});

const receta_version = new Table({
  plato_id: column.text,
  vigente_desde: column.text,
  creado_por: column.text,
  uuid_idempotente: column.text,
  created_at: column.text
});

const receta_item = new Table({
  version_id: column.text,
  insumo_id: column.text,
  cantidad_neta: column.real,
  merma_pct: column.real,
  uuid_idempotente: column.text
});

const menu_dia = new Table({
  fecha: column.text,
  tipo_comida: column.text,
  plato_id: column.text,
  registrado_por: column.text,
  uuid_idempotente: column.text,
  created_at: column.text
});

// Sprint 5 (HU-33): el cierre de facturación de un período. Es el hecho
// que arranca el plazo de retención de datos personales (la purga de
// pg_cron cuenta los días desde `cerrado_at`). Lleva total_facturado, así
// que solo se replica al celular de la Administradora (bucket
// cierre_facturacion_administradora) — en el de la Encargada esta tabla
// queda simplemente vacía.
const cierre_facturacion = new Table({
  contrato_empresa_id: column.text,
  periodo_anio: column.integer,
  periodo_mes: column.integer,
  total_facturado: column.real,
  cerrado_por: column.text,
  cerrado_at: column.text,
  uuid_idempotente: column.text
});

// Tabla SOLO LOCAL (no sincroniza, PowerSync nunca la sube ni la baja):
// evidencia recuperable de operaciones que el servidor rechazó de forma
// permanente al sincronizar (HU-28/HU-42). Antes de esto, un rechazo
// permanente solo dejaba un console.warn y la fila desaparecía sin
// rastro para la usuaria — ver connector.ts.
const operacion_rechazada = new Table(
  {
    tabla: column.text,
    operacion: column.text,
    motivo: column.text,
    datos_json: column.text,
    fecha_hora: column.text,
    // Fase 2 (pantalla Revisión): metadatos simples para clasificar y
    // sugerir acción sin depender de códigos técnicos.
    tipo_conflicto: column.text,
    mensaje_simple: column.text,
    accion_sugerida: column.text,
    // HU-42: "la Administradora revisa el resumen y puede resolverlo" —
    // marca manual de que ya se hizo cargo del rechazo (ej. reasignó la
    // cama). No borra la fila: el rechazo sigue siendo evidencia
    // auditable, solo deja de pedir atención.
    resuelta: column.integer,
    resuelta_por: column.text,
    resuelta_en: column.text,
    revisado_en: column.text
  },
  { localOnly: true }
);

// Migración 0038 (Fase 1 conflictos): avisos amarillos creados por el
// servidor cuando un cambio offline que llegó primero fue desplazado por
// otro evento ocurrido antes (ej. mantención desplazada por un ingreso).
const aviso_conflicto = new Table({
  destinatario_id: column.text,
  tipo: column.text,
  severidad: column.text,
  habitacion_id: column.text,
  habitacion_numero: column.integer,
  fecha_hora: column.text,
  // Migración 0044: detalle JSON con datos de contacto del turista desplazado.
  detalle_json: column.text,
  resuelto: column.integer,
  resuelto_en: column.text
});

// Migración 0043: confirmación explícita e inmutable de que no hubo
// compras en una semana. Exclusiva de Gestión (bucket costos_insumos).
const declaracion_sin_compras = new Table({
  fecha_desde: column.text,
  fecha_hasta: column.text,
  registrado_por: column.text,
  uuid_idempotente: column.text,
  created_at: column.text
});

// Migración 0048: registro inmutable (append-only) de comidas vendidas al
// paso a público general / turistas. Sin datos personales.
const venta_particular = new Table({
  tipo_comida: column.text, // desayuno | almuerzo | cena | colacion
  cantidad: column.integer,
  monto_unitario: column.real,
  producto_extra_id: column.text,
  referencia_cliente: column.text,
  fecha_hora: column.text,
  registrado_por: column.text,
  uuid_idempotente: column.text,
  venta_corregida_id: column.text,
  justificacion_correccion: column.text,
  created_at: column.text
});

export const AppSchema = new Schema({
  usuario,
  habitacion,
  cama,
  reserva,
  checkin,
  checkout,
  aseo,
  empresa,
  contrato_empresa,
  contrato_empresa_ajuste,
  trabajador,
  consumo,
  venta_particular,
  producto_extra,
  tipo_consumo_config,
  conciliacion_diaria,
  justificacion_descuadre,
  insumo,
  insumo_unidad_conversion,
  compra_insumo,
  declaracion_sin_compras,
  movimiento_stock,
  conteo_insumo_config,
  plato,
  receta_version,
  receta_item,
  menu_dia,
  config_negocio,
  config_costos,
  cierre_facturacion,
  aviso_conflicto,
  operacion_rechazada
});

export type Database = (typeof AppSchema)["types"];
