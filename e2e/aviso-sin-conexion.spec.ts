// P-05 / HU-29 / RNF-09. El aviso de falta de señal tiene que aparecer
// cuando se corta la red, no cuando vuelve.
//
// Antes de este arreglo, la auditoría del 30 de noviembre cortó la red y
// midió que el indicador seguía diciendo "Al día" a los 120 segundos, y
// nunca cambiaba (hallazgo B-05). Las pruebas unitarias no lo detectaban
// porque inyectaban el estado "desconectado" a mano, que es justo lo que
// no ocurría en la aplicación real.
//
// Esta prueba corta la red de verdad con context.setOffline y mide
// cuánto demora el aviso en aparecer en pantalla.
import { test, expect, type Page } from "@playwright/test";
import { BOTON_INICIO, EMAIL_SEGUNDA_ADMIN, PASSWORD, esperarSincronizado } from "./entorno";

const SEGUNDOS_MAXIMOS = 15;

async function entrar(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });
  await page.goto("/");
  await page.locator('input[type="email"]').fill(EMAIL_SEGUNDA_ADMIN);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({ timeout: 30_000 });
  await esperarSincronizado(page);
}

test(`HU-29: al cortar la red, el aviso "Sin red" aparece en menos de ${SEGUNDOS_MAXIMOS} segundos`, async ({
  page,
  context
}) => {
  await entrar(page);

  // Con red, el indicador dice que está al día. Si esto ya fallara, la
  // medición de abajo no significaría nada.
  await expect(
    page.locator("[role=status]:visible").filter({ hasText: /Sincronizado|Al día/ }).first()
  ).toBeVisible();

  const inicio = Date.now();
  await context.setOffline(true);

  const aviso = page.locator("[role=status]:visible").filter({ hasText: /Sin red|Sin conexión/ }).first();
  await expect(aviso).toBeVisible({ timeout: SEGUNDOS_MAXIMOS * 1000 });

  const segundos = (Date.now() - inicio) / 1000;
  console.log(`[HU-29] el aviso de falta de señal apareció a los ${segundos.toFixed(1)} s`);
  expect(segundos).toBeLessThan(SEGUNDOS_MAXIMOS);

  // Y la aplicación sigue usable: la pantalla no se bloquea ni muestra
  // un error de red, que es lo que HU-27 promete.
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible();
  await expect(page.getByText(/error de red|network error|failed to fetch/i)).toHaveCount(0);

  // Al volver la señal, el aviso se retira solo.
  await context.setOffline(false);
  await expect(
    page.locator("[role=status]:visible").filter({ hasText: /Sincronizado|Al día/ }).first()
  ).toBeVisible({ timeout: 60_000 });
});
