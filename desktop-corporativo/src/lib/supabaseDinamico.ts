import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { normalizarUrlServidor } from "./perfilesServidor";
import type { PerfilServidor, Usuario } from "./tipos";

export interface ConfigLocalDetectada {
  encontrado: boolean;
  url: string | null;
  anon_key: string | null;
  origen: string | null;
}

/**
 * Detecta si la aplicación se está ejecutando dentro del runtime nativo de Tauri v2.
 */
export function esEntornoTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * Determina si una URL apunta al servidor local o red LAN (donde Caddy usa CA interna autofirmada).
 */
export function esHostLocalOLan(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    const h = u.hostname.toLowerCase();
    return (
      h === "localhost" ||
      h === "127.0.0.1" ||
      h.endsWith(".local") ||
      h.startsWith("192.168.") ||
      h.startsWith("10.")
    );
  } catch {
    return false;
  }
}

/**
 * Busca automáticamente la configuración de app/.env en este equipo (solo Tauri).
 */
export async function detectarConfigLocal(): Promise<ConfigLocalDetectada> {
  if (!esEntornoTauri()) {
    return { encontrado: false, url: null, anon_key: null, origen: null };
  }
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<ConfigLocalDetectada>("detectar_config_local");
  } catch {
    return { encontrado: false, url: null, anon_key: null, origen: null };
  }
}

/**
 * Devuelve un fetch sin restricciones CORS cuando corre dentro de Tauri
 * (usando @tauri-apps/plugin-http sobre Rust reqwest). Para hosts locales/LAN
 * acepta el certificado autofirmado de Caddy sin exigir pasos manuales.
 */
async function obtenerFetchAdaptado(): Promise<typeof fetch> {
  if (esEntornoTauri()) {
    const { fetch: tauriFetch } = await import("@tauri-apps/plugin-http");
    const wrappedFetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      const opcionesTauri = esHostLocalOLan(urlStr)
        ? {
            ...init,
            danger: {
              acceptInvalidCerts: true,
              acceptInvalidHostnames: true
            }
          }
        : init;

      return tauriFetch(input as string | URL | Request, opcionesTauri as never);
    }) as typeof fetch;

    return wrappedFetch;
  }
  return globalThis.fetch.bind(globalThis);
}

let clienteActual: SupabaseClient | null = null;
let perfilActual: PerfilServidor | null = null;

export function obtenerClienteSupabase(): SupabaseClient {
  if (!clienteActual) {
    throw new Error("No hay conexión activa con el servidor.");
  }
  return clienteActual;
}

export function obtenerPerfilConectado(): PerfilServidor | null {
  return perfilActual;
}

export async function inicializarClienteServidor(perfil: PerfilServidor): Promise<SupabaseClient> {
  const url = normalizarUrlServidor(perfil.url);
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    throw new Error("La URL del servidor debe comenzar con http:// o https://");
  }
  if (!perfil.anonKey.trim()) {
    throw new Error(
      "Falta la clave de acceso del servidor (Anon Key). Ábrelo en Configuración avanzada."
    );
  }

  const customFetch = await obtenerFetchAdaptado();

  clienteActual = createClient(url, perfil.anonKey.trim(), {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: `pm-corp-auth-${perfil.id}`
    },
    global: {
      fetch: customFetch
    }
  });
  perfilActual = { ...perfil, url };
  return clienteActual;
}

export async function probarConexionServidor(
  urlRaw: string,
  anonKey: string
): Promise<{ ok: boolean; mensaje: string; latenciaMs: number }> {
  const inicio = performance.now();
  const url = normalizarUrlServidor(urlRaw);
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return {
      ok: false,
      mensaje: "URL inválida. Usa http:// o https://",
      latenciaMs: 0
    };
  }

  try {
    const customFetch = await obtenerFetchAdaptado();
    const res = await customFetch(`${url}/auth/v1/health`, {
      method: "GET",
      headers: anonKey.trim() ? { apikey: anonKey.trim() } : undefined
    });
    const latenciaMs = Math.round(performance.now() - inicio);
    if (res.ok) {
      return {
        ok: true,
        mensaje: `Conectado (${latenciaMs} ms)`,
        latenciaMs
      };
    }
    return {
      ok: false,
      mensaje: `El servidor respondió HTTP ${res.status}.`,
      latenciaMs
    };
  } catch (err) {
    const latenciaMs = Math.round(performance.now() - inicio);
    const detalle = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      mensaje: `Sin respuesta de ${url}. Verifica que el servidor esté encendido. (${detalle})`,
      latenciaMs
    };
  }
}

export async function iniciarSesionAdministradora(
  perfil: PerfilServidor,
  email: string,
  password: string
): Promise<{ usuario: Usuario; client: SupabaseClient }> {
  const client = await inicializarClienteServidor(perfil);

  const { data: authData, error: authError } = await client.auth.signInWithPassword({
    email: email.trim(),
    password
  });

  if (authError || !authData.user) {
    throw new Error(authError?.message || "Correo o contraseña incorrectos.");
  }

  const { data: usuarioData, error: userError } = await client
    .from("usuario")
    .select("id, auth_uid, rol, nombre, email, created_at")
    .eq("auth_uid", authData.user.id)
    .maybeSingle();

  if (userError || !usuarioData) {
    await client.auth.signOut();
    throw new Error(
      "Tu cuenta inició sesión, pero no tiene perfil en la tabla public.usuario."
    );
  }

  const usuario = usuarioData as Usuario;
  if (usuario.rol !== "administradora") {
    await client.auth.signOut();
    throw new Error(
      "Acceso restringido: esta Consola Corporativa es exclusiva para cuentas de Administradora."
    );
  }

  return { usuario, client };
}

export async function cerrarSesionCorporativa(): Promise<void> {
  if (clienteActual) {
    await clienteActual.auth.signOut().catch(() => {});
  }
  clienteActual = null;
  perfilActual = null;
}
