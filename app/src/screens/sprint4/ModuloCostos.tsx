import { AvisoInterfaz } from "../../components/MensajeInterfaz";
import { useState, useMemo } from "react";
import { useInsumos, useComprasRecientes } from "../../features/costos/useInsumos";
import {
  useHistorialVentasParticulares,
  type FiltroPeriodoHistorialVP
} from "../../features/consumo/ventaParticular";
import { SERVICIOS_INFO } from "../../features/consumo/serviciosInfo";
import { useConteoSemanal, useConteoStockHabilitado } from "../../features/costos/useConteoStock";
import { useInterruptoresCostos } from "../../features/costos/useUmbralesCostos";
import { useVigenciaCostos } from "../../features/costos/useVigenciaCostos";
import { useStockInsumos } from "../../features/costos/useStockInsumos";
import {
  formatearCantidadBase,
  formatearPrecioReferencia,
  inferirUnidadBase
} from "../../features/costos/unidadesBase";
import { RegistrarCompraModal } from "./RegistrarCompraModal";
import { ConfigUmbralesCostosModal } from "./ConfigUmbralesCostosModal";
import { PlatosRecetasScreen } from "./PlatosRecetasScreen";
import { StockInsumosScreen } from "./StockInsumosScreen";
import { ConteoSemanalScreen } from "./ConteoSemanalScreen";
import { BotonSinComprasSemana } from "./BotonSinComprasSemana";
import {
  IconApple,
  IconClipboardCheck,
  IconDollarSign,
  IconDrumstick,
  IconFilter,
  IconFlame,
  IconPackage,
  IconPlus,
  IconSearch,
  IconShoppingCart,
  IconSparkles,
  IconTag,
  IconUtensils
} from "../../components/Icons";
import { mesHoySantiago } from "../../lib/fechaNegocio";

interface ModuloCostosProps {
  usuarioId: string;
  onIrAConteo?: () => void;
}

type VistaModuloCostos = "menu" | "historial" | "stock" | "contar" | "recetas";
type SubVistaHistorial = "compras" | "precios" | "turistas";

const CATEGORIAS_INFO: Record<
  string,
  {
    label: string;
    corto: string;
    renderIcon: (className?: string) => JSX.Element;
    bg: string;
    text: string;
    barra: string;
  }
> = {
  carnes: {
    label: "Carnes y Pollo",
    corto: "Carnes",
    renderIcon: (cls) => <IconDrumstick className={cls} />,
    bg: "bg-red-50 border-red-200",
    text: "text-red-800",
    barra: "bg-red-600"
  },
  verduras: {
    label: "Verduras y Frutas",
    corto: "Verduras",
    renderIcon: (cls) => <IconApple className={cls} />,
    bg: "bg-emerald-50 border-emerald-200",
    text: "text-emerald-800",
    barra: "bg-emerald-600"
  },
  abarrotes: {
    label: "Abarrotes y Despensa",
    corto: "Abarrotes",
    renderIcon: (cls) => <IconPackage className={cls} />,
    bg: "bg-amber-50 border-amber-200",
    text: "text-amber-800",
    barra: "bg-amber-600"
  },
  gas_combustible: {
    label: "Gas y Combustible",
    corto: "Gas",
    renderIcon: (cls) => <IconFlame className={cls} />,
    bg: "bg-orange-50 border-orange-200",
    text: "text-orange-800",
    barra: "bg-orange-600"
  },
  aseo: {
    label: "Aseo y Limpieza",
    corto: "Aseo",
    renderIcon: (cls) => <IconSparkles className={cls} />,
    bg: "bg-sky-50 border-sky-200",
    text: "text-sky-800",
    barra: "bg-sky-600"
  },
  otro: {
    label: "Otros Gastos",
    corto: "Otros",
    renderIcon: (cls) => <IconTag className={cls} />,
    bg: "bg-stone-100 border-stone-300",
    text: "text-stone-800",
    barra: "bg-stone-500"
  }
};

