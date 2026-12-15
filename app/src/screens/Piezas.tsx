import { useMemo, useState, useEffect } from "react";
import { useQuery } from "@powersync/react";
import { powersync } from "../lib/powersync";
import { registrarAseoRapido } from "../features/aseo/registrarAseo";
import { SyncStatusBadge } from "../components/SyncStatusBadge";
import { AvisoSinConexionCelular } from "../components/AvisoSinConexionCelular";
import { AvisoPendientesSinEnviar } from "../components/AvisoPendientesSinEnviar";
import { AvisoAlmacenamientoNoPersistente } from "../components/AvisoAlmacenamientoNoPersistente";
import { RoomCard } from "../components/RoomCard";
import { RoomSheet } from "../components/RoomSheet";
import { AseoHoy } from "./AseoHoy";
import { Reservar } from "./Reservar";
import { QUERY_PIEZAS, parametrosQueryPiezas, type PiezaRow } from "../lib/queries";
import { useUsuarioActual } from "../lib/useUsuarioActual";
import { useCuentaActiva } from "../features/usuarios/useCuentaActiva";
import { IconBed, IconBriefcase, IconBroom, IconCalendar, IconChartBar, IconCheck, IconCheckCircle, IconClipboardCheck, IconHome, IconPlus, IconShoppingCart, IconUtensils, IconUser } from "../components/Icons";
import { Header, type TabType } from "../components/Header";
import { ModuloEmpresas, type SeleccionEmpresaInicial } from "./sprint2/ModuloEmpresas";
import { ModuloConsumos } from "./sprint2/ModuloConsumos";
import { RackHotelero } from "./RackHotelero";
import { DashboardAdmin } from "./sprint4/DashboardAdmin";
import { useDashboardAdminMetricas } from "./sprint4/useDashboardAdminMetricas";
import { ModuloCostos } from "./sprint4/ModuloCostos";
import { ConteoSemanalScreen } from "./sprint4/ConteoSemanalScreen";
import { RevisionScreen } from "./RevisionScreen";
import { useOperacionesRechazadas } from "../features/sync/operacionesRechazadas";
import { useAvisosConflicto } from "../features/sync/avisosConflicto";
import { useConteoSemanal, useConteoStockHabilitado } from "../features/costos/useConteoStock";
import { useVigenciaCostos } from "../features/costos/useVigenciaCostos";
import { BotonSinComprasSemana } from "./sprint4/BotonSinComprasSemana";
import { RegistrarCompraModal } from "./sprint4/RegistrarCompraModal";
import { SyncStatusModal } from "../components/SyncStatusModal";
import { useTour } from "../features/tour/useTour";
import type { GuiaTareaId } from "../features/tour/tourConfig";
import { TourMenuModal } from "../features/tour/TourMenuModal";
import { TourWelcomeModal } from "../features/tour/TourWelcomeModal";
import { PerfilConfigModal, type TabActivoPerfil } from "../features/perfil/PerfilConfigModal";
import logo from "../assets/logo.webp";

