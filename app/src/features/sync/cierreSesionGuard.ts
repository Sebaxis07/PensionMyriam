/**
 * Guardas de cierre de sesión para proteger la cola offline (`ps_crud`)
 * (Paquete A — A1.2).
 *
 * - Cierre manual: si existen registros sin enviar en `ps_crud`, exige
 *   confirmación explícita de la usuaria antes de borrar la base local.
 * - Cierre automático (cuenta revocada / token inválido): si hay
 *   pendientes en `ps_crud`, NO borra la base local automáticamente;
 *   pausa la sincronización y activa el aviso de sesión bloqueada.
 */

export async function confirmarCierreSesionConPendientes(
  contarPendientes: () => Promise<number>,
  confirmar: (mensaje: string) => boolean
): Promise<boolean> {
  try {
    const n = await contarPendientes();
    if (n > 0) {
      return confirmar(
        `Todavía hay ${n} registro(s) sin enviar al servidor en este celular. ` +
          `Si cierras sesión ahora, esos registros se perderán. ¿Seguro que quieres cerrar sesión?`
      );
    }
  } catch {
    // Si no se puede leer la cola, permitir continuar el cierre manual solicitado.
  }
  return true;
}

export async function decidirAccionAnteSesionRevocada(
  contarPendientes: () => Promise<number>
): Promise<"pausar_con_pendientes" | "limpiar_y_salir"> {
  try {
    const n = await contarPendientes();
    if (n > 0) {
      return "pausar_con_pendientes";
    }
    return "limpiar_y_salir";
  } catch {
    // Ante error al leer ps_crud, por seguridad no borrar datos locales.
    return "pausar_con_pendientes";
  }
}
