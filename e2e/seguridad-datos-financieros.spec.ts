// Auditoría de seguridad de datos financieros (tarifa_convenida de
// contrato_empresa y los costos de insumo/compra_insumo, HU-22/23)
// ACTUALIZADA al rol único `administradora` de la migración 0047.
//
// Lo que cambió respecto de la versión anterior de este archivo: ya no
// existe el rol `encargada`, así que ya NO hay dos niveles de acceso
// que aislar entre las dos cuentas. María y la señora Myriam son las
// dos administradoras y ven lo mismo (CLAUDE.md: "Tienen el mismo
// acceso y cada acción queda registrada a nombre de su propia
// cuenta"). El límite que SÍ sigue existiendo, y que estas pruebas
// verifican, es otro: una cuenta DESACTIVADA (migración 0037) deja de
// recibir los buckets y deja de poder leer por la API, y el CHECK
// `usuario_rol_unico` (0047) impide volver a crear un rol distinto.
//
// Se sigue verificando el CONTENIDO real de la base SQLite de cada
// dispositivo (vía window.__powersync, expuesto solo para esta
// auditoría — ver app/src/lib/powersync.ts) y, por separado, una
// consulta DIRECTA a PostgREST, saltándose la app por completo.
import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";
import { ANON_KEY, API_BASE, BOTON_INICIO, DB_URL, EMAIL_ADMIN, EMAIL_SEGUNDA_ADMIN, PASSWORD, esperarSincronizado } from "./entorno";

async function omitirTourDeBienvenida(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("pension_myriam_tour_completado_v1", "true");
  });
}

async function login(page: Page, email: string) {
  await page.goto("/");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible({ timeout: 15_000 });
  await esperarSincronizado(page);
}

/** Cierra sesión desde el menú de la app (deja el dispositivo "limpio" para el siguiente login). */
async function logout(page: Page) {
  // Playwright corre en viewport de escritorio por defecto (sin
  // override en playwright.config.ts) — ahí Header.tsx muestra el
  // header "md:flex" con el botón de logout directo (icono, sin
  // desplegable), no el header mobile ("md:hidden") con el menú.
  await page.locator('button[title="Cerrar sesión"]').click();
  await expect(page.locator('input[type="email"]')).toBeVisible({ timeout: 10_000 });
}

/** Lee directo del SQLite local vía el powersync ya conectado de esta página. */
async function leerReplicaLocal(page: Page, sql: string): Promise<any[]> {
  return page.evaluate(async (query) => {
    const ps = (window as any).__powersync;
    return ps.getAll(query);
  }, sql);
}

/** Registra una compra real de insumo vía la UI (como lo haría la Administradora). */
async function registrarCompra(page: Page, nombreInsumo: string, monto: string, cantidad: string) {
  await page.locator("#tour-nav-costos").click();
  await expect(page.getByRole("button", { name: /Anotar compra/i }).first()).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: /Anotar compra/i }).first().click();
  // El formulario cambió con el trabajo de lenguaje simple y pasos
  // numerados: ahora son 3 pasos (producto, precio y cantidad, fecha) y
  // el botón final dice "Guardar compra".
  await page.getByPlaceholder(/Papas, Gas 45kg/).fill(nombreInsumo);
  await page.getByRole("button", { name: /Siguiente: Precio y cantidad/i }).click();
  await page.getByPlaceholder("Ej. 45000").fill(monto);
  await page.getByPlaceholder("Ej. 10").fill(cantidad);
  await page.getByRole("button", { name: /Siguiente: Fecha/i }).click();
  await page.getByRole("button", { name: /^Guardar compra$/i }).click();
  await expect(page.getByText(nombreInsumo).first()).toBeVisible({ timeout: 10_000 });
}