export function Piezas({ onLogout }: { onLogout?: () => void }) {
  const usuario = useUsuarioActual();
  // Migración 0037: si la cuenta fue desactivada, este celular cierra sesión y se limpia.
  useCuentaActiva(() => onLogout?.());
  const { data: piezas } = useQuery<PiezaRow>(QUERY_PIEZAS, parametrosQueryPiezas());
  const [tab, setTab] = useState<TabType>("inicio");
  const [modo, setModo] = useState<"operativo" | "admin">("operativo");
  const [filtroEstadoPieza, setFiltroEstadoPieza] = useState<"todas" | "disponible" | "ocupada" | "aseo">("todas");
  const [piezaAbierta, setPiezaAbierta] = useState<PiezaRow | null>(null);
  const [preseleccionReserva, setPreseleccionReserva] = useState<string | null>(null);
  const [fechaPreseleccionadaReserva, setFechaPreseleccionadaReserva] = useState<string | undefined>(undefined);
  const [fechaFinPreseleccionadaReserva, setFechaFinPreseleccionadaReserva] = useState<string | undefined>(undefined);
  const [seleccionEmpresaInicial, setSeleccionEmpresaInicial] = useState<SeleccionEmpresaInicial | null>(null);
  const [mostrarSyncModal, setMostrarSyncModal] = useState(false);

  const rechazosPendientes = useOperacionesRechazadas(true);
  const avisosPendientes = useAvisosConflicto(true);

  function handleTocarIndicadorSync() {
    if (rechazosPendientes.length + avisosPendientes.length > 0) {
      setTab("revision");
    } else {
      setMostrarSyncModal(true);
    }
  }
  const [mostrarMenuGuia, setMostrarMenuGuia] = useState(false);
  const [mostrarBienvenidaTour, setMostrarBienvenidaTour] = useState(false);
  const [mostrarPerfilModal, setMostrarPerfilModal] = useState(false);
  const [tabPerfilInicial, setTabPerfilInicial] = useState<TabActivoPerfil>("perfil");

  const { haVistoTour, marcarTourVisto, resetearTourVisto, iniciarGuiaTarea } = useTour();
  const { habilitado: conteoHabilitado } = useConteoStockHabilitado();
  const { pendientes: pendientesConteo } = useConteoSemanal();
  const esGestion = usuario?.rol === "administradora";
  const { vigencia: vigenciaCostos } = useVigenciaCostos(esGestion);
  const [mostrarModalCompraInicio, setMostrarModalCompraInicio] = useState(false);

  // Si se apaga el interruptor mientras alguien estaba en "conteo", volver a inicio.
  useEffect(() => {
    if (!conteoHabilitado && tab === "conteo") {
      setTab("inicio");
    }
  }, [conteoHabilitado, tab]);

  // Si es la primera visita, invitar amablemente al recorrido de 1 minuto
  useEffect(() => {
    if (!haVistoTour()) {
      const timer = setTimeout(() => {
        setMostrarBienvenidaTour(true);
      }, 700);
      return () => clearTimeout(timer);
    }
  }, [haVistoTour]);

  const handleIniciarGuia = (guiaId: GuiaTareaId) => {
    const destinoPorGuia: Record<GuiaTareaId, { tab?: TabType; modo?: "operativo" | "admin" }> = {
      comidas: { tab: "consumo" },
      cobro_empresa: { tab: "empresas" },
      piezas: { tab: "inicio", modo: "operativo" },
      sin_internet: {},
      admin: { tab: "inicio", modo: "admin" }
    };

    const destino = destinoPorGuia[guiaId];
    const cambiaTab = destino.tab !== undefined && tab !== destino.tab;
    const cambiaModo = destino.modo !== undefined && modo !== destino.modo;

    if (cambiaTab || cambiaModo) {
      if (destino.tab) setTab(destino.tab);
      if (destino.modo) setModo(destino.modo);
      setTimeout(() => iniciarGuiaTarea(guiaId), 260);
    } else {
      iniciarGuiaTarea(guiaId);
    }
  };

  const stats = useMemo(() => {
    const disponibles = piezas?.filter((p) => p.estado === "disponible").length ?? 0;
    const checkinPronto = piezas?.filter((p) => p.reserva_id).length ?? 0;
    const ocupadas = piezas?.filter((p) => p.estado === "ocupada").length ?? 0;
    return { disponibles, checkinPronto, ocupadas };
  }, [piezas]);

  const pendientesAseo = piezas?.filter((p) => (p.estado === "ocupada" && p.aseo_hoy_count === 0) || p.estado === "en_aseo").length ?? 0;

  const piezasPendientesAseo = useMemo(() => {
    return piezas?.filter((p) => (p.estado === "ocupada" && p.aseo_hoy_count === 0) || p.estado === "en_aseo") ?? [];
  }, [piezas]);

  const piezasFiltradas = useMemo(() => {
    if (!piezas) return [];
    if (filtroEstadoPieza === "disponible") return piezas.filter((p) => p.estado === "disponible");
    if (filtroEstadoPieza === "ocupada") return piezas.filter((p) => p.estado === "ocupada");
    if (filtroEstadoPieza === "aseo") {
      return piezas.filter((p) => p.estado === "en_aseo" || (p.estado === "ocupada" && p.aseo_hoy_count === 0));
    }
    return piezas;
  }, [piezas, filtroEstadoPieza]);

  const porcentajeOcupacion = useMemo(() => {
    // No asumir una cantidad fija de habitaciones (CLAUDE.md): mientras
    // no hay datos, 0% en vez de dividir por un "8" que podría ser falso.
    const total = piezas?.length ?? 0;
    return total > 0 ? Math.round((stats.ocupadas / total) * 100) : 0;
  }, [piezas, stats.ocupadas]);

  async function handleMarcarAseoRapido(habitacionId: string) {
    if (!usuario) return;
    const p = piezas?.find((x) => x.id === habitacionId);
    if (p?.estado === "en_aseo") {
      await registrarAseoRapido(usuario.id, { habitacionId, tipo: "post_checkout" });
      await powersync.execute(
        "update habitacion set estado = 'disponible' where id = ? and estado = 'en_aseo'",
        [habitacionId]
      );
    } else {
      await registrarAseoRapido(usuario.id, { habitacionId, tipo: "diario" });
    }
  }

  if (!usuario) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-brand-sand p-6 text-center">
        <img src={logo} alt="Pensión Señora Myriam" className="mb-4 h-20 w-auto opacity-90 object-contain" />
        <p className="font-brand text-3xl text-brand-ink">Pensión Señora Myriam</p>
        <p className="mt-1 text-sm text-brand-muted">Cargando datos locales…</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-brand-sand text-brand-ink">
      {/* ========================================================= */}
      {/* SIDEBAR DESKTOP (visible solo en >= 768px / md:)           */}
      {/* ========================================================= */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:justify-between border-r border-brand-border/70 bg-brand-card p-5 shrink-0 shadow-sm">
        <div>
          {/* Marca / Identidad */}
          <div id="tour-logo-identidad-desktop" className="flex items-center gap-3 pb-6 border-b border-brand-border/60">
            <img src={logo} alt="Pensión Señora Myriam" className="h-11 w-auto max-w-[78px] object-contain shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-widest text-brand-arena-text">
                Pensión Familiar
              </p>
              <h2 className="font-brand text-2xl leading-tight text-brand-ink">
                Señora Myriam
              </h2>
              <p className="text-[11px] text-brand-muted">Paposo, Antofagasta</p>
            </div>
          </div>

          {/* Menú de Navegación Vertical */}
          <nav className="mt-6 flex flex-col gap-2">
            <SidebarButton
              id="tour-nav-habitaciones"
              activo={tab === "inicio" && modo === "operativo"}
              icon={<IconHome className="h-5 w-5" />}
              label="Piezas"
              onClick={() => {
                setTab("inicio");
                setModo("operativo");
              }}
            />
            {usuario.rol === "administradora" && (
              <SidebarButton
                id="tour-nav-admin"
                activo={tab === "inicio" && modo === "admin"}
                icon={<IconChartBar className="h-5 w-5" />}
                label="Resumen"
                onClick={() => {
                  setTab("inicio");
                  setModo("admin");
                }}
              />
            )}
            <SidebarButton
              id="tour-nav-rack"
              activo={tab === "rack"}
              icon={<IconCalendar className="h-5 w-5" />}
              label="Calendario"
              onClick={() => setTab("rack")}
            />
            <SidebarButton
              id="tour-nav-aseo"
              activo={tab === "aseo"}
              icon={<IconBroom className="h-5 w-5" />}
              label="Aseo de hoy"
              badge={pendientesAseo > 0 ? pendientesAseo : undefined}
              onClick={() => setTab("aseo")}
            />
            <SidebarButton
              id="tour-nav-consumos"
              activo={tab === "consumo"}
              icon={<IconUtensils className="h-5 w-5" />}
              label="Comidas"
              onClick={() => setTab("consumo")}
            />
            {usuario.rol === "administradora" && (
              <SidebarButton
                id="tour-nav-empresas"
                activo={tab === "empresas"}
                icon={<IconBriefcase className="h-5 w-5" />}
                label="Empresas"
                onClick={() => setTab("empresas")}
              />
            )}
            {usuario.rol === "administradora" && (
              <SidebarButton
                id="tour-nav-costos"
                activo={tab === "costos"}
                icon={<IconShoppingCart className="h-5 w-5" />}
                label="Compras"
                onClick={() => setTab("costos")}
              />
            )}
            {conteoHabilitado && (
              <SidebarButton
                id="tour-nav-conteo"
                activo={tab === "conteo"}
                icon={<IconClipboardCheck className="h-5 w-5" />}
                label="Conteo"
                badge={pendientesConteo > 0 ? pendientesConteo : undefined}
                onClick={() => setTab("conteo")}
              />
            )}
            <SidebarButton
              id="tour-nav-reservar"
              activo={tab === "reservar"}
              icon={<IconPlus className="h-5 w-5" />}
              label="Nueva reserva"
              onClick={() => setTab("reservar")}
            />
          </nav>
        </div>

        {/* Pie de Sidebar con Sincronización y Perfil */}
        <div className="border-t border-brand-border/60 pt-4 space-y-3">
          <button
            type="button"
            onClick={() => {
              setTabPerfilInicial("perfil");
              setMostrarPerfilModal(true);
            }}
            className="w-full flex items-center justify-between rounded-xl border border-brand-border/70 bg-brand-sand-light/60 px-3 py-2 text-xs font-bold text-brand-ink hover:bg-brand-sand hover:border-brand-terracotta/40 transition active:scale-95 shadow-2xs text-left"
          >
            <div className="flex items-center gap-2">
              <IconUser className="h-4 w-4 text-brand-terracotta" />
              <span>Mi Perfil y Ajustes</span>
            </div>
            <span className="text-[10px] text-brand-muted">⚙️</span>
          </button>

          <div id="tour-sync-status-desktop" className="flex flex-col gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">
              Estado de red
            </span>
            <SyncStatusBadge onClick={handleTocarIndicadorSync} />
          </div>
          <p className="text-[11px] text-brand-muted/80">
            Paposo · Puedes trabajar sin internet
          </p>
        </div>
      </aside>

      {/* ========================================================= */}
      {/* CONTENIDO PRINCIPAL (Mobile y Desktop)                    */}
      {/* ========================================================= */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Cabecera unificada y responsiva */}
        <Header
          tab={tab}
          usuario={usuario}
          modoActivo={modo}
          onCambiarModo={setModo}
          onLogout={onLogout}
          onAbrirSyncModal={handleTocarIndicadorSync}
          onAbrirGuia={() => setMostrarMenuGuia(true)}
          onAbrirPerfil={() => {
            setTabPerfilInicial("perfil");
            setMostrarPerfilModal(true);
          }}
        />

        <AvisoSinConexionCelular />
        <AvisoPendientesSinEnviar />
        {/* CP-13: va apilado debajo del aviso de un solo celular, sin taparlo. */}
        <AvisoAlmacenamientoNoPersistente />

        {/* Área scrolleable de contenido */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
          <div className="mx-auto w-full max-w-[1550px]">
            {tab === "inicio" && (
              modo === "admin" && usuario.rol === "administradora" ? (
                <DashboardAdmin
                  usuarioId={usuario.id}
                  onIrACostos={() => setTab("costos")}
                  onIrAConteo={() => setTab("conteo")}
                  onIrAConciliacion={() => setTab("empresas")}
                  onIrAEmpresas={() => setTab("empresas")}
                  onIrACalendario={() => setTab("rack")}
                  onIrAConsumos={() => setTab("consumo")}
                  onAbrirGestionCuentas={() => {
                    setTabPerfilInicial("cuentas");
                    setMostrarPerfilModal(true);
                  }}
                />
              ) : (
                <div className="ui-operativa space-y-4 md:space-y-6">
                {esGestion && (
                  <AlertaMargenInicio onIrAGestion={() => setModo("admin")} />
                )}
                {/* Accesos rápidos en celular: Nueva reserva y Calendario a un toque */}
                <div className="grid grid-cols-2 gap-2.5 lg:hidden">
                  <button
                    id="tour-nav-reservar-mobile"
                    type="button"
                    onClick={() => setTab("reservar")}
                    className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-3 py-2.5 text-sm font-bold text-white shadow-brand active:scale-95 transition"
                  >
                    <IconPlus className="h-4 w-4 shrink-0" />
                    <span>Nueva reserva</span>
                  </button>
                  <button
                    id="tour-nav-rack-mobile"
                    type="button"
                    onClick={() => setTab("rack")}
                    className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-brand-border bg-brand-card px-3 py-2.5 text-sm font-bold text-brand-ink shadow-card active:scale-95 transition"
                  >
                    <IconCalendar className="h-4 w-4 shrink-0 text-brand-terracotta" />
                    <span>Calendario</span>
                  </button>
                </div>

                {/* Filtros compactos en móvil (ahorran espacio y permiten filtrar piezas con 1 toque) */}
                <div className="grid grid-cols-4 gap-1.5 md:hidden">
                  <button
                    type="button"
                    onClick={() => setFiltroEstadoPieza("todas")}
                    className={`rounded-xl border px-2 py-2 text-center transition ${
                      filtroEstadoPieza === "todas"
                        ? "border-brand-terracotta bg-brand-terracotta-deep text-white shadow-sm"
                        : "border-brand-border/80 bg-brand-card text-brand-ink"
                    }`}
                  >
                    <p className="font-display text-lg font-black leading-none">{piezas?.length ?? 0}</p>
                    <p className="mt-0.5 text-[11px] font-bold">Todas</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltroEstadoPieza("disponible")}
                    className={`rounded-xl border px-2 py-2 text-center transition ${
                      filtroEstadoPieza === "disponible"
                        ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                        : "border-brand-border/80 bg-brand-card text-emerald-800"
                    }`}
                  >
                    <p className="font-display text-lg font-black leading-none">{stats.disponibles}</p>
                    <p className="mt-0.5 text-[11px] font-bold">Libres</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltroEstadoPieza("ocupada")}
                    className={`rounded-xl border px-2 py-2 text-center transition ${
                      filtroEstadoPieza === "ocupada"
                        ? "border-amber-600 bg-amber-500 text-white shadow-sm"
                        : "border-brand-border/80 bg-brand-card text-amber-900"
                    }`}
                  >
                    <p className="font-display text-lg font-black leading-none">{stats.ocupadas}</p>
                    <p className="mt-0.5 text-[11px] font-bold">Ocupadas</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFiltroEstadoPieza("aseo")}
                    className={`rounded-xl border px-2 py-2 text-center transition ${
                      filtroEstadoPieza === "aseo"
                        ? "border-red-600 bg-red-600 text-white shadow-sm"
                        : "border-brand-border/80 bg-brand-card text-red-700"
                    }`}
                  >
                    <p className="font-display text-lg font-black leading-none">{pendientesAseo}</p>
                    <p className="mt-0.5 text-[11px] font-bold">Aseo</p>
                  </button>
                </div>

                {/* Métricas destacadas de estado en tablet/desktop */}
                <div className="hidden md:grid md:grid-cols-4 gap-4">
                  <StatTile
                    n={stats.disponibles}
                    label="Disponibles"
                    dotColor="bg-emerald-600"
                    numColor="text-emerald-800"
                    sublabel="Listas para uso"
                  />
                  <StatTile
                    n={stats.ocupadas}
                    label="Ocupadas"
                    dotColor="bg-amber-500"
                    numColor="text-amber-900"
                    sublabel={`${porcentajeOcupacion}% ocupación`}
                  />
                  <StatTile
                    n={stats.checkinPronto}
                    label="Ingresos hoy"
                    dotColor="bg-brand-terracotta"
                    numColor="text-brand-terracotta-deep"
                    sublabel="Llegadas hoy"
                  />
                  <StatTile
                    n={pendientesAseo}
                    label="Aseo pendiente"
                    dotColor="bg-red-500"
                    numColor="text-red-700"
                    sublabel={pendientesAseo === 0 ? "Al día" : "Por limpiar"}
                  />
                </div>

                {/* Recordatorio de compras solo para Gestión (nunca para Día a día) */}
                {esGestion && vigenciaCostos.mostrarRecordatorio && (
                  <div
                    role="status"
                    data-testid="recordatorio-compras-inicio"
                    className="rounded-2xl border border-stone-300 bg-stone-100/90 p-3.5 sm:p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <p className="text-sm font-black text-brand-ink">
                        {vigenciaCostos.mensajeRecordatorio}
                      </p>
                      <p className="text-xs font-semibold text-brand-ink/75">
                        {vigenciaCostos.etiquetaFechaAlDia}
                        {vigenciaCostos.esProvisional ? " · Margen en modo Provisional." : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setMostrarModalCompraInicio(true)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-terracotta-deep px-3.5 py-2 text-xs sm:text-sm font-black text-white shadow-brand active:scale-95"
                      >
                        <IconPlus className="h-4 w-4" />
                        <span>Anotar compra</span>
                      </button>
                      <BotonSinComprasSemana
                        usuarioId={usuario.id}
                        vigencia={vigenciaCostos}
                      />
                    </div>
                  </div>
                )}

                {/* Layout Desktop: Habitaciones (izquierda) + Centro de Operaciones (derecha) */}
                <div className="xl:grid xl:grid-cols-12 xl:gap-6 items-start">
                  {/* Cuadrícula de habitaciones (cantidad flexible, no fija) */}
                  <div className="xl:col-span-8 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <IconBed className="h-5 w-5 text-brand-terracotta" />
                        <h2 className="font-display text-base md:text-lg font-bold text-brand-ink">
                          Toca una pieza
                        </h2>
                        <span className="rounded-full bg-brand-sand-deep px-2.5 py-0.5 text-xs font-semibold text-brand-muted border border-brand-border/70">
                          {piezasFiltradas.length}
                        </span>
                      </div>
                      {filtroEstadoPieza !== "todas" && (
                        <button
                          type="button"
                          onClick={() => setFiltroEstadoPieza("todas")}
                          className="text-xs font-bold text-brand-terracotta underline"
                        >
                          Ver todas
                        </button>
                      )}
                    </div>

                    <div
                      id="tour-grid-piezas"
                      className="grid grid-cols-1 min-[480px]:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3 md:gap-4"
                    >
                      {piezasFiltradas.map((p) => (
                        <RoomCard key={p.id} pieza={p} onTap={() => setPiezaAbierta(p)} />
                      ))}
                      {!piezas?.length && (
                        <div className="col-span-full rounded-2xl border border-brand-border/70 bg-brand-card p-6 text-center text-sm text-brand-muted">
                          Sin piezas cargadas todavía (esperando primera sincronización).
                        </div>
                      )}
                      {!!piezas?.length && piezasFiltradas.length === 0 && (
                        <div className="col-span-full rounded-2xl border border-brand-border/70 bg-brand-card p-6 text-center text-sm text-brand-muted">
                          No hay piezas en este estado.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Centro de Operaciones en Tiempo Real (visible en pantallas grandes desktop xl:) */}
                  <div className="hidden xl:flex xl:col-span-4 flex-col gap-4">
                    {/* Widget Aseo Rápido Diario */}
                    <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-5 shadow-card">
                      <div className="flex items-center justify-between pb-3 border-b border-brand-border/60">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-sand-deep text-brand-terracotta">
                            <IconBroom className="h-4 w-4" />
                          </div>
                          <div>
                            <h3 className="font-display text-sm font-bold text-brand-ink">Aseo Diario de Hoy</h3>
                            <p className="text-xs text-brand-muted">Habitaciones ocupadas por revisar</p>
                          </div>
                        </div>
                        <span className={`rounded-full px-2.5 py-0.5 text-sm font-bold ${
                          piezasPendientesAseo.length > 0
                            ? "bg-red-100 text-red-700"
                            : "bg-emerald-100 text-emerald-800"
                        }`}>
                          {piezasPendientesAseo.length} pendientes
                        </span>
                      </div>

                      <div className="mt-3 divide-y divide-brand-border/40 max-h-64 overflow-y-auto pr-1">
                        {piezasPendientesAseo.length === 0 ? (
                          <div className="py-6 text-center">
                            <IconCheckCircle className="mx-auto h-8 w-8 text-emerald-600 mb-2" />
                            <p className="text-sm font-semibold text-emerald-800">¡Todo el aseo de hoy está al día!</p>
                            <p className="text-xs text-brand-muted mt-0.5">No hay habitaciones ocupadas pendientes.</p>
                          </div>
                        ) : (
                          piezasPendientesAseo.map((p) => (
                            <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-brand-ink">
                                  Pieza {p.numero}
                                  <span className="ml-1.5 font-normal text-brand-muted text-xs">
                                    ({p.capacidad} camas)
                                  </span>
                                  {p.estado === "en_aseo" && (
                                    <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-xs font-black text-rose-700 uppercase">
                                      Salida
                                    </span>
                                  )}
                                </p>
                                <p className="text-xs text-brand-muted truncate">
                                  {p.huesped_actual ? `Huésped: ${p.huesped_actual}` : p.estado === "en_aseo" ? "Salida reciente · Recambio pendiente" : "Ocupada"}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleMarcarAseoRapido(p.id)}
                                className={`shrink-0 flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-white transition active:scale-95 shadow-sm ${
                                  p.estado === "en_aseo"
                                    ? "bg-rose-700 hover:bg-rose-800"
                                    : "bg-emerald-600 hover:bg-emerald-700"
                                }`}
                              >
                                <IconCheck className="h-3.5 w-3.5" />
                                <span>{p.estado === "en_aseo" ? "Liberar" : "Listo"}</span>
                              </button>
                            </div>
                          ))
                        )}
                      </div>

                      {piezasPendientesAseo.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-brand-border/50">
                          <button
                            type="button"
                            onClick={() => setTab("aseo")}
                            className="w-full text-center text-sm font-semibold text-brand-terracotta hover:underline"
                          >
                            Ver módulo completo de Aseo →
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Widget Resumen de Capacidad */}
                    <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-5 shadow-card">
                      <h3 className="font-display text-sm font-bold text-brand-ink mb-2">
                        Ocupación General
                      </h3>
                      <div className="flex items-end justify-between mb-1.5">
                        <span className="text-sm font-medium text-brand-muted">Capacidad ocupada</span>
                        <span className="font-display text-lg font-black text-brand-ink">{porcentajeOcupacion}%</span>
                      </div>
                      <div className="w-full h-2.5 bg-brand-sand-deep rounded-full overflow-hidden border border-brand-border/60">
                        <div
                          className="h-full bg-brand-terracotta transition-all duration-500 rounded-full"
                          style={{ width: `${porcentajeOcupacion}%` }}
                        />
                      </div>
                      <div className="mt-3.5 grid grid-cols-3 gap-2 text-center text-sm pt-3 border-t border-brand-border/50">
                        <div className="rounded-xl bg-brand-sand-deep p-2 border border-brand-border/40">
                          <p className="font-bold text-emerald-800 text-sm">{stats.disponibles}</p>
                          <p className="text-xs text-brand-muted font-medium">Libres</p>
                        </div>
                        <div className="rounded-xl bg-brand-sand-deep p-2 border border-brand-border/40">
                          <p className="font-bold text-amber-900 text-sm">{stats.ocupadas}</p>
                          <p className="text-xs text-brand-muted font-medium">Ocupadas</p>
                        </div>
                        <div className="rounded-xl bg-brand-sand-deep p-2 border border-brand-border/40">
                          <p className="font-bold text-brand-terracotta-deep text-sm">{stats.checkinPronto}</p>
                          <p className="text-xs text-brand-muted font-medium">Reservas</p>
                        </div>
                      </div>
                    </div>

                    {/* Acciones Rápidas */}
                    <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-5 shadow-card">
                      <h3 className="font-display text-sm font-bold text-brand-ink mb-2.5">
                        Accesos Directos
                      </h3>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setTab("reservar")}
                          className="flex items-center gap-2 rounded-xl border border-brand-border/80 bg-brand-sand-deep p-3 text-left hover:border-brand-terracotta/40 hover:bg-brand-sand transition"
                        >
                          <IconPlus className="h-4 w-4 text-brand-terracotta shrink-0" />
                          <div>
                            <p className="text-sm font-bold text-brand-ink">Nueva Reserva</p>
                            <p className="text-xs text-brand-muted">Asignar pasajero</p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setTab("consumo")}
                          className="flex items-center gap-2 rounded-xl border border-brand-border/80 bg-brand-sand-deep p-3 text-left hover:border-brand-terracotta/40 hover:bg-brand-sand transition"
                        >
                          <IconUtensils className="h-4 w-4 text-brand-terracotta shrink-0" />
                          <div>
                            <p className="text-sm font-bold text-brand-ink">Consumos</p>
                            <p className="text-xs text-brand-muted">Colaciones de hoy</p>
                          </div>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
          )
        )}

            {tab === "rack" && (
              <RackHotelero usuarioId={usuario.id}
                onSeleccionarParaReservar={(habitacionId, fecha) => {
                  setPreseleccionReserva(habitacionId);
                  setFechaPreseleccionadaReserva(fecha);
                  setTab("reservar");
                }}
                onVolver={() => setTab("inicio")}
              />
            )}

            {tab === "aseo" && <AseoHoy usuarioId={usuario.id} />}

            {tab === "consumo" && <ModuloConsumos usuarioId={usuario.id} usuarioRol={usuario.rol} />}

            {tab === "empresas" && usuario.rol === "administradora" && (
              <ModuloEmpresas
                usuarioId={usuario.id}
                seleccionInicial={seleccionEmpresaInicial}
              />
            )}

            {tab === "costos" && usuario.rol === "administradora" && (
              <ModuloCostos usuarioId={usuario.id} onIrAConteo={() => setTab("conteo")} />
            )}

            {tab === "conteo" && conteoHabilitado && (
              <ConteoSemanalScreen
                usuarioId={usuario.id}
                esAdmin={usuario.rol === "administradora"}
              />
            )}

            {tab === "revision" && (
              <RevisionScreen
                usuarioId={usuario.id}
                usuarioRol={usuario.rol}
                onVolver={() => setTab("inicio")}
                onAbrirEstadoConexion={() => setMostrarSyncModal(true)}
                onIrAPieza={({ habitacionId, habitacionNumero }) => {
                  const encontrada =
                    piezas?.find((p) => (habitacionId && p.id === habitacionId) || (habitacionNumero != null && p.numero === habitacionNumero)) ??
                    null;
                  setModo("operativo");
                  setTab("inicio");
                  if (encontrada) {
                    setPiezaAbierta(encontrada);
                  }
                }}
                onReservarOtraCama={({ fechaInicio, fechaFin }) => {
                  setPreseleccionReserva(null);
                  setFechaPreseleccionadaReserva(fechaInicio);
                  setFechaFinPreseleccionadaReserva(fechaFin);
                  setTab("reservar");
                }}
                onVerTrabajador={async ({ contratoEmpresaId, trabajadorId }) => {
                  if (usuario.rol !== "administradora" || !contratoEmpresaId) return;
                  try {
                    const rows = await powersync.getAll<{ empresa_id: string }>(
                      "select empresa_id from contrato_empresa where id = ?",
                      [contratoEmpresaId]
                    );
                    if (rows[0]?.empresa_id) {
                      setSeleccionEmpresaInicial({
                        empresaId: rows[0].empresa_id,
                        contratoId: contratoEmpresaId,
                        trabajadorId
                      });
                    }
                  } catch {
                    setSeleccionEmpresaInicial(null);
                  }
                  setTab("empresas");
                }}
              />
            )}

            {tab === "reservar" && (
              <Reservar
                usuarioId={usuario.id}
                preseleccion={preseleccionReserva}
                fechaPreseleccionada={fechaPreseleccionadaReserva}
                fechaFinPreseleccionada={fechaFinPreseleccionadaReserva}
                onListo={() => {
                  setPreseleccionReserva(null);
                  setFechaPreseleccionadaReserva(undefined);
                  setFechaFinPreseleccionadaReserva(undefined);
                  setTab("inicio");
                }}
              />
            )}
          </div>
        </main>

        {/* Barra de navegación inferior fija sin scroll horizontal (visible SOLO en mobile < lg:) */}
        <nav aria-label="Navegación principal" className="ui-operativa sticky bottom-0 z-10 flex lg:hidden border-t border-brand-border/80 bg-brand-card/95 pb-safe pt-1 shadow-lg backdrop-blur-md">
          <div className={`grid w-full px-1 ${usuario.rol === "administradora" || conteoHabilitado ? "grid-cols-5" : "grid-cols-4"}`}>
            <NavButton
              id="tour-nav-habitaciones-mobile"
              activo={tab === "inicio"}
              icon={<IconHome className="h-5 w-5" />}
              label="Piezas"
              onClick={() => setTab("inicio")}
            />
            <NavButton
              id="tour-nav-aseo-mobile"
              activo={tab === "aseo"}
              icon={<IconBroom className="h-5 w-5" />}
              label="Aseo"
              badge={pendientesAseo > 0 ? pendientesAseo : undefined}
              onClick={() => setTab("aseo")}
            />
            <NavButton
              id="tour-nav-consumos-mobile"
              activo={tab === "consumo"}
              icon={<IconUtensils className="h-5 w-5" />}
              label="Comidas"
              onClick={() => setTab("consumo")}
            />
            {usuario.rol === "administradora" ? (
              <>
                <NavButton
                  id="tour-nav-empresas-mobile"
                  activo={tab === "empresas"}
                  icon={<IconBriefcase className="h-5 w-5" />}
                  label="Empresas"
                  onClick={() => setTab("empresas")}
                />
                <NavButton
                  id="tour-nav-costos-mobile"
                  activo={tab === "costos"}
                  icon={<IconShoppingCart className="h-5 w-5" />}
                  label="Compras"
                  onClick={() => setTab("costos")}
                />
              </>
            ) : (
              <>
                {conteoHabilitado && (
                  <NavButton
                    id="tour-nav-conteo-mobile"
                    activo={tab === "conteo"}
                    icon={<IconClipboardCheck className="h-5 w-5" />}
                    label="Conteo"
                    badge={pendientesConteo > 0 ? pendientesConteo : undefined}
                    onClick={() => setTab("conteo")}
                  />
                )}
                <NavButton
                  id="tour-nav-reservar-mobile-tab"
                  activo={tab === "reservar"}
                  icon={<IconPlus className="h-5 w-5" />}
                  label="Reservar"
                  onClick={() => setTab("reservar")}
                />
              </>
            )}
          </div>
        </nav>
      </div>

      {/* Modal / Bottom Sheet de Habitación */}
      {piezaAbierta && (
        <RoomSheet onIrAEmpresas={usuario.rol === "administradora" ? () => { setPiezaAbierta(null); setTab("empresas"); } : undefined}
          pieza={piezaAbierta}
          usuarioId={usuario.id}
          onClose={() => setPiezaAbierta(null)}
          onIrAReservar={(habitacionId) => {
            setPiezaAbierta(null);
            setPreseleccionReserva(habitacionId);
            setTab("reservar");
          }}
        />
      )}

      {/* Modal Centro de Sincronización y Cola de Operaciones */}
      {mostrarSyncModal && (
        <SyncStatusModal usuarioId={usuario.id} onCerrar={() => setMostrarSyncModal(false)} />
      )}

      {/* Menú Interactivo de Ayuda por Tareas (? inteligente) */}
      {mostrarMenuGuia && (
        <TourMenuModal
          esAdmin={usuario.rol === "administradora"}
          tabActual={tab}
          modoActual={modo}
          onCerrar={() => setMostrarMenuGuia(false)}
          onIniciarGuia={handleIniciarGuia}
        />
      )}

      {/* Invitación amigable en Primera Visita */}
      {mostrarBienvenidaTour && (
        <TourWelcomeModal
          onIniciar={() => {
            setMostrarBienvenidaTour(false);
            marcarTourVisto();
            setMostrarMenuGuia(true);
          }}
          onDescartar={() => {
            setMostrarBienvenidaTour(false);
            marcarTourVisto();
          }}
        />
      )}

      {/* Modal de compra desde el recordatorio de inicio (solo Gestión) */}
      {esGestion && mostrarModalCompraInicio && (
        <RegistrarCompraModal
          usuarioId={usuario.id}
          onCerrar={() => setMostrarModalCompraInicio(false)}
          onCompraGuardada={() => setMostrarModalCompraInicio(false)}
        />
      )}

      {/* Modal Mi Perfil y Configuración */}
      {mostrarPerfilModal && (
        <PerfilConfigModal
          usuario={usuario}
          onCerrar={() => setMostrarPerfilModal(false)}
          onLogout={onLogout ?? (() => {})}
          onReiniciarTour={() => {
            setMostrarPerfilModal(false);
            resetearTourVisto();
            setMostrarMenuGuia(true);
          }}
          onAbrirSyncModal={() => setMostrarSyncModal(true)}
          tabInicial={tabPerfilInicial}
        />
      )}
    </div>
  );
}

