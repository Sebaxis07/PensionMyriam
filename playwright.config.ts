import { defineConfig } from "@playwright/test";

/**
 * Configuración de la suite de extremo a extremo de e2e/.
 *
 * Vive en la raíz y no en app/ a propósito. e2e/ está fuera de app/, así
 * que Node resolvía `@playwright/test` subiendo por el árbol de carpetas
 * y no lo encontraba nunca: ese era el hallazgo B-01 de la auditoría del
 * 30 de noviembre ("Cannot find module @playwright/test"). Al poner la
 * configuración y las dependencias en la raíz, config y pruebas cargan
 * la misma copia de Playwright y desaparece también el error
 * "Requiring @playwright/test second time".
 *
 * Requiere el stack levantado a mano (infra/docker-compose.yml) y la
 * aplicación servida. Por defecto apunta a https://localhost, que es lo
 * que sirve Caddy tras `instalacion/levantar`. Para el servidor de Vite
 * se pasa E2E_BASE_URL.
 *
 * Variables de entorno que acepta:
 *   E2E_BASE_URL      dónde está la aplicación (por defecto https://localhost)
 *   E2E_CHANNEL       canal del navegador: vacío usa el Chromium de
 *                     Playwright, "msedge" o "chrome" usan el del sistema
 *   E2E_DB_URL        cadena de conexión a Postgres
 *   E2E_ADMIN_EMAIL / E2E_ENCARGADA_EMAIL / E2E_PASSWORD
 *                     cuentas con las que inician sesión las pruebas
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "*.spec.ts",
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  outputDir: "test-results/e2e",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "https://localhost",
    ignoreHTTPSErrors: true,
    channel: process.env.E2E_CHANNEL || undefined,
    trace: "retain-on-failure",
    video: "retain-on-failure"
  }
});
