import { Dialogo } from "../../components/Dialogo";
import { useMemo, useState, type FormEvent } from "react";
import { useQuery } from "@powersync/react";
import { useEmpresas } from "../../features/empresas/useEmpresas";
import { crearEmpresa } from "../../features/empresas/crearEmpresa";
import { conciliarPeriodo } from "../../features/conciliacion/useConciliacion";
import {
  IconAlertTriangle,
  IconBriefcase,
  IconCheck,
  IconChevronRight,
  IconClipboardCheck,
  IconClose,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconUser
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

  // Detección rápida de diferencias por empresa (mes actual)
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
        const desde =
          emp.vigencia_desde && emp.vigencia_desde > primerDiaMes
            ? emp.vigencia_desde
            : primerDiaMes;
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
      setAvisoDeteccion("Sin señal: mostrando las diferencias guardadas en este celular.");
    }
  }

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
      sinContrato: empresas.length - contratosActivos,
      dotacionTotal
    };
  }, [empresas, hoy]);

  const empresasFiltradas = useMemo(() => {
    return empresas.filter((e) => {
      const q = busqueda.toLowerCase().trim();
      const coincideBusqueda =
        !q ||
        e.razon_social.toLowerCase().includes(q) ||
        (e.rut && e.rut.toLowerCase().includes(q)) ||
        (e.contacto && e.contacto.toLowerCase().includes(q));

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
      setError(err instanceof Error ? err.message : "No se pudo guardar la empresa.");
    } finally {
      setGuardando(false);
    }
  }

  const mostrarFiltros =
    empresas.length > 2 &&
    (stats.sinContrato > 0 || empresasConDescuadres.length > 0 || stats.contratosActivos !== stats.totalEmpresas);

  return (
    <div className="ui-operativa mx-auto flex w-full max-w-4xl flex-col gap-3.5">
      {/* 1. Cabecera limpia: título + resumen en 1 línea + botón principal grande */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-brand-border/80 bg-brand-card p-4 shadow-card">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-black text-brand-ink leading-tight">
            Empresas
          </h2>
          <p className="mt-0.5 text-sm font-semibold text-brand-muted">
            {stats.contratosActivos}{" "}
            {stats.contratosActivos === 1 ? "activa" : "activas"} · {stats.dotacionTotal}{" "}
            {stats.dotacionTotal === 1 ? "persona contratada" : "personas contratadas"}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setMostrarModalAlta(true);
          }}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-5 py-3 text-base font-black text-white shadow-brand transition active:scale-95 shrink-0"
        >
          <IconPlus className="h-5 w-5" />
          <span>Nueva empresa</span>
        </button>
      </div>

      {/* 2. Alerta de diferencias: destacada solo si hay; discreta si todo está al día */}
      {empresasConDescuadres.length > 0 ? (
        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/90 p-3.5 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-200/80 text-amber-950">
                <IconAlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm sm:text-base font-black text-amber-950 leading-tight">
                  {empresasConDescuadres.length}{" "}
                  {empresasConDescuadres.length === 1
                    ? "empresa tiene diferencias"
                    : "empresas tienen diferencias"}{" "}
                  este mes
                </p>
                <p className="text-xs text-amber-900">Toca una para revisarla.</p>
              </div>
            </div>

            <button
              type="button"
              disabled={detectando}
              onClick={handleDetectarDescuadres}
              title="Volver a revisar"
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-amber-950 active:scale-95 transition disabled:opacity-60"
            >
              <IconRefresh className={`h-3.5 w-3.5 ${detectando ? "animate-spin" : ""}`} />
              <span>{detectando ? "Revisando…" : "Actualizar"}</span>
            </button>
          </div>

          <div className="space-y-2">
            {empresasConDescuadres.map(({ empresa, pendientes, contratoId }) => (
              <button
                key={empresa.id}
                type="button"
                onClick={() => onSeleccionarEmpresa?.(empresa.id, contratoId, "conciliacion")}
                className="flex w-full min-h-12 items-center justify-between gap-2 rounded-xl border border-amber-300 bg-white px-3.5 py-2.5 text-left transition hover:bg-amber-100/50 active:scale-[0.99]"
              >
                <div className="min-w-0">
                  <p className="font-display text-sm font-black text-brand-ink break-words">
                    {empresa.razon_social}
                  </p>
                  <p className="text-xs font-semibold text-amber-900">
                    {pendientes} {pendientes === 1 ? "diferencia por revisar" : "diferencias por revisar"}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-brand-terracotta-deep px-3 py-1.5 text-xs font-black text-white">
                  <span>Revisar</span>
                  <IconChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>
            ))}
          </div>

          {avisoDeteccion && (
            <p className="text-xs font-semibold text-amber-950">{avisoDeteccion}</p>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand-border/70 bg-brand-card px-3.5 py-2.5 shadow-2xs">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-emerald-900">
            <IconClipboardCheck className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>
              {yaDetecto
                ? "Todo al día: no hay diferencias pendientes este mes."
                : "Cuadratura de empresas al día"}
            </span>
          </div>
          <button
            type="button"
            disabled={detectando}
            onClick={handleDetectarDescuadres}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-brand-border bg-brand-sand/50 px-3 py-1.5 text-xs font-bold text-brand-ink hover:bg-brand-sand active:scale-95 transition disabled:opacity-60"
          >
            <IconRefresh className={`h-3.5 w-3.5 text-brand-terracotta-deep ${detectando ? "animate-spin" : ""}`} />
            <span>{detectando ? "Revisando…" : "Revisar cuadratura"}</span>
          </button>
          {avisoDeteccion && (
            <p className="w-full text-xs font-semibold text-amber-900">{avisoDeteccion}</p>
          )}
        </div>
      )}

      {/* 3. Buscador (solo si hay > 4 empresas) y filtros solo cuando aportan */}
      {(empresas.length > 4 || mostrarFiltros) && (
        <div className="space-y-2">
          {empresas.length > 4 && (
            <div className="relative">
              <IconSearch className="absolute left-3.5 top-3.5 h-4 w-4 text-brand-muted" />
              <input
                type="text"
                aria-label="Buscar empresa por nombre, RUT o contacto"
                placeholder="Buscar empresa por nombre…"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="w-full min-h-12 rounded-2xl border border-brand-border bg-white pl-10 pr-10 py-2.5 text-base text-brand-ink placeholder:text-stone-400 focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
              />
              {busqueda && (
                <button
                  type="button"
                  aria-label="Limpiar búsqueda"
                  onClick={() => setBusqueda("")}
                  className="absolute right-1 top-1 min-h-10 min-w-10 text-sm font-bold text-brand-ink/80 hover:text-brand-ink"
                >
                  ✕
                </button>
              )}
            </div>
          )}

          {mostrarFiltros && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFiltro("todas")}
                className={`min-h-10 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition ${
                  filtro === "todas"
                    ? "bg-brand-terracotta-deep text-white shadow-sm"
                    : "border border-brand-border/80 bg-brand-card text-brand-ink hover:bg-brand-sand/40"
                }`}
              >
                Todas ({empresas.length})
              </button>
              <button
                type="button"
                onClick={() => setFiltro("activas")}
                className={`min-h-10 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition ${
                  filtro === "activas"
                    ? "bg-emerald-800 text-white shadow-sm"
                    : "border border-brand-border/80 bg-brand-card text-brand-ink hover:bg-brand-sand/40"
                }`}
              >
                Activas ({stats.contratosActivos})
              </button>
              {empresasConDescuadres.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFiltro("descuadres")}
                  className={`min-h-10 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition ${
                    filtro === "descuadres"
                      ? "bg-amber-800 text-white shadow-sm"
                      : "border border-brand-border/80 bg-brand-card text-brand-ink hover:bg-brand-sand/40"
                  }`}
                >
                  Con diferencias ({empresasConDescuadres.length})
                </button>
              )}
              {stats.sinContrato > 0 && (
                <button
                  type="button"
                  onClick={() => setFiltro("sin_contrato")}
                  className={`min-h-10 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition ${
                    filtro === "sin_contrato"
                      ? "bg-stone-700 text-white shadow-sm"
                      : "border border-brand-border/80 bg-brand-card text-brand-ink hover:bg-brand-sand/40"
                  }`}
                >
                  Sin contrato ({stats.sinContrato})
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. Lista de Empresas con tarjetas limpias y botones grandes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {empresasFiltradas.map((emp) => {
          const tieneVigente =
            emp.vigencia_desde &&
            emp.vigencia_desde <= hoy &&
            (!emp.vigencia_hasta || emp.vigencia_hasta >= hoy);

          const tieneContrato = Boolean(emp.contrato_id);
          const iniciales = obtenerIniciales(emp.razon_social);
          const descuadres = descuadresPorEmpresa.get(emp.id)?.pendientes ?? 0;

          return (
            <article
              key={emp.id}
              className="flex flex-col justify-between rounded-3xl border border-brand-border/80 bg-brand-card p-4 sm:p-5 shadow-card space-y-4"
            >
              <div className="space-y-3">
                {/* Nombre completo + estado */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sand-deep border border-brand-border text-brand-terracotta-deep font-display font-black text-sm">
                      {iniciales}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-lg font-black text-brand-ink leading-tight break-words">
                        {emp.razon_social}
                      </h3>
                      {emp.contacto && (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-brand-muted">
                          <IconUser className="h-3.5 w-3.5 shrink-0 text-brand-terracotta-deep" />
                          <span className="break-words">{emp.contacto}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${
                        tieneVigente
                          ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                          : tieneContrato
                          ? "bg-amber-100 text-amber-950 border border-amber-300"
                          : "bg-stone-200 text-stone-700 border border-stone-300"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          tieneVigente
                            ? "bg-emerald-600"
                            : tieneContrato
                            ? "bg-amber-600"
                            : "bg-stone-500"
                        }`}
                      />
                      <span>
                        {tieneVigente ? "Activa" : tieneContrato ? "Vencido" : "Sin contrato"}
                      </span>
                    </span>

                    {descuadres > 0 && (
                      <span className="inline-flex items-center rounded-full border border-red-300 bg-red-100 px-2.5 py-0.5 text-[11px] font-black text-red-900">
                        {descuadres} {descuadres === 1 ? "diferencia" : "diferencias"}
                      </span>
                    )}
                  </div>
                </div>

                {/* Resumen simple en 2 bloques grandes */}
                {tieneContrato ? (
                  <div className="rounded-2xl border border-brand-border/60 bg-white p-3 space-y-2">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl bg-brand-sand/60 p-2.5">
                        <span className="block text-xs font-bold text-brand-muted">Personas</span>
                        <span className="font-display text-xl font-black text-brand-ink">
                          {emp.headcount ?? "-"}
                        </span>
                        <span className="block text-xs font-semibold text-emerald-800">
                          {emp.total_trabajadores ?? 0} anotadas · {emp.camas_asignadas ?? 0} con pieza
                        </span>
                      </div>

                      <div className="rounded-xl bg-brand-sand/60 p-2.5">
                        <span className="block text-xs font-bold text-brand-muted">Precio por día</span>
                        <span className="font-display text-xl font-black text-brand-terracotta-deep">
                          {emp.tarifa_convenida ? formatearMonedaCLP(emp.tarifa_convenida) : "-"}
                        </span>
                        <span className="block text-xs font-semibold text-brand-muted">
                          por persona
                        </span>
                      </div>
                    </div>

                    <p className="px-1 text-xs font-semibold text-brand-muted">
                      Fechas: <span className="text-brand-ink">{formatearFechaCorta(emp.vigencia_desde)} al {formatearFechaCorta(emp.vigencia_hasta)}</span>
                    </p>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-brand-border bg-brand-sand/40 p-3.5 text-sm text-brand-ink/85">
                    Todavía no tiene contrato. Toca <strong>Crear contrato</strong> para poner la cantidad de personas y el precio diario.
                  </div>
                )}
              </div>

              {/* Botones grandes y claros */}
              <div className="flex items-center gap-2 pt-2 border-t border-brand-border/50">
                {tieneContrato ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onSeleccionarEmpresa?.(emp.id, emp.contrato_id ?? undefined)}
                      className="flex-1 inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-4 py-2.5 text-base font-black text-white shadow-sm active:scale-95 transition"
                    >
                      <span>Abrir empresa</span>
                      <IconChevronRight className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onNuevoContrato?.(emp.id)}
                      className="min-h-12 shrink-0 rounded-2xl border border-brand-border bg-brand-sand/60 hover:bg-brand-sand px-3.5 py-2.5 text-sm font-bold text-brand-ink active:scale-95 transition"
                    >
                      + Contrato
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNuevoContrato?.(emp.id)}
                    className="w-full inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-4 py-2.5 text-base font-black text-white shadow-sm active:scale-95 transition"
                  >
                    <IconPlus className="h-5 w-5" />
                    <span>Crear contrato</span>
                  </button>
                )}
              </div>
            </article>
          );
        })}

        {!empresasFiltradas.length && (
          <div className="col-span-full rounded-3xl border border-brand-border/70 bg-brand-card p-10 text-center shadow-card space-y-2">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-sand-deep text-brand-ink/80">
              <IconBriefcase className="h-7 w-7" />
            </div>
            <h3 className="font-display text-lg font-bold text-brand-ink">
              {busqueda ? "No encontramos esa empresa" : "Todavía no hay empresas"}
            </h3>
            <p className="text-sm text-brand-muted max-w-sm mx-auto">
              {busqueda
                ? "Prueba escribiendo otro nombre o limpia la búsqueda."
                : "Toca «Nueva empresa» arriba para registrar la primera."}
            </p>
          </div>
        )}
      </div>

      {/* Modal simple para Nueva Empresa */}
      {mostrarModalAlta && (
        <Dialogo
          titulo="Nueva empresa"
          onCerrar={() => setMostrarModalAlta(false)}
          className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-4 backdrop-blur-sm animate-fadeIn"
        >
          <div className="w-full max-w-md rounded-3xl border border-brand-border bg-brand-card p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-brand-border/60">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-sand-deep text-brand-terracotta-deep">
                  <IconBriefcase className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-black text-brand-ink">
                    Nueva empresa
                  </h3>
                  <p className="text-xs text-brand-muted">Solo el nombre es obligatorio</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMostrarModalAlta(false)}
                aria-label="Cerrar registro de empresa"
                className="rounded-xl p-2 text-brand-ink/80 hover:bg-brand-sand"
              >
                <IconClose className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleGuardar} className="space-y-4">
              <div>
                <label htmlFor="empresa-razon" className="block text-sm font-bold text-brand-ink mb-1">
                  Nombre de la empresa <span className="text-brand-terracotta-deep">*</span>
                </label>
                <input
                  id="empresa-razon"
                  type="text"
                  required
                  autoFocus
                  placeholder="Ej: Constructora Minera Norte"
                  value={razonSocial}
                  onChange={(e) => setRazonSocial(e.target.value)}
                  className="w-full min-h-12 rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                />
              </div>

              <div>
                <label htmlFor="empresa-rut" className="block text-sm font-bold text-brand-ink mb-1">
                  RUT (opcional)
                </label>
                <input
                  id="empresa-rut"
                  type="text"
                  placeholder="Ej: 76.123.456-7"
                  value={rut}
                  onChange={(e) => setRut(e.target.value)}
                  className="w-full min-h-12 rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                />
              </div>

              <div>
                <label htmlFor="empresa-contacto" className="block text-sm font-bold text-brand-ink mb-1">
                  Persona de contacto o teléfono (opcional)
                </label>
                <input
                  id="empresa-contacto"
                  type="text"
                  placeholder="Ej: Don Roberto (+56 9 1234 5678)"
                  value={contacto}
                  onChange={(e) => setContacto(e.target.value)}
                  className="w-full min-h-12 rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                />
              </div>

              {error && (
                <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-700">
                  {error}
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-brand-border/50">
                <button
                  type="button"
                  onClick={() => setMostrarModalAlta(false)}
                  className="min-h-12 rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm font-bold text-brand-ink/80 hover:text-brand-ink"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardando || !razonSocial.trim()}
                  className="min-h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-brand-terracotta-deep px-5 py-2.5 text-base font-black text-white shadow-brand transition disabled:opacity-50"
                >
                  <IconCheck className="h-5 w-5" />
                  <span>{guardando ? "Guardando…" : "Guardar empresa"}</span>
                </button>
              </div>
            </form>
          </div>
        </Dialogo>
      )}
    </div>
  );
}
