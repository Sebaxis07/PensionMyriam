/**
 * Lógica pura (sin dependencias de React, supabase ni PowerSync) de la
 * migración 0037: saber si una cuenta está activa y si el servidor dijo que
 * una sesión fue revocada. Vive aparte para poder probarse sin levantar nada.
 */

/** Una cuenta está activa salvo que diga explícitamente lo contrario. */
export function estaActiva(u: { activa?: number | boolean | null }): boolean {
  return !(u.activa === 0 || u.activa === false);
}

/** Códigos con los que GoTrue dice "esta cuenta o sesión ya no es válida". */
const CODIGOS_REVOCADA = new Set([
  "user_banned",
  "session_not_found",
  "user_not_found",
  "refresh_token_not_found"
  // NO se incluye refresh_token_already_used: puede ocurrir de verdad con dos
  // pestañas abiertas a la vez (detección de reutilización) y borrar la base
  // local por eso destruiría registros sin enviar.
]);

export interface ErrorAuthLike {
  name?: string;
  status?: number;
  code?: string;
  message?: string;
}

/**
 * `true` solo si el servidor respondió y dijo que la sesión o la cuenta ya
 * no valen. Sin señal, con un error de red o con el servidor caído da
 * `false`: la app debe seguir usándose sin conexión y su cola local puede
 * tener registros sin enviar, que nunca deben borrarse por un falso positivo.
 */
export function sesionFueRevocada(error: ErrorAuthLike | null | undefined): boolean {
  if (!error) return false;
  if (error.name === "AuthRetryableFetchError") return false;
  if (!error.status || error.status >= 500) return false;
  if (error.code && CODIGOS_REVOCADA.has(error.code)) return true;
  // Respaldo para versiones de GoTrue que aún no mandan `code`.
  const msg = (error.message ?? "").toLowerCase();
  return (
    (error.status === 403 && msg.includes("banned")) ||
    msg.includes("refresh token not found") ||
    msg.includes("session from session_id claim in jwt does not exist")
  );
}