test.describe.serial("Seguridad de datos financieros — aislamiento de buckets en PowerSync", () => {
  const nombreInsumo = `Arroz E2E seguridad ${Date.now()}`;

  test("Caso A: la Administradora registra una compra y su réplica local SÍ refleja tarifa_convenida e insumo/compra_insumo", async ({
    page
  }) => {
    await omitirTourDeBienvenida(page);
    await login(page, EMAIL_ADMIN);
    await registrarCompra(page, nombreInsumo, "20000", "10");

    // Los buckets empresa_tarifas/costos_insumos son adicionales al
    // bucket "operacion" — pueden tardar un poco más en llegar que el
    // resto; se espera con reintento en vez de un timeout fijo.
    await expect(async () => {
      const contratos = await leerReplicaLocal(page, "select * from contrato_empresa");
      expect(contratos.length).toBeGreaterThan(0);
      expect(contratos.some((c) => c.tarifa_convenida != null)).toBe(true);
    }).toPass({ timeout: 20_000 });

    await expect(async () => {
      const insumos = await leerReplicaLocal(
        page,
        `select count(*) as n from insumo where nombre = '${nombreInsumo}'`
      );
      expect(insumos[0].n).toBe(1);

      const compras = await leerReplicaLocal(
        page,
        `select count(*) as n from compra_insumo ci
         join insumo i on i.id = ci.insumo_id
         where i.nombre = '${nombreInsumo}'`
      );
      expect(compras[0].n).toBe(1);
    }).toPass({ timeout: 20_000 });

    // La réplica local es optimista: confirmar que la compra llegó de
    // verdad a Postgres antes de terminar. Sin esto, el Caso B miraría
    // un servidor que todavía no tiene el dato y el rojo apuntaría al
    // lugar equivocado.
    const pg = new Client({ connectionString: DB_URL });
    await pg.connect();
    try {
      await expect
        .poll(
          async () =>
            (
              await pg.query("select count(*)::int as n from public.insumo where nombre = $1", [
                nombreInsumo
              ])
            ).rows[0]?.n,
          { timeout: 30_000 }
        )
        .toBe(1);
    } finally {
      await pg.end();
    }
  });

  test("Caso B (rol único 0047): la segunda administradora recibe EXACTAMENTE los mismos datos financieros, porque tiene el mismo acceso", async ({
    page
  }) => {
    await omitirTourDeBienvenida(page);
    await login(page, EMAIL_SEGUNDA_ADMIN);

    // Con rol único ya no hay un segundo nivel de acceso que aislar: lo
    // que se fija acá es que el modelo acordado se cumple de verdad en
    // el dispositivo, no solo en la interfaz. Si algún día una de las
    // dos cuentas dejara de recibir estos datos, esta prueba se pone
    // roja y obliga a revisar los buckets.
    await expect(async () => {
      const contratos = await leerReplicaLocal(page, "select * from contrato_empresa");
      expect(contratos.length).toBeGreaterThan(0);
      expect(contratos.some((c) => c.tarifa_convenida != null)).toBe(true);
    }).toPass({ timeout: 20_000 });

    await expect(async () => {
      const insumos = await leerReplicaLocal(
        page,
        `select count(*) as n from insumo where nombre = '${nombreInsumo}'`
      );
      expect(insumos[0].n).toBe(1);

      const compras = await leerReplicaLocal(page, "select count(*) as n from compra_insumo");
      expect(compras[0].n).toBeGreaterThan(0);

      // Fase 1 v2 (0031): la configuración de costos y las conversiones
      // de unidad también llegan a las dos cuentas.
      const configCostos = await leerReplicaLocal(page, "select count(*) as n from config_costos");
      expect(configCostos[0].n).toBeGreaterThan(0);
    }).toPass({ timeout: 20_000 });
  });

  test("Caso B (vía API directa): con el JWT de la segunda administradora PostgREST SÍ entrega tarifa_convenida; sin sesión no entrega ningún monto", async ({
    page,
    request
  }) => {
    await omitirTourDeBienvenida(page);
    await login(page, EMAIL_SEGUNDA_ADMIN);

    const token: string | null = await page.evaluate(() => {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)!;
        if (key.includes("supabase.auth.token") || key.startsWith("sb-")) {
          const raw = localStorage.getItem(key);
          try {
            const parsed = JSON.parse(raw!);
            return parsed.access_token ?? parsed.currentSession?.access_token ?? null;
          } catch {
            continue;
          }
        }
      }
      return null;
    });
    expect(token).not.toBeNull();

    const apiBase = API_BASE;

    // La tabla CRUDA sigue cerrada para TODA cuenta, incluida una
    // administradora: `authenticated` tiene INSERT y UPDATE sobre
    // tarifa_convenida, pero no SELECT. PostgREST traduce el 42501 de
    // Postgres a 403 (insufficient_privilege), no 401 — el JWT es
    // válido, lo que falta es el GRANT de columna.
    const directo = await request.get(`${apiBase}/contrato_empresa?select=tarifa_convenida`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(directo.status()).toBe(403);

    // El camino legítimo es la vista, que desenmascara la columna cuando
    // app.es_administradora() es true. Acá está el cambio real del rol
    // único: antes esta prueba exigía null para la segunda cuenta; hoy
    // las dos administradoras activas ven el monto.
    const viaVista = await request.get(`${apiBase}/contrato_empresa_rest?select=tarifa_convenida`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(viaVista.ok()).toBe(true);
    const filas = await viaVista.json();
    expect(filas.length).toBeGreaterThan(0);
    expect(filas.some((f: any) => f.tarifa_convenida != null)).toBe(true);

    // Fase 1 v2 (0031): config_costos e insumo_unidad_conversion también
    // responden a una cuenta activa, no solo a una de las dos.
    const respConfigCostos = await request.get(`${apiBase}/config_costos?select=*`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(respConfigCostos.status(), await respConfigCostos.text()).toBe(200);
    expect((await respConfigCostos.json()).length).toBeGreaterThan(0);

    // El límite que sigue existiendo: SIN sesión (solo la llave anónima)
    // no sale ningún monto, ni por la tabla ni por la vista. Se acepta
    // tanto la denegación de permiso como la lista vacía; lo que no se
    // acepta es una tarifa.
    for (const ruta of ["contrato_empresa?select=tarifa_convenida", "contrato_empresa_rest?select=tarifa_convenida"]) {
      const sinSesion = await request.get(`${apiBase}/${ruta}`, {
        headers: { apikey: ANON_KEY },
        failOnStatusCode: false
      });
      if (sinSesion.ok()) {
        expect(await sinSesion.json(), `la ruta ${ruta} filtró datos sin sesión`).toEqual([]);
      } else {
        expect([401, 403]).toContain(sinSesion.status());
      }
    }
  });

  test("Caso C (0047): no se puede degradar una cuenta a otro rol — el CHECK usuario_rol_unico lo rechaza", async ({
    page
  }) => {
    await omitirTourDeBienvenida(page);
    await login(page, EMAIL_ADMIN);

    await expect(async () => {
      const contratos = await leerReplicaLocal(page, "select * from contrato_empresa");
      expect(contratos.some((c) => c.tarifa_convenida != null)).toBe(true);
    }).toPass({ timeout: 20_000 });

    const db = new Client({ connectionString: DB_URL });
    await db.connect();
    try {
      // La vía por la que antes se quitaba el acceso financiero a un
      // dispositivo (bajarle el rol) ya no existe: la base la rechaza.
      await expect(
        db.query("update public.usuario set rol = 'encargada' where email = $1", [EMAIL_ADMIN])
      ).rejects.toThrow(/usuario_rol_unico|invalid input value|rol/i);

      // Y el dispositivo sigue con sus datos intactos: no quedó a medias.
      await page.evaluate(async () => {
        await (window as any).__powersyncReconectar();
      });
      await expect(async () => {
        const contratos = await leerReplicaLocal(page, "select * from contrato_empresa");
        expect(contratos.some((c) => c.tarifa_convenida != null)).toBe(true);
      }).toPass({ timeout: 25_000 });

      const { rows } = await db.query("select rol from public.usuario where email = $1", [
        EMAIL_ADMIN
      ]);
      expect(rows[0].rol).toBe("administradora");
    } finally {
      await db.end();
    }
  });

  test("Caso C (0037): al desactivar la cuenta, el dispositivo pierde los datos financieros al reconectar", async ({
    page
  }) => {
    await omitirTourDeBienvenida(page);
    await login(page, EMAIL_SEGUNDA_ADMIN);

    // Punto de partida: cuenta activa, datos financieros en la réplica.
    await expect(async () => {
      const contratos = await leerReplicaLocal(page, "select * from contrato_empresa");
      expect(contratos.some((c) => c.tarifa_convenida != null)).toBe(true);
    }).toPass({ timeout: 20_000 });

    const db = new Client({ connectionString: DB_URL });
    await db.connect();
    try {
      // Esta es la única forma que queda de revocar el acceso de un
      // celular: desactivar la cuenta (migración 0037). El bucket
      // `operacion` exige `usuario.activa = true`.
      await db.query("update public.usuario set activa = false where email = $1", [
        EMAIL_SEGUNDA_ADMIN
      ]);

      // Los parámetros de los buckets se resuelven en el servicio en
      // CADA conexión nueva, no quedan cacheados en el cliente.
      await page.evaluate(async () => {
        await (window as any).__powersyncReconectar();
      });

      await expect(async () => {
        // Lo que hay que demostrar: en el celular de una cuenta
        // desactivada no queda NINGÚN dato financiero. Se comprueba de
        // las dos formas, por si el bucket entregara filas vacías en
        // lugar de dejar de entregarlas.
        const conTarifa = await leerReplicaLocal(
          page,
          "select count(*) as n from contrato_empresa where tarifa_convenida is not null"
        );
        expect(conTarifa[0].n).toBe(0);
        const contratos = await leerReplicaLocal(page, "select count(*) as n from contrato_empresa");
        expect(contratos[0].n).toBe(0);
        const insumos = await leerReplicaLocal(page, "select count(*) as n from insumo");
        expect(insumos[0].n).toBe(0);
        const compras = await leerReplicaLocal(page, "select count(*) as n from compra_insumo");
        expect(compras[0].n).toBe(0);
      }).toPass({ timeout: 25_000 });
    } finally {
      // Fixture compartido por el resto de la suite: se restaura siempre.
      await db.query("update public.usuario set activa = true where email = $1", [
        EMAIL_SEGUNDA_ADMIN
      ]);
      await db.end();
    }
  });

  test("Caso C-bis: un corte de red REAL (sin ningún hook de prueba) también revoca el acceso al volver la señal", async ({
    page,
    context
  }) => {
    // Responde la pregunta operativa real de Paposo (CLAUDE.md: "la
    // señal móvil se corta por horas o días"): ¿un dispositivo que YA
    // tenía tarifa_convenida en su réplica queda expuesto hasta que la
    // Administradora cierre sesión a mano, o el ciclo normal de
    // corte/reconexión de señal — sin ninguna acción especial — ya
    // revoca el dato por sí solo? Esto NO usa __powersyncReconectar.
    await omitirTourDeBienvenida(page);
    await login(page, EMAIL_ADMIN);

    await expect(async () => {
      const contratos = await leerReplicaLocal(page, "select * from contrato_empresa");
      expect(contratos.some((c) => c.tarifa_convenida != null)).toBe(true);
    }).toPass({ timeout: 20_000 });

    const db = new Client({ connectionString: DB_URL });
    await db.connect();
    try {
      await db.query("update public.usuario set activa = false where email = $1", [EMAIL_ADMIN]);

      // El mismo corte de red que simula el resto de la suite offline
      // (context.setOffline) — el SDK de PowerSync reconecta solo
      // cuando vuelve la señal, sin que la app tenga que hacer nada.
      // Responde la pregunta operativa de Paposo: un celular al que se
      // le revocó el acceso NO queda expuesto hasta que alguien cierre
      // sesión a mano; el ciclo normal de corte y reconexión ya lo
      // revoca por sí solo.
      await context.setOffline(true);
      await page.waitForTimeout(1000);
      await context.setOffline(false);

      await expect(async () => {
        const conTarifa = await leerReplicaLocal(
          page,
          "select count(*) as n from contrato_empresa where tarifa_convenida is not null"
        );
        expect(conTarifa[0].n).toBe(0);
        const contratos = await leerReplicaLocal(page, "select count(*) as n from contrato_empresa");
        expect(contratos[0].n).toBe(0);
        const insumos = await leerReplicaLocal(page, "select count(*) as n from insumo");
        expect(insumos[0].n).toBe(0);
      }).toPass({ timeout: 25_000 });
    } finally {
      await db.query("update public.usuario set activa = true where email = $1", [EMAIL_ADMIN]);
      await db.end();
    }
  });

  test("Caso D: al cambiar de cuenta en el mismo dispositivo, la réplica se reconstruye y no queda cola pendiente de la sesión anterior", async ({
    page
  }) => {
    await omitirTourDeBienvenida(page);
    await login(page, EMAIL_ADMIN);

    await expect(async () => {
      const contratos = await leerReplicaLocal(page, "select * from contrato_empresa");
      expect(contratos.some((c) => c.tarifa_convenida != null)).toBe(true);
    }).toPass({ timeout: 20_000 });

    await logout(page);
    await login(page, EMAIL_SEGUNDA_ADMIN);

    // Con rol único las dos cuentas ven lo mismo, así que lo que importa
    // acá ya no es qué columna queda en null, sino que el cierre de
    // sesión borró la base local y la reconstruyó para la cuenta nueva:
    // no puede quedar ninguna escritura de la sesión anterior en la cola
    // de subida, porque se subiría a nombre de la cuenta equivocada.
    await expect(async () => {
      const pendientes = await leerReplicaLocal(page, "select count(*) as n from ps_crud");
      expect(pendientes[0].n).toBe(0);
      const contratos = await leerReplicaLocal(page, "select * from contrato_empresa");
      expect(contratos.length).toBeGreaterThan(0);
    }).toPass({ timeout: 20_000 });
  });

  test("Caso E: offline, la segunda administradora sigue operando con normalidad y conserva sus datos en la réplica", async ({
    page,
    context
  }) => {
    await omitirTourDeBienvenida(page);
    await login(page, EMAIL_SEGUNDA_ADMIN);

    await expect(async () => {
      const contratos = await leerReplicaLocal(page, "select count(*) as n from contrato_empresa");
      expect(contratos[0].n).toBeGreaterThan(0);
    }).toPass({ timeout: 20_000 });

    await context.setOffline(true);
    try {
      // Sin señal la app sigue en pie y la réplica local sigue
      // respondiendo: no se tocó la RLS de aseo/habitacion/checkin.
      await expect(page.getByRole("button", { name: BOTON_INICIO }).first()).toBeVisible();

      const contratos = await leerReplicaLocal(page, "select * from contrato_empresa");
      expect(contratos.length).toBeGreaterThan(0);
    } finally {
      await context.setOffline(false);
    }
  });
});
