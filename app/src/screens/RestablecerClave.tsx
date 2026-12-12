import { FormEvent, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import logo from "../assets/logo.webp";
import { IconEye, IconEyeOff } from "../components/Icons";

export function validarNuevaContrasena(password: string, repetir: string): string | null {
  if (password.length < 8) {
    return "La contraseña debe tener al menos 8 caracteres.";
  }
  if (password !== repetir) {
    return "Las contraseñas no coinciden. Revisa y vuelve a escribirlas.";
  }
  return null;
}

export function RestablecerClave() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const tokenHash = searchParams.get("token_hash")?.trim() ?? "";
  const tipo = searchParams.get("type")?.trim() || "recovery";

  const [password, setPassword] = useState("");
  const [repetir, setRepetir] = useState("");
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const errValidacion = validarNuevaContrasena(password, repetir);
    if (errValidacion) {
      setError(errValidacion);
      return;
    }

    setCargando(true);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: tipo as "recovery"
      });

      if (verifyError) {
        setError(
          "Este enlace venció o ya fue utilizado. Vuelve a la pantalla de ingreso y pide uno nuevo."
        );
        return;
      }

      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError("No pudimos guardar tu nueva contraseña. Intenta de nuevo.");
        return;
      }

      // Cerramos la sesión temporal de recuperación para que ingrese limpia con su nueva clave
      await supabase.auth.signOut();
      setExito(true);
    } catch {
      setError("No hay conexión con el servidor. Verifica tu Wi-Fi o señal móvil.");
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-sand px-4 py-8">
      <div className="w-full max-w-sm rounded-3xl border border-brand-border/80 bg-brand-card p-7 shadow-xl">
        <div className="text-center">
          <img src={logo} alt="Pensión Señora Myriam" className="mx-auto h-24 w-auto object-contain" />
          <p className="mt-2 text-xs font-bold uppercase tracking-widest text-brand-arena-text">
            Sistema de Gestión
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-black text-brand-ink">
            Nueva contraseña
          </h1>
          <p className="mt-1 font-brand text-xl text-brand-ink">Pensión Señora Myriam</p>
          <p className="text-xs text-brand-muted">Paposo, Región de Antofagasta</p>
        </div>

        {!tokenHash ? (
          <div className="mt-6 space-y-4 text-center">
            <div className="rounded-xl border border-red-300 bg-red-50 p-3.5 text-sm font-medium text-red-700">
              Este enlace no está completo o venció. Pide un enlace nuevo desde la pantalla de
              ingreso.
            </div>
            <button
              type="button"
              onClick={() => navigate("/", { replace: true })}
              className="flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-brand-terracotta p-3.5 text-base font-bold text-white shadow-brand"
            >
              Volver a ingresar
            </button>
          </div>
        ) : exito ? (
          <div className="mt-6 space-y-4 text-center">
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
              ¡Listo! Tu nueva contraseña quedó guardada. Ya puedes ingresar con ella.
            </div>
            <button
              type="button"
              onClick={() => navigate("/", { replace: true })}
              className="flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-brand-terracotta p-3.5 text-base font-bold text-white shadow-brand"
            >
              Ir a ingresar
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-brand-muted">
                  Nueva contraseña (mínimo 8 caracteres)
                </label>
                <div className="relative">
                  <input
                    type={mostrarPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Escribe tu nueva contraseña"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-brand-border bg-white px-3.5 py-3 pr-11 text-base text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarPassword((v) => !v)}
                    aria-label={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-brand-muted hover:text-brand-terracotta"
                  >
                    {mostrarPassword ? (
                      <IconEyeOff className="h-5 w-5" />
                    ) : (
                      <IconEye className="h-5 w-5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-brand-muted">
                  Repite tu nueva contraseña
                </label>
                <input
                  type={mostrarPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Vuelve a escribirla"
                  value={repetir}
                  onChange={(e) => setRepetir(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-white px-3.5 py-3 text-base text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={cargando}
              className="flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-brand-terracotta p-3.5 text-base font-bold text-white shadow-brand transition-all hover:bg-brand-terracotta-deep active:scale-[0.98] disabled:opacity-50"
            >
              {cargando ? "Guardando…" : "Guardar nueva contraseña"}
            </button>

            <button
              type="button"
              onClick={() => navigate("/", { replace: true })}
              className="w-full rounded-xl py-2.5 text-center text-sm font-bold text-brand-muted hover:text-brand-ink"
            >
              Volver a ingresar
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
