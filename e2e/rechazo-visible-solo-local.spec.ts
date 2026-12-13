// Tarea 3 — El aviso de rechazo vive SOLO en el celular que perdió.
//
// Esta prueba no cambia nada: documenta el comportamiento ACTUAL. La tabla
// `operacion_rechazada` es local-only de PowerSync (ver app/src/lib/schema.ts
// y app/src/features/sync/operacionesRechazadas.ts): el servidor rechaza la
// escritura, el connector anota la tarjeta en el SQLite del celular y nadie
// más la ve. Si ese celular pierde su base local, el aviso se pierde con ella.
//
// 3.1 Dos celulares sin señal reservan la misma pieza en fechas que se cruzan.
//     Al reconectar, el primero gana; el segundo ve la tarjeta y el primero no.
// 3.2 Al borrar IndexedDB en el celular que perdió, la tarjeta desaparece y no
//     hay forma de recuperarla. Se deja registrado tal como está hoy.
//
// Requiere el stack de infra/docker-compose.yml levantado y la app en BASE_URL.
import { test, expect, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";
import {
  BOTON_INICIO,
  DB_URL,
  EMAIL_ADMIN,
  EMAIL_SEGUNDA_ADMIN,
  PASSWORD,
  esperarSincronizado
} from "./entorno";

// Prefijo propio para los datos de esta corrida, pedido en el encargo de
// cierre: así se distingue de la semilla demo y de fixtures anteriores.
const PREFIJO = `CIERRE-${crypto.randomUUID().slice(0, 8)}`;

async function abrirCelular(browser: Browser, email: string) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    ignoreHTTPSErrors: true
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });
  await iniciarSesion(page, email);
  return { context, page };
}

async function iniciarSesion(page: Page, email: string) {
  await page.goto("/");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({
    timeout: 20_000
  });
  await esperarSincronizado(page);
}

/** Cuenta las tarjetas de rechazo pendientes en la base local de ESTE celular. */
async function rechazosLocales(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const ps = (window as unknown as { __powersync: any }).__powersync;
    const filas = await ps.getAll(
      "select id from operacion_rechazada where resuelta is null or resuelta = 0"
    );
    return filas.length;
  });
}

/** Abre la pantalla Revisión tocando el indicador de sincronización. */
async function abrirPantallaRevision(page: Page) {
  await page
    .locator("button")
    .filter({ has: page.locator("[role=status]:visible") })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: /Hay \d+ cosa|Todo revisado/ })).toBeVisible({
    timeout: 10_000
  });
}

/** Inserta una reserva de turista desde la base local del celular (sin red). */
async function reservarSinSenal(
  page: Page,
  datos: { camaId: string; nombre: string; desde: string; hasta: string; usuarioId: string }
) {
  await page.evaluate(async (d) => {
    const ps = (window as unknown as { __powersync: any }).__powersync;
    await ps.execute(
      `insert into reserva (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente, created_at)
       values (?, 'turista', ?, ?, ?, ?, 'confirmada', ?, ?, ?)`,
      [
        crypto.randomUUID(),
        d.camaId,
        d.nombre,
        d.desde,
        d.hasta,
        d.usuarioId,
        crypto.randomUUID(),
        new Date().toISOString()
      ]
    );
  }, datos);
}

