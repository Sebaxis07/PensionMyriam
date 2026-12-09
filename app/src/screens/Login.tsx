import { FormEvent, useState } from "react";
import { supabase } from "../lib/supabase";
import { CONTACTO_SOPORTE, SUPABASE_URL } from "../lib/env";
import { connectPowerSync } from "../lib/powersync";
import logo from "../assets/logo.webp";
import { IconEye, IconEyeOff } from "../components/Icons";

export function Login({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [modo, setModo] = useState<"login" | "recuperar">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensajeOk, setMensajeOk] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmitLogin(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (authError) {
      setError("No se pudo ingresar. Revisa tu usuario y contraseña.");
      return;
    }
    await connectPowerSync();
    onLoggedIn();
  }

  async function handleSolicitarRecuperacion(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMensajeOk(null);

    try {
      const base = SUPABASE_URL.replace(/\/+$/, "");
      const res = await fetch(`${base}/api/auth-correo/solicitar-reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          typeof data?.error === "string"
            ? data.error
            : "No pudimos enviar el correo en este momento. Intenta de nuevo."
        );
      } else {
        setMensajeOk(
          "Listo. Si tu correo está registrado, te enviamos un enlace para crear una contraseña nueva. Revisa tu bandeja de entrada o spam."
        );
      }
    } catch {
      setError(
        "No hay conexión con el servidor. Verifica tu Wi-Fi o señal móvil e intenta nuevamente."
      );
    } finally {
      setLoading(false);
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
          <h1 className="mt-0.5 font-brand text-4xl font-normal tracking-wide text-brand-ink">
            Pensión Señora Myriam
          </h1>
          <p className="mt-1 text-xs text-brand-muted">Paposo, Región de Antofagasta</p>
        </div>

        {modo === "login" ? (
          <form onSubmit={handleSubmitLogin} className="mt-4 space-y-4">
            <div className="space-y-3 pt-2">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-brand-muted">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="usuario@pension.cl"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-white px-3.5 py-3 text-base text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-brand-muted">
                  Contraseña
                </label>
                <div className="relative">
                  <input
                    type={mostrarPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-brand-border bg-white px-3.5 py-3 pr-11 text-base text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarPassword((v) => !v)}
                    aria-label={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                    aria-pressed={mostrarPassword}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-brand-muted transition-colors hover:text-brand-terracotta"
                  >
                    {mostrarPassword ? (
                      <IconEyeOff className="h-5 w-5" />
                    ) : (
                      <IconEye className="h-5 w-5" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-brand-terracotta p-3.5 text-base font-bold text-white shadow-brand transition-all hover:bg-brand-terracotta-deep active:scale-[0.98] disabled:opacity-50"
            >
              {loading ? "Ingresando…" : "Ingresar"}
            </button>

            <button
              type="button"
              onClick={() => {
                setModo("recuperar");
                setError(null);
                setMensajeOk(null);
              }}
              className="w-full rounded-xl py-2.5 text-center text-sm font-bold text-brand-terracotta transition-colors hover:bg-brand-terracotta/10"
            >
              ¿Olvidaste tu contraseña?
            </button>
          </form>
        ) : (
          <form onSubmit={handleSolicitarRecuperacion} className="mt-5 space-y-4">
            <div className="rounded-2xl border border-brand-border/70 bg-white/70 p-3.5 text-center">
              <h2 className="text-base font-bold text-brand-ink">Recuperar contraseña</h2>
              <p className="mt-1 text-xs leading-relaxed text-brand-muted">
                Escribe tu correo y te enviaremos un enlace para crear una contraseña nueva.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-brand-muted">
                Correo electrónico
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="usuario@pension.cl"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-white px-3.5 py-3 text-base text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-medium text-red-700">
                {error}
              </div>
            )}

            {mensajeOk && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-800">
                {mensajeOk}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-brand-terracotta p-3.5 text-base font-bold text-white shadow-brand transition-all hover:bg-brand-terracotta-deep active:scale-[0.98] disabled:opacity-50"
            >
              {loading ? "Enviando enlace…" : "Enviar enlace al correo"}
            </button>

            <button
              type="button"
              onClick={() => {
                setModo("login");
                setError(null);
                setMensajeOk(null);
              }}
              className="w-full rounded-xl py-2.5 text-center text-sm font-bold text-brand-muted transition-colors hover:text-brand-ink"
            >
              Volver a ingresar
            </button>

            <p className="pt-1 text-center text-[11px] leading-relaxed text-brand-muted">
              ¿Sin señal o necesitas ayuda? Avisa al equipo:{" "}
              <span className="font-bold text-brand-ink">{CONTACTO_SOPORTE}</span>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
