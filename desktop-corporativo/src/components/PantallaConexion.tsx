import { useCallback, useEffect, useState } from "react";
import {
  BookLock,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Globe,
  Laptop,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle
} from "lucide-react";
import {
  cargarPerfilActivoId,
  cargarPerfilesServidor,
  guardarPerfilActivoId,
  guardarPerfilesServidor,
  normalizarUrlServidor
} from "../lib/perfilesServidor";
import {
  detectarConfigLocal,
  iniciarSesionAdministradora,
  probarConexionServidor
} from "../lib/supabaseDinamico";
import type { PerfilServidor, Usuario } from "../lib/tipos";

interface Props {
  onConectado: (usuario: Usuario, perfil: PerfilServidor) => void;
}

export function PantallaConexion({ onConectado }: Props) {
  const [perfiles, setPerfiles] = useState<PerfilServidor[]>(() => cargarPerfilesServidor());
  const [activoId, setActivoId] = useState<string>(() => cargarPerfilActivoId());
  const [modo, setModo] = useState<"local" | "externo">("local");
  const [mostrarAvanzado, setMostrarAvanzado] = useState(false);

  const perfilSeleccionado = perfiles.find((p) => p.id === activoId) ?? perfiles[0];

  const [nombrePerfil, setNombrePerfil] = useState(perfilSeleccionado.nombre);
  const [urlServidor, setUrlServidor] = useState(perfilSeleccionado.url);
  const [anonKey, setAnonKey] = useState(perfilSeleccionado.anonKey);
  const [autoDetectado, setAutoDetectado] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [estadoServidor, setEstadoServidor] = useState<{
    tipo: "probando" | "ok" | "error";
    mensaje: string;
  }>({ tipo: "probando", mensaje: "Buscando servidor..." });

  const [cargandoLogin, setCargandoLogin] = useState(false);
  const [errorLogin, setErrorLogin] = useState<string | null>(null);

  const verificarServidor = useCallback(async (url: string, key: string) => {
    setEstadoServidor({ tipo: "probando", mensaje: "Verificando enlace..." });
    const res = await probarConexionServidor(url, key);
    setEstadoServidor({
      tipo: res.ok ? "ok" : "error",
      mensaje: res.mensaje
    });
  }, []);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      const cfg = await detectarConfigLocal();
      if (cancelado) return;

      let urlFinal = urlServidor;
      let keyFinal = anonKey;

      if (cfg.encontrado && (cfg.url || cfg.anon_key)) {
        setAutoDetectado(true);
        urlFinal = cfg.url ? normalizarUrlServidor(cfg.url) : urlServidor;
        keyFinal = cfg.anon_key ?? anonKey;
        setUrlServidor(urlFinal);
        setAnonKey(keyFinal);
        setNombrePerfil("Este equipo (Servidor Local)");

        setPerfiles((prev) => {
          const actualizados = prev.map((p) =>
            p.id === "local-dev"
              ? {
                  ...p,
                  nombre: "Este equipo (Servidor Local)",
                  url: urlFinal,
                  anonKey: keyFinal
                }
              : p
          );
          guardarPerfilesServidor(actualizados);
          return actualizados;
        });
      }

      await verificarServidor(urlFinal, keyFinal);
    })();

    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function seleccionarPerfil(p: PerfilServidor) {
    setActivoId(p.id);
    guardarPerfilActivoId(p.id);
    setNombrePerfil(p.nombre);
    setUrlServidor(p.url);
    setAnonKey(p.anonKey);
    setErrorLogin(null);
    verificarServidor(p.url, p.anonKey);
  }

  function cambiarModo(nuevoModo: "local" | "externo") {
    setModo(nuevoModo);
    setErrorLogin(null);
    if (nuevoModo === "local") {
      const local = perfiles.find((p) => p.id === "local-dev") ?? perfiles[0];
      seleccionarPerfil(local);
    } else {
      const externos = perfiles.filter((p) => p.id !== "local-dev");
      if (externos.length > 0) {
        seleccionarPerfil(externos[0]);
      } else {
        crearNuevoPerfilExterno();
      }
    }
  }

  function crearNuevoPerfilExterno() {
    const local = perfiles.find((p) => p.id === "local-dev");
    const nuevo: PerfilServidor = {
      id: `srv-${Date.now()}`,
      nombre: "Servidor Externo",
      url: "https://",
      anonKey: local?.anonKey ?? ""
    };
    const lista = [...perfiles, nuevo];
    setPerfiles(lista);
    guardarPerfilesServidor(lista);
    setModo("externo");
    seleccionarPerfil(nuevo);
  }

  function eliminarPerfil(id: string) {
    if (id === "local-dev" || perfiles.length <= 1) return;
    const lista = perfiles.filter((p) => p.id !== id);
    setPerfiles(lista);
    guardarPerfilesServidor(lista);
    const externos = lista.filter((p) => p.id !== "local-dev");
    if (externos.length > 0) {
      seleccionarPerfil(externos[0]);
    } else {
      setModo("local");
      seleccionarPerfil(lista[0]);
    }
  }

  function persistirPerfilActual(): PerfilServidor {
    const actualizado: PerfilServidor = {
      id: perfilSeleccionado.id,
      nombre: nombrePerfil.trim() || (modo === "local" ? "Servidor Local" : "Servidor Externo"),
      url: normalizarUrlServidor(urlServidor),
      anonKey: anonKey.trim()
    };
    const lista = perfiles.map((p) => (p.id === actualizado.id ? actualizado : p));
    setPerfiles(lista);
    guardarPerfilesServidor(lista);
    guardarPerfilActivoId(actualizado.id);
    return actualizado;
  }

  async function handleSubmitLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorLogin(null);
    const perfil = persistirPerfilActual();
    setCargandoLogin(true);
    try {
      const { usuario } = await iniciarSesionAdministradora(perfil, email, password);
      onConectado(usuario, perfil);
    } catch (err) {
      setErrorLogin(err instanceof Error ? err.message : String(err));
    } finally {
      setCargandoLogin(false);
    }
  }

  const perfilesExternos = perfiles.filter((p) => p.id !== "local-dev");

  return (
    <div className="grid h-full w-full grid-cols-1 bg-[#090D16] lg:grid-cols-12">
      {/* Panel izquierdo arquitectónico */}
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-slate-800/80 bg-[#0D121F] p-10 lg:col-span-5 lg:flex">
        {/* Grilla geométrica sutil */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)",
            backgroundSize: "36px 36px"
          }}
        />
        <div className="pointer-events-none absolute -bottom-32 -left-24 h-80 w-80 rounded-full bg-blue-600/15 blur-3xl" />

        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-600/20 text-blue-400">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-slate-100">
                Pensión Señora Myriam
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-blue-400">
                Corporate Suite · Paposo
              </div>
            </div>
          </div>

          <h1 className="mt-10 text-2xl font-semibold leading-snug tracking-tight text-slate-100">
            Control corporativo de contratos, dotación semanal y conciliación.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-400">
            Consola de escritorio nativa para administración de empresas contratistas, auditoría
            del libro contable de consumos y emisión de pre-facturas con respaldo en Excel y PDF.
          </p>

          <div className="mt-8 space-y-3">
            <div className="flex items-start gap-3 rounded-xl border border-slate-800/80 bg-[#111827]/80 p-3.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <div className="text-xs font-semibold text-slate-200">
                  Seguridad RLS y Ley 21.719
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  Acceso exclusivo para Administradora, tarifas protegidas y soporte nativo de
                  anonimización.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-slate-800/80 bg-[#111827]/80 p-3.5">
              <BookLock className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
              <div>
                <div className="text-xs font-semibold text-slate-200">
                  Libro Inmutable + Prorrateo Automático
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  Facturación por contrato completo respetando cambios de dotación en medio de la
                  semana.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-slate-800/80 bg-[#111827]/80 p-3.5">
              <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <div className="text-xs font-semibold text-slate-200">
                  Reportes Nativos Windows
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  Exportación directa a Excel (3 hojas) y Pre-Factura PDF corporativa.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-slate-800/80 pt-4 text-[11px] text-slate-500">
          <span>Caleta Paposo · Región de Antofagasta</span>
          <span className="num-tabular font-mono text-slate-400">v1.0 · Tauri</span>
        </div>
      </section>

      {/* Panel derecho: formulario de acceso */}
      <main className="flex flex-col items-center justify-center overflow-y-auto p-8 lg:col-span-7">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#111827] p-7 shadow-2xl shadow-black/40">
          <div className="mb-5">
            <h2 className="text-lg font-semibold tracking-tight text-slate-100">
              Iniciar sesión
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Ingresa con tu cuenta de Administradora para abrir la consola.
            </p>
          </div>

          {/* Selector simple: Este equipo vs Servidor externo */}
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-[#0D121F] p-1">
            <button
              type="button"
              onClick={() => cambiarModo("local")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                modo === "local"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Laptop className="h-3.5 w-3.5" /> Este equipo
            </button>
            <button
              type="button"
              onClick={() => cambiarModo("externo")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                modo === "externo"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Globe className="h-3.5 w-3.5" /> Servidor externo
            </button>
          </div>

          <form onSubmit={handleSubmitLogin} className="space-y-4">
            {/* Estado automático de conexión */}
            <div
              className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${
                estadoServidor.tipo === "ok"
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                  : estadoServidor.tipo === "probando"
                    ? "border-slate-700 bg-[#161F31] text-slate-300"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                {estadoServidor.tipo === "ok" && (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                )}
                {estadoServidor.tipo === "probando" && (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-400" />
                )}
                {estadoServidor.tipo === "error" && (
                  <XCircle className="h-4 w-4 shrink-0 text-amber-400" />
                )}
                <div className="min-w-0">
                  <div className="truncate font-semibold">
                    {modo === "local"
                      ? autoDetectado
                        ? `Servidor local listo (${urlServidor})`
                        : urlServidor
                      : nombrePerfil}
                  </div>
                  <div className="truncate text-[11px] opacity-80">{estadoServidor.mensaje}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  persistirPerfilActual();
                  verificarServidor(urlServidor, anonKey);
                }}
                title="Reintentar conexión"
                className="ml-2 rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>

            {modo === "externo" && (
              <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#0D121F] p-3.5">
                {perfilesExternos.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <select
                      value={perfilSeleccionado.id}
                      onChange={(e) => {
                        const p = perfiles.find((x) => x.id === e.target.value);
                        if (p) seleccionarPerfil(p);
                      }}
                      className="flex-1 rounded-lg border border-slate-700 bg-[#161F31] px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-blue-500 focus:outline-none"
                    >
                      {perfilesExternos.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nombre} ({p.url})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={crearNuevoPerfilExterno}
                      title="Agregar otro servidor"
                      className="rounded-lg border border-slate-700 bg-[#161F31] p-1.5 text-slate-300 hover:bg-slate-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    {perfilesExternos.length > 1 && (
                      <button
                        type="button"
                        onClick={() => eliminarPerfil(perfilSeleccionado.id)}
                        title="Eliminar servidor"
                        className="rounded-lg border border-slate-700 bg-[#161F31] p-1.5 text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-slate-400">
                    Dirección del servidor (URL)
                  </label>
                  <input
                    type="url"
                    required
                    value={urlServidor}
                    onChange={(e) => setUrlServidor(e.target.value)}
                    placeholder="https://mi-pension.tudominio.cl"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#161F31] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Correo de Administradora
                </label>
                <input
                  type="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@pension-local.test"
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#161F31] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Contraseña</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#161F31] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setMostrarAvanzado((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 transition hover:text-slate-200"
              >
                {mostrarAvanzado ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                Configuración avanzada (URL / Clave del servidor)
              </button>

              {mostrarAvanzado && (
                <div className="mt-2 space-y-2.5 rounded-xl border border-slate-800 bg-[#0D121F] p-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400">
                      Nombre del perfil
                    </label>
                    <input
                      type="text"
                      value={nombrePerfil}
                      onChange={(e) => setNombrePerfil(e.target.value)}
                      className="mt-0.5 w-full rounded-lg border border-slate-700 bg-[#161F31] px-2.5 py-1.5 text-xs text-slate-100"
                    />
                  </div>
                  {modo === "local" && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400">
                        URL del servidor
                      </label>
                      <input
                        type="url"
                        value={urlServidor}
                        onChange={(e) => setUrlServidor(e.target.value)}
                        className="mt-0.5 w-full rounded-lg border border-slate-700 bg-[#161F31] px-2.5 py-1.5 text-xs text-slate-100"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400">
                      Anon Key {autoDetectado ? "(detectada automáticamente)" : ""}
                    </label>
                    <input
                      type="password"
                      value={anonKey}
                      onChange={(e) => setAnonKey(e.target.value)}
                      placeholder="Detectada automáticamente desde app/.env"
                      className="mt-0.5 w-full rounded-lg border border-slate-700 bg-[#161F31] px-2.5 py-1.5 font-mono text-[11px] text-slate-100"
                    />
                  </div>
                </div>
              )}
            </div>

            {errorLogin && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300">
                {errorLogin}
              </div>
            )}

            <button
              type="submit"
              disabled={cargandoLogin}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-950/50 transition hover:bg-blue-500 disabled:opacity-60"
            >
              {cargandoLogin ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Autenticando...
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" /> Entrar a la Consola
                </>
              )}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
