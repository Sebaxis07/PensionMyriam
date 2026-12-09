import crypto from "node:crypto";
import http from "node:http";
import { enviarCorreo } from "./enviarCorreo.mjs";

const PORT = Number(process.env.PORT || 3005);
const GOTRUE_URL = (process.env.GOTRUE_URL || "http://gotrue:9999").replace(/\/+$/, "");
const SITE_URL = (process.env.SITE_URL || "http://localhost:8080").replace(/\/+$/, "");
const JWT_SECRET = process.env.JWT_SECRET || "";

const VENTANA_MS = 15 * 60 * 1000; // 15 minutos
const MAX_INTENTOS_VENTANA = 5;
const intentosPorClave = new Map();

/**
 * Firma un JWT HS256 con role=service_role de corta duración (60 s) para llamar
 * a GoTrue `/admin/generate_link` sin exponer ninguna clave al navegador.
 */
export function firmarServiceRoleJwt(secret, ahoraSeg = Math.floor(Date.now() / 1000)) {
  if (!secret || secret.length < 16) {
    throw new Error("JWT_SECRET no configurado en el servicio mailer.");
  }
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      role: "service_role",
      aud: "authenticated",
      iss: "pension-myriam-mailer",
      iat: ahoraSeg,
      exp: ahoraSeg + 60
    })
  ).toString("base64url");
  const data = `${header}.${payload}`;
  const sig = crypto.createHmac("sha256", secret).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verificarRateLimit(clave, ahoraMs = Date.now()) {
  const lista = (intentosPorClave.get(clave) || []).filter((ts) => ahoraMs - ts < VENTANA_MS);
  if (lista.length >= MAX_INTENTOS_VENTANA) {
    intentosPorClave.set(clave, lista);
    return false;
  }
  lista.push(ahoraMs);
  intentosPorClave.set(clave, lista);
  return true;
}

export function limpiarRateLimit() {
  intentosPorClave.clear();
}

