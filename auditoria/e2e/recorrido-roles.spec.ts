// Recorrido de auditoria por rol contra el stack real levantado
// (Caddy sirviendo app/dist en https://localhost). Solo lee y navega:
// no registra consumos ni modifica datos. Guarda capturas en
// auditoria/capturas/ y una bitacora en auditoria/logs/.
import { test, expect, type Page, type ConsoleMessage } from "@playwright/test";
import fs from "fs";
import path from "path";

const CAPTURAS = path.resolve(__dirname, "../capturas");
const BITACORA = path.resolve(__dirname, "../logs/recorrido-consola.log");
fs.mkdirSync(CAPTURAS, { recursive: true });

const CUENTAS = {
  administradora: { email: "admin.demo@pension-local.test", password: "DemoPension2026!" },
  encargada: { email: "encargada.demo@pension-local.test", password: "DemoPension2026!" }
};

function registrarConsola(page: Page, etiqueta: string) {
  const errores: string[] = [];
  page.on("console", (m: ConsoleMessage) => {
    if (m.type() === "error") errores.push("[" + etiqueta + "] " + m.text().slice(0, 300));
  });
  page.on("pageerror", (e) => errores.push("[" + etiqueta + "] pageerror " + String(e).slice(0, 300)));
  return errores;
}

async function entrar(page: Page, cuenta: { email: string; password: string }) {
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });
  await page.goto("/");
  await page.locator("input[type=email]").fill(cuenta.email);
  await page.locator("input[type=password]").fill(cuenta.password);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: "Piezas" }).first()).toBeVisible({ timeout: 60000 });
}

async function capturar(page: Page, nombre: string) {
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(CAPTURAS, nombre + ".png"), fullPage: true });
}

async function irA(page: Page, label: string) {
  await page.getByRole("button", { name: label, exact: false }).first().click({ timeout: 20000 });
  await page.waitForTimeout(2500);
}

test.describe("Recorrido de auditoria", () => {
  test("Administradora, escritorio 1280", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const errores = registrarConsola(page, "admin-1280");
    await entrar(page, CUENTAS.administradora);
    await capturar(page, "admin-1280-01-piezas");

    const destinos: [string, string][] = [
      ["Resumen", "02-resumen-admin"],
      ["Calendario", "03-calendario"],
      ["Aseo de hoy", "04-aseo"],
      ["Comidas", "05-comidas"],
      ["Empresas", "06-empresas"],
      ["Compras", "07-compras"],
      ["Nueva reserva", "08-nueva-reserva"]
    ];
    for (const [label, slug] of destinos) {
      await irA(page, label);
      await capturar(page, "admin-1280-" + slug);
    }

    const texto = (await page.locator("body").innerText()).toLowerCase();
    fs.appendFileSync(
      BITACORA,
      "\n[admin-1280] lorem=" + texto.includes("lorem") + " placeholder=" + texto.includes("placeholder") + " todo=" + texto.includes("todo:") + "\n"
    );
    fs.appendFileSync(BITACORA, errores.join("\n") + "\n");
    await ctx.close();
  });

  test("Administradora, celular 360", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const errores = registrarConsola(page, "admin-360");
    await entrar(page, CUENTAS.administradora);
    await capturar(page, "admin-360-01-inicio");
    await irA(page, "Comidas");
    await capturar(page, "admin-360-02-comidas");
    await irA(page, "Aseo");
    await capturar(page, "admin-360-03-aseo");
    fs.appendFileSync(BITACORA, errores.join("\n") + "\n");
    await ctx.close();
  });

  test("Encargada, celular 360, sin Empresas ni Compras", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const errores = registrarConsola(page, "encargada-360");
    await entrar(page, CUENTAS.encargada);
    await capturar(page, "encargada-360-01-inicio");

    const empresas = await page.getByRole("button", { name: "Empresas" }).count();
    const compras = await page.getByRole("button", { name: "Compras" }).count();
    const resumen = await page.getByRole("button", { name: "Resumen" }).count();
    fs.appendFileSync(
      BITACORA,
      "\n[encargada-360] botones visibles -> Empresas=" + empresas + " Compras=" + compras + " Resumen=" + resumen + "\n"
    );

    await irA(page, "Comidas");
    await capturar(page, "encargada-360-02-comidas");
    const cuerpo = await page.locator("body").innerText();
    fs.appendFileSync(
      BITACORA,
      "[encargada-360] menciona margen=" + /margen/i.test(cuerpo) + " menciona costo=" + /costo/i.test(cuerpo) + "\n"
    );
    fs.appendFileSync(BITACORA, errores.join("\n") + "\n");
    await ctx.close();
  });

  test("Encargada, escritorio 1280", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const errores = registrarConsola(page, "encargada-1280");
    await entrar(page, CUENTAS.encargada);
    await capturar(page, "encargada-1280-01-inicio");
    const empresas = await page.getByRole("button", { name: "Empresas" }).count();
    const compras = await page.getByRole("button", { name: "Compras" }).count();
    fs.appendFileSync(BITACORA, "\n[encargada-1280] Empresas=" + empresas + " Compras=" + compras + "\n");
    await irA(page, "Calendario");
    await capturar(page, "encargada-1280-02-calendario");
    fs.appendFileSync(BITACORA, errores.join("\n") + "\n");
    await ctx.close();
  });

  test("Ruta inexistente 404", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const resp = await page.goto("/ruta-que-no-existe-auditoria");
    await page.waitForTimeout(2000);
    const texto = (await page.locator("body").innerText()).slice(0, 220).replace(/\n/g, " | ");
    fs.appendFileSync(BITACORA, "\n[404] HTTP=" + resp?.status() + " texto=" + texto + "\n");
    await capturar(page, "ruta-404");
    await ctx.close();
  });

  test("Sin conexion: indicador y operacion local", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const errores = registrarConsola(page, "offline");
    await entrar(page, CUENTAS.encargada);
    await capturar(page, "offline-00-antes");
    await ctx.setOffline(true);
    await page.waitForTimeout(8000);
    const cuerpo = await page.locator("body").innerText();
    fs.appendFileSync(
      BITACORA,
      "\n[offline] visible sinconexion=" + /sin conexi/i.test(cuerpo) + " sinsenal=" + /sin se(n|ñ)al/i.test(cuerpo) + " guardado=" + /guardad/i.test(cuerpo) + "\n"
    );
    await capturar(page, "offline-01-sin-conexion");
    await irA(page, "Comidas");
    await capturar(page, "offline-02-comidas-sin-conexion");
    await ctx.setOffline(false);
    await page.waitForTimeout(10000);
    await capturar(page, "offline-03-reconectado");
    fs.appendFileSync(BITACORA, errores.join("\n") + "\n");
    await ctx.close();
  });
});
