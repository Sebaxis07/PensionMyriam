import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Loader2,
  LogOut,
  Plus,
  Scale,
  Users
} from "lucide-react";
import { BarraFiltrosCorporativos } from "./components/BarraFiltrosCorporativos";
import {
  ModalAjustarDotacion,
  ModalJustificarDescuadre,
  ModalNuevaEmpresa,
  ModalNuevoContrato,
  ModalNuevoTrabajador
} from "./components/ModalesCorporativos";
import { PantallaConexion } from "./components/PantallaConexion";
import {
  calcularResumenCorporativo,
  type DescuadreDetalle
} from "./domain/calculoCorporativo";
import {
  desplazarSemana,
  obtenerRangoPorPreset,
  rangoSemanaDesdeFecha,
  type PresetRango,
  type RangoFechas
} from "./domain/fechasSemana";
import {
  ajustarDotacionContrato,
  cargarDatosCorporativosEmpresa,
  crearContratoEmpresa,
  crearEmpresaCorporativa,
  crearTrabajadorNomina,
  listarEmpresas,
  recalcularConciliacionPeriodo,
  registrarJustificacionDescuadre
} from "./lib/apiCorporativa";
import { cerrarSesionCorporativa } from "./lib/supabaseDinamico";
import type {
  DatosCorporativosEmpresa,
  Empresa,
  PerfilServidor,
  Usuario
} from "./lib/tipos";
import { VistaConciliacionConsumos } from "./views/VistaConciliacionConsumos";
import { VistaContratos } from "./views/VistaContratos";
import { VistaFichaEmpleado } from "./views/VistaFichaEmpleado";
import { VistaNomina } from "./views/VistaNomina";
import { VistaReportes } from "./views/VistaReportes";
import { VistaResumen } from "./views/VistaResumen";

type VistaActiva = "resumen" | "contratos" | "nomina" | "conciliacion" | "reportes";

const TITULOS_VISTA: Record<VistaActiva, string> = {
  resumen: "Resumen Ejecutivo",
  contratos: "Contratos y Dotación",
  nomina: "Nómina de Empleados",
  conciliacion: "Consumos y Conciliación",
  reportes: "Pre-Factura y Reportes"
};

