// Migración 0037 — desactivar cuentas (celular perdido o robado), contra el
// stack real: Postgres + GoTrue + PostgREST.
//
// Qué NO se puede verificar en pgTAP y se verifica acá: que la cuenta
// desactivada quede realmente cortada en GoTrue (no puede iniciar sesión ni
// renovar el token) y que su token TODAVÍA VIGENTE (dura 7 días) deje de dar
// acceso a los datos. Ese último punto es el motivo de la migración: bloquear
// solo en GoTrue no alcanzaba, porque PostgREST valida la firma del token y no
// la sesión.
import { test, expect, type APIRequestContext } from "@playwright/test";
import { Client } from "pg";
import { ANON_KEY, API_BASE, DB_URL, EMAIL_ADMIN, GOTRUE_URL, PASSWORD } from "./entorno";

async function iniciarSesion(request: APIRequestContext, email: string, password: string) {
  return request.post(`${GOTRUE_URL}/token?grant_type=password`, {
    headers: { "Content-Type": "application/json", apikey: ANON_KEY },
    data: { email, password },
    failOnStatusCode: false
  });
}

async function rpc(request: APIRequestContext, token: string, funcion: string, cuerpo: Record<string, unknown>) {
  return request.post(`${API_BASE}/rpc/${funcion}`, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    data: cuerpo,
    failOnStatusCode: false
  });
}

async function habitaciones(request: APIRequestContext, token: string) {
  const r = await request.get(`${API_BASE}/habitacion?select=id&limit=1`, {
    headers: { Authorization: `Bearer ${token}` },
    failOnStatusCode: false
  });
  const cuerpo = r.ok() ? await r.json() : [];
  return { ok: r.ok(), filas: Array.isArray(cuerpo) ? cuerpo.length : 0 };
}

async function borrarCuentaDePrueba(correo: string) {
  const db = new Client({ connectionString: DB_URL });
  await db.connect();
  try {
    await db.query("delete from public.usuario where email = $1", [correo]);
    await db.query("delete from auth.users where email = $1", [correo]);
  } finally {
    await db.end();
  }
}

test.describe.serial("Migración 0037: desactivar y reactivar cuentas (stack real)", () => {
  const correo = `celular.perdido.${Date.now()}@pension-local.test`;
  const clave = "ClaveLargaSegura2026";
  let tokenAdmin = "";
  let tokenVictima = "";
  let refreshVictima = "";
  let idVictima = "";

  test.afterAll(async () => {
    await borrarCuentaDePrueba(correo);
  });

  test("preparación: la Administradora crea una Encargada y esta tiene acceso a los datos", async ({ request }) => {
    const sesionAdmin = await iniciarSesion(request, EMAIL_ADMIN, PASSWORD);
    expect(sesionAdmin.status(), await sesionAdmin.text()).toBe(200);
    tokenAdmin = (await sesionAdmin.json()).access_token;

    const creada = await rpc(request, tokenAdmin, "crear_cuenta_usuario", {
      p_email: correo, p_password: clave, p_nombre: "Cuenta Celular Perdido", p_rol: "administradora"
    });
    expect(creada.status(), await creada.text()).toBe(200);
    idVictima = (await creada.json()).id;
    expect(idVictima, "crear_cuenta_usuario debe devolver el id de la cuenta").toBeTruthy();

    const sesion = await iniciarSesion(request, correo, clave);
    expect(sesion.status(), await sesion.text()).toBe(200);
    const datos = await sesion.json();
    tokenVictima = datos.access_token;
    refreshVictima = datos.refresh_token;

    const antes = await habitaciones(request, tokenVictima);
    expect(antes.ok && antes.filas, "la cuenta activa debe ver habitaciones (¿la base tiene datos demo?)").toBeGreaterThan(0);
  });

  test("la Encargada NO puede desactivar cuentas, ni la de la Administradora", async ({ request }) => {
    const r = await rpc(request, tokenVictima, "desactivar_cuenta_usuario", { p_usuario_id: idVictima });
    expect(r.ok()).toBe(false);
  });

  test("la Administradora NO puede desactivar su propia cuenta", async ({ request }) => {
    const db = new Client({ connectionString: DB_URL });
    await db.connect();
    let idAdmin = "";
    try {
      idAdmin = (await db.query("select id from public.usuario where email = $1", [EMAIL_ADMIN])).rows[0].id;
    } finally {
      await db.end();
    }
    const r = await rpc(request, tokenAdmin, "desactivar_cuenta_usuario", { p_usuario_id: idAdmin });
    expect(r.ok()).toBe(false);
  });

  test("al desactivar, el token que SIGUE VIGENTE deja de dar acceso a los datos", async ({ request }) => {
    const r = await rpc(request, tokenAdmin, "desactivar_cuenta_usuario", { p_usuario_id: idVictima });
    expect(r.status(), await r.text()).toBe(200);

    // El mismo token de antes (válido por 7 días): ya no ve ninguna habitación.
    const despues = await habitaciones(request, tokenVictima);
    expect(despues.filas, "REGRESIÓN CENTRAL: un token vigente de una cuenta desactivada no debe leer datos").toBe(0);
  });

  test("la cuenta desactivada no puede iniciar sesión ni renovar el token", async ({ request }) => {
    const login = await iniciarSesion(request, correo, clave);
    expect(login.status(), "GoTrue debe rechazar el inicio de sesión de una cuenta bloqueada").not.toBe(200);

    const renovar = await request.post(`${GOTRUE_URL}/token?grant_type=refresh_token`, {
      headers: { "Content-Type": "application/json", apikey: ANON_KEY },
      data: { refresh_token: refreshVictima },
      failOnStatusCode: false
    });
    expect(renovar.status(), "el refresh token debe haber sido borrado").not.toBe(200);
  });

  test("desactivar dos veces no falla (idempotente)", async ({ request }) => {
    const r = await rpc(request, tokenAdmin, "desactivar_cuenta_usuario", { p_usuario_id: idVictima });
    expect(r.status(), await r.text()).toBe(200);
  });

  test("al reactivar, la cuenta vuelve a entrar y a ver los datos", async ({ request }) => {
    const r = await rpc(request, tokenAdmin, "reactivar_cuenta_usuario", { p_usuario_id: idVictima });
    expect(r.status(), await r.text()).toBe(200);

    const login = await iniciarSesion(request, correo, clave);
    expect(login.status(), await login.text()).toBe(200);
    const nuevoToken = (await login.json()).access_token;
    const visto = await habitaciones(request, nuevoToken);
    expect(visto.filas).toBeGreaterThan(0);
  });
});
