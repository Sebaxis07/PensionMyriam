// Fase 1 — Revisión de conflictos al volver la conexión (B03, B05 y B06).
// Prueba extremo a extremo con DOS contextos de navegador aislados
// (celular de María y celular de la Encargada), ambos con corte real de
// red simulado por Playwright.
//
// Requiere levantado el stack de infra/docker-compose.yml (con migración
// 0038 aplicada y PowerSync con el bucket avisos_conflicto_propios) y la
// app servida en BASE_URL.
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

async function omitirTour(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });
}

async function abrirCelular(browser: Browser, email: string) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    ignoreHTTPSErrors: true
  });
  const page = await context.newPage();
  await omitirTour(page);
  await page.goto("/");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({
    timeout: 20_000
  });
  await esperarSincronizado(page);
  return { context, page };
}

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

test.describe("Fase 1 conflictos offline — dos celulares", () => {
  test("B05 (gana el que ocurrió primero): ingreso antes que mantención, aunque mantención sincronice primero -> pieza ocupada + aviso amarillo a María", async ({
    browser
  }) => {
    const pg = new Client({ connectionString: DB_URL });
    await pg.connect();

    const habId = crypto.randomUUID();
    const camaId = crypto.randomUUID();
    const resId = crypto.randomUUID();
    const numero = 701;

    try {
      // La migración 0047 dejó `administradora` como único rol, así que las
      // dos cuentas ya no se distinguen por rol: se eligen por el correo con
      // el que cada celular inicia sesión más abajo.
      const { rows: usuarios } = await pg.query(
        "select id, email from public.usuario where activa = true and email = any($1::text[])",
        [[EMAIL_ADMIN, EMAIL_SEGUNDA_ADMIN]]
      );
      const encargadaId = usuarios.find((u) => u.email === EMAIL_SEGUNDA_ADMIN)?.id;
      expect(encargadaId).toBeTruthy();

      await pg.query(
        "insert into public.habitacion (id, numero, capacidad, estado) values ($1, $2, 1, 'disponible')",
        [habId, numero]
      );
      await pg.query(
        "insert into public.cama (id, habitacion_id, numero) values ($1, $2, 1)",
        [camaId, habId]
      );
      await pg.query(
        `insert into public.reserva (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente)
         values ($1, 'turista', $2, 'Turista B05 Primero', app.fecha_santiago(now()), app.fecha_santiago(now()) + 2, 'confirmada', $3, gen_random_uuid())`,
        [resId, camaId, encargadaId]
      );

      const maria = await abrirCelular(browser, EMAIL_ADMIN);
      const encargada = await abrirCelular(browser, EMAIL_SEGUNDA_ADMIN);

      try {
        await expect(maria.page.getByRole("button", { name: new RegExp(`^#${numero} `) })).toBeVisible({
          timeout: 20_000
        });
        await expect(
          encargada.page.getByRole("button", { name: new RegExp(`^#${numero} `) })
        ).toBeVisible({ timeout: 20_000 });

        // Ambos celulares pierden señal
        await maria.context.setOffline(true);
        await encargada.context.setOffline(true);

        // 1) Encargada registra el ingreso PRIMERO en el tiempo (T1)
        await encargada.page.getByRole("button", { name: new RegExp(`^#${numero} `) }).click();
        await encargada.page.getByRole("button", { name: "Registrar ingreso" }).click();
        await expect(
          encargada.page.getByRole("button", { name: new RegExp(`^#${numero} .*Ocupada`) })
        ).toBeVisible({ timeout: 5_000 });

        // Esperar 1.2s para asegurar T2 > T1
        await maria.page.waitForTimeout(1200);

        // 2) María marca mantención DESPUÉS en el tiempo (T2)
        await maria.page.getByRole("button", { name: new RegExp(`^#${numero} `) }).click();
        await maria.page.getByRole("button", { name: "Marcar en mantención" }).click();
        await maria.page.getByRole("button", { name: /Confirmar|Guardar|Poner en mantención/i }).click();
        await expect(
          maria.page.getByRole("button", { name: new RegExp(`^#${numero} .*Mantención`) })
        ).toBeVisible({ timeout: 5_000 });

        // 3) María reconecta PRIMERO y confirmamos que su mantención ya llegó a Postgres
        await maria.context.setOffline(false);
        await expect
          .poll(
            async () =>
              (await pg.query("select estado from public.habitacion where id = $1", [habId])).rows[0]
                ?.estado,
            { timeout: 25_000 }
          )
          .toBe("en_mantencion");

        // 4) Encargada reconecta DESPUÉS (su ingreso ocurrió antes: T1 < T2)
        await encargada.context.setOffline(false);
        await expect
          .poll(
            async () =>
              (await pg.query("select estado from public.habitacion where id = $1", [habId])).rows[0]
                ?.estado,
            { timeout: 25_000 }
          )
          .toBe("ocupada");

        // Verificar en Postgres: la pieza quedó OCUPADA y se creó el aviso amarillo para María
        const { rows: habRows } = await pg.query(
          "select estado, motivo_mantencion from public.habitacion where id = $1",
          [habId]
        );
        expect(habRows[0].estado).toBe("ocupada");
        expect(habRows[0].motivo_mantencion).toBeNull();

        // En el celular de María aparece el aviso amarillo y el mensaje exacto
        await expect(
          maria.page.locator("[role=status]:visible").filter({ hasText: /Aviso|aviso\(s\) por revisar/ }).first()
        ).toBeVisible({ timeout: 25_000 });

        await abrirPantallaRevision(maria.page);
        await expect(maria.page.getByRole("heading", { name: "Hay 1 cosa que revisar" })).toBeVisible();
        await expect(
          maria.page.getByText(
            `La pieza ${numero} estaba marcada en mantención, pero ya tenía un huésped adentro.`
          )
        ).toBeVisible();
        await expect(
          maria.page.getByText("Quedó ocupada. Revisa si hay que cambiarlo de pieza.")
        ).toBeVisible();

        // Fase 2: acción "Ir a la pieza" abre la hoja de esa pieza
        await maria.page.getByRole("button", { name: "Ir a la pieza" }).click();
        await expect(maria.page.getByText(`Pieza #${numero}`)).toBeVisible({ timeout: 10_000 });
        await maria.page.getByRole("button", { name: "Cerrar" }).first().click().catch(() => maria.page.keyboard.press("Escape"));

        // Fase 2: funciona sin conexión y "Ya revisé todo" pasa la tarjeta a verde
        await maria.context.setOffline(true);
        await abrirPantallaRevision(maria.page);
        await maria.page.getByRole("button", { name: "Ya revisé todo" }).click();
        await expect(maria.page.getByRole("heading", { name: "Todo revisado" })).toBeVisible({
          timeout: 10_000
        });
        await expect(
          maria.page.getByRole("region", { name: "Ya revisadas hoy" })
        ).toBeVisible();
        await maria.context.setOffline(false);
      } finally {
        await maria.context.close();
        await encargada.context.close();
      }
    } finally {
      await pg.query("delete from public.aviso_conflicto where habitacion_id = $1", [habId]);
      await pg.query("delete from public.checkin where reserva_id = $1", [resId]);
      await pg.query("delete from public.reserva where id = $1", [resId]);
      await pg.query("delete from public.habitacion where id = $1", [habId]);
      await pg.end();
    }
  });

  test("B05 (orden inverso de llegada): ingreso sincroniza primero, luego mantención -> pieza ocupada + aviso rojo a María", async ({
    browser
  }) => {
    const pg = new Client({ connectionString: DB_URL });
    await pg.connect();

    const habId = crypto.randomUUID();
    const camaId = crypto.randomUUID();
    const resId = crypto.randomUUID();
    const numero = 702;

    try {
      // Rol único (0047): las cuentas se eligen por correo, no por rol.
      const { rows: usuarios } = await pg.query(
        "select id, email from public.usuario where activa = true and email = any($1::text[])",
        [[EMAIL_ADMIN, EMAIL_SEGUNDA_ADMIN]]
      );
      const encargadaId = usuarios.find((u) => u.email === EMAIL_SEGUNDA_ADMIN)?.id;
      expect(encargadaId).toBeTruthy();

      await pg.query(
        "insert into public.habitacion (id, numero, capacidad, estado) values ($1, $2, 1, 'disponible')",
        [habId, numero]
      );
      await pg.query(
        "insert into public.cama (id, habitacion_id, numero) values ($1, $2, 1)",
        [camaId, habId]
      );
      await pg.query(
        `insert into public.reserva (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente)
         values ($1, 'turista', $2, 'Turista B05 Segundo', app.fecha_santiago(now()), app.fecha_santiago(now()) + 2, 'confirmada', $3, gen_random_uuid())`,
        [resId, camaId, encargadaId]
      );

      const maria = await abrirCelular(browser, EMAIL_ADMIN);
      const encargada = await abrirCelular(browser, EMAIL_SEGUNDA_ADMIN);

      try {
        await expect(maria.page.getByRole("button", { name: new RegExp(`^#${numero} `) })).toBeVisible({
          timeout: 20_000
        });
        await expect(
          encargada.page.getByRole("button", { name: new RegExp(`^#${numero} `) })
        ).toBeVisible({ timeout: 20_000 });

        await maria.context.setOffline(true);
        await encargada.context.setOffline(true);

        // Encargada hace check-in
        await encargada.page.getByRole("button", { name: new RegExp(`^#${numero} `) }).click();
        await encargada.page.getByRole("button", { name: "Registrar ingreso" }).click();

        // María pone en mantención
        await maria.page.getByRole("button", { name: new RegExp(`^#${numero} `) }).click();
        await maria.page.getByRole("button", { name: "Marcar en mantención" }).click();
        await maria.page.getByRole("button", { name: /Confirmar|Guardar|Poner en mantención/i }).click();

        // Encargada reconecta PRIMERO y confirmamos que el check-in llegó a Postgres
        await encargada.context.setOffline(false);
        await expect
          .poll(
            async () =>
              (await pg.query("select estado from public.habitacion where id = $1", [habId])).rows[0]
                ?.estado,
            { timeout: 25_000 }
          )
          .toBe("ocupada");

        // María reconecta DESPUÉS -> su mantención es rechazada
        await maria.context.setOffline(false);

        await expect(
          maria.page
            .locator("[role=status]:visible")
            .filter({ hasText: /Necesita atención|necesitan revisión/ })
            .first()
        ).toBeVisible({ timeout: 25_000 });

        const { rows: habRows } = await pg.query(
          "select estado from public.habitacion where id = $1",
          [habId]
        );
        expect(habRows[0].estado).toBe("ocupada");

        await abrirPantallaRevision(maria.page);
        await expect(maria.page.getByRole("heading", { name: "Hay 1 cosa que revisar" })).toBeVisible();
        await expect(
          maria.page.getByText(
            `La pieza ${numero} ya tiene un huésped adentro, por eso no se pudo poner en mantención.`
          )
        ).toBeVisible();
        await expect(maria.page.getByText("La pieza sigue ocupada.")).toBeVisible();
      } finally {
        await maria.context.close();
        await encargada.context.close();
      }
    } finally {
      await pg.query("delete from public.aviso_conflicto where habitacion_id = $1", [habId]);
      await pg.query("delete from public.checkin where reserva_id = $1", [resId]);
      await pg.query("delete from public.reserva where id = $1", [resId]);
      await pg.query("delete from public.habitacion where id = $1", [habId]);
      await pg.end();
    }
  });

  test("B06 y B03: dos celulares sin señal asignan el mismo trabajador a dos camas y reservan la misma cama -> el perdedor revierte y ve tarjeta simple", async ({
    browser
  }) => {
    const pg = new Client({ connectionString: DB_URL });
    await pg.connect();

    const habId = crypto.randomUUID();
    const cama1Id = crypto.randomUUID();
    const cama2Id = crypto.randomUUID();
    const empresaId = crypto.randomUUID();
    const contratoId = crypto.randomUUID();
    const trabajadorId = crypto.randomUUID();
    const numero = 703;

    try {
      // Rol único (0047): las cuentas se eligen por correo, no por rol.
      const { rows: usuarios } = await pg.query(
        "select id, email from public.usuario where activa = true and email = any($1::text[])",
        [[EMAIL_ADMIN, EMAIL_SEGUNDA_ADMIN]]
      );
      const adminId = usuarios.find((u) => u.email === EMAIL_ADMIN)?.id;
      const encargadaId = usuarios.find((u) => u.email === EMAIL_SEGUNDA_ADMIN)?.id;
      expect(adminId).toBeTruthy();
      expect(encargadaId).toBeTruthy();

      await pg.query(
        "insert into public.habitacion (id, numero, capacidad, estado) values ($1, $2, 2, 'disponible')",
        [habId, numero]
      );
      await pg.query("insert into public.cama (id, habitacion_id, numero) values ($1, $2, 1), ($3, $2, 2)", [
        cama1Id,
        habId,
        cama2Id
      ]);
      await pg.query("insert into public.empresa (id, razon_social) values ($1, 'Empresa Conflictos B06')", [
        empresaId
      ]);
      await pg.query(
        `insert into public.contrato_empresa (id, empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida, creado_por)
         values ($1, $2, '2026-08-01', '2026-08-31', 5, 40000, $3)`,
        [contratoId, empresaId, adminId]
      );
      await pg.query(
        "insert into public.trabajador (id, contrato_empresa_id, nombre) values ($1, $2, 'Carlos Conflicto')",
        [trabajadorId, contratoId]
      );

      const maria = await abrirCelular(browser, EMAIL_ADMIN);
      const maria2 = await abrirCelular(browser, EMAIL_ADMIN);
      const encargada = await abrirCelular(browser, EMAIL_SEGUNDA_ADMIN);

      try {
        await expect(maria.page.getByRole("button", { name: new RegExp(`^#${numero} `) })).toBeVisible({
          timeout: 20_000
        });
        await expect(maria2.page.getByRole("button", { name: new RegExp(`^#${numero} `) })).toBeVisible({
          timeout: 20_000
        });
        await expect(
          encargada.page.getByRole("button", { name: new RegExp(`^#${numero} `) })
        ).toBeVisible({ timeout: 20_000 });

        await maria.context.setOffline(true);
        await maria2.context.setOffline(true);
        await encargada.context.setOffline(true);

        // B06: dos sesiones de Gestión sin señal asignan a Carlos Conflicto a cama1 y cama2
        await maria.page.evaluate(
          async ({ camaId, trabId, contId, uid }) => {
            const ps = (window as any).__powersync;
            await ps.writeTransaction(async (tx: any) => {
              await tx.execute(
                `insert into reserva (id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente, created_at)
                 values (?, 'empresa', ?, ?, ?, '2026-08-01', '2026-08-20', 'confirmada', ?, ?, ?)`,
                [crypto.randomUUID(), camaId, trabId, contId, uid, crypto.randomUUID(), new Date().toISOString()]
              );
              await tx.execute("update trabajador set cama_id = ? where id = ?", [camaId, trabId]);
            });
          },
          { camaId: cama1Id, trabId: trabajadorId, contId: contratoId, uid: adminId }
        );

        await maria2.page.evaluate(
          async ({ camaId, trabId, contId, uid }) => {
            const ps = (window as any).__powersync;
            await ps.writeTransaction(async (tx: any) => {
              await tx.execute(
                `insert into reserva (id, tipo_cliente, cama_id, trabajador_id, contrato_empresa_id, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente, created_at)
                 values (?, 'empresa', ?, ?, ?, '2026-08-10', '2026-08-25', 'confirmada', ?, ?, ?)`,
                [crypto.randomUUID(), camaId, trabId, contId, uid, crypto.randomUUID(), new Date().toISOString()]
              );
              await tx.execute("update trabajador set cama_id = ? where id = ?", [camaId, trabId]);
            });
          },
          { camaId: cama2Id, trabId: trabajadorId, contId: contratoId, uid: adminId }
        );

        // B03: Gestión y Día a día reservan cama2 para dos turistas en fechas solapadas (septiembre)
        await maria.page.evaluate(
          async ({ camaId, uid }) => {
            const ps = (window as any).__powersync;
            await ps.execute(
              `insert into reserva (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente, created_at)
               values (?, 'turista', ?, 'Turista María', '2026-09-10', '2026-09-20', 'confirmada', ?, ?, ?)`,
              [crypto.randomUUID(), camaId, uid, crypto.randomUUID(), new Date().toISOString()]
            );
          },
          { camaId: cama2Id, uid: adminId }
        );

        await encargada.page.evaluate(
          async ({ camaId, uid }) => {
            const ps = (window as any).__powersync;
            await ps.execute(
              `insert into reserva (id, tipo_cliente, cama_id, huesped_nombre, fecha_inicio, fecha_fin, estado, creado_por, uuid_idempotente, created_at)
               values (?, 'turista', ?, 'Turista Encargada', '2026-09-15', '2026-09-17', 'confirmada', ?, ?, ?)`,
              [crypto.randomUUID(), camaId, uid, crypto.randomUUID(), new Date().toISOString()]
            );
          },
          { camaId: cama2Id, uid: encargadaId }
        );

        // Reconecta María primero, luego maria2 y Encargada
        await maria.context.setOffline(false);
        await esperarSincronizado(maria.page);

        await maria2.context.setOffline(false);
        await expect(
          maria2.page
            .locator("[role=status]:visible")
            .filter({ hasText: /Necesita atención|necesitan revisión/ })
            .first()
        ).toBeVisible({ timeout: 25_000 });

        await encargada.context.setOffline(false);
        await expect(
          encargada.page
            .locator("[role=status]:visible")
            .filter({ hasText: /Necesita atención|necesitan revisión/ })
            .first()
        ).toBeVisible({ timeout: 25_000 });

        // Verificar en Postgres: solo 1 reserva activa para el trabajador y cama_id intacto (cama1Id)
        const { rows: resTrab } = await pg.query(
          "select cama_id from public.reserva where trabajador_id = $1 and estado = 'confirmada'",
          [trabajadorId]
        );
        expect(resTrab).toHaveLength(1);
        expect(resTrab[0].cama_id).toBe(cama1Id);

        const { rows: trabRows } = await pg.query(
          "select cama_id from public.trabajador where id = $1",
          [trabajadorId]
        );
        expect(trabRows[0].cama_id).toBe(cama1Id);

        // Verificar en Postgres: solo 1 reserva turista en septiembre para cama2Id
        const { rows: resTurista } = await pg.query(
          "select huesped_nombre from public.reserva where cama_id = $1 and tipo_cliente = 'turista' and estado = 'confirmada'",
          [cama2Id]
        );
        expect(resTurista).toHaveLength(1);
        expect(resTurista[0].huesped_nombre).toBe("Turista María");

        // En el segundo celular de Gestión se abre la pantalla Revisión con B06
        await abrirPantallaRevision(maria2.page);
        await expect(maria2.page.getByRole("heading", { name: "Hay 1 cosa que revisar" })).toBeVisible();
        await expect(
          maria2.page.getByText(/ya tiene una cama asignada en esas fechas\./)
        ).toBeVisible();
        await expect(
          maria2.page.getByText("Quedó la primera asignación. La segunda no se guardó.")
        ).toBeVisible();

        // En el celular de Día a día se abre la pantalla Revisión con B03
        await abrirPantallaRevision(encargada.page);
        await expect(encargada.page.getByRole("heading", { name: "Hay 1 cosa que revisar" })).toBeVisible();
        // El texto esperado es el de la migración 0044 (prohibición de
        // habitaciones compartidas entre desconocidos), que es la regla que
        // rechaza primero: el trigger de ocupación corta antes de que la
        // restricción de solapamiento 23P01 llegue a dispararse. La rama
        // genérica de 23P01 en RegistroRechazado.tsx sigue cubierta por
        // Vitest (RegistroRechazado.test.tsx).
        await expect(
          encargada.page.getByText(/ya está reservada en esas fechas/)
        ).toBeVisible();
        await expect(
          encargada.page.getByText(/no se comparten habitaciones entre desconocidos/)
        ).toBeVisible();
        await expect(
          encargada.page.getByText("Quedó la primera reserva confirmada. La tuya no se guardó.")
        ).toBeVisible();
        // Día a día no ve el acceso a Empresas/Nómina
        await expect(
          encargada.page.getByRole("button", { name: "Ver al trabajador" })
        ).toHaveCount(0);

        // Fase 2: "Reservar en otra cama" navega a Reservar con las fechas precargadas
        await encargada.page.getByRole("button", { name: "Reservar en otra cama" }).click();
        await expect(encargada.page.locator('input[type="date"]').first()).toHaveValue("2026-09-15", {
          timeout: 10_000
        });
        await expect(encargada.page.locator('input[type="date"]').nth(1)).toHaveValue("2026-09-17");
      } finally {
        await maria.context.close();
        await maria2.context.close();
        await encargada.context.close();
      }
    } finally {
      await pg.query("delete from public.reserva where cama_id in ($1, $2)", [cama1Id, cama2Id]);
      await pg.query("delete from public.trabajador where id = $1", [trabajadorId]);
      await pg.query("delete from public.contrato_empresa where id = $1", [contratoId]);
      await pg.query("delete from public.empresa where id = $1", [empresaId]);
      await pg.query("delete from public.habitacion where id = $1", [habId]);
      await pg.end();
    }
  });
});
