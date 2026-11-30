import type { FichaRrhhLocal } from "./tipos";

const STORAGE_KEY = "pm_desktop_ficha_rrhh_v1";

export const TURNOS_PREDEFINIDOS = [
  "7x7",
  "14x14",
  "10x10",
  "5x2",
  "4x3",
  "Turno Noche",
  "Otro"
] as const;

export const FICHA_RRHH_VACIA: FichaRrhhLocal = {
  cargo: "",
  faena: "",
  turno: "",
  telefono: "",
  contactoEmergencia: "",
  restriccionesAlimentarias: "",
  observaciones: ""
};

export function cargarTodasFichasRrhh(): Record<string, FichaRrhhLocal> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, FichaRrhhLocal>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function cargarFichaRrhh(trabajadorId: string): FichaRrhhLocal {
  const todas = cargarTodasFichasRrhh();
  return { ...FICHA_RRHH_VACIA, ...(todas[trabajadorId] ?? {}) };
}

export function guardarFichaRrhh(trabajadorId: string, ficha: FichaRrhhLocal): FichaRrhhLocal {
  const todas = cargarTodasFichasRrhh();
  const limpia: FichaRrhhLocal = {
    cargo: ficha.cargo.trim(),
    faena: ficha.faena.trim(),
    turno: ficha.turno.trim(),
    telefono: ficha.telefono.trim(),
    contactoEmergencia: ficha.contactoEmergencia.trim(),
    restriccionesAlimentarias: ficha.restriccionesAlimentarias.trim(),
    observaciones: ficha.observaciones.trim(),
    updatedAt: new Date().toISOString()
  };
  todas[trabajadorId] = limpia;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todas));
  return limpia;
}
