// Capturas móviles (390x844) para la presentación e informe del módulo
// Costos, Stock, Recetas y Márgenes (v2).
//
// PRERREQUISITOS (SOLO DESARROLLO, NUNCA PRODUCCIÓN):
//   1. Levantar stack local: .\levantar-dev.bat
//   2. Cargar datos demo:    .\scripts\cargar-seed-demo-costos.ps1
//   3. Ejecutar este script:
//      npx.cmd playwright test e2e/capturas-demo-costos.spec.ts
//
// Guarda 6 capturas en docs/costos-recetas-v2/capturas/:
//   01_menu_dia_encargada.png        (Encargada — solo menú del día, cero precios)
//   02_receta_costo_en_vivo.png      (Administradora — editor de receta)
//   03_stock_con_varianza.png        (Administradora — stock y sugerencia de receta)
//   04_conteo_semanal.png            (Administradora — conteo físico con momento)
//   05_margen_por_contrato.png       (Administradora — ganancia por contrato B2B)
//   06_insignia_confiabilidad.png    (Administradora — insignia y desglose de métodos)

import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";

const OUT_DIR = path.resolve(process.cwd(), "docs", "costos-recetas-v2", "capturas");
const EMAIL_ADMIN = process.env.DEMO_ADMIN_EMAIL ?? "admin@pension.local";
const EMAIL_ENCARGADA = process.env.DEMO_ENCARGADA_EMAIL ?? "encargada@pension.local";
const PASSWORD = process.env.DEMO_PASSWORD ?? "Paposo2026!";

test.use({ viewport: { width: 390, height: 844 } });

async function prepararPagina(page: Page, email: string) {
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });
  await page.goto("/");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByText("Sincronizado")).toBeVisible({ timeout: 25_000 });
}

test.describe.serial("Capturas móviles demo — Costos, Stock, Recetas y Márgenes v2", () => {
  test.beforeAll(() => {
    fs.mkdirSync(OUT_DIR, { recursive: true });
  });

  test("01 — Menú del día (Encargada, sin datos financieros)", async ({ page }) => {
    await prepararPagina(page, EMAIL_ENCARGADA);
    await page.getByRole("button", { name: /Comidas|Consumos/i }).first().click();
    await expect(page.getByText(/Menú del día/i)).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: path.join(OUT_DIR, "01_menu_dia_encargada.png"), fullPage: false });
  });

  test("02 a 06 — Pantallas de la Administradora", async ({ page }) => {
    await prepararPagina(page, EMAIL_ADMIN);

    // 02. Receta con costo en vivo
    await page.getByRole("button", { name: /Costos/i }).first().click();
    await page.getByRole("button", { name: /^Platos$/i }).click();
    await expect(page.getByText(/Arroz con pollo \(Demo\)/i)).toBeVisible({ timeout: 15_000 });
    await page.getByText(/Arroz con pollo \(Demo\)/i).first().click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, "02_receta_costo_en_vivo.png"), fullPage: true });

    // Volver al módulo si abrió modal/editor
    const btnCerrar = page.getByRole("button", { name: /Cerrar|Volver/i }).first();
    if (await btnCerrar.isVisible().catch(() => false)) {
      await btnCerrar.click();
    }

    // 03. Stock con varianza y sugerencia "Revisar la receta"
    await page.getByRole("button", { name: /^Stock$/i }).click();
    await expect(page.getByText(/Arroz grado 1 \(Demo\)/i)).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, "03_stock_con_varianza.png"), fullPage: true });

    // 04. Conteo semanal integrado
    await page.getByRole("button", { name: /^Contar$/i }).click();
    await expect(page.getByText(/Antes de empezar el día/i)).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, "04_conteo_semanal.png"), fullPage: true });

    // 05 y 06. Dashboard Admin — Nuevo Resumen del mes simplificado y Ver detalle de costos
    await page.getByRole("button", { name: /Resumen|Inicio|Dashboard/i }).first().click();
    await expect(page.getByText("¿Cómo va el mes?")).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(400);

    // 05. Nuevo Resumen del mes (5 bloques simples)
    await page.screenshot({ path: path.join(OUT_DIR, "05_resumen_mes_simple.png"), fullPage: true });

    // 06. Pantalla secundaria "Ver detalle de costos" (proyección, tarifa mínima, confiabilidad)
    await page.getByRole("button", { name: /Ver detalle de costos/i }).click();
    await expect(page.getByText("Detalle de costos y proyección")).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, "06_detalle_costos_confiabilidad.png"), fullPage: true });
  });
});