function formatearFechaBonita(fechaIso: string): string {
  const partes = fechaIso.split("-");
  if (partes.length !== 3) return fechaIso;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function formatearFechaHoraSantiago(iso: string): string {
  try {
    const fecha = new Date(iso);
    const dia = fecha.toLocaleDateString("es-CL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "America/Santiago"
    });
    const hora = fecha.toLocaleTimeString("es-CL", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/Santiago"
    });
    return `${dia} · ${hora}`;
  } catch {
    return iso;
  }
}

export function ModuloCostos({ usuarioId, onIrAConteo }: ModuloCostosProps) {
  const [vista, setVista] = useState<VistaModuloCostos>("menu");
  const [subVistaHistorial, setSubVistaHistorial] = useState<SubVistaHistorial>("compras");
  const [platoRecetaInicial, setPlatoRecetaInicial] = useState<string | null>(null);
  const [productoPrellenadoCompra, setProductoPrellenadoCompra] = useState<string | undefined>(
    undefined
  );

  const { habilitado: conteoHabilitado } = useConteoStockHabilitado();
  const { pendientes: pendientesConteo } = useConteoSemanal();
  const { interruptores } = useInterruptoresCostos();
  const { vigencia } = useVigenciaCostos(true);
  const { insumosEnAlerta } = useStockInsumos();

  const [avisoCompra, setAvisoCompra] = useState(false);
  const [avisosUnidad, setAvisosUnidad] = useState<string[]>([]);
  const [mostrarModalCompra, setMostrarModalCompra] = useState(false);
  const [mostrarModalUmbrales, setMostrarModalUmbrales] = useState(false);
  const [filtroCategoria, setFiltroCategoria] = useState<string>("todas");
  const [busqueda, setBusqueda] = useState<string>("");
  const [filtroTuristas, setFiltroTuristas] = useState<FiltroPeriodoHistorialVP>("mes");

  const compras = useComprasRecientes(100);
  const insumos = useInsumos();
  const {
    ventas: ventasTuristas,
    totalPlatosVigentes: totalPlatosTuristas,
    totalMontoVigentes: totalMontoTuristas,
    totalAnuladas: totalAnuladasTuristas
  } = useHistorialVentasParticulares(filtroTuristas);

  const ventasTuristasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return ventasTuristas;
    return ventasTuristas.filter((v) => {
      const nombreComida = (SERVICIOS_INFO[v.tipo_comida]?.nombreCorto ?? v.tipo_comida).toLowerCase();
      const ref = (v.referencia_cliente || "turista al paso").toLowerCase();
      const prod = (v.producto_nombre || "").toLowerCase();
      return nombreComida.includes(q) || ref.includes(q) || prod.includes(q);
    });
  }, [ventasTuristas, busqueda]);

  function abrirModalCompra(nombreProducto?: string) {
    setProductoPrellenadoCompra(nombreProducto);
    setMostrarModalCompra(true);
  }

  const resumenMes = useMemo(() => {
    const mesActualStr = mesHoySantiago();
    const comprasMes = compras.filter((c) => c.fecha.startsWith(mesActualStr));
    const totalGastadoMes = comprasMes.reduce((acc, c) => acc + c.monto_total, 0);

    const gastosPorCat: Record<string, number> = {
      carnes: 0,
      verduras: 0,
      abarrotes: 0,
      gas_combustible: 0,
      aseo: 0,
      otro: 0
    };

    comprasMes.forEach((c) => {
      const cat = c.categoria || "otro";
      gastosPorCat[cat] = (gastosPorCat[cat] || 0) + c.monto_total;
    });

    const categoriasOrdenadas = Object.entries(CATEGORIAS_INFO)
      .map(([key, info]) => {
        const monto = gastosPorCat[key] || 0;
        const porcentaje =
          totalGastadoMes > 0 ? Math.round((monto / totalGastadoMes) * 100) : 0;
        return { key, info, monto, porcentaje };
      })
      .sort((a, b) => b.monto - a.monto);

    return {
      totalGastadoMes,
      totalComprasMes: comprasMes.length,
      categoriasOrdenadas
    };
  }, [compras]);

  const comprasFiltradas = useMemo(() => {
    return compras.filter((c) => {
      if (filtroCategoria !== "todas" && c.categoria !== filtroCategoria) return false;
      if (busqueda.trim()) {
        const q = busqueda.toLowerCase().trim();
        const coincideNombre = (c.insumo_nombre || "").toLowerCase().includes(q);
        const coincideCat = (CATEGORIAS_INFO[c.categoria]?.label || "").toLowerCase().includes(q);
        return coincideNombre || coincideCat;
      }
      return true;
    });
  }, [compras, filtroCategoria, busqueda]);

  const insumosFiltrados = useMemo(() => {
    return insumos.filter((ins) => {
      if (filtroCategoria !== "todas" && ins.categoria !== filtroCategoria) return false;
      if (busqueda.trim()) {
        const q = busqueda.toLowerCase().trim();
        return (
          ins.nombre.toLowerCase().includes(q) ||
          (CATEGORIAS_INFO[ins.categoria]?.label || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [insumos, filtroCategoria, busqueda]);

  const tituloVistaActual: Record<VistaModuloCostos, string> = {
    menu: "Compras y Despensa",
    historial: "Mis compras y precios",
    stock: "Qué queda en despensa",
    contar: "Contar despensa",
    recetas: "Recetas de comidas"
  };

  return (
    <div className="ui-operativa mx-auto flex w-full max-w-4xl flex-col gap-4 pb-10 animate-fadeIn">
      {avisoCompra && (
        <AvisoInterfaz tono="exito">
          ¡Compra anotada! Quedó guardada en este celular y se sincronizará sola.
        </AvisoInterfaz>
      )}
      {avisosUnidad.map((aviso) => (
        <AvisoInterfaz key={aviso} tono="informacion">
          {aviso}
        </AvisoInterfaz>
      ))}

      {/* Barra simple para volver cuando estamos dentro de una sección */}
      {vista !== "menu" && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-brand-border/80 bg-brand-card px-3.5 py-2.5 shadow-2xs">
          <button
            type="button"
            onClick={() => setVista("menu")}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-sm font-black text-brand-ink hover:bg-brand-sand active:scale-95 transition"
          >
            <span>← Volver</span>
          </button>
          <span className="font-display text-sm sm:text-base font-black text-brand-ink truncate">
            {tituloVistaActual[vista]}
          </span>
          <button
            type="button"
            onClick={() => abrirModalCompra()}
            className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-brand-terracotta-deep px-3 py-2 text-xs sm:text-sm font-black text-white shadow-sm active:scale-95 transition"
          >
            <IconPlus className="h-4 w-4" />
            <span>Compra</span>
          </button>
        </div>
      )}

      {/* ========================================================= */}
      {/* MENÚ PRINCIPAL PLANO (2x2 BOTONES GRANDES EN CELULAR)     */}
      {/* ========================================================= */}
      {vista === "menu" && (
        <>
          {/* Resumen compacto del mes + vigencia */}
          <div className="rounded-3xl border border-brand-border/80 bg-brand-card p-4 sm:p-5 shadow-card space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs">
                  <IconShoppingCart className="h-6 w-6" />
                </div>
                <div>
                  <span className="block text-xs font-black uppercase tracking-wider text-brand-muted">
                    Gastado este mes
                  </span>
                  <p className="font-display text-2xl sm:text-3xl font-black text-brand-ink leading-tight">
                    ${resumenMes.totalGastadoMes.toLocaleString("es-CL")}
                  </p>
                  <p className="text-xs font-semibold text-brand-muted">
                    {vigencia.etiquetaFechaAlDia}
                  </p>
                </div>
              </div>
            </div>

            {vigencia.mostrarRecordatorio && (
              <div className="rounded-2xl border border-stone-300 bg-stone-100/80 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-xs font-black text-stone-800">{vigencia.mensajeRecordatorio}</p>
                <BotonSinComprasSemana usuarioId={usuarioId} vigencia={vigencia} />
              </div>
            )}
          </div>

          {/* Grilla 2x2 de acciones grandes táctiles (cero pestañas anidadas) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {/* 1. Anotar compra */}
            <button
              type="button"
              onClick={() => abrirModalCompra()}
              className="flex min-h-[124px] flex-col items-start justify-between rounded-3xl bg-brand-terracotta-deep p-4 text-left text-white shadow-brand active:scale-[0.98] transition"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/20">
                <IconPlus className="h-6 w-6" />
              </div>
              <div>
                <p className="font-display text-base sm:text-lg font-black leading-tight">
                  Anotar compra
                </p>
                <p className="mt-0.5 text-xs text-white/85 font-semibold">
                  En 3 pasos simples
                </p>
              </div>
            </button>

            {/* 2. Contar despensa */}
            <button
              type="button"
              onClick={() => {
                if (conteoHabilitado) setVista("contar");
                else onIrAConteo?.();
              }}
              className="relative flex min-h-[124px] flex-col items-start justify-between rounded-3xl border border-brand-border/80 bg-brand-card p-4 text-left text-brand-ink shadow-card hover:bg-brand-sand/40 active:scale-[0.98] transition"
            >
              {pendientesConteo > 0 && (
                <span className="absolute right-3 top-3 rounded-full bg-amber-600 px-2 py-0.5 text-[11px] font-black text-white shadow-sm">
                  Toca hoy
                </span>
              )}
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-900 border border-amber-200">
                <IconClipboardCheck className="h-6 w-6" />
              </div>
              <div>
                <p className="font-display text-base sm:text-lg font-black leading-tight">
                  Contar despensa
                </p>
                <p className="mt-0.5 text-xs text-brand-muted font-semibold">
                  Con botones − y +
                </p>
              </div>
            </button>

            {/* 3. Qué queda / Qué falta (Stock) */}
            <button
              type="button"
              onClick={() => setVista("stock")}
              className="relative flex min-h-[124px] flex-col items-start justify-between rounded-3xl border border-brand-border/80 bg-brand-card p-4 text-left text-brand-ink shadow-card hover:bg-brand-sand/40 active:scale-[0.98] transition"
            >
              {insumosEnAlerta.length > 0 && (
                <span className="absolute right-3 top-3 rounded-full bg-orange-600 px-2 py-0.5 text-[11px] font-black text-white shadow-sm">
                  {insumosEnAlerta.length} por ver
                </span>
              )}
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-900 border border-emerald-200">
                <IconPackage className="h-6 w-6" />
              </div>
              <div>
                <p className="font-display text-base sm:text-lg font-black leading-tight">
                  Qué queda
                </p>
                <p className="mt-0.5 text-xs text-brand-muted font-semibold">
                  Ver qué se acaba
                </p>
              </div>
            </button>

            {/* 4. Mis compras y precios */}
            <button
              type="button"
              onClick={() => setVista("historial")}
              className="flex min-h-[124px] flex-col items-start justify-between rounded-3xl border border-brand-border/80 bg-brand-card p-4 text-left text-brand-ink shadow-card hover:bg-brand-sand/40 active:scale-[0.98] transition"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-100 text-sky-900 border border-sky-200">
                <IconDollarSign className="h-6 w-6" />
              </div>
              <div>
                <p className="font-display text-base sm:text-lg font-black leading-tight">
                  Compras y precios
                </p>
                <p className="mt-0.5 text-xs text-brand-muted font-semibold">
                  {resumenMes.totalComprasMes} este mes
                </p>
              </div>
            </button>
          </div>

          {/* Últimas 3 compras anotadas */}
          <div className="rounded-3xl border border-brand-border/80 bg-brand-card p-4 sm:p-5 shadow-card space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-black text-brand-ink">
                Últimas compras anotadas
              </h3>
              {compras.length > 3 && (
                <button
                  type="button"
                  onClick={() => {
                    setSubVistaHistorial("compras");
                    setVista("historial");
                  }}
                  className="text-xs font-black text-brand-terracotta-deep underline"
                >
                  Ver todas ({compras.length})
                </button>
              )}
            </div>

            {compras.length === 0 ? (
              <p className="text-xs sm:text-sm text-brand-muted">
                Todavía no has anotado compras. Toca <strong>Anotar compra</strong> arriba.
              </p>
            ) : (
              <div className="space-y-2">
                {compras.slice(0, 3).map((c) => {
                  const cat = CATEGORIAS_INFO[c.categoria] || CATEGORIAS_INFO.otro;
                  const cant =
                    c.cantidad_compra && c.cantidad_compra > 0 ? c.cantidad_compra : c.cantidad;
                  const unid = c.unidad_compra || "unidad";
                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-brand-border/60 bg-white px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${cat.bg} ${cat.text}`}
                        >
                          {cat.renderIcon("h-4 w-4")}
                        </div>
                        <div className="min-w-0">
                          <p className="font-display text-sm font-black text-brand-ink truncate">
                            {c.insumo_nombre || "Producto"}
                          </p>
                          <p className="text-xs text-brand-muted">
                            {cant} {unid} · {formatearFechaBonita(c.fecha)}
                          </p>
                        </div>
                      </div>
                      <span className="font-display text-sm font-black text-brand-terracotta-deep shrink-0">
                        ${c.monto_total.toLocaleString("es-CL")}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Opciones secundarias discretas al pie */}
          <div className="flex flex-wrap gap-2">
            {interruptores.recetasHabilitado && (
              <button
                type="button"
                onClick={() => setVista("recetas")}
                className="flex-1 min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl border border-brand-border bg-white px-4 py-2.5 text-sm font-bold text-brand-ink hover:bg-brand-sand active:scale-95 transition"
              >
                <IconUtensils className="h-4 w-4 text-brand-terracotta-deep" />
                <span>Recetas de comidas</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setMostrarModalUmbrales(true)}
              className="flex-1 min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl border border-brand-border bg-white px-4 py-2.5 text-sm font-bold text-brand-ink hover:bg-brand-sand active:scale-95 transition"
            >
              <IconFilter className="h-4 w-4 text-brand-terracotta-deep" />
              <span>Ajustar metas</span>
            </button>
          </div>
        </>
      )}

      {/* ========================================================= */}
      {/* VISTA: HISTORIAL DE COMPRAS Y PRECIOS                     */}
      {/* ========================================================= */}
      {vista === "historial" && (
        <div className="space-y-3.5">
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-brand-border/80 bg-brand-sand/50 p-1.5">
            <button
              type="button"
              onClick={() => setSubVistaHistorial("compras")}
              className={`min-h-12 rounded-xl px-2 py-2 text-xs sm:text-sm font-black transition ${
                subVistaHistorial === "compras"
                  ? "bg-brand-terracotta-deep text-white shadow-sm"
                  : "text-brand-ink/80 hover:bg-white/60"
              }`}
            >
              Compras ({compras.length})
            </button>
            <button
              type="button"
              onClick={() => setSubVistaHistorial("precios")}
              className={`min-h-12 rounded-xl px-2 py-2 text-xs sm:text-sm font-black transition ${
                subVistaHistorial === "precios"
                  ? "bg-brand-terracotta-deep text-white shadow-sm"
                  : "text-brand-ink/80 hover:bg-white/60"
              }`}
            >
              Precios
            </button>
            <button
              type="button"
              onClick={() => setSubVistaHistorial("turistas")}
              className={`min-h-12 rounded-xl px-2 py-2 text-xs sm:text-sm font-black transition ${
                subVistaHistorial === "turistas"
                  ? "bg-brand-terracotta-deep text-white shadow-sm"
                  : "text-brand-ink/80 hover:bg-white/60"
              }`}
            >
              Turistas ({totalPlatosTuristas})
            </button>
          </div>

          {/* Buscador + filtro categoría (o período si es Turistas) */}
          <div className="space-y-2">
            <div className="relative">
              <IconSearch className="absolute left-3.5 top-3.5 h-4 w-4 text-brand-muted" />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                aria-label="Buscar compras, productos o turistas"
                placeholder={
                  subVistaHistorial === "compras"
                    ? "Buscar compra por producto…"
                    : subVistaHistorial === "turistas"
                      ? "Buscar por turista, pieza o comida…"
                      : "Buscar producto…"
                }
                className="w-full min-h-12 rounded-2xl border border-brand-border bg-white pl-10 pr-10 py-2.5 text-base text-brand-ink placeholder:text-stone-400 focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
              />
              {busqueda && (
                <button
                  type="button"
                  aria-label="Limpiar búsqueda"
                  onClick={() => setBusqueda("")}
                  className="absolute right-1 top-1 min-h-10 min-w-10 text-sm font-bold text-brand-ink/80"
                >
                  ✕
                </button>
              )}
            </div>

            {subVistaHistorial === "turistas" ? (
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { id: "hoy", label: "Hoy" },
                    { id: "7dias", label: "7 días" },
                    { id: "mes", label: "Mes" },
                    { id: "todo", label: "Todo" }
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltroTuristas(f.id)}
                    className={`min-h-10 rounded-xl text-xs sm:text-sm font-bold transition ${
                      filtroTuristas === f.id
                        ? "bg-brand-ink text-white shadow-sm"
                        : "border border-brand-border/80 bg-brand-card text-brand-ink/85"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            ) : (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setFiltroCategoria("todas")}
                className={`min-h-10 shrink-0 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition ${
                  filtroCategoria === "todas"
                    ? "bg-brand-ink text-white shadow-sm"
                    : "border border-brand-border/80 bg-brand-card text-brand-ink/85"
                }`}
              >
                Todas
              </button>
              {Object.entries(CATEGORIAS_INFO).map(([key, info]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFiltroCategoria(key)}
                  className={`min-h-10 shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold transition ${
                    filtroCategoria === key
                      ? "bg-brand-ink text-white shadow-sm"
                      : "border border-brand-border/80 bg-brand-card text-brand-ink/85"
                  }`}
                >
                  {info.renderIcon("h-4 w-4")}
                  <span>{info.corto}</span>
                </button>
              ))}
            </div>
            )}
          </div>

          {subVistaHistorial === "compras" ? (
            comprasFiltradas.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-brand-border/90 bg-brand-card p-10 text-center space-y-2">
                <p className="font-display text-base font-bold text-brand-ink">
                  No encontramos compras
                </p>
                <p className="text-xs text-brand-muted">
                  Prueba eligiendo «Todas» o anota una nueva compra.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {comprasFiltradas.map((c) => {
                  const cat = CATEGORIAS_INFO[c.categoria] || CATEGORIAS_INFO.otro;
                  const cantidadMostrada =
                    c.cantidad_compra && c.cantidad_compra > 0 ? c.cantidad_compra : c.cantidad;
                  const unidadMostrada = c.unidad_compra || "unidad";
                  const costoUnitario =
                    cantidadMostrada > 0 ? Math.round(c.monto_total / cantidadMostrada) : null;

                  return (
                    <article
                      key={c.id}
                      className="rounded-3xl border border-brand-border/80 bg-brand-card p-4 shadow-card space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${cat.bg} ${cat.text}`}
                          >
                            {cat.renderIcon("h-5 w-5")}
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-display text-base font-black text-brand-ink leading-tight break-words">
                              {c.insumo_nombre || "Producto"}
                            </h4>
                            <p className="mt-0.5 text-xs font-semibold text-brand-muted">
                              {cat.corto} · {formatearFechaBonita(c.fecha)}
                            </p>
                          </div>
                        </div>
                        <p className="font-display text-lg font-black text-brand-terracotta-deep shrink-0">
                          ${c.monto_total.toLocaleString("es-CL")}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 border-t border-brand-border/50 pt-2 text-xs font-bold text-brand-ink">
                        <span className="rounded-xl bg-brand-sand/70 px-2.5 py-1">
                          {cantidadMostrada} {unidadMostrada}
                        </span>
                        {costoUnitario !== null && (
                          <span className="rounded-xl bg-brand-sand/70 px-2.5 py-1 text-brand-ink/85">
                            ${costoUnitario.toLocaleString("es-CL")} / {unidadMostrada}
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          ) : subVistaHistorial === "precios" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {insumosFiltrados.map((ins) => {
                const cat = CATEGORIAS_INFO[ins.categoria] || CATEGORIAS_INFO.otro;
                const unidadBase =
                  ins.unidad_base === "g" || ins.unidad_base === "ml" || ins.unidad_base === "unidad"
                    ? ins.unidad_base
                    : inferirUnidadBase(ins.unidad_medida);
                const precioRef = formatearPrecioReferencia(ins.costo_promedio, unidadBase);
                const totalFormateado = formatearCantidadBase(ins.cantidad_total, unidadBase);

                return (
                  <article
                    key={ins.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-brand-border/80 bg-brand-card p-4 shadow-card"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${cat.bg} ${cat.text}`}
                      >
                        {cat.renderIcon("h-5 w-5")}
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-display text-base font-black text-brand-ink leading-tight break-words">
                          {ins.nombre}
                        </h4>
                        <p className="mt-0.5 text-xs font-semibold text-brand-muted">
                          Comprado: {totalFormateado}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-display text-lg font-black text-brand-terracotta-deep">
                        ${precioRef.monto.toLocaleString("es-CL")}
                      </p>
                      <p className="text-xs font-bold text-brand-muted">
                        por {precioRef.etiquetaUnidad}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}

          {subVistaHistorial === "turistas" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-2xl border border-brand-border/80 bg-brand-sand/40 px-4 py-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-brand-muted">
                    Platos servidos a turistas
                  </p>
                  <p className="font-display text-lg font-black text-brand-ink">
                    {totalPlatosTuristas}
                    {totalAnuladasTuristas > 0 ? (
                      <span className="ml-1.5 text-xs font-semibold text-brand-muted">
                        ({totalAnuladasTuristas}{" "}
                        {totalAnuladasTuristas === 1 ? "anulada" : "anuladas"})
                      </span>
                    ) : null}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-brand-muted">
                    Total cobrado
                  </p>
                  <p className="font-display text-lg font-black text-brand-terracotta-deep">
                    ${Math.round(totalMontoTuristas).toLocaleString("es-CL")}
                  </p>
                </div>
              </div>

              {ventasTuristasFiltradas.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-brand-border/90 bg-brand-card p-10 text-center space-y-2">
                  <p className="font-display text-base font-bold text-brand-ink">
                    No hay comidas a turistas en este período
                  </p>
                  <p className="text-xs text-brand-muted">
                    Las ventas registradas en Comedor con «Venta particular / al paso» aparecen
                    automáticamente aquí.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {ventasTuristasFiltradas.map((v) => {
                    const estaAnulada = Number(v.anulada) === 1;
                    const subtotal = Number(v.cantidad || 0) * Number(v.monto_unitario || 0);
                    const nombreComida =
                      SERVICIOS_INFO[v.tipo_comida]?.nombreCorto ?? v.tipo_comida;
                    return (
                      <article
                        key={v.id}
                        className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 shadow-sm ${
                          estaAnulada
                            ? "border-stone-200 bg-stone-50/80 opacity-75"
                            : "border-brand-border/80 bg-brand-card"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-terracotta/15 text-brand-terracotta-deep">
                            <IconUtensils className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <p
                              className={`font-display text-sm font-black text-brand-ink truncate ${
                                estaAnulada ? "line-through" : ""
                              }`}
                            >
                              {v.referencia_cliente || "Turista al paso"}
                            </p>
                            <p className="text-xs font-semibold text-brand-ink/85">
                              {v.cantidad} × {nombreComida}
                              {v.producto_nombre ? ` (${v.producto_nombre})` : ""} · $
                              {Math.round(v.monto_unitario).toLocaleString("es-CL")} c/u
                            </p>
                            <p className="text-xs text-brand-muted">
                              {formatearFechaHoraSantiago(v.fecha_hora)}
                              {v.registrado_por_nombre ? ` · Anotó: ${v.registrado_por_nombre}` : ""}
                            </p>
                            {estaAnulada && (
                              <p className="mt-0.5 text-[11px] font-semibold text-rose-700">
                                Anulada{v.motivo_anulacion ? `: ${v.motivo_anulacion}` : ""}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className={`font-display text-base font-black ${
                              estaAnulada
                                ? "text-stone-400 line-through"
                                : "text-brand-terracotta-deep"
                            }`}
                          >
                            ${Math.round(subtotal).toLocaleString("es-CL")}
                          </p>
                          <p className="text-[11px] font-bold text-brand-muted">
                            {estaAnulada ? "Anulada" : "Vigente"}
                          </p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* VISTA: QUÉ QUEDA (STOCK SIMPLIFICADO)                     */}
      {/* ========================================================= */}
      {vista === "stock" && (
        <StockInsumosScreen
          onIrAConteo={() => {
            if (conteoHabilitado) setVista("contar");
            else onIrAConteo?.();
          }}
          onAnotarCompraProducto={(nombre) => abrirModalCompra(nombre)}
          onAbrirRecetaPlato={(platoId) => {
            setPlatoRecetaInicial(platoId);
            setVista("recetas");
          }}
        />
      )}

      {/* ========================================================= */}
      {/* VISTA: CONTAR DESPENSA                                    */}
      {/* ========================================================= */}
      {vista === "contar" && conteoHabilitado && (
        <ConteoSemanalScreen usuarioId={usuarioId} esAdmin={true} />
      )}

      {/* ========================================================= */}
      {/* VISTA: RECETAS DE COMIDAS                                 */}
      {/* ========================================================= */}
      {vista === "recetas" && interruptores.recetasHabilitado && (
        <PlatosRecetasScreen
          usuarioId={usuarioId}
          platoIdInicial={platoRecetaInicial}
          onPlatoInicialConsumido={() => setPlatoRecetaInicial(null)}
        />
      )}

      {/* Modal de Registro de Compra (3 pasos) */}
      {mostrarModalCompra && (
        <RegistrarCompraModal
          usuarioId={usuarioId}
          productoInicial={productoPrellenadoCompra}
          onCerrar={() => {
            setMostrarModalCompra(false);
            setProductoPrellenadoCompra(undefined);
          }}
          onCompraGuardada={(advertencias) => {
            setAvisoCompra(true);
            setAvisosUnidad(advertencias ?? []);
            setMostrarModalCompra(false);
            setProductoPrellenadoCompra(undefined);
          }}
        />
      )}

      {/* Modal de Metas / Umbrales */}
      {mostrarModalUmbrales && (
        <ConfigUmbralesCostosModal onCerrar={() => setMostrarModalUmbrales(false)} />
      )}
    </div>
  );
}
