/**
 * Suite E2E — Conciliación diaria y Cierre Mensual 100% offline:
 * Valida en navegador real (sin red) contra PowerSync SQLite:
 *   1. Al abrir Cobro del mes sin conexión, los días sin calcular se calculan en SQLite
 *      sin mostrar "Revisa tu conexión".
 *   2. Tras calcular, el modal cambia de "Faltan N días por calcular" a
 *      "Hay N días con diferencias sin explicar (opcional)" y permite tocar un día
 *      pasado (ej. 2026-12-09) para ir directo a ese día.
 *   3. En Revisar comidas y camas del día (offline), las 4 tarjetas cargan de inmediato,
 *      "Revisar este día" funciona sin señal y se puede justificar una diferencia.
 *   4. Volviendo a Cobro del mes (aún offline), PDF, Excel y Cerrar cobro funcionan sin bloqueo.
 */
import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";
import crypto from "node:crypto";
import { BOTON_INICIO, DB_URL, EMAIL_ADMIN, PASSWORD, esperarSincronizado } from "./entorno";

async function omitirTour(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });
}

async function iniciarSesion(page: Page, email: string, password: string) {
  await omitirTour(page);
  await page.goto("/");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({
    timeout: 20_000
  });
  await esperarSincronizado(page, 30_000);
}

test("Conciliación diaria y cierre mensual funcionan 100% offline sin falsos errores ni días vacíos", async ({
  page,
  context
}) => {
  test.setTimeout(120_000);

  const sufijo = crypto.randomUUID().slice(0, 8);
  const razonSocial = `Empresa Offline Cierre ${sufijo}`;
  const empresaId = crypto.randomUUID();
  const contratoId = crypto.randomUUID();
  const hoy = new Date();
  const anio = hoy.getFullYear();
  const mes = String(hoy.getMonth() + 1).padStart(2, "0");
  const primerDiaMes = `${anio}-${mes}-01`;
  const ultimoDiaNum = String(new Date(anio, hoy.getMonth() + 1, 0).getDate()).padStart(2, "0");
  const ultimoDiaMes = `${anio}-${mes}-${ultimoDiaNum}`;
  const fechaObjetivo = `${anio}-${mes}-09`;

  const pg = new Client({ connectionString: DB_URL });
  await pg.connect();
  try {
    const { rows: adminRows } = await pg.query(
      "select id from usuario where email = $1 limit 1",
      [EMAIL_ADMIN]
    );
    const adminId = adminRows[0].id as string;
    const rut = `${Math.floor(70000000 + Math.random() * 9000000)}-1`;

    await pg.query(
      `insert into empresa (id, razon_social, rut, contacto) values ($1, $2, $3, 'Test Offline')`,
      [empresaId, razonSocial, rut]
    );
    await pg.query(
      `insert into contrato_empresa
         (id, empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida,
          incluye_desayuno, incluye_almuerzo, incluye_cena, condicion_tributaria, creado_por)
       values ($1, $2, $3, $4, 4, 30000, true, true, true, 'neto', $5)`,
      [contratoId, empresaId, primerDiaMes, ultimoDiaMes, adminId]
    );
  } finally {
    await pg.end();
  }

  await iniciarSesion(page, EMAIL_ADMIN, PASSWORD);

  // Esperar a que la empresa y contrato nuevos lleguen a SQLite local antes de cortar red
  await expect(async () => {
    const n = await page.evaluate(async (cid) => {
      const ps = (window as any).__powersync;
      const rows = await ps.getAll("select id from contrato_empresa where id = ?", [cid]);
      return rows.length;
    }, contratoId);
    expect(n).toBe(1);
  }).toPass({ timeout: 25_000 });

  // 1. CORTAR INTERNET COMPLETAMENTE
  await context.setOffline(true);

  // 2. Ir a Empresas -> Empresa de prueba -> Cobro del mes
  await page.getByRole("button", { name: /^Empresas$/i }).first().click();
  await page.getByText(razonSocial).first().click();
  await page.getByRole("button", { name: /Cobro del mes/i }).first().click();

  // 3. Debe mostrar "Faltan N días por calcular" y NO bloquear PDF/Excel/Cerrar
  await expect(page.getByText(/Faltan \d+ días? por calcular/i)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: /Descargar cuenta en PDF/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Descargar Excel para contadora/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Cerrar cobro de/i })).toBeVisible();

  // 4. Tocar "Calcular N días faltantes ahora" sin internet
  await page.getByRole("button", { name: /Calcular \d+ días? faltantes? ahora/i }).click();

  // Nunca debe aparecer el falso error de conexión
  await expect(page.getByText(/Revisa tu conexión/i)).toHaveCount(0);
  await expect(page.getByText(/no necesita internet/i)).toBeVisible({ timeout: 15_000 });

  // Debe cambiar al estado "Hay N días con diferencias sin explicar (opcional)"
  await expect(page.getByText(/Hay \d+ días? con diferencias sin explicar/i)).toBeVisible({
    timeout: 15_000
  });

  // 5. Desplegar lista de días y tocar directo el día 9 (2026-12-09)
  await page.getByRole("button", { name: /Ver días con diferencias/i }).click();
  await page.getByRole("button", { name: new RegExp(fechaObjetivo) }).click();

  // 6. En Revisar comidas y camas del día deben aparecer las 4 tarjetas al instante
  await expect(page.getByText("Noche de cama")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("Desayuno")).toBeVisible();
  await expect(page.getByText("Almuerzo")).toBeVisible();
  await expect(page.getByText("Cena")).toBeVisible();

  // Tocar "Revisar este día" offline también funciona sin error
  await page.getByRole("button", { name: /^Revisar este día$/i }).click();
  await expect(page.getByText(/ahora mismo en este celular/i)).toBeVisible({ timeout: 10_000 });

  // Explicar una diferencia offline
  await page.getByRole("button", { name: /Explicar diferencia/i }).first().click();
  await page.getByPlaceholder("Ej: Juan Pérez").fill("Supervisor Offline");
  await page.getByRole("button", { name: "Guardar explicación" }).click();
  await expect(page.getByText(/¡Explicación guardada!/i)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("✓ Explicado").first()).toBeVisible();

  // 7. Volver a Cobro del mes (aún offline) y cerrar el mes
  await page.getByRole("button", { name: /Ir a Cobrar el mes/i }).click();
  await page.getByRole("button", { name: /Cerrar cobro de/i }).click();
  await page.getByRole("button", { name: "Sí, cerrar cobro" }).click();
  await expect(page.getByText(/¡Cobro de .+ cerrado!/i)).toBeVisible({ timeout: 10_000 });
});
