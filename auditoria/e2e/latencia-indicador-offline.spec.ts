// Mide cuanto demora la PWA en avisar que se quedo sin red.
// Corta la red del contexto y sondea el texto del indicador cada 5 s
// hasta 120 s. Solo lectura: no escribe nada.
import { test, expect, type Page } from "@playwright/test";
import fs from "fs";
import path from "path";

const BITACORA = path.resolve(__dirname, "../logs/latencia-offline.log");
const CAPTURAS = path.resolve(__dirname, "../capturas");

async function entrar(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });
  await page.goto("/");
  await page.locator("input[type=email]").fill("encargada.demo@pension-local.test");
  await page.locator("input[type=password]").fill("DemoPension2026!");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: "Piezas" }).first()).toBeVisible({ timeout: 60000 });
}

test("latencia del aviso de sin conexion", async ({ browser }) => {
  test.setTimeout(300000);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  await entrar(page);
  await page.waitForTimeout(8000);
  const antes = (await page.locator("header").first().innerText()).replace(/\n/g, " ");
  fs.appendFileSync(BITACORA, "\n=== corrida " + new Date().toISOString() + " ===\n");
  fs.appendFileSync(BITACORA, "t=0 (con red) cabecera=" + antes + "\n");

  await ctx.setOffline(true);
  const inicio = Date.now();
  let avisado = -1;
  for (let i = 1; i <= 24; i++) {
    await page.waitForTimeout(5000);
    const cuerpo = await page.locator("body").innerText();
    const seg = Math.round((Date.now() - inicio) / 1000);
    const hayAviso = /sin red|sin conexi|sin se(n|ñ)al/i.test(cuerpo);
    fs.appendFileSync(BITACORA, "t=" + seg + "s avisoVisible=" + hayAviso + " cabecera=" + (await page.locator("header").first().innerText()).replace(/\n/g, " ") + "\n");
    if (hayAviso && avisado < 0) {
      avisado = seg;
      await page.screenshot({ path: path.join(CAPTURAS, "offline-aviso-detectado.png"), fullPage: false });
      break;
    }
  }
  fs.appendFileSync(BITACORA, "RESULTADO: primer aviso visible a los " + (avisado < 0 ? ">120" : avisado) + " segundos\n");
  await ctx.setOffline(false);
  await ctx.close();
});