function SidebarButton({
  id,
  activo,
  icon,
  label,
  badge,
  onClick
}: {
  id?: string;
  activo: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      id={id}
      onClick={onClick}
      className={`group flex items-center justify-between rounded-xl px-3.5 py-3 text-sm font-semibold transition-all ${
        activo
          ? "bg-brand-sand/60 text-brand-terracotta border-l-4 border-brand-terracotta shadow-sm"
          : "text-brand-ink/80 hover:bg-brand-sand/30 hover:text-brand-ink"
      }`}
    >
      <div className="flex items-center gap-3">
        <span className={activo ? "text-brand-terracotta" : "text-brand-muted group-hover:text-brand-ink"}>
          {icon}
        </span>
        <span>{label}</span>
      </div>
      {!!badge && (
        <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-black text-white shadow-sm">
          {badge}
        </span>
      )}
    </button>
  );
}

function StatTile({
  n,
  label,
  dotColor,
  numColor,
  sublabel
}: {
  n: number;
  label: string;
  dotColor: string;
  numColor: string;
  sublabel?: string;
}) {
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-brand-border/75 bg-brand-card p-3.5 md:p-4 shadow-card hover:shadow-card-hover transition-all">
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
          {label}
        </span>
        <span className={`h-2.5 w-2.5 rounded-full ${dotColor} shadow-2xs`} />
      </div>
      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <p className={`font-display text-3xl md:text-4xl font-extrabold tracking-tight leading-none ${numColor}`}>
          {n}
        </p>
        {sublabel && (
          <span className="text-xs text-brand-muted font-semibold truncate">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}

function NavButton({
  id,
  activo,
  icon,
  label,
  badge,
  onClick
}: {
  id?: string;
  activo: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      id={id}
      onClick={onClick}
      className={`relative flex min-h-[54px] min-w-0 w-full flex-col items-center justify-center gap-0.5 rounded-xl py-1 transition-all ${
        activo
          ? "font-bold text-brand-terracotta"
          : "font-medium text-brand-muted hover:text-brand-ink"
      }`}
    >
      <div className="relative">
        {icon}
        {!!badge && (
          <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-black text-white shadow-sm ring-2 ring-white">
            {badge}
          </span>
        )}
      </div>
      <span className="text-[11px] leading-tight">{label}</span>
      {activo && (
        <span className="absolute bottom-0 h-0.5 w-6 rounded-full bg-brand-terracotta" />
      )}
    </button>
  );
}

/**
 * HU-24: muestra una alerta visual compacta (semáforo amarillo o rojo) en la
 * pantalla de inicio operativa cuando el margen proyectado del mes cae bajo el
 * umbral saludable, con acceso directo al panel de Gestión.
 */
function AlertaMargenInicio({ onIrAGestion }: { onIrAGestion: () => void }) {
  const { cargando, margenAvanzado } = useDashboardAdminMetricas();
  const { vigencia } = useVigenciaCostos(true);

  if (
    cargando ||
    vigencia.esProvisional ||
    margenAvanzado.ingresosDevengadosTotal <= 0 ||
    (margenAvanzado.estadoSemaforoReal !== "amarillo" && margenAvanzado.estadoSemaforoReal !== "rojo")
  ) {
    return null;
  }

  const esRojo = margenAvanzado.estadoSemaforoReal === "rojo";

  return (
    <div
      role="status"
      data-testid="alerta-semaforo-margen-inicio"
      className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-xs sm:text-sm ${
        esRojo
          ? "border-rose-300 bg-rose-50 text-rose-950"
          : "border-amber-300 bg-amber-50 text-amber-950"
      }`}
    >
      <div className="min-w-0">
        <p className="font-black">
          {esRojo ? "Alerta de margen bajo" : "Margen del mes ajustado"} ({margenAvanzado.margenRealPct}%)
        </p>
        <p className="text-[11px] sm:text-xs opacity-90">
          Revisa compras y tarifas en Gestión para cuidar la rentabilidad del mes.
        </p>
      </div>
      <button
        type="button"
        onClick={onIrAGestion}
        className={`shrink-0 rounded-xl px-3 py-2 text-xs font-black text-white active:scale-95 ${
          esRojo ? "bg-rose-700" : "bg-amber-700"
        }`}
      >
        Ver gestión
      </button>
    </div>
  );
}
