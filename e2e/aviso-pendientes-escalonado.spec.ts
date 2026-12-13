/**
 * Suite E2E — Cambio 3.1: Aviso escalonado por tiempo con pendientes.
 *
 * Caso 1 (corte real de red con `context.setOffline(true)`):
 * - Instala `page.clock` ANTES de cargar la página y usa `fastForward` (nunca `runFor`).
 * - Corre en viewport 360x640 con las 3 franjas visibles (sin señal + aviso escalonado +
 *   almacenamiento no persistente) para verificar usabilidad en celular gama media.
 * - Comprueba niveles 1 (15 min), 2 (2 h), 3 (24 h) y desaparición al sincronizar.
 *
 * Caso 2 (Wi-Fi sin salida a internet — `route.abort` con `navigator.onLine === true`):
 * - NO usa `context.setOffline`: bloquea las peticiones al backend con `route.abort()`.
 * - Comprueba que `navigator.onLine` sigue en `true` y aun así aparecen los niveles
 *   1, 2 y 3 y desaparecen al restaurar las peticiones y vaciarse la cola.
 */
import { test, expect } from "@playwright/test";
import { Client } from "pg";
import crypto from "node:crypto";
import path from "node:path";
import { BOTON_INICIO, DB_URL, EMAIL_ADMIN, PASSWORD, esperarSincronizado } from "./entorno";

const PREFIJO = `CIERRE-31-${crypto.randomUUID().slice(0, 8)}`;
const DIR_CAPTURAS = process.env.E2E_CAPTURAS_DIR || "";

test.afterAll(async () => {
  const db = new Client({ connectionString: DB_URL });
  await db.connect();
  try {
    await db.query("delete from public.reserva where huesped_nombre like $1", [`${PREFIJO}%`]);
  } finally {
    await db.end();
  }
});

test("3.1a: corte real (setOffline) — aviso escalonado 15 min -> 2 h -> 24 h con 3 franjas en 360x640", async ({
  page,
  context
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 640 });

  await page.clock.install();

  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
    localStorage.removeItem("pension_myriam_pendientes_desde_v1");
    sessionStorage.removeItem("pension_myriam_aviso_persistencia_oculto_v1");
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: {
        persisted: async () => false,
        persist: async () => false
      }
    });
  });

  await page.goto("/");
  await page.locator('input[type="email"]').fill(EMAIL_ADMIN);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({
    timeout: 25_000
  });
  await esperarSincronizado(page, 30_000);

  await context.setOffline(true);

  const avisoSinSenal = page
    .locator("[role=status]:visible")
    .filter({ hasText: /usa un solo celular mientras dure el corte/i })
    .first();
  await expect(avisoSinSenal).toBeVisible({ timeout: 15_000 });

  const avisoEspacio = page
    .locator("[role=status]:visible")
    .filter({ hasText: /Este celular puede borrar lo anotado si se queda sin espacio/i })
    .first();
  await expect(avisoEspacio).toBeVisible({ timeout: 10_000 });

  const nombre = `${PREFIJO} Turista corte`;
  await page.evaluate(async (huespedNombre) => {
    const ps = (window as any).__powersync;
    const camas = await ps.getAll("select id from cama limit 1");
    const usuarios = await ps.getAll("select id from usuario limit 1");
    const hoy = new Date().toISOString().slice(0, 10);
    const id = window.crypto.randomUUID();
    const uuid = window.crypto.randomUUID();
    await ps.execute(
      `insert into reserva
         (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin,
          estado, creado_por, uuid_idempotente, created_at)
       values (?, 'turista', ?, ?, ?, ?, 'confirmada', ?, ?, ?)`,
      [id, camas[0].id, huespedNombre, "2091-06-10", "2091-06-11", usuarios[0].id, uuid, `${hoy}T12:00:00.000Z`]
    );
  }, nombre);

  const avisoTiempo = page.getByTestId("aviso-pendientes-tiempo");
  await expect.poll(async () => {
    return page.evaluate(async () => {
      const ps = (window as any).__powersync;
      const rows = await ps.getAll("select count(*) as n from ps_crud");
      const desde = localStorage.getItem("pension_myriam_pendientes_desde_v1");
      return { n: Number(rows?.[0]?.n ?? 0), tieneDesde: Boolean(desde) };
    });
  }).toEqual({ n: 1, tieneDesde: true });
  await expect(avisoTiempo).toHaveCount(0);

  await page.clock.fastForward("15:00");
  await expect(avisoTiempo).toBeVisible({ timeout: 10_000 });
  await expect(avisoTiempo).toHaveAttribute("data-nivel", "1");
  await expect(avisoTiempo).toContainText(/Tienes 1 cosa sin enviar/i);
  if (DIR_CAPTURAS) {
    await page.screenshot({ path: path.join(DIR_CAPTURAS, "aviso_3_1_nivel1_360x640.png") });
  }

  await page.clock.fastForward("01:45:00");
  await expect(avisoTiempo).toHaveAttribute("data-nivel", "2", { timeout: 10_000 });
  await expect(avisoTiempo).toContainText(/Llevas más de 2 horas con 1 cosa sin enviar/i);
  if (DIR_CAPTURAS) {
    await page.screenshot({ path: path.join(DIR_CAPTURAS, "aviso_3_1_nivel2_360x640.png") });
  }

  await page.clock.fastForward("22:00:00");
  await expect(avisoTiempo).toHaveAttribute("data-nivel", "3", { timeout: 10_000 });
  await expect(avisoTiempo).toContainText(/Lleva más de un día sin enviarse 1 cosa/i);

  await expect(avisoSinSenal).toBeVisible();
  await expect(avisoEspacio).toBeVisible();
  await expect(page.locator("#tour-nav-reservar-mobile")).toBeVisible();
  if (DIR_CAPTURAS) {
    await page.screenshot({ path: path.join(DIR_CAPTURAS, "aviso_3_1_nivel3_3franjas_360x640.png") });
  }

  await context.setOffline(false);
  await esperarSincronizado(page, 60_000);
  await expect(avisoTiempo).toHaveCount(0, { timeout: 15_000 });
});

