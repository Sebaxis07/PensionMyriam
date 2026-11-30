// EP-04 Fase 2 (Sección 10.4 / propuesta punto 4.8c):
// Dos celulares sin conexión registran conteos semanales y reconectan en
// ORDEN INVERSO, verificando cero duplicados y cero pérdidas en Postgres.
//
// Requiere stack real levantado (ver playwright.config.ts):
//   1) infra/docker-compose.yml arriba.
//   2) `npm run dev` en app/ apuntando a ese stack.
import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";
import crypto from "node:crypto";

const DB_URL =
  process.env.E2E_DB_URL ?? "postgres://postgres:changeme_dev_password@localhost:55432/postgres";

async function omitirTourDeBienvenida(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });
}

async function loginComo(page: Page, email: string, password: string) {
  await page.goto("/");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByText("Sincronizado")).toBeVisible({ timeout: 25_000 });
}

test("EP-04 Fase 2 (4.8c): dos celulares offline registran conteos y reconectan en orden inverso sin duplicados ni pérdidas", async ({
  browser
}) => {
  const db = new Client({ connectionString: DB_URL });
  await db.connect();

  const sufijo = Date.now().toString().slice(-6);
  const insumoAId = crypto.randomUUID();
  const insumoBId = crypto.randomUUID();
  const nombreA = `Carne E2E ${sufijo}`;
  const nombreB = `Arroz E2E ${sufijo}`;
  let estadoPrevioHabilitado = false;

  try {
    // 1. Preparar estado en Postgres: encender interruptor y crear 2 insumos configurados
    const cfgRes = await db.query(
      "select conteo_stock_habilitado from public.config_negocio where id = 'singleton'"
    );
    estadoPrevioHabilitado = Boolean(cfgRes.rows[0]?.conteo_stock_habilitado);

    const adminRes = await db.query(
      "select id from public.usuario where rol = 'administradora' limit 1"
    );
    const adminId = adminRes.rows[0]?.id;
    expect(adminId).toBeTruthy();

    await db.query(
      "update public.config_negocio set conteo_stock_habilitado = true where id = 'singleton'"
    );
    await db.query(
      `insert into public.insumo (id, nombre, categoria, unidad_medida, costo_promedio, cantidad_total)
       values ($1, $2, 'carnes', 'kg', 8000, 10),
              ($3, $4, 'abarrotes', 'kg', 1500, 20)`,
      [insumoAId, nombreA, insumoBId, nombreB]
    );
    await db.query(
      `insert into public.conteo_insumo_config (insumo_id, nombre_visible, unidad_medida, orden, activo, creado_por)
       values ($1, $2, 'kg', 1, true, $5),
              ($3, $4, 'kg', 2, true, $5)`,
      [insumoAId, nombreA, insumoBId, nombreB, adminId]
    );

    // 2. Abrir dos celulares independientes (A = Encargada, B = Administradora)
    const contextA = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const contextB = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    try {
      await omitirTourDeBienvenida(pageA);
      await omitirTourDeBienvenida(pageB);

      await loginComo(pageA, "encargada@pension-myriam.local", "Paposo2026!");
      await loginComo(pageB, "admin@pension-myriam.local", "Paposo2026!");

      // Navegar a Conteo en ambos celulares y esperar que bajen ambos productos
      await pageA.locator("#tour-nav-conteo-mobile, #tour-nav-conteo").first().click();
      await expect(pageA.getByLabel(`Cantidad actual de ${nombreA} en kg`)).toBeVisible({
        timeout: 20_000
      });

      await pageB.locator("#tour-nav-costos-mobile, #tour-nav-conteo").first().click();
      const btnConteoB = pageB.getByRole("button", { name: /Conteo semanal/i });
      if (await btnConteoB.isVisible()) {
        await btnConteoB.click();
      }
      await expect(pageB.getByLabel(`Cantidad actual de ${nombreB} en kg`)).toBeVisible({
        timeout: 20_000
      });

      // 3. Cortar red en ambos celulares
      await contextA.setOffline(true);
      await contextB.setOffline(true);

      // Celular A (primero en registrar): anota 0 en producto A (cero es dato válido)
      await pageA.getByLabel(`Cantidad actual de ${nombreA} en kg`).fill("0");
      await pageA.getByRole("button", { name: /Guardar conteo/i }).click();
      await expect(pageA.getByText(/Se guardó el conteo de 1 producto/i)).toBeVisible();

      // Celular B (segundo en registrar): anota 12.5 en producto B
      await pageB.getByLabel(`Cantidad actual de ${nombreB} en kg`).fill("12.5");
      await pageB.getByRole("button", { name: /Guardar conteo/i }).click();
      await expect(pageB.getByText(/Se guardó el conteo de 1 producto/i)).toBeVisible();

      // 4. Reconectar en ORDEN INVERSO: primero B, luego A
      await contextB.setOffline(false);
      await expect
        .poll(
          async () => {
            const res = await db.query(
              "select count(*)::int as n from public.movimiento_stock where insumo_id = $1 and tipo = 'conteo'",
              [insumoBId]
            );
            return res.rows[0]?.n ?? 0;
          },
          { timeout: 25_000 }
        )
        .toBe(1);

      await contextA.setOffline(false);
      await expect
        .poll(
          async () => {
            const res = await db.query(
              "select count(*)::int as n from public.movimiento_stock where insumo_id = $1 and tipo = 'conteo'",
              [insumoAId]
            );
            return res.rows[0]?.n ?? 0;
          },
          { timeout: 25_000 }
        )
        .toBe(1);

      // 5. Verificar en Postgres: exactamente 2 filas, sin duplicados ni pérdidas
      const verificacion = await db.query<{
        insumo_id: string;
        cantidad: string;
        uuid_idempotente: string;
      }>(
        `select insumo_id, cantidad::text as cantidad, uuid_idempotente::text as uuid_idempotente
           from public.movimiento_stock
          where insumo_id in ($1, $2) and tipo = 'conteo'`,
        [insumoAId, insumoBId]
      );

      expect(verificacion.rows).toHaveLength(2);
      const uuids = new Set(verificacion.rows.map((r) => r.uuid_idempotente));
      expect(uuids.size).toBe(2);

      const filaA = verificacion.rows.find((r) => r.insumo_id === insumoAId);
      const filaB = verificacion.rows.find((r) => r.insumo_id === insumoBId);
      expect(Number(filaA?.cantidad)).toBe(0);
      expect(Number(filaB?.cantidad)).toBe(12.5);
    } finally {
      await contextA.close();
      await contextB.close();
    }
  } finally {
    // Limpieza de datos de prueba y restauración del interruptor
    await db.query("delete from public.conteo_insumo_config where insumo_id in ($1, $2)", [
      insumoAId,
      insumoBId
    ]);
    await db.query(
      "update public.config_negocio set conteo_stock_habilitado = $1 where id = 'singleton'",
      [estadoPrevioHabilitado]
    );
    await db.end();
  }
});
