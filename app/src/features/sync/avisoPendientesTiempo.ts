/**
 * Mitigación de limitación 3 (cambio 3.1): aviso escalonado por tiempo con
 * operaciones pendientes en la cola local (`ps_crud`).
 *
 * Depende ÚNICAMENTE de `pendientes > 0` y del tiempo transcurrido desde el
 * primer pendiente — no depende de `navigator.onLine` ni de `connected`, porque
 * con Wi-Fi sin salida a internet ambos pueden seguir en `true` mientras los
 * envíos fallan. Cualquier pendiente con más de 15 minutos es anormal sea cual
 * sea la causa.
 *
 * No toca la base de datos ni el esquema: solo calcula el nivel de aviso a
 * partir del conteo de `ps_crud` y la marca de inicio guardada en
 * `localStorage` (con respaldo en memoria si el navegador bloquea storage).
 */

export const UMBRAL_NIVEL_1_MS = 15 * 60 * 1000; // 15 minutos
export const UMBRAL_NIVEL_2_MS = 2 * 60 * 60 * 1000; // 2 horas
export const UMBRAL_NIVEL_3_MS = 24 * 60 * 60 * 1000; // 24 horas

export const CLAVE_PENDIENTES_DESDE = "pension_myriam_pendientes_desde_v1";

export type NivelAvisoPendientes = 0 | 1 | 2 | 3;

export interface EntradaNivelAviso {
  pendientes: number;
  desdeMs: number | null;
  ahoraMs: number;
}

/**
 * Calcula el nivel de aviso según cantidad de pendientes y tiempo transcurrido.
 *
 * - Si `pendientes <= 0` → nivel 0 (oculto).
 * - Si `desdeMs` falta, es inválido o está en el futuro → se trata como
 *   "empezar a contar ahora" (`transcurrido = 0`) → nivel 0.
 * - Independiente de `navigator.onLine` o `connected`.
 */
export function calcularNivelAvisoPendientes(entrada: EntradaNivelAviso): NivelAvisoPendientes {
  const { pendientes, desdeMs, ahoraMs } = entrada;
  if (!Number.isFinite(pendientes) || pendientes <= 0) {
    return 0;
  }
  if (
    desdeMs === null ||
    !Number.isFinite(desdeMs) ||
    desdeMs <= 0 ||
    !Number.isFinite(ahoraMs) ||
    desdeMs > ahoraMs
  ) {
    return 0;
  }

  const transcurrido = ahoraMs - desdeMs;
  if (transcurrido >= UMBRAL_NIVEL_3_MS) return 3;
  if (transcurrido >= UMBRAL_NIVEL_2_MS) return 2;
  if (transcurrido >= UMBRAL_NIVEL_1_MS) return 1;
  return 0;
}

/**
 * Texto en lenguaje cotidiano (sin jerga técnica y sin prometer segunda copia),
 * válido tanto sin señal móvil como con Wi-Fi sin salida a internet u otro
 * fallo temporal de envío. Usa singular y plural correctos.
 */
export function formatearTextoAvisoPendientes(
  nivel: Exclude<NivelAvisoPendientes, 0>,
  pendientes: number
): string {
  const n = Math.max(1, Math.floor(pendientes));
  const esUno = n === 1;

  if (nivel === 1) {
    return esUno
      ? "Tienes 1 cosa sin enviar. Se mandará sola en cuanto haya conexión. No borres los datos del navegador."
      : `Tienes ${n} cosas sin enviar. Se mandarán solas en cuanto haya conexión. No borres los datos del navegador.`;
  }

  if (nivel === 2) {
    return esUno
      ? "Llevas más de 2 horas con 1 cosa sin enviar. Se mandará sola en cuanto haya conexión. Deja la app instalada y no borres sus datos."
      : `Llevas más de 2 horas con ${n} cosas sin enviar. Se mandarán solas en cuanto haya conexión. Deja la app instalada y no borres sus datos.`;
  }

  return esUno
    ? "Lleva más de un día sin enviarse 1 cosa. Revisa la conexión para que se envíe. Si pierdes o cambias este celular antes, se puede perder."
    : `Llevan más de un día sin enviarse ${n} cosas. Revisa la conexión para que se envíen. Si pierdes o cambias este celular antes, se pueden perder.`;
}

type AlmacenSimple = Pick<Storage, "getItem" | "setItem" | "removeItem">;

let respaldoMemoriaDesdeMs: number | null = null;

function obtenerStoragePorDefecto(): AlmacenSimple | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function parsearTimestampValido(valor: unknown): number | null {
  if (typeof valor !== "string" && typeof valor !== "number") return null;
  const texto = String(valor).trim();
  if (!texto) return null;
  const num = Number(texto);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

/** Lee la marca de inicio de pendientes desde localStorage (o respaldo en memoria). */
export function leerInicioPendientes(storage?: AlmacenSimple | null): number | null {
  const almacen = storage === undefined ? obtenerStoragePorDefecto() : storage;
  if (almacen) {
    try {
      const parsed = parsearTimestampValido(almacen.getItem(CLAVE_PENDIENTES_DESDE));
      if (parsed !== null) {
        respaldoMemoriaDesdeMs = parsed;
        return parsed;
      }
      return null;
    } catch {
      return respaldoMemoriaDesdeMs;
    }
  }
  return respaldoMemoriaDesdeMs;
}

/**
 * Si ya existe una marca válida (y no futura), la conserva; si falta o está
 * corrupta, guarda `ahoraMs` como inicio del conteo.
 */
export function asegurarInicioPendientes(
  ahoraMs: number,
  storage?: AlmacenSimple | null
): number {
  const existente = leerInicioPendientes(storage);
  if (existente !== null && existente <= ahoraMs) {
    return existente;
  }

  respaldoMemoriaDesdeMs = ahoraMs;
  const almacen = storage === undefined ? obtenerStoragePorDefecto() : storage;
  if (almacen) {
    try {
      almacen.setItem(CLAVE_PENDIENTES_DESDE, String(ahoraMs));
    } catch {
      // Si el navegador no permite escribir, seguimos con el respaldo en memoria.
    }
  }
  return ahoraMs;
}

/** Limpia la marca de inicio cuando ya no quedan pendientes en la cola. */
export function limpiarInicioPendientes(storage?: AlmacenSimple | null): void {
  respaldoMemoriaDesdeMs = null;
  const almacen = storage === undefined ? obtenerStoragePorDefecto() : storage;
  if (almacen) {
    try {
      almacen.removeItem(CLAVE_PENDIENTES_DESDE);
    } catch {
      // Sin efecto si localStorage no está disponible.
    }
  }
}

/** Solo para pruebas unitarias. */
export function reiniciarMemoriaInicioPendientesParaPruebas(): void {
  respaldoMemoriaDesdeMs = null;
}