test("3.1b: Wi-Fi sin salida a internet (route.abort, navigator.onLine=true) muestra niveles 1, 2 y 3 y desaparece al restaurar", async ({
  page,
  context
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 640 });

  await page.clock.install();
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
    localStorage.removeItem("pension_myriam_pendientes_desde_v1");
  });

  await page.goto("/");
  await page.locator('input[type="email"]').fill(EMAIL_ADMIN);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({
    timeout: 25_000
  });
  await esperarSincronizado(page, 30_000);

  // Simular Wi-Fi conectado sin salida a internet: bloquear peticiones al backend
  // sin usar context.setOffline, de modo que navigator.onLine permanezca en true.
  const bloquearBackend = (route: import("@playwright/test").Route) =>
    route.abort("internetdisconnected");
  await context.route("**/rest/v1/**", bloquearBackend);
  await context.route("**/sync/**", bloquearBackend);

  expect(await page.evaluate(() => navigator.onLine)).toBe(true);

  const nombre = `${PREFIJO} Turista wifi sin internet`;
  await page.evaluate(async (huespedNombre) => {
    const ps = (window as any).__powersync;
    const camas = await ps.getAll("select id from cama limit 1");
    const usuarios = await ps.getAll("select id from usuario limit 1");
    const hoy = new Date().toISOString().slice(0, 10);
    const id = window.crypto.randomUUID();
    const uuid = window.crypto.randomUUID();
    await ps.execute(
      `insert into reserva
         (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin,
          estado, creado_por, uuid_idempotente, created_at)
       values (?, 'turista', ?, ?, ?, ?, 'confirmada', ?, ?, ?)`,
      [id, camas[0].id, huespedNombre, "2091-06-15", "2091-06-16", usuarios[0].id, uuid, `${hoy}T12:00:00.000Z`]
    );
  }, nombre);

  const avisoTiempo = page.getByTestId("aviso-pendientes-tiempo");
  await expect.poll(async () => {
    return page.evaluate(async () => {
      const ps = (window as any).__powersync;
      const rows = await ps.getAll("select count(*) as n from ps_crud");
      const desde = localStorage.getItem("pension_myriam_pendientes_desde_v1");
      return { n: Number(rows?.[0]?.n ?? 0), tieneDesde: Boolean(desde), onLine: navigator.onLine };
    });
  }).toEqual({ n: 1, tieneDesde: true, onLine: true });
  await expect(avisoTiempo).toHaveCount(0);

  // Nivel 1 (15 min) con navigator.onLine === true
  await page.clock.fastForward("15:00");
  await expect(avisoTiempo).toBeVisible({ timeout: 10_000 });
  await expect(avisoTiempo).toHaveAttribute("data-nivel", "1");
  await expect(avisoTiempo).toContainText(/Tienes 1 cosa sin enviar/i);
  expect(await page.evaluate(() => navigator.onLine)).toBe(true);

  // Nivel 2 (2 h)
  await page.clock.fastForward("01:45:00");
  await expect(avisoTiempo).toHaveAttribute("data-nivel", "2", { timeout: 10_000 });
  await expect(avisoTiempo).toContainText(/Llevas más de 2 horas con 1 cosa sin enviar/i);

  // Nivel 3 (24 h)
  await page.clock.fastForward("22:00:00");
  await expect(avisoTiempo).toHaveAttribute("data-nivel", "3", { timeout: 10_000 });
  await expect(avisoTiempo).toContainText(/Lleva más de un día sin enviarse 1 cosa/i);

  // Restaurar las peticiones al backend -> la cola se vacía y la franja desaparece sola
  await context.unroute("**/rest/v1/**", bloquearBackend);
  await context.unroute("**/sync/**", bloquearBackend);

  await expect.poll(
    async () => {
      return page.evaluate(async () => {
        const ps = (window as any).__powersync;
        const rows = await ps.getAll("select count(*) as n from ps_crud");
        return Number(rows?.[0]?.n ?? 0);
      });
    },
    { timeout: 60_000 }
  ).toBe(0);
  await expect(avisoTiempo).toHaveCount(0, { timeout: 15_000 });
});

