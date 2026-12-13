import { useEffect, useRef } from "react";
import { supabase } from "../../lib/supabase";
import { powersync, desconectarYBorrarLocal } from "../../lib/powersync";
import { notificarSesionBloqueadaSync } from "../sync/estadoSesionSync";
import { decidirAccionAnteSesionRevocada } from "../sync/cierreSesionGuard";
import { sesionFueRevocada, type ErrorAuthLike } from "./estadoCuenta";

/**
 * Migración 0037: cuando la Administradora desactiva una cuenta, el
 * servidor deja de entregarle datos y borra sus sesiones. Pero lo que ya
 * estaba guardado en ESE celular sigue ahí hasta que él mismo se entere.
 * Este hook se entera apenas hay señal: pregunta al servidor si la sesión
 * sigue siendo válida y, si fue revocada, cierra la sesión y borra la
 * base local.
 *
 * Regla de oro: solo se actúa ante una respuesta EXPLÍCITA del servidor.
 * Sin señal, un error de red o un servidor caído NUNCA cierran la sesión
 * ni borran nada, porque la app debe seguir usándose sin conexión y la
 * cola local puede tener registros sin enviar.
 */

export function useCuentaActiva(onSesionRevocada: () => void) {
  const alerta = useRef(onSesionRevocada);
  alerta.current = onSesionRevocada;
  const verificando = useRef(false);

  useEffect(() => {
    async function verificar() {
      if (verificando.current) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      verificando.current = true;
      try {
        const { error } = await supabase.auth.getUser();
        if (!sesionFueRevocada(error as ErrorAuthLike | null)) return;

        // Paquete A (A1.2): si ps_crud aún tiene operaciones sin subir,
        // NO borrar la base local automáticamente; pausar y avisar.
        const accion = await decidirAccionAnteSesionRevocada(async () => {
          const crud = await powersync.getAll<{ n: number }>("select count(*) as n from ps_crud");
          return crud?.[0]?.n ?? 0;
        });
        if (accion === "pausar_con_pendientes") {
          notificarSesionBloqueadaSync(true);
          await powersync.disconnect().catch(() => undefined);
          return;
        }

        try {
          await desconectarYBorrarLocal();
        } finally {
          await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
          alerta.current();
        }
      } catch {
        // Cualquier otra falla: no se toca nada.
      } finally {
        verificando.current = false;
      }
    }

    void verificar();
    const alVolverLaSenal = () => void verificar();
    const alVolverALaApp = () => {
      if (document.visibilityState === "visible") void verificar();
    };
    window.addEventListener("online", alVolverLaSenal);
    document.addEventListener("visibilitychange", alVolverALaApp);
    return () => {
      window.removeEventListener("online", alVolverLaSenal);
      document.removeEventListener("visibilitychange", alVolverALaApp);
    };
  }, []);
}
