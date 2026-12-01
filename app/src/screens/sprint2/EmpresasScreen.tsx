import { Dialogo } from "../../components/Dialogo";
import { useMemo, useState, type FormEvent } from "react";
import { useQuery } from "@powersync/react";
import { useEmpresas } from "../../features/empresas/useEmpresas";
import { crearEmpresa } from "../../features/empresas/crearEmpresa";
import { conciliarPeriodo } from "../../features/conciliacion/useConciliacion";
import {
  IconAlertTriangle,
  IconBriefcase,
  IconCalendar,
  IconCheck,
  IconCheckCircle,
  IconChevronRight,
  IconClipboardCheck,
  IconClose,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconUser,
  IconUsers
} from "../../components/Icons";
import { formatearMonedaCLP } from "../../lib/pdf/pdfMakeConfig";
import { fechaHoySantiago, mesHoySantiago } from "../../lib/fechaNegocio";

interface EmpresasScreenProps {
  onSeleccionarEmpresa?: (
    empresaId: string,
    contratoId?: string,
    tabInicial?: "nomina" | "conciliacion" | "cierre"
  ) => void;
  onNuevoContrato?: (empresaId: string) => void;
}

type FiltroContrato = "todas" | "activas" | "descuadres" | "sin_contrato";

interface DescuadrePorEmpresaRow {
  empresa_id: string;
  contrato_empresa_id: string;
  pendientes: number;
}

function formatearFechaCorta(fechaIso: string | null | undefined): string {
  if (!fechaIso) return "Indefinida";
  try {
    const [y, m, d] = fechaIso.split("-");
    return `${d}/${m}/${y}`;
  } catch {
    return fechaIso;
  }
}

function obtenerIniciales(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/);
  if (palabras.length >= 2) {
    return (palabras[0][0] + palabras[1][0]).toUpperCase();
  }
  return nombre.slice(0, 2).toUpperCase() || "EM";
}