test("3.1c: vaciar cola en otra pantalla limpia la marca y un pendiente nuevo al volver a Piezas no muestra nivel 2 ni 3 falso", async ({
  page,
  context
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 640 });

  await page.clock.install();
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
    localStorage.removeItem("pension_myriam_pendientes_desde_v1");
  });

  await page.goto("/");
  await page.locator('input[type="email"]').fill(EMAIL_ADMIN);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({
    timeout: 25_000
  });
  await esperarSincronizado(page, 30_000);

  const bloquearBackend = (route: import("@playwright/test").Route) =>
    route.abort("internetdisconnected");
  await context.route("**/rest/v1/**", bloquearBackend);
  await context.route("**/sync/**", bloquearBackend);

  // 1. Crear pendiente 1 y avanzar 3 horas (debe llegar a nivel 2)
  const nombre1 = `${PREFIJO} Turista viejo`;
  await page.evaluate(async (huespedNombre) => {
    const ps = (window as any).__powersync;
    const camas = await ps.getAll("select id from cama limit 1");
    const usuarios = await ps.getAll("select id from usuario limit 1");
    const hoy = new Date().toISOString().slice(0, 10);
    await ps.execute(
      `insert into reserva
         (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin,
          estado, creado_por, uuid_idempotente, created_at)
       values (?, 'turista', ?, ?, ?, ?, 'confirmada', ?, ?, ?)`,
      [
        window.crypto.randomUUID(),
        camas[0].id,
        huespedNombre,
        "2091-06-20",
        "2091-06-21",
        usuarios[0].id,
        window.crypto.randomUUID(),
        `${hoy}T12:00:00.000Z`
      ]
    );
  }, nombre1);

  const avisoTiempo = page.getByTestId("aviso-pendientes-tiempo");
  await expect.poll(async () => {
    return page.evaluate(() => Boolean(localStorage.getItem("pension_myriam_pendientes_desde_v1")));
  }).toBe(true);

  await page.clock.fastForward("03:00:00");
  await expect(avisoTiempo).toHaveAttribute("data-nivel", "2", { timeout: 10_000 });

  // 2. Navegar a otra pantalla (Empresas) y vaciar la cola restaurando el backend
  await page.getByRole("button", { name: /^Empresas$/i }).first().click();
  await context.unroute("**/rest/v1/**", bloquearBackend);
  await context.unroute("**/sync/**", bloquearBackend);

  await expect.poll(
    async () => {
      return page.evaluate(async () => {
        const ps = (window as any).__powersync;
        const rows = await ps.getAll("select count(*) as n from ps_crud");
        return {
          n: Number(rows?.[0]?.n ?? 0),
          desde: localStorage.getItem("pension_myriam_pendientes_desde_v1")
        };
      });
    },
    { timeout: 60_000 }
  ).toEqual({ n: 0, desde: null });

  // 3. Estando en esa otra pantalla, bloquear de nuevo y crear un pendiente NUEVO
  await context.route("**/rest/v1/**", bloquearBackend);
  await context.route("**/sync/**", bloquearBackend);

  const nombre2 = `${PREFIJO} Turista nuevo`;
  await page.evaluate(async (huespedNombre) => {
    const ps = (window as any).__powersync;
    const camas = await ps.getAll("select id from cama limit 1");
    const usuarios = await ps.getAll("select id from usuario limit 1");
    const hoy = new Date().toISOString().slice(0, 10);
    await ps.execute(
      `insert into reserva
         (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin,
          estado, creado_por, uuid_idempotente, created_at)
       values (?, 'turista', ?, ?, ?, ?, 'confirmada', ?, ?, ?)`,
      [
        window.crypto.randomUUID(),
        camas[0].id,
        huespedNombre,
        "2091-06-25",
        "2091-06-26",
        usuarios[0].id,
        window.crypto.randomUUID(),
        `${hoy}T12:00:00.000Z`
      ]
    );
  }, nombre2);

  await expect.poll(async () => {
    return page.evaluate(async () => {
      const ps = (window as any).__powersync;
      const rows = await ps.getAll("select count(*) as n from ps_crud");
      return {
        n: Number(rows?.[0]?.n ?? 0),
        tieneDesde: Boolean(localStorage.getItem("pension_myriam_pendientes_desde_v1"))
      };
    });
  }).toEqual({ n: 1, tieneDesde: true });

  // 4. Avanzar solo 5 minutos y volver a Piezas -> NO debe aparecer nivel 1, 2 ni 3
  await page.clock.fastForward("05:00");
  await page.getByRole("button", { name: /^Piezas$/i }).first().click();
  await expect(avisoTiempo).toHaveCount(0);

  // Limpiar desbloqueando para que el pendiente 2 también termine sincronizado
  await context.unroute("**/rest/v1/**", bloquearBackend);
  await context.unroute("**/sync/**", bloquearBackend);
});
