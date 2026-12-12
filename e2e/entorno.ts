// Entorno compartido por las pruebas de extremo a extremo.
//
// Antes, cada prueba traía dentro el correo, la contraseña y la cadena
// de conexión escritos a mano, y apuntaban a cuentas que una instalación
// normal nunca crea (hallazgo B-02 de la auditoría del 30 de noviembre).
// Aquí se centralizan, con valores por defecto que coinciden con
// db/seed-instalacion-demo.sql, y todos se pueden cambiar por variable
// de entorno para correr contra otro stack.
import { expect, type Page } from "@playwright/test";
import { execFileSync } from "child_process";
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
 *
 * El puerto NO se puede deducir de la existencia de
 * infra/docker-compose.override.yml: ese archivo publica Postgres en 55432,
 * pero un stack creado antes de que el archivo existiera sigue publicando
 * 5432, y entonces todas las pruebas que tocan la base mueren con
 * "connect ECONNREFUSED 127.0.0.1:55432" sin que haya ningún defecto (así
 * fallaron 3 de los 4 casos del Paquete A el 11 de diciembre). Ahora el
 * puerto se averigua de verdad:
 *   1. E2E_DB_URL completa, si está definida, manda sobre todo lo demás.
 *   2. E2E_DB_PORT, si está definida, se respeta sin probar nada.
 *   3. Si no, se prueban los dos puertos conocidos y se exige que la base
 *      que responda sea la de este proyecto (tiene que existir la tabla
 *      `usuario`), porque en la máquina del equipo hay otros Postgres
 *      locales de otros proyectos escuchando en 5432.
 *   4. Si ninguno responde, se usa el valor que se deducía antes, para que
 *      el mensaje de error siga siendo el mismo de siempre.
 */
const CLAVE_PG = process.env.E2E_DB_PASSWORD ?? leerEnv("infra/.env", "POSTGRES_PASSWORD") ?? "changeme_dev_password";
const HAY_OVERRIDE = fs.existsSync(path.join(RAIZ, "infra", "docker-compose.override.yml"));

/**
 * Prueba los puertos candidatos y devuelve el primero que sea la base de
 * este proyecto. Corre en un proceso hijo porque `pg` solo sabe conectarse
 * de forma asíncrona y DB_URL se exporta como constante: así ninguna prueba
 * tiene que cambiar para esperar la detección.
 */
function detectarPuertoPostgres(clave: string, candidatos: string[]): string | undefined {
  const guion = `
const { Client } = require("pg");
(async () => {
  const clave = process.env.__E2E_PG_CLAVE || "";
  const puertos = (process.env.__E2E_PG_PUERTOS || "").split(",").filter(Boolean);
  for (const puerto of puertos) {
    const c = new Client({
      connectionString: "postgres://postgres:" + clave + "@127.0.0.1:" + puerto + "/postgres",
      connectionTimeoutMillis: 2000
    });
    try {
      await c.connect();
      // Confirma que es la base del proyecto y no otro Postgres local ajeno.
      await c.query("select count(*) from public.usuario");
      console.log(puerto);
      await c.end();
      process.exit(0);
    } catch {
      try { await c.end(); } catch {}
    }
  }
  process.exit(1);
})();
`;
  try {
    const salida = execFileSync(process.execPath, ["-e", guion], {
      cwd: RAIZ,
      encoding: "utf-8",
      timeout: 15_000,
      stdio: ["ignore", "pipe", "ignore"],
      // La contraseña va por variable de entorno, no por argumentos, para
      // que no quede a la vista en la lista de procesos del sistema.
      env: { ...process.env, __E2E_PG_CLAVE: clave, __E2E_PG_PUERTOS: candidatos.join(",") }
    });
    const puerto = salida.trim().split(/\r?\n/).pop();
    return puerto && /^\d+$/.test(puerto) ? puerto : undefined;
  } catch {
    return undefined;
  }
}

function resolverDbUrl(): string {
  if (process.env.E2E_DB_URL) return process.env.E2E_DB_URL;
  const candidatos = HAY_OVERRIDE ? ["55432", "5432"] : ["5432", "55432"];
  const puerto =
    process.env.E2E_DB_PORT ??
    detectarPuertoPostgres(CLAVE_PG, candidatos) ??
    (HAY_OVERRIDE ? "55432" : "5432");
  return `postgres://postgres:${CLAVE_PG}@127.0.0.1:${puerto}/postgres`;
}

export const DB_URL = resolverDbUrl();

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
