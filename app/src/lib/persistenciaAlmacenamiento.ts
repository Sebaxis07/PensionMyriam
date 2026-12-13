/**
 * CP-13 — Persistencia del almacenamiento local.
 *
 * La app guarda todo lo que se anota sin señal en el SQLite local
 * (IndexedDB). Si el navegador se queda sin espacio puede DESALOJAR ese
 * almacenamiento y la pensión pierde lo anotado. La única defensa que
 * ofrece el navegador es pedirle que marque el almacenamiento como
 * persistente: `navigator.storage.persist()`. Antes de esto la app nunca
 * lo pedía ni consultaba el estado, así que el caso CP-13 no se podía
 * medir.
 *
 * Esto no toca la base de datos ni el esquema: es una llamada del
 * navegador y un aviso en pantalla.
 */

export type ResultadoPersistencia = "concedida" | "negada" | "no_soportada";

let resultado: ResultadoPersistencia | null = null;
let enCurso: Promise<ResultadoPersistencia> | null = null;
const suscriptores = new Set<(valor: ResultadoPersistencia) => void>();

type AlmacenamientoDelNavegador = {
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
};

function almacenamiento(): AlmacenamientoDelNavegador | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as Navigator & { storage?: AlmacenamientoDelNavegador }).storage;
}

async function consultarYPedir(): Promise<ResultadoPersistencia> {
  const almac = almacenamiento();
  if (!almac || typeof almac.persist !== "function" || typeof almac.persisted !== "function") {
    // Navegador antiguo o contexto sin la API: no hay nada que pedir y
    // tampoco hay nada que avisarle a la usuaria, porque no podría
    // hacer nada al respecto.
    return "no_soportada";
  }
  try {
    if (await almac.persisted()) return "concedida";
    return (await almac.persist()) ? "concedida" : "negada";
  } catch {
    // Si el navegador lanza en vez de responder, se trata como no
    // soportada: nunca se bloquea el arranque de la app por esto.
    return "no_soportada";
  }
}

/**
 * Pide persistencia una sola vez por sesión. Llamadas simultáneas o
 * posteriores devuelven el mismo resultado sin volver a molestar al
 * navegador. Nunca lanza.
 */
export async function pedirPersistenciaDelAlmacenamiento(): Promise<ResultadoPersistencia> {
  if (resultado) return resultado;
  if (enCurso) return enCurso;

  enCurso = consultarYPedir()
    .then((valor) => {
      resultado = valor;
      for (const avisar of suscriptores) avisar(valor);
      return valor;
    })
    .finally(() => {
      enCurso = null;
    });

  return enCurso;
}

/** Último resultado conocido, o null si todavía no se ha preguntado. */
export function resultadoPersistencia(): ResultadoPersistencia | null {
  return resultado;
}

/** Avisa cuando llega el resultado. Devuelve la función para desuscribirse. */
export function suscribirPersistencia(avisar: (valor: ResultadoPersistencia) => void): () => void {
  suscriptores.add(avisar);
  return () => {
    suscriptores.delete(avisar);
  };
}

/** Solo para pruebas: olvida el resultado de esta sesión. */
export function reiniciarPersistenciaParaPruebas(): void {
  resultado = null;
  enCurso = null;
  suscriptores.clear();
}
