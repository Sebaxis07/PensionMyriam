// Todas las rutas pasan por Caddy con las mismas rutas que espera
// supabase-js (/auth/v1, /rest/v1) y PowerSync (/sync). En dev apuntan
// a localhost; en producción o túnel Cloudflare, se adaptan al origen del navegador.
const isBrowser = typeof window !== "undefined";
const isLocalhost =
  isBrowser &&
  (window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname.endsWith(".local"));

export const SUPABASE_URL =
  isBrowser && !isLocalhost
    ? window.location.origin
    : (import.meta.env.VITE_SUPABASE_URL ?? "http://localhost:8080");

export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? "";

export const POWERSYNC_URL =
  isBrowser && !isLocalhost
    ? `${window.location.origin}/sync`
    : (import.meta.env.VITE_POWERSYNC_URL ?? "http://localhost:8080/sync");

