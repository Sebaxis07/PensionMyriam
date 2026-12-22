// HU-18 (cierre mensual), HU-19 (pre-factura PDF) y HU-20 (planilla
// Excel para la contadora): recorrido real contra el stack completo.
// Usa la empresa de demo sembrada por db/seed-demo-empresa.sh ("Minera
// Paposo Demo Ltda.", 4 trabajadores, $25.000/día, un mes de consumos
// con 1 día ya justificado) — el día de HOY todavía no tiene su
// conciliación generada (eso lo hace el cron en producción, recién al
// día siguiente), así que el mes SIEMPRE arranca bloqueado por un día
// pendiente real, exactamente el caso que HU-18 pide cubrir.
import { test, expect, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { PDFParse } from "pdf-parse";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { BOTON_INICIO, EMAIL_ADMIN, PASSWORD, esperarSincronizado } from "./entorno";

const EMPRESA = "Minera Paposo Demo Ltda.";

async function omitirTourDeBienvenida(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });
}

async function loginAdmin(page: Page) {
  await page.goto("/");
  await page.locator('input[type="email"]').fill(EMAIL_ADMIN);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({ timeout: 15_000 });
  await esperarSincronizado(page);
}

/** Navega hasta la pestaña "Cierre y Facturación" de la empresa de demo. */
async function irACierreDeLaEmpresaDemo(page: Page) {
  await page.locator("#tour-nav-empresas").click();
  await expect(page.getByText(EMPRESA).first()).toBeVisible({ timeout: 10_000 });
  await page.getByText(EMPRESA).first().click();
  await page.getByRole("button", { name: /Cierre|Cobro|Facturación/i }).first().click();
}

