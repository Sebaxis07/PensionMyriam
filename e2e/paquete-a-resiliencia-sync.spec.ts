/**
 * Suite E2E — Paquete A Etapa 1 (A1 + A2):
 * Valida en navegador real contra PostgreSQL + PostgREST + PowerSync:
 *   1. Corte de red a mitad de una subida de 270 operaciones -> 270 exactas en Postgres, 0 falsos rechazos.
 *   2. Respuesta 401 (token vencido) al reconectar -> la cola NO se descarta y termina subiendo sin rechazos.
 *   3. Dos celulares: uno cancela la reserva mientras el otro reenvía el alta pendiente -> queda cancelada, 0 falsos rechazos.
 *   4. Cierre de sesión manual con pendientes en ps_crud -> cancelar preserva la cola; aceptar cierra sesión.
 */
import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";
import crypto from "node:crypto";
import {
  BOTON_INICIO,
  DB_URL,
  EMAIL_ADMIN,
  EMAIL_SEGUNDA_ADMIN,
  PASSWORD,
  esperarSincronizado
} from "./entorno";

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

async function esperarColaVacia(page: Page, timeout = 45_000) {
  await expect(async () => {
    const n = await page.evaluate(async () => {
      const ps = (window as any).__powersync;
      const rows = await ps.getAll("select count(*) as n from ps_crud");
      return Number(rows?.[0]?.n ?? 0);
    });
    expect(n).toBe(0);
  }).toPass({ timeout });
}

async function contarRechazosLocales(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const ps = (window as any).__powersync;
    const rows = await ps.getAll("select count(*) as n from operacion_rechazada");
    return Number(rows?.[0]?.n ?? 0);
  });
}

test("A2 (3.1): corte de red a mitad de subida de 270 operaciones -> 270 exactas en Postgres y 0 falsos rechazos", async ({
  page,
  context
}) => {
  test.setTimeout(150_000);
  await iniciarSesion(page, EMAIL_ADMIN, PASSWORD);

  const rechazosAntes = await contarRechazosLocales(page);
  const { habId, usuarioId } = await page.evaluate(async () => {
    const ps = (window as any).__powersync;
    const habs = await ps.getAll("select id from habitacion order by numero asc limit 1");
    const us = await ps.getAll("select id from usuario where email = ? limit 1", [
      "admin@pension-myriam.local"
    ]);
    const fallbackU = us[0] || (await ps.getAll("select id from usuario limit 1"))[0];
    return { habId: habs[0].id as string, usuarioId: fallbackU.id as string };
  });

  // 1. Cortar red y encolar 270 operaciones de aseo en SQLite local
  await context.setOffline(true);
  const ids: string[] = Array.from({ length: 270 }, () => crypto.randomUUID());

  await page.evaluate(
    async ({ ids, habId, usuarioId }) => {
      const ps = (window as any).__powersync;
      const ahora = new Date().toISOString();
      // Insertar en lotes de 30 por transacción para simular 9 transacciones en cola (270 ops)
      for (let i = 0; i < ids.length; i += 30) {
        const lote = ids.slice(i, i + 30);
        await ps.writeTransaction(async (tx: any) => {
          for (const id of lote) {
            await tx.execute(
              "insert into aseo (id, habitacion_id, tipo, responsable, fecha_hora, uuid_idempotente) values (?, ?, 'diario', ?, ?, ?)",
              [id, habId, usuarioId, ahora, window.crypto.randomUUID()]
            );
          }
        });
      }
    },
    { ids, habId, usuarioId }
  );

  // 2. Interceptar POST /rest/v1/aseo: tras 45 exitosos, simular corte de red que
  //    corta la respuesta DESPUÉS de que Postgres ya aplicó algunas filas de la transacción.
  let exitososAntesDelCorte = 0;
  let corteSimulado = false;
  await page.route("**/rest/v1/aseo**", async (route) => {
    if (route.request().method() === "POST") {
      if (!corteSimulado && exitososAntesDelCorte >= 45) {
        corteSimulado = true;
        // Ejecutar la petición real pero abortar la respuesta hacia el navegador
        // para forzar exactamente un reenvío de una fila ya aplicada en Postgres.
        await route.fetch().catch(() => undefined);
        await route.abort("failed");
        return;
      }
      exitososAntesDelCorte++;
    }
    await route.continue();
  });

  // 3. Restablecer red y esperar que la cola suba completa tras el reintento
  await context.setOffline(false);
  await esperarColaVacia(page, 120_000);
  await page.unroute("**/rest/v1/aseo**");

  // 4. Comprobar 0 filas nuevas en operacion_rechazada y exactamente 270 filas en Postgres
  const rechazosDespues = await contarRechazosLocales(page);
  expect(rechazosDespues).toBe(rechazosAntes);

  const db = new Client({ connectionString: DB_URL });
  await db.connect();
  try {
    const { rows } = await db.query(
      "select count(*)::int as n from public.aseo where id = any($1::uuid[])",
      [ids]
    );
    expect(rows[0].n).toBe(270);
  } finally {
    await db.end();
  }
});

