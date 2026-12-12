import { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { PowerSyncContext } from "@powersync/react";
import { powersync, connectPowerSync, desconectarYBorrarLocal } from "./lib/powersync";
import { confirmarCierreSesionConPendientes } from "./features/sync/cierreSesionGuard";
import { iniciarSeguimientoPendientes } from "./features/sync/seguimientoPendientes";
import { pedirPersistenciaDelAlmacenamiento } from "./lib/persistenciaAlmacenamiento";
import { supabase } from "./lib/supabase";
import { Login } from "./screens/Login";
import { RestablecerClave } from "./screens/RestablecerClave";
import { Piezas } from "./screens/Piezas";
import { NotFound } from "./screens/NotFound";

export function App() {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);

  useEffect(() => {
    // Sesión cacheada (decisión Q): si ya había sesión guardada, la
    // app queda usable de inmediato aunque el token esté vencido y no
    // haya señal para refrescarlo.
    supabase.auth.getSession().then(({ data }) => {
      const hadSession = !!data.session;
      setLoggedIn(hadSession);
      if (hadSession) connectPowerSync();
    });
  }, []);

  // CP-13: pedir al navegador que no desaloje el almacenamiento local.
  // Se pide una vez por sesión, tanto cuando la app arranca con una
  // sesión ya abierta como justo después de iniciar sesión. La función
  // es idempotente, así que este efecto puede dispararse de nuevo sin
  // volver a molestar al navegador. No bloquea el arranque.
  useEffect(() => {
    if (loggedIn) void pedirPersistenciaDelAlmacenamiento();
  }, [loggedIn]);

  // Mitigación limitación 3 (3.1): seguir el ciclo 0 -> >0 -> 0 de ps_crud
  // mientras haya sesión abierta, sin importar en qué pantalla esté la usuaria,
  // para limpiar la marca de inicio apenas la cola se vacíe.
  useEffect(() => {
    if (!loggedIn) return;
    return iniciarSeguimientoPendientes();
  }, [loggedIn]);

  if (loggedIn === null) return null;

  async function handleLogout() {
    // Paquete A (A1.2): si hay operaciones pendientes en ps_crud, pedir
    // confirmación explícita antes de desconectar y borrar la base local.
    const continuar = await confirmarCierreSesionConPendientes(
      async () => {
        const pendientes = await powersync.getAll<{ n: number }>("select count(*) as n from ps_crud");
        return pendientes?.[0]?.n ?? 0;
      },
      (mensaje) => (typeof window !== "undefined" ? window.confirm(mensaje) : true)
    );
    if (!continuar) return;

    try {
      await desconectarYBorrarLocal();
    } catch {
      // Si la base local ya estaba cerrada, igual cerramos sesión de auth.
    }
    await supabase.auth.signOut();
    setLoggedIn(false);
  }

  return (
    <PowerSyncContext.Provider value={powersync}>
      <BrowserRouter>
        <Routes>
          <Route
            path="/"
            element={
              loggedIn ? <Piezas onLogout={handleLogout} /> : <Login onLoggedIn={() => setLoggedIn(true)} />
            }
          />
          <Route path="/restablecer-clave" element={<RestablecerClave />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </PowerSyncContext.Provider>
  );
}
