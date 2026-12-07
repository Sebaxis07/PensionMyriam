// E2E offline — Vigencia de costos, margen Provisional, declaración
// "Esta semana no hubo compras" sin señal y compra tardía (migración 0043).
import { test, expect, type Browser } from "@playwright/test";
import { Client } from "pg";
import {
  BOTON_INICIO,
  DB_URL,
  EMAIL_ADMIN,
  EMAIL_ENCARGADA,
  PASSWORD,
  esperarSincronizado
} from "./entorno";

async function abrirCelular(browser: Browser, email: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });
  await page.goto("/");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({
    timeout: 15_000
  });
  await esperarSincronizado(page);
  return { context, page };
}

test.describe("Vigencia de costos, margen Provisional y declaración sin compras offline", () => {
  test("Gestión sin señal declara 'Esta semana no hubo compras' y sincroniza; Día a día nunca ve el aviso", async ({
    browser
  }) => {
    const pg = new Client({ connectionString: DB_URL });
    await pg.connect();

    // Guardar compras y declaraciones actuales para restaurarlas al final
    const { rows: comprasPrevias } = await pg.query("select id, fecha from public.compra_insumo");
    const { rows: declPrevias } = await pg.query("select id from public.declaracion_sin_compras");

    try {
      // Dejar compras con más de 15 días de antigüedad (forzando Provisional + recordatorio)
      await pg.query("truncate public.declaracion_sin_compras");
      await pg.query("alter table public.compra_insumo disable trigger all");
      await pg.query(
        "update public.compra_insumo set fecha = (now() at time zone 'America/Santiago')::date - 16"
      );
      await pg.query("alter table public.compra_insumo enable trigger all");

      const maria = await abrirCelular(browser, EMAIL_ADMIN);
      const diaADia = await abrirCelular(browser, EMAIL_ENCARGADA);

      try {
        // 1. Día a día NUNCA ve el recordatorio de compras en su inicio
        await expect(diaADia.page.getByTestId("recordatorio-compras-inicio")).toHaveCount(0);

        // 2. Gestión SÍ ve el recordatorio en inicio y el estado Provisional
        const recordatorio = maria.page.getByTestId("recordatorio-compras-inicio");
        await expect(recordatorio).toBeVisible({ timeout: 15_000 });
        await expect(recordatorio).toContainText(/sin registrar compras|Aún no hay compras/i);
        await expect(recordatorio).toContainText(/Provisional/i);

        // 3. Cortar la red y declarar "Esta semana no hubo compras" OFFLINE
        await maria.context.setOffline(true);
        await recordatorio.getByRole("button", { name: "Esta semana no hubo compras" }).click();
        await expect(
          maria.page.getByText(/Confirmo que no compré nada/i)
        ).toBeVisible();
        await maria.page.getByRole("button", { name: /Sí, confirmar que no compré/i }).click();

        // El recordatorio desaparece de inmediato en la UI local (Optimistic UI offline)
        await expect(maria.page.getByTestId("recordatorio-compras-inicio")).toHaveCount(0, {
          timeout: 10_000
        });

        // 4. Reconectar y verificar que la declaración llegó a Postgres sin duplicados
        await maria.context.setOffline(false);
        await esperarSincronizado(maria.page);

        await expect
          .poll(
            async () =>
              Number(
                (await pg.query("select count(*) as c from public.declaracion_sin_compras")).rows[0]
                  .c
              ),
            { timeout: 20_000 }
          )
          .toBe(1);
      } finally {
        await maria.context.close();
        await diaADia.context.close();
      }
    } finally {
      // Restaurar fechas originales de compras y limpiar declaración de prueba
      for (const c of comprasPrevias) {
        await pg.query("update public.compra_insumo set fecha = $1 where id = $2", [c.fecha, c.id]);
      }
      if (declPrevias.length === 0) {
        await pg.query("delete from public.declaracion_sin_compras");
      }
      await pg.end();
    }
  });
});