test.describe("Tarea 3 — el aviso de rechazo solo existe en el celular que perdió", () => {
  test("3.1 y 3.2: el perdedor ve la tarjeta, el otro celular no, y al borrar IndexedDB se pierde", async ({
    browser
  }) => {
    const pg = new Client({ connectionString: DB_URL });
    await pg.connect();

    const habId = crypto.randomUUID();
    const camaId = crypto.randomUUID();
    const numero = 704;
    const nombreGana = `${PREFIJO} Turista Primero`;
    const nombrePierde = `${PREFIJO} Turista Segundo`;

    try {
      // Rol único (0047): las dos cuentas se eligen por correo, no por rol.
      const { rows: usuarios } = await pg.query(
        "select id, email from public.usuario where activa = true and email = any($1::text[])",
        [[EMAIL_ADMIN, EMAIL_SEGUNDA_ADMIN]]
      );
      const idGana = usuarios.find((u) => u.email === EMAIL_ADMIN)?.id;
      const idPierde = usuarios.find((u) => u.email === EMAIL_SEGUNDA_ADMIN)?.id;
      expect(idGana).toBeTruthy();
      expect(idPierde).toBeTruthy();

      await pg.query(
        "insert into public.habitacion (id, numero, capacidad, estado) values ($1, $2, 1, 'disponible')",
        [habId, numero]
      );
      await pg.query("insert into public.cama (id, habitacion_id, numero) values ($1, $2, 1)", [
        camaId,
        habId
      ]);

      const gana = await abrirCelular(browser, EMAIL_ADMIN);
      const pierde = await abrirCelular(browser, EMAIL_SEGUNDA_ADMIN);

      try {
        for (const celular of [gana, pierde]) {
          await expect(
            celular.page.getByRole("button", { name: new RegExp(`^#${numero} `) })
          ).toBeVisible({ timeout: 20_000 });
        }

        // Los dos celulares se quedan sin señal y reservan la MISMA cama en
        // fechas que se cruzan.
        await gana.context.setOffline(true);
        await pierde.context.setOffline(true);

        await reservarSinSenal(gana.page, {
          camaId,
          nombre: nombreGana,
          desde: "2026-10-05",
          hasta: "2026-10-12",
          usuarioId: idGana
        });
        await reservarSinSenal(pierde.page, {
          camaId,
          nombre: nombrePierde,
          desde: "2026-10-08",
          hasta: "2026-10-10",
          usuarioId: idPierde
        });

        // Vuelve la señal al primero: su reserva llega al servidor.
        await gana.context.setOffline(false);
        await expect
          .poll(
            async () =>
              (
                await pg.query(
                  "select count(*)::int as n from public.reserva where cama_id = $1 and estado = 'confirmada'",
                  [camaId]
                )
              ).rows[0]?.n,
            { timeout: 25_000 }
          )
          .toBe(1);

        // Vuelve la señal al segundo: el servidor rechaza su reserva.
        await pierde.context.setOffline(false);

        // --- 3.1: la tarjeta aparece SOLO en el celular que perdió ---
        await expect(
          pierde.page
            .locator("[role=status]:visible")
            .filter({ hasText: /Necesita atención|necesitan revisión/ })
            .first()
        ).toBeVisible({ timeout: 25_000 });

        await abrirPantallaRevision(pierde.page);
        await expect(
          pierde.page.getByRole("heading", { name: "Hay 1 cosa que revisar" })
        ).toBeVisible();
        // Comportamiento actual: según qué regla rechace primero (el trigger de
        // ocupación de 0044 o la restricción de solapamiento 23P01), el texto
        // de arriba cambia. Lo que no cambia es el cierre de la tarjeta.
        await expect(
          pierde.page.getByText(
            /ya está reservada en esas fechas|ya estaba reservada en esas fechas/
          )
        ).toBeVisible();
        await expect(pierde.page.getByText("La tuya no se guardó.")).toBeVisible();
        expect(await rechazosLocales(pierde.page)).toBe(1);

        // El servidor guardó la primera reserva y descartó la segunda.
        const { rows: enServidor } = await pg.query(
          "select huesped_nombre from public.reserva where cama_id = $1 and estado = 'confirmada'",
          [camaId]
        );
        expect(enServidor).toHaveLength(1);
        expect(enServidor[0].huesped_nombre).toBe(nombreGana);

        // El otro celular no tiene nada que revisar: ni una fila local ni la
        // pantalla Revisión. Tocar el indicador le abre el estado normal.
        expect(await rechazosLocales(gana.page)).toBe(0);
        await gana.page
          .locator("button")
          .filter({ has: gana.page.locator("[role=status]:visible") })
          .first()
          .click();
        await expect(
          gana.page.getByRole("heading", { name: "Estado de tus registros" })
        ).toBeVisible({ timeout: 10_000 });
        await expect(
          gana.page.getByRole("heading", { name: /cosa que revisar|cosas que revisar/ })
        ).toHaveCount(0);

        // --- 3.2: al borrar IndexedDB, la tarjeta se pierde ---
        // Se cierra primero la base local para que el borrado no quede
        // bloqueado por la conexión abierta de SQLite WASM.
        const borradas = await pierde.page.evaluate(async () => {
          const ps = (window as unknown as { __powersync: any }).__powersync;
          await ps.disconnect();
          await ps.close();
          const bases = await indexedDB.databases();
          const nombres = bases.map((b) => b.name).filter(Boolean) as string[];
          await Promise.all(
            nombres.map(
              (nombre) =>
                new Promise<void>((listo) => {
                  const pedido = indexedDB.deleteDatabase(nombre);
                  pedido.onsuccess = () => listo();
                  pedido.onerror = () => listo();
                  pedido.onblocked = () => listo();
                })
            )
          );
          return nombres;
        });
        expect(borradas.length).toBeGreaterThan(0);
        console.log(`[3.2] bases IndexedDB borradas: ${borradas.join(", ")}`);

        await pierde.page.reload();
        // La sesión de GoTrue vive en localStorage, así que sigue dentro; si el
        // reinicio lo devolvió al login, vuelve a entrar.
        if (await pierde.page.locator('input[type="email"]').first().isVisible()) {
          await iniciarSesion(pierde.page, EMAIL_SEGUNDA_ADMIN);
        } else {
          await expect(
            pierde.page.getByRole("button", { name: BOTON_INICIO }).first()
          ).toBeVisible({ timeout: 20_000 });
          await esperarSincronizado(pierde.page);
        }

        // La tarjeta ya no existe: no quedó rastro del rechazo en el celular.
        expect(await rechazosLocales(pierde.page)).toBe(0);
        await pierde.page
          .locator("button")
          .filter({ has: pierde.page.locator("[role=status]:visible") })
          .first()
          .click();
        await expect(
          pierde.page.getByRole("heading", { name: "Estado de tus registros" })
        ).toBeVisible({ timeout: 10_000 });

        // El servidor sigue igual: nunca supo del rechazo ni lo guarda.
        const { rows: trasBorrado } = await pg.query(
          "select huesped_nombre from public.reserva where cama_id = $1 and estado = 'confirmada'",
          [camaId]
        );
        expect(trasBorrado).toHaveLength(1);
        expect(trasBorrado[0].huesped_nombre).toBe(nombreGana);
      } finally {
        await gana.context.close();
        await pierde.context.close();
      }
    } finally {
      // Limpieza: solo tablas que permiten borrado. No se toca el ledger
      // (consumo/aseo son append-only) ni la semilla demo.
      await pg.query("delete from public.reserva where cama_id = $1", [camaId]);
      await pg.query("delete from public.habitacion where id = $1", [habId]);
      await pg.end();
    }
  });
});
