// Paso 2 del cierre de pruebas de sincronización (11 de diciembre de 2026).
//
// Prueba de extremo a extremo del aviso "usa un solo celular mientras dure
// el corte" (app/src/components/AvisoSinConexionCelular.tsx). Hasta ahora ese
// aviso solo tenía prueba unitaria, que inyecta el estado "desconectado" a
// mano: justamente lo que NO ocurría en la aplicación real cuando la
// auditoría del 30 de noviembre cortó la red (hallazgo B-05). Acá la red se
// corta de verdad con context.setOffline.
//
// El aviso se monta en app/src/screens/Piezas.tsx, debajo de la cabecera.
// Piezas es el armazón completo de la aplicación con sesión abierta (las
// demás vistas son pestañas dentro de ella, no rutas), así que el aviso sale
// en cualquier pantalla: el caso 2.2 lo recorre por tres pestañas para
// dejarlo demostrado en vez de supuesto.
//
// El último caso (2.6) existe por el cambio de infra/Caddyfile que dejó
// /index.html y /sw.js con Cache-Control: no-store. Hay que demostrar que el
// modo sin señal NO se rompió: la aplicación tiene que seguir abriéndose
// desde el service worker con la red cortada.
//
// Requiere el stack de infra/docker-compose.yml arriba y la PWA servida
// (app/dist por Caddy). Los datos que crea llevan el prefijo CIERRE- y se
// borran al final; `reserva` admite borrado, así que no se toca ningún libro
// de solo inserción.
import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";
import crypto from "node:crypto";
import { BOTON_INICIO, DB_URL, EMAIL_ADMIN, PASSWORD, esperarSincronizado } from "./entorno";

/** Prefijo con el que se reconocen y limpian los datos de esta suite. */
const PREFIJO = `CIERRE-${crypto.randomUUID().slice(0, 8)}`;

const TEXTO_UN_SOLO_CELULAR = /usa un solo celular mientras dure el corte/i;
const SEGUNDOS_MAXIMOS = 15;

/** El aviso del corte, distinguido del resto de los role=status por su texto. */
function avisoUnSoloCelular(page: Page) {
  return page.locator("[role=status]:visible").filter({ hasText: TEXTO_UN_SOLO_CELULAR }).first();
}

async function entrar(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });
  await page.goto("/");
  await page.locator('input[type="email"]').fill(EMAIL_ADMIN);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({
    timeout: 30_000
  });
  await esperarSincronizado(page, 30_000);
}

/**
 * Espera a que el service worker esté activo y controlando la página. En la
 * primera carga el service worker se instala pero todavía no controla al
 * cliente; sin esto, una recarga sin red fallaría por una razón que no es la
 * que se quiere medir.
 */
async function esperarServiceWorkerAlMando(page: Page) {
  await page.waitForFunction(
    async () => {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await navigator.serviceWorker.getRegistration();
      return !!reg?.active;
    },
    null,
    { timeout: 60_000 }
  );

  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
    await page.reload();
    await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({
      timeout: 30_000
    });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {
      timeout: 60_000
    });
  }
}

