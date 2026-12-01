import { defineConfig } from "@playwright/test";

// Configuración SOLO de auditoría. No forma parte de la app ni del
// pipeline del proyecto. Corre contra el stack ya levantado
// (infra/docker-compose.yml con Caddy sirviendo app/dist en
// https://localhost) y usa Microsoft Edge porque esta máquina no tiene
// Chrome ni los navegadores propios de Playwright instalados.
export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  outputDir: "../logs/playwright-auditoria",
  use: {
    baseURL: process.env.AUD_BASE_URL ?? "https://localhost",
    ignoreHTTPSErrors: true,
    // Desde P-03 el repositorio tiene su propio Chromium instalado
    // (npm run e2e:navegadores), así que ya no hace falta depender de
    // un navegador del sistema. AUD_CHANNEL sigue permitiendo usar
    // "msedge" o "chrome" si se quiere comparar.
    channel: process.env.AUD_CHANNEL || undefined,
    trace: "off",
    video: "off"
  }
});
