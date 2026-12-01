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

/**
 * P-11 (cierre de entrega). A quién llamar si se olvidó la contraseña.
 *
 * No hay autorregistro ni envío de correos, así que restablecer una
 * contraseña es un procedimiento manual del equipo por SSH. Eso es una
 * decisión del proyecto, no un olvido, pero la pantalla de ingreso no lo
 * decía por ningún lado y la usuaria quedaba sin saber qué hacer
 * (hallazgo I-05).
 *
 * El valor NO está escrito en el código: se configura en app/.env con
 * VITE_CONTACTO_SOPORTE. Mientras el equipo no ponga su dato real, la
 * pantalla muestra el texto de marcador, que es feo a propósito para que
 * no pase desapercibido en la entrega.
 */
export const CONTACTO_SOPORTE =
  import.meta.env.VITE_CONTACTO_SOPORTE?.trim() || "POR COMPLETAR POR EL EQUIPO";