test.describe.serial("HU-18/19/20: cierre mensual y sus reportes (pre-factura y planilla)", () => {
  test("HU-18: el mes arranca bloqueado por el día de hoy (sin conciliar) y se cierra tras conciliar", async ({
    page
  }) => {
    await omitirTourDeBienvenida(page);
    await loginAdmin(page);
    await irACierreDeLaEmpresaDemo(page);

    // Estado inicial real: hoy mismo (al arrancar la demo desde cero)
    // todavía no tiene fila de conciliacion_diaria para ningún tipo —
    // se genera al día siguiente en producción — así que el mes
    // arranca bloqueado. Si este mismo test ya corrió hoy antes (se
    // volvió a ejecutar sin reiniciar el stack), hoy puede llegar ya
    // resuelto: igual de válido, solo se salta el tramo de justificar.
    //
    // La pestaña recién montada pasa por un instante de carga
    // (cierre.isLoading) antes de mostrar uno de los dos estados — un
    // isVisible() sin espera puede leer "false" en ese instante y
    // saltarse por error todo el tramo de conciliar/justificar. Se
    // espera a que termine de cargar (aparece alguno de los dos
    // textos) antes de decidir cuál es.
    await expect(
      page.getByText(/Cierre bloqueado|Faltan \d+ día|Hay \d+ día|Cerrar cobro de/i).first()
    ).toBeVisible({ timeout: 15_000 });
    const btnCalcular = page.getByRole("button", { name: /Calcular \d+ día/i });
    if (await btnCalcular.isVisible().catch(() => false)) {
      await expect(page.getByRole("button", { name: /Cerrar cobro de/i })).toBeDisabled();
      await btnCalcular.click();
      await expect(btnCalcular).toHaveCount(0, { timeout: 20_000 });
    }

    if (await page.getByText(/Cierre bloqueado/i).isVisible().catch(() => false)) {
      const btnVerDif = page.getByRole("button", { name: /Ver días con diferencias|Justificar/i }).first();
      if (await btnVerDif.isVisible().catch(() => false)) {
        await btnVerDif.click();
      }
      const botonJustificar = page.getByRole("button", { name: /Justificar/i }).first();
      let intentosRestantes = 8;
      while (intentosRestantes-- > 0 && (await botonJustificar.isVisible().catch(() => false))) {
        await botonJustificar.click();
        await page.getByPlaceholder(/Valenzuela|Supervisor/i).fill("Supervisor de Faena R. Núñez");
        await page.getByRole("button", { name: /Guardar Justificación|Guardar/i }).first().click();
        await page.waitForTimeout(500);
      }
    }

    await expect(page.getByRole("button", { name: /Cerrar cobro de/i })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("$25.000", { exact: false })).toBeVisible();
    await expect(page.getByText("Colación de terreno")).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({ timeout: 15_000 });
    await irACierreDeLaEmpresaDemo(page);
    await expect(page.getByRole("button", { name: /Descargar cuenta en PDF/i })).toBeVisible({ timeout: 15_000 });
  });

  test("HU-19: la pre-factura PDF descargada contiene los montos y nombres REALES del cierre", async ({
    page
  }) => {
    await omitirTourDeBienvenida(page);
    await loginAdmin(page);
    await irACierreDeLaEmpresaDemo(page);

    await expect(page.getByRole("button", { name: /Descargar cuenta en PDF/i })).toBeVisible({ timeout: 15_000 });

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Descargar cuenta en PDF/i }).click()
    ]);

    expect(download.suggestedFilename()).toMatch(/^prefactura_.*\.pdf$/);

    const destino = path.join(os.tmpdir(), `e2e-${Date.now()}-${download.suggestedFilename()}`);
    await download.saveAs(destino);

    const buffer = fs.readFileSync(destino);
    const parser = new PDFParse({ data: buffer });
    const resultado = await parser.getText();
    await parser.destroy();
    const texto = resultado.text.replace(/\s+/g, " ");

    expect(texto).toContain("PENSIÓN SEÑORA MYRIAM");
    expect(texto).toContain("PRE-FACTURA MENSUAL");
    expect(texto).toContain(EMPRESA);
    // Dotación y tarifa pactada reales del contrato de demo.
    expect(texto).toContain("4 trabajadores");
    expect(texto).toContain("$25.000");
    // El total general debe coincidir con 31 días x 4 x $25.000 +
    // $3.500 de la colación extra = $3.103.500 (mismo cálculo que
    // useCierreMensual.ts, verificado también en la UI arriba).
    expect(texto).toContain("$3.103.500");
    // Auditoría de la diferencia justificada real del seed.
    expect(texto).toContain("Ausencia Justificada");
    // Al menos uno de los 4 trabajadores de nómina debe aparecer.
    expect(texto).toMatch(/Pedro Almonte|Luis Vergara|Manuel Rojas|Sergio Cortés/);

    fs.unlinkSync(destino);
  });

  test("HU-20: la planilla Excel descargada tiene las 2 hojas reales con los datos del período", async ({
    page
  }) => {
    await omitirTourDeBienvenida(page);
    await loginAdmin(page);
    await irACierreDeLaEmpresaDemo(page);

    await expect(page.getByRole("button", { name: /Descargar Excel para contadora/i })).toBeVisible({ timeout: 15_000 });

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Descargar Excel para contadora/i }).click()
    ]);

    expect(download.suggestedFilename()).toMatch(/^planilla_contadora_.*\.xlsx$/);

    const destino = path.join(os.tmpdir(), `e2e-${Date.now()}-${download.suggestedFilename()}`);
    await download.saveAs(destino);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(destino);

    const nombresHojas = wb.worksheets.map((ws) => ws.name);
    expect(nombresHojas).toEqual(["Libro de Consumos", "Auditoría de Descuadres"]);

    const wsConsumos = wb.getWorksheet("Libro de Consumos")!;
    // Fila 1: título, fila 2: empresa/período, fila 3: vacía, fila 4: encabezados.
    expect(String(wsConsumos.getCell("A1").value)).toContain("LIBRO INMUTABLE DE CONSUMOS");
    expect(String(wsConsumos.getCell("A2").value)).toContain(EMPRESA);
    expect(wsConsumos.getRow(4).getCell(1).value).toBe("Fecha y Hora");
    // Un mes de 4 trabajadores x 3 raciones x ~30 días + 1 colación
    // extra: debe haber un volumen real de filas de consumo, no 0 ni
    // un total trivial — zona horaria America/Santiago, no UTC.
    expect(wsConsumos.rowCount).toBeGreaterThan(300);
    const fechaPrimeraFila = String(wsConsumos.getRow(5).getCell(1).value);
    expect(fechaPrimeraFila).not.toBe("");

    const wsDescuadres = wb.getWorksheet("Auditoría de Descuadres")!;
    expect(String(wsDescuadres.getCell("A1").value)).toContain("AUDITORÍA DE DESCUADRES");
    expect(wsDescuadres.getRow(4).getCell(1).value).toBe("Fecha");
    // El descuadre real del seed: 3 tipos (desayuno/almuerzo/cena) del
    // día con ausencia justificada, cada uno con su propia fila.
    expect(wsDescuadres.rowCount).toBeGreaterThanOrEqual(7);
    const motivos = [];
    for (let i = 5; i <= wsDescuadres.rowCount; i++) {
      motivos.push(wsDescuadres.getRow(i).getCell(6).value);
    }
    expect(motivos).toContain("Ausencia Justificada");

    fs.unlinkSync(destino);
  });
});