test("A1 (3.2): respuesta 401 (sesión vencida) al reconectar NO descarta la cola y sube completa sin rechazos", async ({
  page,
  context
}) => {
  await iniciarSesion(page, EMAIL_ADMIN, PASSWORD);
  const rechazosAntes = await contarRechazosLocales(page);

  const { habId, usuarioId } = await page.evaluate(async () => {
    const ps = (window as any).__powersync;
    const habs = await ps.getAll("select id from habitacion order by numero asc limit 1");
    const us = await ps.getAll("select id from usuario limit 1");
    return { habId: habs[0].id as string, usuarioId: us[0].id as string };
  });

  await context.setOffline(true);
  const aseoId = crypto.randomUUID();
  await page.evaluate(
    async ({ aseoId, habId, usuarioId }) => {
      const ps = (window as any).__powersync;
      await ps.execute(
        "insert into aseo (id, habitacion_id, tipo, responsable, fecha_hora, uuid_idempotente) values (?, ?, 'diario', ?, ?, ?)",
        [aseoId, habId, usuarioId, new Date().toISOString(), window.crypto.randomUUID()]
      );
    },
    { aseoId, habId, usuarioId }
  );

  // Simular 401 (PGRST303 JWT expired) en el primer intento de subida
  let intentos401 = 0;
  await page.route("**/rest/v1/aseo**", async (route) => {
    if (route.request().method() === "POST" && intentos401 === 0) {
      intentos401++;
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ code: "PGRST303", message: "JWT expired" })
      });
      return;
    }
    await route.continue();
  });

  await context.setOffline(false);
  await esperarColaVacia(page, 40_000);
  await page.unroute("**/rest/v1/aseo**");

  expect(intentos401).toBe(1);
  const rechazosDespues = await contarRechazosLocales(page);
  expect(rechazosDespues).toBe(rechazosAntes);

  const db = new Client({ connectionString: DB_URL });
  await db.connect();
  try {
    const { rows } = await db.query("select count(*)::int as n from public.aseo where id = $1::uuid", [
      aseoId
    ]);
    expect(rows[0].n).toBe(1);
  } finally {
    await db.end();
  }
});