/** Crea una reserva de turista por la interfaz, como lo haría la usuaria. */
async function registrarReservaPorPantalla(page: Page, nombre: string) {
  await page.locator("#tour-nav-reservar").click();
  await page.getByRole("button", { name: /Hoy \(1 noche\)/ }).click();

  const piezaLibre = page
    .getByRole("button")
    .filter({ hasText: /Pieza #\d+/ })
    .filter({ hasText: "Libre" })
    .first();
  await expect(piezaLibre, "se necesita al menos una pieza libre hoy").toBeVisible({
    timeout: 15_000
  });
  await piezaLibre.click();

  await page.locator("#reserva-nombre").fill(nombre);
  await page.getByRole("button", { name: /Guardar reserva/ }).click();
  await expect(page.getByText("Reserva guardada")).toBeVisible({ timeout: 15_000 });
}

/** Ninguna pantalla debe mostrarle a la usuaria un error técnico de red. */
async function noHayErrorDeRedEnPantalla(page: Page) {
  await expect(
    page.getByText(/error de red|network error|failed to fetch|ERR_INTERNET_DISCONNECTED/i)
  ).toHaveCount(0);
}

test.afterAll(async () => {
  // Limpieza: solo `reserva`, que admite borrado. No se tocan `consumo` ni
  // `aseo` (libros de solo inserción) ni los datos de demostración.
  const db = new Client({ connectionString: DB_URL });
  await db.connect();
  try {
    const { rowCount } = await db.query(
      "delete from public.reserva where huesped_nombre like $1",
      [`${PREFIJO}%`]
    );
    console.log(`[limpieza] reservas borradas con prefijo ${PREFIJO}: ${rowCount ?? 0}`);
  } finally {
    await db.end();
  }
});

test("2.1: con red, el aviso de un solo celular no aparece", async ({ page }) => {
  await entrar(page);

  await expect(avisoUnSoloCelular(page)).toHaveCount(0);
  // Y el indicador de sincronización sí dice que está al día, para que la
  // ausencia del aviso signifique "hay red" y no "la pantalla no cargó".
  await expect(
    page.locator("[role=status]:visible").filter({ hasText: /Sincronizado|Al día/ }).first()
  ).toBeVisible();
});

test(`2.2: al cortarse la red el aviso aparece en menos de ${SEGUNDOS_MAXIMOS} s, dice "un solo celular" y acompaña en todas las pestañas`, async ({
  page,
  context
}) => {
  await entrar(page);

  const inicio = Date.now();
  await context.setOffline(true);

  const aviso = avisoUnSoloCelular(page);
  await expect(aviso).toBeVisible({ timeout: SEGUNDOS_MAXIMOS * 1000 });
  const segundos = (Date.now() - inicio) / 1000;
  console.log(`[2.2] el aviso apareció a los ${segundos.toFixed(1)} s`);
  expect(segundos).toBeLessThan(SEGUNDOS_MAXIMOS);

  await expect(aviso).toContainText(/Sin señal/);
  await expect(aviso).toContainText(TEXTO_UN_SOLO_CELULAR);

  // Recorrido por tres pestañas del armazón: Comidas, Empresas y Piezas.
  for (const navId of ["#tour-nav-consumos", "#tour-nav-empresas", "#tour-nav-habitaciones"]) {
    await page.locator(navId).click();
    await expect(avisoUnSoloCelular(page), `el aviso debe seguir visible en ${navId}`).toBeVisible();
  }

  await noHayErrorDeRedEnPantalla(page);
});

test("2.3: el aviso se puede ocultar y vuelve a aparecer en el siguiente corte", async ({
  page,
  context
}) => {
  await entrar(page);

  await context.setOffline(true);
  await expect(avisoUnSoloCelular(page)).toBeVisible({ timeout: SEGUNDOS_MAXIMOS * 1000 });

  // Ocultarlo: es decisión de la usuaria y no debe volver durante ESTE corte.
  await page.getByRole("button", { name: "Ocultar aviso de sin señal" }).click();
  await expect(avisoUnSoloCelular(page)).toHaveCount(0);

  // Vuelve la señal y se corta otra vez: el aviso tiene que reaparecer, porque
  // es un corte nuevo y el consejo de usar un solo celular vuelve a aplicar.
  await context.setOffline(false);
  await expect(
    page.locator("[role=status]:visible").filter({ hasText: /Sincronizado|Al día/ }).first()
  ).toBeVisible({ timeout: 60_000 });

  await context.setOffline(true);
  await expect(avisoUnSoloCelular(page)).toBeVisible({ timeout: SEGUNDOS_MAXIMOS * 1000 });
});

test("2.4: cuando vuelve la señal, el aviso desaparece solo", async ({ page, context }) => {
  await entrar(page);

  await context.setOffline(true);
  await expect(avisoUnSoloCelular(page)).toBeVisible({ timeout: SEGUNDOS_MAXIMOS * 1000 });

  await context.setOffline(false);
  await expect(avisoUnSoloCelular(page)).toHaveCount(0, { timeout: 30_000 });
  await expect(
    page.locator("[role=status]:visible").filter({ hasText: /Sincronizado|Al día/ }).first()
  ).toBeVisible({ timeout: 60_000 });
});

test("2.5: con la red cortada la app sigue registrando y no muestra error de red", async ({
  page,
  context
}) => {
  await entrar(page);

  await context.setOffline(true);
  await expect(avisoUnSoloCelular(page)).toBeVisible({ timeout: SEGUNDOS_MAXIMOS * 1000 });

  const nombre = `${PREFIJO} Turista sin senal`;
  await registrarReservaPorPantalla(page, nombre);
  await noHayErrorDeRedEnPantalla(page);
  // El aviso sigue ahí mientras dure el corte: registrar no lo apaga.
  await expect(avisoUnSoloCelular(page)).toBeVisible();

  // Al volver la señal, lo registrado sin red termina en Postgres.
  await context.setOffline(false);
  await esperarSincronizado(page, 60_000);

  const db = new Client({ connectionString: DB_URL });
  await db.connect();
  try {
    await expect(async () => {
      const { rows } = await db.query(
        "select count(*)::int as n from public.reserva where huesped_nombre = $1",
        [nombre]
      );
      expect(rows[0].n).toBe(1);
    }).toPass({ timeout: 60_000 });
  } finally {
    await db.end();
  }
});

test("2.6: con la red cortada, recargar la página abre la app desde el service worker y sigue registrando", async ({
  page,
  context
}) => {
  await entrar(page);
  await esperarServiceWorkerAlMando(page);

  await context.setOffline(true);

  // Recarga sin red. Si el caparazón no estuviera en el service worker, esto
  // terminaría en la pantalla de error del navegador. El cambio de Caddy
  // (no-store en /index.html y /sw.js) afecta la caché HTTP del navegador,
  // no el almacenamiento del service worker, y esto lo demuestra.
  await page.reload();

  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({
    timeout: 30_000
  });
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect(avisoUnSoloCelular(page)).toBeVisible({ timeout: SEGUNDOS_MAXIMOS * 1000 });
  await noHayErrorDeRedEnPantalla(page);

  // Y después de la recarga sin red la aplicación sigue registrando.
  const nombre = `${PREFIJO} Turista tras recarga`;
  await registrarReservaPorPantalla(page, nombre);
  await noHayErrorDeRedEnPantalla(page);

  await context.setOffline(false);
  await esperarSincronizado(page, 60_000);

  const db = new Client({ connectionString: DB_URL });
  await db.connect();
  try {
    await expect(async () => {
      const { rows } = await db.query(
        "select count(*)::int as n from public.reserva where huesped_nombre = $1",
        [nombre]
      );
      expect(rows[0].n).toBe(1);
    }).toPass({ timeout: 60_000 });
  } finally {
    await db.end();
  }
});
