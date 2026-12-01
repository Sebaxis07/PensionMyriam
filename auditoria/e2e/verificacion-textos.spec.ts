// P-02. Recorre todas las pestañas de los dos roles y revisa que no
// quede ningún texto que delate una prueba (relleno, nombres tecleados
// a mano, faltas de ortografía conocidas). Solo lee y navega.
import { test, expect, type Page } from "@playwright/test";
import fs from "fs";
import path from "path";

const BITACORA = path.resolve(__dirname, "../logs/verificacion-textos.log");

const CUENTAS = {
  administradora: { email: "admin.demo@pension-local.test", password: "DemoPension2026!" },
  encargada: { email: "encargada.demo@pension-local.test", password: "DemoPension2026!" }
};

// Patrones que delatan un dato tecleado durante el desarrollo o un
// texto de relleno. Se buscan sobre el texto visible de cada pestaña.
const PATRONES: [string, RegExp][] = [
  ["lorem ipsum", /lorem ipsum/i],
  ["placeholder", /\bplaceholder\b/i],
  ["TODO o FIXME", /\b(todo:|fixme)\b/i],
  ["asdsa o asdf", /\basd(sa|f)\b/i],
  ["dfsf", /\bdfsf\b/i],
  ["nombre tecleado ej1/en323", /\b(ej\d+|en\d{2,})\b/],
  ["de ejemplo", /\bde ejemplo\b/i],
  ["(ensayo)", /\(ensayo\)/i],
  ["falta de ortografia huebo", /huebo/i],
  ["texto de prueba", /\b(test|prueba)\s*\d+\b/i],
  ["undefined o NaN en pantalla", /\b(undefined|NaN)\b/]
];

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

async function revisar(page: Page, etiqueta: string): Promise<string[]> {
  await page.waitForTimeout(2000);
  const texto = await page.locator("body").innerText();
  const encontrados: string[] = [];
  for (const [nombre, patron] of PATRONES) {
    const m = texto.match(patron);
    if (m) encontrados.push(`${etiqueta}: ${nombre} -> "${m[0]}"`);
  }
  fs.appendFileSync(BITACORA, `${etiqueta}: ${encontrados.length === 0 ? "limpio" : encontrados.join(" | ")}\n`);
  return encontrados;
}

test("P-02: ninguna pestaña muestra textos de prueba", async ({ browser }) => {
  test.setTimeout(300000);
  fs.appendFileSync(BITACORA, `\n=== corrida ${new Date().toISOString()} ===\n`);
  const problemas: string[] = [];

  const ctxAdmin = await browser.newContext({ viewport: { width: 1280, height: 900 }, ignoreHTTPSErrors: true });
  const admin = await ctxAdmin.newPage();
  await entrar(admin, CUENTAS.administradora);
  problemas.push(...(await revisar(admin, "admin/Piezas")));
  for (const label of ["Resumen", "Calendario", "Aseo de hoy", "Comidas", "Empresas", "Compras", "Nueva reserva"]) {
    await admin.getByRole("button", { name: label, exact: false }).first().click({ timeout: 20000 });
    problemas.push(...(await revisar(admin, `admin/${label}`)));
  }
  await ctxAdmin.close();

  const ctxEnc = await browser.newContext({ viewport: { width: 360, height: 740 }, ignoreHTTPSErrors: true });
  const enc = await ctxEnc.newPage();
  await entrar(enc, CUENTAS.encargada);
  problemas.push(...(await revisar(enc, "encargada/Piezas")));
  // A 360 px la Encargada ve la barra de abajo, que no lleva Calendario.
  for (const label of ["Comidas", "Aseo", "Conteo", "Reservar"]) {
    await enc.getByRole("button", { name: label, exact: false }).first().click({ timeout: 20000 });
    problemas.push(...(await revisar(enc, `encargada/${label}`)));
  }
  await ctxEnc.close();

  fs.appendFileSync(BITACORA, `RESULTADO: ${problemas.length} hallazgos\n`);
  expect(problemas, problemas.join("\n")).toEqual([]);
});
