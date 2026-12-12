// HU-04 (Sprint 2): "veo las 8 habitaciones y los días... clic en una
// celda libre... se abre el formulario de nueva reserva prellenado con
// esa habitación y fecha." No tenía ninguna prueba automatizada — se
// verificó antes solo por lectura de código. Requiere el mismo stack
// levantado que e2e/offline-write-syncs.spec.ts (ver ese archivo).
import { test, expect } from "@playwright/test";
import { BOTON_INICIO, EMAIL_SEGUNDA_ADMIN, PASSWORD, esperarSincronizado } from "./entorno";

test("HU-04: clic en una celda libre del rack abre Reservar con la pieza y fecha prellenadas", async ({
  page
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });

  await page.goto("/");
  await page.locator('input[type="email"]').fill(EMAIL_SEGUNDA_ADMIN);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({ timeout: 15_000 });
  await esperarSincronizado(page);

  // Ir al calendario (HU-04).
  await page.locator("#tour-nav-rack").click();
  await expect(
    page.getByRole("main").getByRole("heading", { name: "Calendario de Ocupación" })
  ).toBeVisible({ timeout: 10_000 });

  // P-04: antes esta prueba daba por hecho que la pieza #3 estaba libre
  // todo el mes. Dejó de ser cierto en cuanto la demostración cargó un
  // contrato de empresa sobre esa pieza, y la prueba quedaba roja sin
  // que hubiera ningún defecto. Ahora toma la primera celda libre que
  // encuentre, sea de la pieza que sea, y lee de su propia etiqueta a
  // qué pieza y a qué día corresponde. Eso es justamente lo que pide el
  // criterio de HU-04: que el formulario quede prellenado con LA celda
  // que se tocó.
  const celdaLibre = page.locator('table button[title*="Disponible"]').first();
  await expect(celdaLibre).toBeVisible({ timeout: 10_000 });

  // La etiqueta accesible tiene la forma "Pieza #N - Disponible, AAAA-MM-DD".
  const etiqueta = (await celdaLibre.getAttribute("aria-label")) ?? "";
  const piezaTocada = etiqueta.match(/Pieza #\d+/)?.[0];
  const fechaTocada = etiqueta.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  expect(piezaTocada, `No se pudo leer la pieza de la etiqueta: "${etiqueta}"`).toBeTruthy();
  expect(fechaTocada, `No se pudo leer la fecha de la etiqueta: "${etiqueta}"`).toBeTruthy();

  await celdaLibre.click();

  // Debe aterrizar en el formulario de nueva reserva.
  await expect(
    page.getByRole("main").getByRole("heading", { name: "Nueva reserva" })
  ).toBeVisible({ timeout: 10_000 });

  // Pieza preseleccionada: la tarjeta resumen "Habitación Elegida"
  // debe mostrar la MISMA pieza que se tocó en el rack, no una
  // cualquiera.
  await expect(page.getByText("Lista para reservar")).toBeVisible();
  await expect(
    page.locator("p.font-display.text-lg.font-black", { hasText: piezaTocada! })
  ).toBeVisible();

  // Fecha prellenada: el campo "Fecha de Llegada" debe traer
  // exactamente el día que se tocó en la grilla.
  const valorFecha = await page.locator('input[type="date"]').first().inputValue();
  expect(valorFecha).toBe(fechaTocada);
});
