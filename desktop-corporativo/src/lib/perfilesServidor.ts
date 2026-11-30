import type { PerfilServidor } from "./tipos";

const STORAGE_KEY = "pm_desktop_perfiles_servidor_v1";
const ACTIVO_KEY = "pm_desktop_perfil_activo_v1";

export const PERFIL_LOCAL_DEFAULT: PerfilServidor = {
  id: "local-dev",
  nombre: "Servidor Local (Docker / Caddy)",
  url: "http://localhost:8080",
  anonKey: ""
};

export function normalizarUrlServidor(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export function cargarPerfilesServidor(): PerfilServidor[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [PERFIL_LOCAL_DEFAULT];
    const parsed = JSON.parse(raw) as PerfilServidor[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [PERFIL_LOCAL_DEFAULT];
    }
    return parsed;
  } catch {
    return [PERFIL_LOCAL_DEFAULT];
  }
}

export function guardarPerfilesServidor(perfiles: PerfilServidor[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(perfiles));
}

export function cargarPerfilActivoId(): string {
  return localStorage.getItem(ACTIVO_KEY) || PERFIL_LOCAL_DEFAULT.id;
}

export function guardarPerfilActivoId(id: string): void {
  localStorage.setItem(ACTIVO_KEY, id);
}