test("A2 (3.3): dos celulares — uno cancela la reserva mientras el otro reenvía el alta pendiente -> sin rechazo falso", async ({
  browser
}) => {
  const ctx1 = await browser.newContext({ ignoreHTTPSErrors: true });
  const ctx2 = await browser.newContext({ ignoreHTTPSErrors: true });
  const page1 = await ctx1.newPage();
  const page2 = await ctx2.newPage();

  try {
    await iniciarSesion(page1, EMAIL_ADMIN, PASSWORD);
    await iniciarSesion(page2, EMAIL_SEGUNDA_ADMIN, PASSWORD);

    const rechazosAntes = await contarRechazosLocales(page1);
    const { camaId, u1 } = await page1.evaluate(async () => {
      const ps = (window as any).__powersync;
      const habs = await ps.getAll("select id from habitacion where estado = 'disponible' limit 1");
      const camas = await ps.getAll("select id from cama where habitacion_id = ? limit 1", [
        habs[0].id
      ]);
      const us = await ps.getAll("select id from usuario limit 1");
      return { camaId: camas[0].id as string, u1: us[0].id as string };
    });

    const reservaId = crypto.randomUUID();
    const uuidIdemp = crypto.randomUUID();
    const dia = String((Math.floor(Date.now() / 1000) % 25) + 1).padStart(2, "0");
    const fecha = `2036-09-${dia}`;

    // Celular 1 sube la reserva, pero cortamos la respuesta HTTP después de que Postgres la aplicó
    // (simula corte justo antes del OK: la reserva queda en Postgres Y el PUT queda pendiente en ps_crud).
    let cortoRespuestaAlta = false;
    await page1.route("**/rest/v1/reserva**", async (route) => {
      if (route.request().method() === "POST" && !cortoRespuestaAlta) {
        cortoRespuestaAlta = true;
        await route.fetch().catch(() => undefined);
        await route.abort("failed");
        return;
      }
      await route.continue();
    });

    await page1.evaluate(
      async ({ reservaId, camaId, u1, uuidIdemp, fecha }) => {
        const ps = (window as any).__powersync;
        await ps.execute(
          `insert into reserva (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente, created_at)
           values (?, 'turista', ?, 'Turista E2E Dos Celulares', ?, ?, 'confirmada', ?, ?, ?)`,
          [reservaId, camaId, fecha, fecha, u1, uuidIdemp, new Date().toISOString()]
        );
      },
      { reservaId, camaId, u1, uuidIdemp, fecha }
    );

    // Esperar a que la reserva haya llegado a Postgres y cortar red en Celular 1
    const db = new Client({ connectionString: DB_URL });
    await db.connect();
    try {
      await expect(async () => {
        const { rows } = await db.query("select estado from public.reserva where id = $1::uuid", [
          reservaId
        ]);
        expect(rows[0]?.estado).toBe("confirmada");
      }).toPass({ timeout: 20_000 });

      await ctx1.setOffline(true);
      await page1.unroute("**/rest/v1/reserva**");

      // Celular 2 recibe la reserva y la cancela
      await expect(async () => {
        const existe = await page2.evaluate(async (id) => {
          const ps = (window as any).__powersync;
          const r = await ps.getAll("select id from reserva where id = ?", [id]);
          return r.length;
        }, reservaId);
        expect(existe).toBe(1);
      }).toPass({ timeout: 20_000 });

      const u2 = await page2.evaluate(async (email) => {
        const ps = (window as any).__powersync;
        const us = await ps.getAll("select id from usuario where email = ? limit 1", [email]);
        return us[0].id as string;
      }, EMAIL_SEGUNDA_ADMIN);

      await page2.evaluate(
        async ({ reservaId, u2 }) => {
          const ps = (window as any).__powersync;
          await ps.execute(
            `update reserva set estado = 'cancelada', motivo_cancelacion = 'Cancelada desde celular 2 en E2E',
             cancelada_por = ?, cancelada_en = ?, uuid_cancelacion = ? where id = ?`,
            [u2, new Date().toISOString(), window.crypto.randomUUID(), reservaId]
          );
        },
        { reservaId, u2 }
      );
      await esperarColaVacia(page2, 20_000);

      // Confirmar que Celular 2 efectivamente dejó la reserva cancelada en Postgres
      await expect(async () => {
        const { rows: checkCancel } = await db.query(
          "select estado from public.reserva where id = $1::uuid",
          [reservaId]
        );
        expect(checkCancel[0]?.estado).toBe("cancelada");
      }).toPass({ timeout: 15_000 });

      // Reconectar Celular 1: reenvía el alta original pendiente -> debe quedar cancelada y 0 rechazos falsos
      await ctx1.setOffline(false);
      await esperarColaVacia(page1, 30_000);

      const { rows } = await db.query("select estado from public.reserva where id = $1::uuid", [
        reservaId
      ]);
      expect(rows[0].estado).toBe("cancelada");
      const rechazosDespues = await contarRechazosLocales(page1);
      expect(rechazosDespues).toBe(rechazosAntes);
    } finally {
      await db.end();
    }
  } finally {
    await ctx1.close();
    await ctx2.close();
  }
});

test("A1 (3.4): logout con pendientes en ps_crud — cancelar preserva la cola y aceptar cierra sesión", async ({
  page,
  context
}) => {
  await iniciarSesion(page, EMAIL_ADMIN, PASSWORD);

  const { habId, usuarioId } = await page.evaluate(async () => {
    const ps = (window as any).__powersync;
    const habs = await ps.getAll("select id from habitacion order by numero asc limit 1");
    const us = await ps.getAll("select id from usuario limit 1");
    return { habId: habs[0].id as string, usuarioId: us[0].id as string };
  });

  await context.setOffline(true);
  await page.evaluate(
    async ({ habId, usuarioId }) => {
      const ps = (window as any).__powersync;
      await ps.execute(
        "insert into aseo (id, habitacion_id, tipo, responsable, fecha_hora, uuid_idempotente) values (?, ?, 'diario', ?, ?, ?)",
        [window.crypto.randomUUID(), habId, usuarioId, new Date().toISOString(), window.crypto.randomUUID()]
      );
    },
    { habId, usuarioId }
  );

  // 1. Cancelar el diálogo de confirmación -> NO cierra sesión y conserva ps_crud
  page.once("dialog", async (dialog) => {
    expect(dialog.message()).toContain("sin enviar");
    await dialog.dismiss();
  });
  await page.getByRole("button", { name: /Salir|Cerrar sesión/i }).first().click();

  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible();
  const pendientesTrasCancelar = await page.evaluate(async () => {
    const ps = (window as any).__powersync;
    const rows = await ps.getAll("select count(*) as n from ps_crud");
    return Number(rows?.[0]?.n ?? 0);
  });
  expect(pendientesTrasCancelar).toBeGreaterThanOrEqual(1);

  // 2. Aceptar el diálogo -> cierra sesión y muestra pantalla de ingreso
  page.once("dialog", async (dialog) => {
    expect(dialog.message()).toContain("sin enviar");
    await dialog.accept();
  });
  await page.getByRole("button", { name: /Salir|Cerrar sesión/i }).first().click();
  await expect(page.getByRole("button", { name: "Ingresar" })).toBeVisible({ timeout: 15_000 });
});
