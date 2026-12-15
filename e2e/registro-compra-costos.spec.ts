// HU-22/HU-23 (Sprint 4): registrar una compra de insumo real contra el
// stack completo y confirmar que el costo promedio ponderado (PMP) se
// actualiza — y que la fila nunca se duplica ni genera un rechazo
// permanente al sincronizar (ver connector.ts: el PATCH local a insumo
// se omite a propósito, solo el insert en compra_insumo sincroniza).
import { test, expect } from "@playwright/test";
import { Client } from "pg";
import { BOTON_INICIO, DB_URL, EMAIL_ADMIN, PASSWORD, esperarSincronizado } from "./entorno";

async function omitirTourDeBienvenida(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });
}

test("HU-22/HU-23: registrar una compra de insumo actualiza el costo promedio ponderado, sin duplicar ni quedar rechazada", async ({
  page
}) => {
  await omitirTourDeBienvenida(page);

  await page.goto("/");
  // Solo la Administradora ve el módulo de Costos (HU-22 a HU-26 son
  // financieros — la Encargada ni siquiera tiene el botón de navegación).
  await page.locator('input[type="email"]').fill(EMAIL_ADMIN);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({ timeout: 15_000 });
  await esperarSincronizado(page);

  await page.locator("#tour-nav-costos").click();
  await expect(page.getByRole("button", { name: /Anotar compra/i }).first()).toBeVisible({ timeout: 10_000 });

  const nombreInsumo = `Pollo entero E2E ${Date.now()}`;

  await page.getByRole("button", { name: /Anotar compra/i }).first().click();
  await page.getByPlaceholder("Ej. Pollo, Papas, Gas 45kg...").fill(nombreInsumo);
  await page.getByRole("button", { name: /Siguiente: Precio y cantidad/i }).click();
  await page.getByPlaceholder("Ej. 45000").fill("20000");
  await page.getByPlaceholder("Ej. 10").fill("10");
  await page.getByRole("button", { name: /Siguiente: Fecha/i }).click();
  await page.getByRole("button", { name: /Guardar compra/i }).click();

  // La compra queda visible al instante (optimista, local).
  await expect(page.getByText(nombreInsumo).first()).toBeVisible({ timeout: 10_000 });

  // Confirmar en Postgres: exactamente 1 compra, normalizada a unidad_base (g):
  // 10 kg = 10.000 g -> $20.000 / 10.000 g = $2/g, y rendimiento estimado guardado (HU-23).
  const db = new Client({ connectionString: DB_URL });
  await db.connect();
  try {
    await expect(async () => {
      const { rows } = await db.query(
        `select i.costo_promedio::float as costo, i.cantidad_total::float as cantidad,
                (select count(*)::int from compra_insumo where insumo_id = i.id) as n_compras,
                (select rendimiento_estimado from compra_insumo where insumo_id = i.id limit 1) as rendimiento
         from insumo i
         where i.nombre = $1`,
        [nombreInsumo]
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].costo).toBe(2);
      expect(rows[0].cantidad).toBe(10000);
      expect(rows[0].n_compras).toBe(1);
      expect(Number(rows[0].rendimiento)).toBeGreaterThan(0);
    }).toPass({ timeout: 20_000 });
  } finally {
    await db.end();
  }
});
