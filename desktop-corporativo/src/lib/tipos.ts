export type RolUsuario = "administradora" | "encargada";

export interface Usuario {
  id: string;
  auth_uid: string;
  rol: RolUsuario;
  nombre: string;
  email: string | null;
  created_at: string;
}

export interface Empresa {
  id: string;
  razon_social: string;
  rut: string | null;
  contacto: string | null;
  created_at: string;
}

export type CondicionTributaria = "neto" | "con_iva" | null;

export interface ContratoEmpresa {
  id: string;
  empresa_id: string;
  vigencia_desde: string; // YYYY-MM-DD
  vigencia_hasta: string | null; // YYYY-MM-DD | null (indefinido)
  headcount: number;
  tarifa_convenida: number | null;
  incluye_desayuno: boolean | null;
  incluye_almuerzo: boolean | null;
  incluye_cena: boolean | null;
  condicion_tributaria: CondicionTributaria;
  creado_por: string | null;
  created_at: string;
}

export interface ContratoEmpresaAjuste {
  id: string;
  contrato_anterior_id: string;
  contrato_nuevo_id: string;
  cantidad_anterior: number;
  cantidad_nueva: number;
  fecha_efectiva: string;
  motivo: string;
  registrado_por: string;
  created_at: string;
}

export interface HabitacionResumen {
  id: string;
  numero: number;
  estado: string;
}

export interface CamaResumen {
  id: string;
  habitacion_id: string;
  numero: number;
  habitacion_numero?: number;
}

export interface Trabajador {
  id: string;
  contrato_empresa_id: string;
  nombre: string;
  rut: string | null;
  cama_id: string | null;
  anonimizado_at: string | null;
  created_at: string;
  cama_etiqueta?: string | null;
}

export type TipoConsumo = "cama_noche" | "desayuno" | "almuerzo" | "cena" | "colacion";

export interface ProductoExtra {
  id: string;
  nombre: string;
  precio_unitario: number;
  created_at: string;
}

export interface ConsumoVigente {
  id: string;
  trabajador_id: string;
  tipo_consumo: TipoConsumo;
  recargo: number;
  producto_extra_id: string | null;
  fecha_hora: string;
  registrado_por: string | null;
  uuid_idempotente: string;
  consumo_corregido_id: string | null;
  justificacion_correccion: string | null;
  created_at: string;
}

export type EstadoConciliacion =
  | "cuadrado"
  | "con_diferencia_pendiente"
  | "con_diferencia_justificada";

export interface ConciliacionDiaria {
  id: string;
  contrato_empresa_id: string;
  fecha: string; // YYYY-MM-DD
  tipo: TipoConsumo;
  headcount_esperado: number;
  cantidad_esperada: number;
  cantidad_servida: number;
  estado: EstadoConciliacion;
  calculado_at: string;
}

export const MOTIVOS_DESCUADRE = [
  "turno_extra",
  "almuerzo_mina",
  "corte_ruta",
  "ausencia_justificada",
  "otro"
] as const;

export type MotivoDescuadre = (typeof MOTIVOS_DESCUADRE)[number];

export const ETIQUETAS_MOTIVO: Record<MotivoDescuadre, string> = {
  turno_extra: "Turno Extra",
  almuerzo_mina: "Almuerzo en Mina",
  corte_ruta: "Corte de Ruta",
  ausencia_justificada: "Ausencia Justificada",
  otro: "Otro motivo"
};

export const ETIQUETAS_TIPO_CONSUMO: Record<TipoConsumo, string> = {
  cama_noche: "Cama / Noche",
  desayuno: "Desayuno",
  almuerzo: "Almuerzo",
  cena: "Cena",
  colacion: "Colación Extra"
};

export interface JustificacionDescuadre {
  id: string;
  conciliacion_diaria_id: string;
  motivo: MotivoDescuadre;
  supervisor_nombre: string;
  supervisor_anonimizado_at: string | null;
  registrado_por: string;
  created_at: string;
}

export interface PerfilServidor {
  id: string;
  nombre: string;
  url: string;
  anonKey: string;
}

export interface DatosCorporativosEmpresa {
  empresa: Empresa;
  contratos: ContratoEmpresa[];
  ajustes: ContratoEmpresaAjuste[];
  trabajadores: Trabajador[];
  productosExtra: ProductoExtra[];
  consumos: ConsumoVigente[];
  conciliaciones: ConciliacionDiaria[];
  justificaciones: JustificacionDescuadre[];
}

export interface FichaRrhhLocal {
  cargo: string;
  faena: string;
  turno: string;
  telefono: string;
  contactoEmergencia: string;
  restriccionesAlimentarias: string;
  observaciones: string;
  updatedAt?: string;
}

export interface EstadiaTrabajador {
  reservaId: string;
  fechaInicio: string;
  fechaFin: string | null;
  estado: string;
  cupoNumero: number | null;
  camaEtiqueta: string;
  checkinAt: string | null;
  checkoutAt: string | null;
  motivoCancelacion: string | null;
}

export interface CamaConDisponibilidad {
  id: string;
  habitacionId: string;
  habitacionNumero: number;
  habitacionEstado: string;
  camaNumero: number;
  etiqueta: string;
  ocupadaPorTrabajadorId: string | null;
  ocupadaPorNombre: string | null;
}
