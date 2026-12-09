/**
 * Envío de correos transaccionales usando únicamente `fetch` nativo de Node (sin dependencias).
 *
 * Proveedor actual: Resend (https://resend.com/docs/api-reference/emails/send-email)
 * Plan B (Brevo): cambiar solo esta función:
 *   - URL: https://api.brevo.com/v3/smtp/email
 *   - Header: "api-key": apiKey
 *   - Body: { sender: { email, name }, to: [{ email: para }], subject: asunto, htmlContent: html, textContent: texto }
 */
export async function enviarCorreo({ para, asunto, html, texto }) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const remitente =
    process.env.RESEND_FROM?.trim() || "Pensión Señora Miriam <onboarding@resend.dev>";

  if (!apiKey) {
    throw new Error("Falta configurar RESEND_API_KEY en el servidor.");
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: remitente,
      to: [para],
      subject: asunto,
      html,
      text: texto
    })
  });

  if (!res.ok) {
    const detalle = await res.text().catch(() => "");
    throw new Error(`Resend HTTP ${res.status}: ${detalle}`);
  }

  return res.json();
}
