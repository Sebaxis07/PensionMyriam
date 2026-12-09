// Entorno compartido por las pruebas de extremo a extremo.
//
// Antes, cada prueba traía dentro el correo, la contraseña y la cadena
// de conexión escritos a mano, y apuntaban a cuentas que una instalación
// normal nunca crea (hallazgo B-02 de la auditoría del 30 de noviembre).
// Aquí se centralizan, con valores por defecto que coinciden con
// db/seed-instalacion-demo.sql, y todos se pueden cambiar por variable
// de entorno para correr contra otro stack.
import { expect, type Page } from "@playwright/test";
import fs from "fs";
import path from "path";

const RAIZ = path.resolve(__dirname, "..");

/** Lee una clave de un archivo .env sin depender de dotenv. */
function leerEnv(rutaRelativa: string, clave: string): string | undefined {
  try {
    const texto = fs.readFileSync(path.join(RAIZ, rutaRelativa), "utf-8");
    for (const linea of texto.split(/\r?\n/)) {
      const limpia = linea.trim();
      if (!limpia || limpia.startsWith("#")) continue;
      const i = limpia.indexOf("=");
      if (i > 0 && limpia.slice(0, i).trim() === clave) return limpia.slice(i + 1).trim();
    }
  } catch {
    // El archivo no existe en este equipo: se usa el valor por defecto.
  }
  return undefined;
}

/** Cuentas de demostración que crea db/seed-instalacion-demo.sql (ambas con rol administradora). */
export const EMAIL_ADMIN = process.env.E2E_ADMIN_EMAIL ?? "admin.demo@pension-local.test";
export const EMAIL_SEGUNDA_ADMIN =
  process.env.E2E_SEGUNDA_ADMIN_EMAIL ??
  process.env.E2E_ENCARGADA_EMAIL ??
  "encargada.demo@pension-local.test";
export const PASSWORD = process.env.E2E_PASSWORD ?? "DemoPension2026!";

/**
 * Conexión a Postgres. La contraseña sale de infra/.env, que es donde la
 * deja el instalador, así que no hay ninguna credencial escrita aquí.
 * El puerto cambia según exista o no el override de desarrollo, que
 * publica Postgres en 55432 para no chocar con otro stack del equipo.
 */
const CLAVE_PG = process.env.E2E_DB_PASSWORD ?? leerEnv("infra/.env", "POSTGRES_PASSWORD") ?? "changeme_dev_password";
const HAY_OVERRIDE = fs.existsSync(path.join(RAIZ, "infra", "docker-compose.override.yml"));
const PUERTO_PG = process.env.E2E_DB_PORT ?? (HAY_OVERRIDE ? "55432" : "5432");
export const DB_URL =
  process.env.E2E_DB_URL ?? `postgres://postgres:${CLAVE_PG}@127.0.0.1:${PUERTO_PG}/postgres`;

/** Dónde está servida la aplicación y su backend tras Caddy. */
export const BASE_URL = process.env.E2E_BASE_URL ?? "https://localhost";
export const API_BASE = process.env.E2E_POSTGREST_URL ?? `${BASE_URL}/rest/v1`;
export const GOTRUE_URL = process.env.E2E_GOTRUE_URL ?? `${BASE_URL}/auth/v1`;

/** Clave anónima, la misma que usa la aplicación. */
export const ANON_KEY =
  process.env.E2E_ANON_KEY ?? leerEnv("app/.env", "VITE_SUPABASE_ANON_KEY") ?? "";

/**
 * Texto que confirma que la sesión quedó iniciada. La barra de
 * navegación dice "Piezas" desde que se renombró la pestaña. Las
 * pruebas antiguas esperaban "Habitaciones de la Pensión", que ya no
 * existe en ninguna pantalla.
 */
export const BOTON_INICIO = "Piezas";

/**
 * Espera a que el indicador de sincronización diga que está al día.
 *
 * El mismo indicador se dibuja en dos lugares: en la barra lateral, que
 * solo existe en pantalla ancha y dice "Sincronizado", y en la cabecera,
 * que es la versión corta y dice "Al día". Las pruebas que corren en
 * tamaño de celular miraban solo el de la barra lateral, que ahí está
 * oculto, y fallaban sin que hubiera ningún defecto. Esta ayuda acepta
 * cualquiera de los dos, siempre que esté visible de verdad.
 */
export async function esperarSincronizado(page: Page, timeout = 25_000): Promise<void> {
  await expect(
    page.locator("[role=status]:visible").filter({ hasText: /Sincronizado|Al día/ }).first()
  ).toBeVisible({ timeout });
}