export function EmpresasScreen({ onSeleccionarEmpresa, onNuevoContrato }: EmpresasScreenProps) {
  const empresas = useEmpresas();
  const [mostrarModalAlta, setMostrarModalAlta] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<FiltroContrato>("todas");

  // Campos de nueva empresa
  const [razonSocial, setRazonSocial] = useState("");
  const [rut, setRut] = useState("");
  const [contacto, setContacto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // Detección rápida de descuadres por empresa (mes actual)
  const [detectando, setDetectando] = useState(false);
  const [yaDetecto, setYaDetecto] = useState(false);
  const [avisoDeteccion, setAvisoDeteccion] = useState<string | null>(null);

  const hoy = fechaHoySantiago();
  const mesActual = mesHoySantiago();

  const { data: descuadresRaw } = useQuery<DescuadrePorEmpresaRow>(
    `select ce.empresa_id,
            cd.contrato_empresa_id,
            count(*) as pendientes
       from conciliacion_diaria cd
       join contrato_empresa ce on ce.id = cd.contrato_empresa_id
       left join justificacion_descuadre jd on jd.conciliacion_diaria_id = cd.id
      where strftime('%Y-%m', cd.fecha) = ?
        and cd.cantidad_esperada <> cd.cantidad_servida
        and coalesce(cd.estado, '') not in ('conciliado', 'con_diferencia_justificada')
        and jd.id is null
      group by ce.empresa_id, cd.contrato_empresa_id`,
    [mesActual]
  );

  // Mapa empresa_id -> { pendientes, contratoId }
  const descuadresPorEmpresa = useMemo(() => {
    const mapa = new Map<string, { pendientes: number; contratoId: string }>();
    for (const r of descuadresRaw ?? []) {
      const actual = mapa.get(r.empresa_id);
      const n = Number(r.pendientes || 0);
      if (n <= 0) continue;
      if (actual) {
        actual.pendientes += n;
      } else {
        mapa.set(r.empresa_id, { pendientes: n, contratoId: r.contrato_empresa_id });
      }
    }
    return mapa;
  }, [descuadresRaw]);

  const empresasConDescuadres = useMemo(() => {
    return empresas
      .filter((e) => (descuadresPorEmpresa.get(e.id)?.pendientes ?? 0) > 0)
      .map((e) => ({
        empresa: e,
        pendientes: descuadresPorEmpresa.get(e.id)!.pendientes,
        contratoId: descuadresPorEmpresa.get(e.id)!.contratoId
      }))
      .sort((a, b) => b.pendientes - a.pendientes);
  }, [empresas, descuadresPorEmpresa]);

  async function handleDetectarDescuadres() {
    setDetectando(true);
    setAvisoDeteccion(null);
    const primerDiaMes = `${mesActual}-01`;
    const activas = empresas.filter(
      (e) =>
        e.contrato_id &&
        e.vigencia_desde &&
        e.vigencia_desde <= hoy &&
        (!e.vigencia_hasta || e.vigencia_hasta >= primerDiaMes)
    );

    let falloConexion = false;
    for (const emp of activas) {
      try {
        const desde = emp.vigencia_desde && emp.vigencia_desde > primerDiaMes ? emp.vigencia_desde : primerDiaMes;
        const hasta = emp.vigencia_hasta && emp.vigencia_hasta < hoy ? emp.vigencia_hasta : hoy;
        if (desde <= hasta && emp.contrato_id) {
          await conciliarPeriodo(emp.contrato_id, desde, hasta);
        }
      } catch {
        falloConexion = true;
      }
    }

    setYaDetecto(true);
    setDetectando(false);
    if (falloConexion) {
      setAvisoDeteccion("Sin señal: mostrando los descuadres guardados en este celular.");
    }
  }

  // Métricas agregadas
  const stats = useMemo(() => {
    let contratosActivos = 0;
    let dotacionTotal = 0;

    empresas.forEach((e) => {
      const tieneVigente =
        e.vigencia_desde &&
        e.vigencia_desde <= hoy &&
        (!e.vigencia_hasta || e.vigencia_hasta >= hoy);
      if (tieneVigente) {
        contratosActivos++;
        dotacionTotal += Number(e.headcount || 0);
      }
    });

    return {
      totalEmpresas: empresas.length,
      contratosActivos,
      dotacionTotal
    };
  }, [empresas, hoy]);

  // Filtrado y búsqueda
  const empresasFiltradas = useMemo(() => {
    return empresas.filter((e) => {
      const coincideBusqueda =
        e.razon_social.toLowerCase().includes(busqueda.toLowerCase()) ||
        (e.rut && e.rut.toLowerCase().includes(busqueda.toLowerCase())) ||
        (e.contacto && e.contacto.toLowerCase().includes(busqueda.toLowerCase()));

      if (!coincideBusqueda) return false;

      const tieneVigente =
        e.vigencia_desde &&
        e.vigencia_desde <= hoy &&
        (!e.vigencia_hasta || e.vigencia_hasta >= hoy);

      if (filtro === "activas") return tieneVigente;
      if (filtro === "descuadres") return (descuadresPorEmpresa.get(e.id)?.pendientes ?? 0) > 0;
      if (filtro === "sin_contrato") return !tieneVigente;
      return true;
    });
  }, [empresas, busqueda, filtro, hoy, descuadresPorEmpresa]);

  async function handleGuardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      await crearEmpresa({
        razonSocial: razonSocial.trim(),
        rut: rut.trim() || undefined,
        contacto: contacto.trim() || undefined
      });
      setRazonSocial("");
      setRut("");
      setContacto("");
      setMostrarModalAlta(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar la empresa.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="ui-operativa mx-auto flex w-full max-w-5xl flex-col gap-4">
      {/* 1. Tarjetas de Métricas (solo tablet/desktop para ir directo a la lista en celular) */}
      <div className="hidden sm:grid sm:grid-cols-3 gap-3 md:gap-4">
        <div className="flex items-center gap-3.5 rounded-2xl border border-brand-border/80 bg-brand-card p-4 shadow-card">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-sand-deep text-brand-terracotta-deep">
            <IconBriefcase className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-brand-muted">
              Empresas
            </p>
            <p className="font-display text-2xl font-black text-brand-ink">
              {stats.totalEmpresas}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-2xl border border-brand-border/80 bg-brand-card p-4 shadow-card">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <IconCalendar className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-brand-muted">
              Con contrato activo
            </p>
            <p className="font-display text-2xl font-black text-emerald-800">
              {stats.contratosActivos}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-2xl border border-brand-border/80 bg-brand-card p-4 shadow-card">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <IconUsers className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-brand-muted">
              Personas contratadas
            </p>
            <p className="font-display text-2xl font-black text-brand-ink">
              {stats.dotacionTotal}
            </p>
          </div>
        </div>
      </div>

      {/* 1B. Detector rápido de descuadres (evita entrar empresa por empresa) */}
      <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-3.5 sm:p-4 shadow-card space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                empresasConDescuadres.length > 0
                  ? "bg-amber-100 text-amber-900"
                  : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {empresasConDescuadres.length > 0 ? (
                <IconAlertTriangle className="h-5 w-5" />
              ) : (
                <IconClipboardCheck className="h-5 w-5" />
              )}
            </div>
            <div>
              <p className="font-display text-sm sm:text-base font-black text-brand-ink">
                {empresasConDescuadres.length > 0
                  ? `${empresasConDescuadres.length} ${empresasConDescuadres.length === 1 ? "empresa tiene" : "empresas tienen"} descuadres este mes`
                  : "Cuadratura de empresas al día"}
              </p>
              <p className="text-xs text-brand-ink/75">
                {empresasConDescuadres.length > 0
                  ? "Toca una empresa abajo para ir directo a justificar."
                  : "Revisa todas las empresas activas con un toque."}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={detectando}
            onClick={handleDetectarDescuadres}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-terracotta-deep px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-brand transition active:scale-95 disabled:opacity-60"
          >
            <IconRefresh className={`h-4 w-4 ${detectando ? "animate-spin" : ""}`} />
            <span>{detectando ? "Revisando..." : "Detectar descuadres"}</span>
          </button>
        </div>

        {avisoDeteccion && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950">
            {avisoDeteccion}
          </p>
        )}

        {yaDetecto && empresasConDescuadres.length === 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
            <IconCheckCircle className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>Todas las empresas están cuadradas sin diferencias pendientes.</span>
          </div>
        )}

        {empresasConDescuadres.length > 0 && (
          <div className="space-y-2 pt-1">
            {empresasConDescuadres.map(({ empresa, pendientes, contratoId }) => (
              <button
                key={empresa.id}
                type="button"
                onClick={() => onSeleccionarEmpresa?.(empresa.id, contratoId, "conciliacion")}
                className="flex w-full min-h-12 items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/70 px-3.5 py-2.5 text-left transition hover:bg-amber-100/70 active:scale-[0.99]"
              >
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-black text-brand-ink">
                    {empresa.razon_social}
                  </p>
                  <p className="text-xs font-semibold text-amber-950">
                    {pendientes} {pendientes === 1 ? "descuadre por justificar" : "descuadres por justificar"}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white border border-amber-300 px-2.5 py-1.5 text-xs font-black text-brand-terracotta-deep">
                  <span>Ir a cuadrar</span>
                  <IconChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 2. Barra de Control: Botón Nueva Empresa + Buscador + Filtros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-brand-border/80 bg-brand-card p-3 sm:p-4 shadow-card">
        <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-2">
          {/* Campo de Búsqueda */}
          <div className="relative flex-1 max-w-md">
            <IconSearch className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-brand-muted" />
            <input
              type="text"
              aria-label="Buscar empresa por nombre, RUT o contacto"
              placeholder="Buscar empresa…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="w-full rounded-xl border border-brand-border bg-white pl-9 pr-8 py-2 text-sm font-semibold text-brand-ink placeholder:text-stone-400 focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-brand-ink/80 hover:text-brand-ink"
              >
                ✕
              </button>
            )}
          </div>

          {/* Filtros de Estado */}
          <div className="grid grid-cols-2 sm:flex items-center gap-1 text-xs sm:text-sm">
            <button
              type="button"
              onClick={() => setFiltro("todas")}
              className={`rounded-xl px-2.5 py-2 font-bold transition ${
                filtro === "todas"
                  ? "bg-brand-sand-deep text-brand-terracotta-deep shadow-sm"
                  : "text-brand-ink/80 hover:bg-brand-sand/30"
              }`}
            >
              Todas ({empresas.length})
            </button>
            <button
              type="button"
              onClick={() => setFiltro("activas")}
              className={`rounded-xl px-2.5 py-2 font-bold transition ${
                filtro === "activas"
                  ? "bg-emerald-100 text-emerald-800 shadow-sm"
                  : "text-brand-ink/80 hover:bg-brand-sand/30"
              }`}
            >
              Activas ({stats.contratosActivos})
            </button>
            <button
              type="button"
              onClick={() => setFiltro("descuadres")}
              className={`rounded-xl px-2.5 py-2 font-bold transition ${
                filtro === "descuadres"
                  ? "bg-amber-100 text-amber-900 shadow-sm"
                  : "text-brand-ink/80 hover:bg-brand-sand/30"
              }`}
            >
              Descuadres ({empresasConDescuadres.length})
            </button>
            <button
              type="button"
              onClick={() => setFiltro("sin_contrato")}
              className={`rounded-xl px-2.5 py-2 font-bold transition ${
                filtro === "sin_contrato"
                  ? "bg-stone-200 text-stone-800 shadow-sm"
                  : "text-brand-ink/80 hover:bg-brand-sand/30"
              }`}
            >
              Sin contrato ({stats.totalEmpresas - stats.contratosActivos})
            </button>
          </div>
        </div>

        {/* Botón Nueva Empresa */}
        <button
          type="button"
          onClick={() => {
            setError(null);
            setMostrarModalAlta(true);
          }}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-terracotta-deep px-4 py-2.5 text-sm font-bold text-white shadow-brand transition active:scale-95 shrink-0"
        >
          <IconPlus className="h-4 w-4" />
          <span>Nueva empresa</span>
        </button>
      </div>

      {/* 3. Cuadrícula de Tarjetas de Empresas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {empresasFiltradas.map((emp) => {
          const tieneVigente =
            emp.vigencia_desde &&
            emp.vigencia_desde <= hoy &&
            (!emp.vigencia_hasta || emp.vigencia_hasta >= hoy);

          const tieneContrato = Boolean(emp.contrato_id);
          const iniciales = obtenerIniciales(emp.razon_social);

          return (
            <div
              key={emp.id}
              className="group flex flex-col justify-between rounded-3xl border border-brand-border/80 bg-brand-card p-5 shadow-card hover:border-brand-terracotta/40 hover:shadow-card-hover transition-all"
            >
              <div>
                {/* Cabecera de la Tarjeta */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sand-deep border border-brand-border text-brand-terracotta-deep font-display font-black text-sm shadow-sm">
                      {iniciales}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-base md:text-lg font-bold text-brand-ink leading-tight truncate">
                        {emp.razon_social}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        {emp.rut ? (
                          <span className="rounded-md border border-brand-border bg-white px-2 py-0.5 text-xs font-mono font-semibold text-brand-ink">
                            RUT: {emp.rut}
                          </span>
                        ) : (
                          <span className="text-xs text-brand-ink/80 italic">Sin RUT</span>
                        )}
                        {emp.contacto && (
                          <span className="inline-flex items-center gap-1 text-xs text-brand-ink/80 truncate">
                            <IconUser className="h-3 w-3 shrink-0 text-brand-terracotta-deep" />
                            <span className="truncate">{emp.contacto}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Insignia de Estado + alerta de descuadres si aplica */}
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${
                        tieneVigente
                          ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                          : tieneContrato
                          ? "bg-amber-100 text-amber-900 border border-amber-300"
                          : "bg-stone-200 text-stone-700 border border-stone-300"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          tieneVigente
                            ? "bg-emerald-600 motion-safe:animate-pulse"
                            : tieneContrato
                            ? "bg-amber-600"
                            : "bg-stone-500"
                        }`}
                      />
                      <span>
                        {tieneVigente
                          ? "Vigente"
                          : tieneContrato
                          ? "No vigente"
                          : "Sin contrato"}
                      </span>
                    </span>
                    {(descuadresPorEmpresa.get(emp.id)?.pendientes ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-100 px-2 py-0.5 text-[11px] font-black text-red-900">
                        {descuadresPorEmpresa.get(emp.id)!.pendientes}{" "}
                        {descuadresPorEmpresa.get(emp.id)!.pendientes === 1 ? "descuadre" : "descuadres"}
                      </span>
                    )}
                  </div>
                </div>

                {/* Resumen del Contrato */}
                {tieneContrato ? (
                  <div className="mt-3 rounded-2xl border border-brand-border/60 bg-white p-3 space-y-2">
                    <div className="grid grid-cols-3 gap-2 text-center text-sm">
                      <div className="p-1.5 rounded-xl bg-brand-sand-deep/50">
                        <span className="text-[11px] font-bold text-brand-muted block">
                          Personas
                        </span>
                        <span className="font-display text-base font-black text-brand-ink">
                          {emp.headcount ?? "-"}
                        </span>
                        <span className="text-[11px] text-brand-muted block">en contrato</span>
                      </div>

                      <div className="p-1.5 rounded-xl bg-brand-sand-deep/50">
                        <span className="text-[11px] font-bold text-brand-muted block">
                          Precio diario
                        </span>
                        <span className="font-display text-base font-black text-brand-terracotta-deep">
                          {emp.tarifa_convenida ? formatearMonedaCLP(emp.tarifa_convenida) : "-"}
                        </span>
                        <span className="text-[11px] text-brand-muted block">por persona</span>
                      </div>

                      <div className="p-1.5 rounded-xl bg-brand-sand-deep/50">
                        <span className="text-[11px] font-bold text-brand-muted block">
                          Anotados
                        </span>
                        <span className="font-display text-base font-black text-emerald-800">
                          {emp.total_trabajadores ?? 0}
                        </span>
                        <span className="text-[11px] text-brand-muted block">
                          {emp.camas_asignadas ?? 0} con cama
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-brand-muted pt-1 border-t border-brand-border/40 px-1">
                      <span>Fechas:</span>
                      <span className="font-semibold text-brand-ink">
                        {formatearFechaCorta(emp.vigencia_desde)} → {formatearFechaCorta(emp.vigencia_hasta)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 rounded-2xl border border-dashed border-brand-border bg-brand-sand-deep/40 p-3 text-center text-xs sm:text-sm text-brand-ink/80">
                    Todavía no tiene contrato. Toca "Nuevo contrato" para agregar precio y personas.
                  </div>
                )}
              </div>

              {/* Botones de Acción de la Empresa */}
              <div className="mt-5 flex items-center gap-2 pt-3 border-t border-brand-border/60">
                <button
                  type="button"
                  onClick={() => onNuevoContrato?.(emp.id)}
                  className="rounded-xl border border-brand-border bg-brand-sand-deep hover:bg-brand-sand px-3 py-2 text-sm font-bold text-brand-ink transition text-center shrink-0"
                >
                  + Contrato
                </button>

                <button
                  type="button"
                  onClick={() => onSeleccionarEmpresa?.(emp.id, emp.contrato_id ?? undefined)}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-brand-terracotta-deep hover:bg-brand-terracotta-deep px-4 py-2 text-sm font-bold text-white transition shadow-sm active:scale-95"
                >
                  <span>Ver Nómina y Consumos</span>
                  <IconChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}

        {!empresasFiltradas.length && (
          <div className="col-span-full rounded-3xl border border-brand-border/70 bg-brand-card p-12 text-center shadow-card">
            <div className="ui-operativa mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-sand-deep text-brand-ink/80">
              <IconBriefcase className="h-7 w-7" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-brand-ink">
              No se encontraron empresas contratistas
            </h3>
            <p className="mt-1 text-sm text-brand-ink/80 max-w-sm mx-auto">
              {busqueda
                ? "No hay resultados para el término de búsqueda ingresado."
                : "Aún no hay empresas registradas con el filtro seleccionado."}
            </p>
          </div>
        )}
      </div>

      {/* 4. Modal para Alta de Empresa */}
      {mostrarModalAlta && (
        <Dialogo titulo="Registrar empresa" onCerrar={() => setMostrarModalAlta(false)} className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-4 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-md rounded-3xl border border-brand-border bg-brand-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-brand-border/60">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-sand-deep text-brand-terracotta-deep">
                  <IconBriefcase className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-brand-ink">
                    Registrar Empresa Contratista
                  </h3>
                  <p className="text-xs text-brand-ink/80">Datos de contacto de la empresa</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMostrarModalAlta(false)}
                aria-label="Cerrar registro de empresa"
                className="rounded-full p-1.5 text-brand-ink/80 hover:bg-brand-sand"
              >
                <IconClose className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleGuardar} className="space-y-4">
              <div>
                <label htmlFor="empresa-razon" className="block text-xs font-bold uppercase tracking-wider text-brand-ink/80 mb-1">
                  Razón Social <span className="text-brand-terracotta-deep">*</span>
                </label>
                <input id="empresa-razon"
                  type="text"
                  required
                  autoFocus
                  placeholder="Ej: Constructora Minera Norte SpA"
                  value={razonSocial}
                  onChange={(e) => setRazonSocial(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-sm text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                />
              </div>

              <div>
                <label htmlFor="empresa-rut" className="block text-xs font-bold uppercase tracking-wider text-brand-ink/80 mb-1">
                  RUT de la Empresa (opcional)
                </label>
                <input id="empresa-rut"
                  type="text"
                  placeholder="Ej: 76.123.456-7"
                  value={rut}
                  onChange={(e) => setRut(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-sm text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                />
              </div>

              <div>
                <label htmlFor="empresa-contacto" className="block text-xs font-bold uppercase tracking-wider text-brand-ink/80 mb-1">
                  Contacto o Supervisor de Faena (opcional)
                </label>
                <input id="empresa-contacto"
                  type="text"
                  placeholder="Ej: Don Roberto Gómez (+56 9 1234 5678)"
                  value={contacto}
                  onChange={(e) => setContacto(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-sm text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                />
              </div>

              {error && (
                <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-700">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-brand-border/50">
                <button
                  type="button"
                  onClick={() => setMostrarModalAlta(false)}
                  className="rounded-xl px-4 py-2 text-sm font-bold text-brand-ink/80 hover:text-brand-ink"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardando || !razonSocial.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-terracotta-deep px-4 py-2 text-sm font-bold text-white shadow-brand hover:bg-brand-terracotta-deep transition disabled:opacity-50"
                >
                  <IconCheck className="h-4 w-4" />
                  <span>{guardando ? "Registrando…" : "Registrar Empresa"}</span>
                </button>
              </div>
            </form>
          </div>
        </Dialogo>
      )}
    </div>
  );
}