export function construirCorreoRecuperacion(enlace) {
  const asunto = "Crea tu nueva contraseña — Pensión Señora Miriam";
  const texto = [
    "Hola,",
    "",
    "Recibimos una solicitud para crear una nueva contraseña en el Sistema de Gestión de Pensión Señora Miriam.",
    "",
    `Abre este enlace desde tu celular para crear tu nueva contraseña:`,
    enlace,
    "",
    "Si tú no pediste este cambio, puedes ignorar este correo con tranquilidad."
  ].join("\n");

  const html = `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:24px;background-color:#F5EFE6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1F2937;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#FFFDF9;border:1px solid #E7DDD0;border-radius:18px;overflow:hidden;">
      <tr>
        <td style="padding:28px 24px 16px 24px;text-align:center;">
          <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#B45309;">Sistema de Gestión</p>
          <h1 style="margin:6px 0 4px 0;font-size:22px;font-weight:800;color:#1C1917;">Pensión Señora Miriam</h1>
          <p style="margin:0;font-size:12px;color:#78716C;">Paposo, Región de Antofagasta</p>
        </td>
      </tr>
      <tr>
        <td style="padding:8px 24px 24px 24px;font-size:15px;line-height:1.55;color:#292524;">
          <p style="margin:0 0 14px 0;">Hola,</p>
          <p style="margin:0 0 20px 0;">Recibimos una solicitud para restablecer tu contraseña. Toca el botón de abajo para crear una contraseña nueva:</p>
          <div style="text-align:center;margin:24px 0;">
            <a href="${enlace}" style="display:inline-block;background-color:#B45309;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:16px;padding:14px 26px;border-radius:12px;">Crear nueva contraseña</a>
          </div>
          <p style="margin:18px 0 6px 0;font-size:12px;color:#78716C;">Si el botón no abre, copia y pega este enlace en tu navegador:</p>
          <p style="margin:0;font-size:12px;word-break:break-all;color:#92400E;">${enlace}</p>
          <hr style="border:none;border-top:1px solid #E7DDD0;margin:22px 0;" />
          <p style="margin:0;font-size:12px;color:#78716C;">Si tú no solicitaste cambiar tu contraseña, puedes ignorar este correo. Tu clave actual seguirá funcionando.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { asunto, html, texto };
}

function responderJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function leerJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 16 * 1024) {
      throw new Error("Cuerpo demasiado grande");
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function procesarSolicitudReset({
  email,
  ip = "desconocida",
  siteUrl = SITE_URL,
  gotrueUrl = GOTRUE_URL,
  jwtSecret = JWT_SECRET,
  enviar = enviarCorreo
}) {
  const correo = String(email || "").trim().toLowerCase();
  if (!REGEX_EMAIL.test(correo)) {
    return { status: 400, body: { error: "Ingresa un correo electrónico válido." } };
  }

  if (!verificarRateLimit(`ip:${ip}`) || !verificarRateLimit(`email:${correo}`)) {
    return {
      status: 429,
      body: { error: "Demasiados intentos. Espera unos minutos antes de volver a intentar." }
    };
  }

  const serviceJwt = firmarServiceRoleJwt(jwtSecret);
  const resLink = await fetch(`${gotrueUrl}/admin/generate_link`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceJwt}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      type: "recovery",
      email: correo,
      redirect_to: `${siteUrl}/restablecer-clave`
    })
  });

  // Protección anti-enumeración: si el correo no existe en GoTrue (404 / 422),
  // respondemos 200 OK genérico sin revelar si la cuenta existe o no.
  if (resLink.status === 404 || resLink.status === 422) {
    return {
      status: 200,
      body: {
        ok: true,
        mensaje: "Si tu correo está registrado, recibirás un enlace en unos minutos."
      }
    };
  }

  if (!resLink.ok) {
    const detalle = await resLink.text().catch(() => "");
    console.error(`[mailer] Error GoTrue ${resLink.status}: ${detalle}`);
    return {
      status: 502,
      body: { error: "No se pudo generar el enlace de recuperación. Intenta más tarde." }
    };
  }

  const data = await resLink.json();
  const tokenHash = data?.hashed_token;
  if (!tokenHash) {
    console.error("[mailer] GoTrue no devolvió hashed_token:", JSON.stringify(data));
    return {
      status: 502,
      body: { error: "No se pudo preparar el enlace de recuperación." }
    };
  }

  const enlace = `${siteUrl}/restablecer-clave?token_hash=${encodeURIComponent(tokenHash)}&type=recovery`;
  const { asunto, html, texto } = construirCorreoRecuperacion(enlace);

  try {
    await enviar({ para: correo, asunto, html, texto });
  } catch (err) {
    console.error("[mailer] Error enviando correo:", err);
    return {
      status: 502,
      body: {
        error: "No pudimos enviar el correo en este momento. Intenta de nuevo en unos minutos."
      }
    };
  }

  return {
    status: 200,
    body: {
      ok: true,
      mensaje: "Si tu correo está registrado, recibirás un enlace en unos minutos."
    }
  };
}

export function crearServidor() {
  return http.createServer(async (req, res) => {
    const urlPath = (req.url || "/").split("?")[0];

    if (req.method === "GET" && urlPath === "/health") {
      return responderJson(res, 200, { ok: true, proveedor: "resend" });
    }

    if (req.method === "POST" && urlPath === "/solicitar-reset") {
      try {
        const body = await leerJsonBody(req);
        const ip =
          String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "local")
            .split(",")[0]
            .trim();

        // Permite usar el origen real de la petición si SITE_URL no coincide (ej. túnel o dev local)
        const originHeader = typeof req.headers.origin === "string" ? req.headers.origin.trim() : "";
        const siteUrlEfectiva =
          originHeader && /^https?:\/\//i.test(originHeader)
            ? originHeader.replace(/\/+$/, "")
            : SITE_URL;

        const resultado = await procesarSolicitudReset({
          email: body?.email,
          ip,
          siteUrl: siteUrlEfectiva
        });
        return responderJson(res, resultado.status, resultado.body);
      } catch (err) {
        console.error("[mailer] Error inesperado:", err);
        return responderJson(res, 400, { error: "Solicitud inválida." });
      }
    }

    return responderJson(res, 404, { error: "Ruta no encontrada" });
  });
}

// Solo levanta el servidor HTTP cuando se ejecuta directamente (`node server.mjs`),
// no cuando se importa desde pruebas unitarias.
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("server.mjs")) {
  const server = crearServidor();
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`[mailer] Escuchando en :${PORT} (GoTrue=${GOTRUE_URL}, SITE_URL=${SITE_URL})`);
  });
}