export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [perfil, setPerfil] = useState<PerfilServidor | null>(null);

  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [empresaId, setEmpresaId] = useState<string | null>(null);

  const [preset, setPreset] = useState<PresetRango>("esta_semana");
  const [rango, setRango] = useState<RangoFechas>(() => obtenerRangoPorPreset("esta_semana"));

  const [vista, setVista] = useState<VistaActiva>("resumen");
  const [trabajadorSeleccionadoId, setTrabajadorSeleccionadoId] = useState<string | null>(null);
  const [datos, setDatos] = useState<DatosCorporativosEmpresa | null>(null);
  const [cargando, setCargando] = useState(false);
  const [recalculando, setRecalculando] = useState(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  // Modales
  const [modalNuevaEmpresa, setModalNuevaEmpresa] = useState(false);
  const [modalNuevoContrato, setModalNuevoContrato] = useState(false);
  const [modalAjustarDotacion, setModalAjustarDotacion] = useState(false);
  const [modalNuevoTrabajador, setModalNuevoTrabajador] = useState(false);
  const [descuadreAJustificar, setDescuadreAJustificar] =
    useState<DescuadreDetalle | null>(null);

  const empresaSeleccionada = useMemo(
    () => empresas.find((e) => e.id === empresaId) ?? null,
    [empresas, empresaId]
  );

  const recargarEmpresas = useCallback(async (seleccionarId?: string) => {
    const lista = await listarEmpresas();
    setEmpresas(lista);
    if (seleccionarId) {
      setEmpresaId(seleccionarId);
    } else if (lista.length > 0) {
      setEmpresaId((actual) =>
        actual && lista.some((e) => e.id === actual) ? actual : lista[0].id
      );
    } else {
      setEmpresaId(null);
    }
  }, []);

  const recargarDatosEmpresa = useCallback(async () => {
    if (!empresaSeleccionada) {
      setDatos(null);
      return;
    }
    setCargando(true);
    setErrorCarga(null);
    try {
      const res = await cargarDatosCorporativosEmpresa(
        empresaSeleccionada,
        rango.desde,
        rango.hasta
      );
      setDatos(res);
    } catch (err) {
      setErrorCarga(err instanceof Error ? err.message : String(err));
    } finally {
      setCargando(false);
    }
  }, [empresaSeleccionada, rango.desde, rango.hasta]);

  useEffect(() => {
    if (!usuario) return;
    recargarEmpresas().catch((err) =>
      setErrorCarga(err instanceof Error ? err.message : String(err))
    );
  }, [usuario, recargarEmpresas]);

  useEffect(() => {
    if (!usuario || !empresaSeleccionada) return;
    recargarDatosEmpresa();
  }, [usuario, empresaSeleccionada, recargarDatosEmpresa]);

  const trabajadorSeleccionado = useMemo(
    () =>
      trabajadorSeleccionadoId && datos
        ? (datos.trabajadores.find((t) => t.id === trabajadorSeleccionadoId) ?? null)
        : null,
    [trabajadorSeleccionadoId, datos]
  );

  // Limpiar ficha abierta si cambia la empresa
  useEffect(() => {
    setTrabajadorSeleccionadoId(null);
  }, [empresaId]);

  const resumen = useMemo(() => {
    if (!datos) return null;
    return calcularResumenCorporativo({
      rango,
      contratos: datos.contratos,
      trabajadores: datos.trabajadores,
      consumos: datos.consumos,
      productosExtra: datos.productosExtra,
      conciliaciones: datos.conciliaciones,
      justificaciones: datos.justificaciones
    });
  }, [datos, rango]);

  async function handleCerrarSesion() {
    await cerrarSesionCorporativa();
    setUsuario(null);
    setPerfil(null);
    setEmpresas([]);
    setEmpresaId(null);
    setDatos(null);
  }

  function handleSeleccionarPreset(nuevoPreset: PresetRango) {
    setPreset(nuevoPreset);
    if (nuevoPreset !== "personalizado") {
      setRango(obtenerRangoPorPreset(nuevoPreset));
    }
  }

  function handleCambiarRangoPersonalizado(nuevoRango: RangoFechas) {
    setPreset("personalizado");
    if (nuevoRango.desde <= nuevoRango.hasta) {
      setRango(nuevoRango);
    }
  }

  function handleDesplazarSemana(delta: number) {
    setPreset("personalizado");
    setRango((actual) => desplazarSemana(actual, delta));
  }

  function handleIrAFechaContrato(fechaYmd: string) {
    setPreset("personalizado");
    setRango(rangoSemanaDesdeFecha(fechaYmd));
  }

  async function handleRecalcularPeriodo() {
    if (!resumen?.contratoPrincipal) return;
    setRecalculando(true);
    setErrorCarga(null);
    try {
      await recalcularConciliacionPeriodo(
        resumen.contratoPrincipal.id,
        rango.desde,
        rango.hasta
      );
      await recargarDatosEmpresa();
    } catch (err) {
      setErrorCarga(err instanceof Error ? err.message : String(err));
    } finally {
      setRecalculando(false);
    }
  }

  if (!usuario || !perfil) {
    return (
      <PantallaConexion
        onConectado={(u, p) => {
          setUsuario(u);
          setPerfil(p);
        }}
      />
    );
  }

  const gruposNav: {
    titulo: string;
    items: { id: VistaActiva; label: string; icono: React.ReactNode; badge?: number }[];
  }[] = [
    {
      titulo: "Análisis",
      items: [
        {
          id: "resumen",
          label: "Resumen Ejecutivo",
          icono: <LayoutDashboard className="h-4 w-4" />
        }
      ]
    },
    {
      titulo: "Operación",
      items: [
        {
          id: "contratos",
          label: "Contratos y Dotación",
          icono: <FileText className="h-4 w-4" />
        },
        {
          id: "nomina",
          label: "Nómina Empleados",
          icono: <Users className="h-4 w-4" />
        }
      ]
    },
    {
      titulo: "Auditoría y Cierre",
      items: [
        {
          id: "conciliacion",
          label: "Consumos y Conciliación",
          icono: <Scale className="h-4 w-4" />,
          badge: resumen?.descuadresPendientes || undefined
        },
        {
          id: "reportes",
          label: "Pre-Factura y Reportes",
          icono: <FileSpreadsheet className="h-4 w-4" />
        }
      ]
    }
  ];

  return (
    <div className="flex h-full w-full bg-[#090D16] text-slate-100">
      {/* Sidebar Full-Height */}
      <aside className="flex w-64 shrink-0 flex-col justify-between border-r border-slate-800/80 bg-[#0D121F]">
        <div className="flex flex-col overflow-y-auto">
          {/* Identidad corporativa */}
          <div className="flex h-14 items-center gap-2.5 border-b border-slate-800/80 px-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500/30 bg-blue-600/20 text-blue-400">
              <Building2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-bold tracking-tight text-slate-100">
                Pensión Señora Myriam
              </div>
              <div className="text-[9px] font-semibold uppercase tracking-[0.18em] text-blue-400">
                Corporate Suite
              </div>
            </div>
          </div>

          {/* Workspace Switcher: Selector de Empresa */}
          <div className="border-b border-slate-800/80 p-3.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Empresa Contratista
              </span>
              <button
                type="button"
                onClick={() => setModalNuevaEmpresa(true)}
                className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-blue-400 transition hover:bg-blue-500/10"
              >
                <Plus className="h-3 w-3" /> Nueva
              </button>
            </div>
            <select
              value={empresaId ?? ""}
              onChange={(e) => setEmpresaId(e.target.value)}
              className="w-full rounded-lg border border-slate-700/80 bg-[#161F31] px-2.5 py-2 text-xs font-semibold text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              {empresas.length === 0 && <option value="">Sin empresas</option>}
              {empresas.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.razon_social}
                </option>
              ))}
            </select>
            {empresaSeleccionada?.rut && (
              <div className="num-tabular mt-1.5 truncate font-mono text-[10px] text-slate-500">
                RUT {empresaSeleccionada.rut}
              </div>
            )}
          </div>

          {/* Navegación agrupada */}
          <nav className="space-y-5 p-3.5">
            {gruposNav.map((grupo) => (
              <div key={grupo.titulo}>
                <div className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                  {grupo.titulo}
                </div>
                <div className="space-y-0.5">
                  {grupo.items.map((item) => {
                    const activa = vista === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setVista(item.id);
                          setTrabajadorSeleccionadoId(null);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                          activa
                            ? "bg-blue-600/15 text-blue-300 ring-1 ring-inset ring-blue-500/30"
                            : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <span className={activa ? "text-blue-400" : "text-slate-500"}>
                            {item.icono}
                          </span>
                          {item.label}
                        </span>
                        {item.badge ? (
                          <span className="num-tabular rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300 ring-1 ring-rose-500/30">
                            {item.badge}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Pie de sidebar: servidor + usuario + salir */}
        <div className="border-t border-slate-800/80 p-3.5 space-y-2.5">
          <div
            title={`${perfil.nombre} (${perfil.url})`}
            className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#111827] px-2.5 py-1.5 text-[11px] text-slate-400"
          >
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]" />
            <span className="truncate">{perfil.url.replace(/^https?:\/\//, "")}</span>
          </div>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-200">{usuario.nombre}</div>
              <div className="truncate text-[10px] text-slate-500">{usuario.email}</div>
            </div>
            <button
              type="button"
              onClick={handleCerrarSesion}
              title="Cerrar sesión"
              className="rounded-lg border border-slate-800 p-1.5 text-slate-400 transition hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Workspace derecho */}
      <div className="flex min-w-0 flex-1 flex-col">
        <BarraFiltrosCorporativos
          tituloVista={TITULOS_VISTA[vista]}
          rango={rango}
          preset={preset}
          onSeleccionarPreset={handleSeleccionarPreset}
          onCambiarRangoPersonalizado={handleCambiarRangoPersonalizado}
          onDesplazarSemana={handleDesplazarSemana}
          contratoPrincipal={resumen?.contratoPrincipal ?? null}
          diasCubiertosContrato={resumen?.diasCubiertosContrato ?? 0}
          onAbrirAjusteDotacion={() => setModalAjustarDotacion(true)}
          cargando={cargando}
          onRecargar={recargarDatosEmpresa}
        />

        <main className="flex-1 overflow-y-auto p-6">
          {errorCarga && (
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-300">
              {errorCarga}
            </div>
          )}

          {!empresaSeleccionada ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-800 bg-[#111827] text-slate-500">
                <Building2 className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-sm font-semibold text-slate-200">
                No hay empresas contratistas registradas
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Crea la primera empresa para gestionar sus contratos semanales, dotación y
                pre-facturación.
              </p>
              <button
                type="button"
                onClick={() => setModalNuevaEmpresa(true)}
                className="mt-4 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
              >
                + Crear primera empresa
              </button>
            </div>
          ) : cargando && !datos ? (
            <div className="flex h-64 items-center justify-center gap-2 text-sm text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-blue-400" />
              Sincronizando datos corporativos...
            </div>
          ) : datos && resumen ? (
            <>
              {vista === "resumen" && (
                <VistaResumen
                  resumen={resumen}
                  onIrAConciliacion={() => setVista("conciliacion")}
                  onIrAContratos={() => setVista("contratos")}
                  onIrAFechaContrato={handleIrAFechaContrato}
                />
              )}
              {vista === "contratos" && (
                <VistaContratos
                  contratos={datos.contratos}
                  ajustes={datos.ajustes}
                  contratoPrincipal={resumen.contratoPrincipal}
                  diasCubiertosContrato={resumen.diasCubiertosContrato}
                  onIrAFechaContrato={handleIrAFechaContrato}
                  onAbrirNuevoContrato={() => setModalNuevoContrato(true)}
                  onAbrirAjusteDotacion={() => setModalAjustarDotacion(true)}
                />
              )}
              {vista === "nomina" &&
                (trabajadorSeleccionado ? (
                  <VistaFichaEmpleado
                    empresa={datos.empresa}
                    trabajador={trabajadorSeleccionado}
                    trabajadoresEmpresa={datos.trabajadores}
                    contratos={datos.contratos}
                    consumos={datos.consumos}
                    productosExtra={datos.productosExtra}
                    rango={rango}
                    onVolver={() => setTrabajadorSeleccionadoId(null)}
                    onDatosActualizados={recargarDatosEmpresa}
                  />
                ) : (
                  <VistaNomina
                    trabajadoresResumen={resumen.trabajadoresResumen}
                    tieneContratos={datos.contratos.length > 0}
                    onAbrirNuevoTrabajador={() => setModalNuevoTrabajador(true)}
                    onSeleccionarTrabajador={(id) => setTrabajadorSeleccionadoId(id)}
                  />
                ))}
              {vista === "conciliacion" && (
                <VistaConciliacionConsumos
                  resumen={resumen}
                  conciliaciones={datos.conciliaciones}
                  consumos={datos.consumos}
                  trabajadores={datos.trabajadores}
                  productosExtra={datos.productosExtra}
                  recalculando={recalculando}
                  onRecalcularPeriodo={handleRecalcularPeriodo}
                  onAbrirJustificar={(d) => setDescuadreAJustificar(d)}
                />
              )}
              {vista === "reportes" && (
                <VistaReportes
                  empresa={datos.empresa}
                  resumen={resumen}
                  consumos={datos.consumos}
                  trabajadores={datos.trabajadores}
                  productosExtra={datos.productosExtra}
                />
              )}
            </>
          ) : null}
        </main>
      </div>

      {/* Modales */}
      {modalNuevaEmpresa && (
        <ModalNuevaEmpresa
          onCerrar={() => setModalNuevaEmpresa(false)}
          onGuardar={async (input) => {
            const nueva = await crearEmpresaCorporativa(input);
            await recargarEmpresas(nueva.id);
          }}
        />
      )}

      {modalNuevoContrato && empresaSeleccionada && (
        <ModalNuevoContrato
          empresaNombre={empresaSeleccionada.razon_social}
          onCerrar={() => setModalNuevoContrato(false)}
          onGuardar={async (input) => {
            await crearContratoEmpresa(usuario.id, {
              empresaId: empresaSeleccionada.id,
              ...input
            });
            await recargarDatosEmpresa();
          }}
        />
      )}

      {modalAjustarDotacion && resumen?.contratoPrincipal && (
        <ModalAjustarDotacion
          contratoActual={resumen.contratoPrincipal}
          onCerrar={() => setModalAjustarDotacion(false)}
          onGuardar={async (input) => {
            await ajustarDotacionContrato(usuario.id, resumen.contratoPrincipal!, input);
            await recargarDatosEmpresa();
          }}
        />
      )}

      {modalNuevoTrabajador && datos && datos.contratos.length > 0 && (
        <ModalNuevoTrabajador
          contratos={datos.contratos}
          onCerrar={() => setModalNuevoTrabajador(false)}
          onGuardar={async (input) => {
            await crearTrabajadorNomina(input);
            await recargarDatosEmpresa();
          }}
        />
      )}

      {descuadreAJustificar && (
        <ModalJustificarDescuadre
          descuadre={descuadreAJustificar}
          onCerrar={() => setDescuadreAJustificar(null)}
          onGuardar={async (input) => {
            await registrarJustificacionDescuadre(usuario.id, input);
            await recargarDatosEmpresa();
          }}
        />
      )}
    </div>
  );
}
