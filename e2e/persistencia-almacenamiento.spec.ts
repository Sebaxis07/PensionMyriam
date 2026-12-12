// CP-13 — Persistencia del almacenamiento local del celular.
//
// Comprueba contra la app real dos cosas que antes no se podían medir:
//
//  1. Que la app LLAMA de verdad a navigator.storage.persist() al tener
//     sesión. Se instrumenta el método antes de que cargue cualquier
//     código de la app, así que lo que se observa es la llamada real,
//     no un doble de prueba dentro del componente.
//  2. Que cuando el navegador NIEGA la persistencia aparece el aviso en
//     lenguaje simple, se puede ocultar y no vuelve en esa sesión; y que
//     cuando la concede, o cuando el navegador no tiene la API, no se
//     muestra nada.
//
// No toca la base de datos: CP-13 es una llamada del navegador y un
// aviso en pantalla.
import { test, expect, type Page } from "@playwright/test";
import { BOTON_INICIO, EMAIL_ADMIN, PASSWORD, esperarSincronizado } from "./entorno";

const TEXTO_AVISO = /Este celular puede borrar lo anotado si se queda sin espacio/i;

type Respuesta = "concede" | "niega" | "sin_api";

/**
 * Reemplaza navigator.storage.persist/persisted ANTES de que cargue la
 * app y deja constancia de las llamadas en window.__persistenciaLlamadas.
 */
async function prepararAlmacenamiento(page: Page, respuesta: Respuesta) {
  await page.addInitScript((modo) => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
    const llamadas: string[] = [];
    (window as unknown as { __persistenciaLlamadas: string[] }).__persistenciaLlamadas = llamadas;

    if (modo === "sin_api") {
      Object.defineProperty(navigator, "storage", { value: {}, configurable: true });
      return;
    }

    const concede = modo === "concede";
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: {
        persisted: async () => {
          llamadas.push("persisted");
          // Siempre false, para que la app tenga que PEDIRLA y se pueda
          // observar la petición.
          return false;
        },
        persist: async () => {
          llamadas.push("persist");
          return concede;
        }
      }
    });
  }, respuesta);
}

async function entrar(page: Page) {
  await page.goto("/");
  await page.locator('input[type="email"]').fill(EMAIL_ADMIN);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({
    timeout: 20_000
  });
  await esperarSincronizado(page);
}

function llamadas(page: Page): Promise<string[]> {
  return page.evaluate(
    () => (window as unknown as { __persistenciaLlamadas: string[] }).__persistenciaLlamadas ?? []
  );
}

function avisoDeEspacio(page: Page) {
  return page.locator("[role=status]:visible").filter({ hasText: TEXTO_AVISO }).first();
}

test.describe("CP-13 — persistencia del almacenamiento", () => {
  test("13.1: al iniciar sesión la app pide la persistencia al navegador", async ({ page }) => {
    await prepararAlmacenamiento(page, "concede");
    await entrar(page);

    await expect.poll(async () => await llamadas(page), { timeout: 15_000 }).toContain("persist");
    // Primero consulta y solo pide si no la tenía: no molesta al
    // navegador cuando ya está concedida.
    expect(await llamadas(page)).toContain("persisted");
  });

  test("13.2: si el navegador la concede, no se muestra ningún aviso", async ({ page }) => {
    await prepararAlmacenamiento(page, "concede");
    await entrar(page);

    await expect.poll(async () => await llamadas(page), { timeout: 15_000 }).toContain("persist");
    await expect(avisoDeEspacio(page)).toHaveCount(0);
  });

  test("13.3: si el navegador la niega, aparece el aviso en lenguaje simple", async ({ page }) => {
    await prepararAlmacenamiento(page, "niega");
    await entrar(page);

    await expect(avisoDeEspacio(page)).toBeVisible({ timeout: 15_000 });
    await expect(avisoDeEspacio(page)).toContainText(
      "Instala la app en la pantalla de inicio y envía tus registros apenas tengas señal."
    );
  });

  test("13.4: el aviso se puede ocultar y no vuelve durante la sesión", async ({ page }) => {
    await prepararAlmacenamiento(page, "niega");
    await entrar(page);

    await expect(avisoDeEspacio(page)).toBeVisible({ timeout: 15_000 });
    await page.getByLabel("Ocultar aviso de espacio en el celular").click();
    await expect(avisoDeEspacio(page)).toHaveCount(0);

    // Recorrer la app no lo revive.
    await page.locator("#tour-nav-consumos").click();
    await expect(avisoDeEspacio(page)).toHaveCount(0);
    await page.locator("#tour-nav-habitaciones").click();
    await expect(avisoDeEspacio(page)).toHaveCount(0);
  });

  test("13.5: con la app ya abierta, recargar vuelve a pedir la persistencia una vez por sesión", async ({
    page
  }) => {
    await prepararAlmacenamiento(page, "niega");
    await entrar(page);
    await expect(avisoDeEspacio(page)).toBeVisible({ timeout: 15_000 });

    // Recargar arranca la app con la sesión YA abierta: es el caso que
    // más ocurre en la pensión, y también tiene que pedirla.
    await page.reload();
    await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({
      timeout: 20_000
    });

    await expect.poll(async () => await llamadas(page), { timeout: 15_000 }).toContain("persist");
    expect((await llamadas(page)).filter((l) => l === "persist")).toHaveLength(1);
  });

  test("13.6: si el navegador no tiene la API, no se muestra nada", async ({ page }) => {
    await prepararAlmacenamiento(page, "sin_api");
    await entrar(page);

    await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible();
    await expect(avisoDeEspacio(page)).toHaveCount(0);
  });
});
