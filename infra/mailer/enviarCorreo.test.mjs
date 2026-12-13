import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { enviarCorreo } from "./enviarCorreo.mjs";
import {
  construirCorreoRecuperacion,
  firmarServiceRoleJwt,
  limpiarRateLimit,
  procesarSolicitudReset
} from "./server.mjs";

const fetchOriginal = globalThis.fetch;

describe("enviarCorreo (Resend API)", () => {
  beforeEach(() => {
    process.env.RESEND_API_KEY = "re_test_123";
    process.env.RESEND_FROM = "Pensión Señora Myriam <no-responder@pensionmyriam.com>";
  });

  afterEach(() => {
    globalThis.fetch = fetchOriginal;
  });

  it("envía el payload correcto a https://api.resend.com/emails con fetch nativo", async () => {
    let llamada = null;
    globalThis.fetch = async (url, init) => {
      llamada = { url, init };
      return new Response(JSON.stringify({ id: "email_123" }), { status: 200 });
    };

    const res = await enviarCorreo({
      para: "maria@pension.cl",
      asunto: "Prueba",
      html: "<p>Hola</p>",
      texto: "Hola"
    });

    assert.equal(res.id, "email_123");
    assert.equal(llamada.url, "https://api.resend.com/emails");
    assert.equal(llamada.init.method, "POST");
    assert.equal(llamada.init.headers.Authorization, "Bearer re_test_123");
    const body = JSON.parse(llamada.init.body);
    assert.deepEqual(body.to, ["maria@pension.cl"]);
    assert.equal(body.subject, "Prueba");
  });

  it("lanza error claro cuando Resend responde con status de error", async () => {
    globalThis.fetch = async () => new Response("invalid api key", { status: 401 });
    await assert.rejects(
      () => enviarCorreo({ para: "a@b.cl", asunto: "x", html: "x", texto: "x" }),
      /Resend HTTP 401/
    );
  });
});

describe("procesarSolicitudReset y utilidades", () => {
  beforeEach(() => {
    limpiarRateLimit();
  });

  afterEach(() => {
    globalThis.fetch = fetchOriginal;
  });

  it("firma un JWT HS256 válido con role=service_role", () => {
    const token = firmarServiceRoleJwt("un_secreto_de_al_menos_32_caracteres_1234", 1700000000);
    const partes = token.split(".");
    assert.equal(partes.length, 3);
    const payload = JSON.parse(Buffer.from(partes[1], "base64url").toString("utf8"));
    assert.equal(payload.role, "service_role");
    assert.equal(payload.exp, 1700000060);
  });

  it("genera el enlace /restablecer-clave?token_hash=... y llama a enviarCorreo", async () => {
    let correoEnviado = null;
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ hashed_token: "hash_abc_123" }), { status: 200 });

    const res = await procesarSolicitudReset({
      email: "admin@pension.cl",
      ip: "127.0.0.1",
      siteUrl: "https://app.pensionmyriam.com",
      gotrueUrl: "http://gotrue:9999",
      jwtSecret: "un_secreto_de_al_menos_32_caracteres_1234",
      enviar: async (datos) => {
        correoEnviado = datos;
        return { id: "ok" };
      }
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(correoEnviado.para, "admin@pension.cl");
    assert.ok(
      correoEnviado.html.includes(
        "https://app.pensionmyriam.com/restablecer-clave?token_hash=hash_abc_123&type=recovery"
      )
    );
  });

  it("no revela si el correo no existe (anti-enumeración 200 OK)", async () => {
    let enviado = false;
    globalThis.fetch = async () => new Response("User not found", { status: 404 });

    const res = await procesarSolicitudReset({
      email: "noexiste@pension.cl",
      ip: "127.0.0.1",
      siteUrl: "https://app.pensionmyriam.com",
      gotrueUrl: "http://gotrue:9999",
      jwtSecret: "un_secreto_de_al_menos_32_caracteres_1234",
      enviar: async () => {
        enviado = true;
      }
    });

    assert.equal(res.status, 200);
    assert.equal(enviado, false);
  });

  it("construye correo HTML y texto con el enlace de recuperación", () => {
    const { asunto, html, texto } = construirCorreoRecuperacion("https://app.test/restablecer-clave?token_hash=1");
    assert.ok(asunto.includes("Pensión Señora Myriam"));
    assert.ok(html.includes("Crear nueva contraseña"));
    assert.ok(texto.includes("token_hash=1"));
  });
});
