import { useMemo, useState } from "react";
import { AvisoInterfaz } from "../../components/MensajeInterfaz";
import { Dialogo } from "../../components/Dialogo";
import { useDashboardAdminMetricas } from "./useDashboardAdminMetricas";
import { useStockInsumos } from "../../features/costos/useStockInsumos";
import { useInterruptoresCostos } from "../../features/costos/useUmbralesCostos";
import { useConteoStockHabilitado } from "../../features/costos/useConteoStock";
import { useVigenciaCostos } from "../../features/costos/useVigenciaCostos";
import type { MargenContratoB2B } from "../../features/costos/margenContratos";
import type { EstadoSemaforoMargen } from "../../features/costos/types";
import { DetalleCostosAdmin } from "./DetalleCostosAdmin";
import { BotonSinComprasSemana } from "./BotonSinComprasSemana";
import { RegistrarCompraModal } from "./RegistrarCompraModal";
import { ConfigurarConteoModal } from "./ConfigurarConteoModal";
import { ConfigUmbralesCostosModal } from "./ConfigUmbralesCostosModal";
import { ModalPlanAccionKpi, type TipoKpiAccion } from "./ModalPlanAccionKpi";
import { generarRecomendacionMargen } from "../../features/costos/recomendarMargen";
import {
  IconAlertTriangle,
  IconBed,
  IconBriefcase,
  IconChartBar,
  IconCheckCircle,
  IconChevronRight,
  IconClose,
  IconFilter,
  IconPlus,
  IconUser
} from "../../components/Icons";

interface DashboardAdminProps {
  usuarioId: string;
  onIrACostos?: () => void;
  onIrAConteo?: () => void;
  onIrAConciliacion?: () => void;
  onIrAEmpresas?: () => void;
  onIrACalendario?: () => void;
  onIrAConsumos?: () => void;
  onAbrirGestionCuentas?: () => void;
}

const SEMAFORO_UI: Record<
  EstadoSemaforoMargen,
  { palabra: string; frase: string; badge: string; texto: string; borde: string }
> = {
  verde: {
    palabra: "Bien",
    frase: "El mes va bien.",
    badge: "bg-emerald-100 text-emerald-900 border-emerald-300",
    texto: "text-emerald-800",
    borde: "border-emerald-300/80"
  },
  amarillo: {
    palabra: "Justa",
    frase: "El mes va justo.",
    badge: "bg-amber-100 text-amber-900 border-amber-300",
    texto: "text-amber-800",
    borde: "border-amber-300/80"
  },
  rojo: {
    palabra: "Mal",
    frase: "El mes va bajo.",
    badge: "bg-red-100 text-red-900 border-red-300",
    texto: "text-red-800",
    borde: "border-red-300/80"
  },
  gris: {
    palabra: "Provisional",
    frase: "Datos antiguos: faltan compras por anotar.",
    badge: "bg-stone-200 text-stone-800 border-stone-400",
    texto: "text-stone-700",
    borde: "border-stone-400/80"
  }
};

function formatoPesos(valor: number): string {
  const signo = valor < 0 ? "-" : "";
  return `${signo}$${Math.abs(Math.round(valor)).toLocaleString("es-CL")}`;
}

export function DashboardAdmin({
  usuarioId,
  onIrACostos,
  onIrAConteo,
  onIrAConciliacion,
  onIrAEmpresas,
  onIrACalendario,
  onAbrirGestionCuentas
}: DashboardAdminProps) {
  const {
    margenAvanzado,
    metricasMargen,
    metricasConciliacion,
    metricasOcupacion,
    cargando
  } = useDashboardAdminMetricas();

  const { interruptores } = useInterruptoresCostos();
  const { habilitado: conteoHabilitado } = useConteoStockHabilitado();
  const { vigencia } = useVigenciaCostos(true);
  const resumenStock = useStockInsumos();
  const insumosStockNegativo = useMemo(
    () => resumenStock.filas.filter((f) => f.stockTeoricoBase !== null && f.stockTeoricoBase < 0),
    [resumenStock.filas]
  );
  const hayConsumoSobreCompras =
    metricasMargen.hayDescuadreStock ||
    metricasMargen.stockRacionesEstimado < 0 ||
    insumosStockNegativo.length > 0;

  const [vistaDetalleCostos, setVistaDetalleCostos] = useState(false);
  const [contratoSeleccionado, setContratoSeleccionado] = useState<MargenContratoB2B | null>(null);
  const [avisoCompra, setAvisoCompra] = useState(false);
  const [avisosUnidad, setAvisosUnidad] = useState<string[]>([]);
  const [mostrarModalCompra, setMostrarModalCompra] = useState(false);
  const [enfocarRendimientoCompra, setEnfocarRendimientoCompra] = useState(false);
  const [mostrarConfigConteo, setMostrarConfigConteo] = useState(false);
  const [mostrarConfigUmbrales, setMostrarConfigUmbrales] = useState(false);
  const [kpiModalAbierto, setKpiModalAbierto] = useState<TipoKpiAccion | null>(null);

  function abrirModalCompra(enfocarRendimiento = false) {
    setEnfocarRendimientoCompra(enfocarRendimiento);
    setMostrarModalCompra(true);
  }

  // Empresas ordenadas por ganancia de mayor a menor
  const empresasOrdenadas = useMemo(
    () => [...margenAvanzado.contratos].sort((a, b) => b.margenMonto - a.margenMonto),
    [margenAvanzado.contratos]
  );

  // Bloque 1: máximo 3 tareas accionables hoy
  const tareasHoy = useMemo(() => {
    const lista: Array<{
      id: string;
      texto: string;
      boton: string;
      onClick?: () => void;
    }> = [];

    if (metricasConciliacion.pendientesJustificar > 0 && onIrAConciliacion) {
      // P-10 (cierre de entrega): antes decía "Justificar N descuadres
      // pendientes" mientras la tarjeta de Conciliación, tres bloques
      // más abajo, decía "Sin diferencias este mes". Las dos cifras
      // salían de la misma consulta pero contaban cosas distintas: N es
      // raciones y la tarjeta cuenta días. Ahora ambas nombran su
      // unidad, así que ya no se contradicen.
      const raciones = metricasConciliacion.pendientesJustificar;
      const dias = metricasConciliacion.diasConDescuadre.length;
      lista.push({
        id: "descuadres",
        texto:
          raciones === 1
            ? "Justificar 1 ración con diferencia."
            : `Justificar ${raciones} raciones con diferencia, de ${dias} ${dias === 1 ? "día" : "días"}.`,
        boton: "Revisar",
        onClick: onIrAConciliacion
      });
    }

    if (empresasOrdenadas.length > 0 && onIrAEmpresas) {
      lista.push({
        id: "prefactura",
        texto: "Preparar cuenta mensual para empresas.",
        boton: "Abrir",
        onClick: onIrAEmpresas
      });
    }

    if (interruptores.recetasHabilitado && onIrACostos && lista.length < 3) {
      lista.push({
        id: "stock",
        texto: "Revisar despensa y recetas.",
        boton: "Ver stock",
        onClick: onIrACostos
      });
    }

    return lista.slice(0, 3);
  }, [
    metricasConciliacion.pendientesJustificar,
    interruptores.recetasHabilitado,
    empresasOrdenadas.length,
    onIrAConciliacion,
    onIrACostos,
    onIrAEmpresas
  ]);

  const semMes = SEMAFORO_UI[vigencia.esProvisional ? "gris" : margenAvanzado.estadoSemaforoReal];
  const hayDatosMes =
    margenAvanzado.ingresosDevengadosTotal > 0 || margenAvanzado.costoRealTotal > 0;

  if (vistaDetalleCostos) {
    return (
      <>
        <DetalleCostosAdmin
          margenAvanzado={margenAvanzado}
          metricasCapaA={metricasMargen}
          vigencia={vigencia}
          recetasHabilitado={interruptores.recetasHabilitado}
          conteoHabilitado={conteoHabilitado}
          onVolver={() => setVistaDetalleCostos(false)}
          onAbrirCompraConRendimiento={() => abrirModalCompra(true)}
          onIrAConteo={onIrAConteo}
          onConfigurarListaConteo={() => setMostrarConfigConteo(true)}
        />
        {mostrarModalCompra && (
          <RegistrarCompraModal
            usuarioId={usuarioId}
            enfocarRendimiento={enfocarRendimientoCompra}
            onCerrar={() => setMostrarModalCompra(false)}
            onCompraGuardada={(avisos?: string[]) => {
              setMostrarModalCompra(false);
              setAvisoCompra(true);
              setAvisosUnidad(avisos ?? []);
              setTimeout(() => setAvisoCompra(false), 5000);
            }}
          />
        )}
        {mostrarConfigConteo && (
          <ConfigurarConteoModal
            usuarioId={usuarioId}
            onCerrar={() => setMostrarConfigConteo(false)}
          />
        )}
      </>
    );
  }

  return (
    <div className="ui-operativa mx-auto flex w-full max-w-2xl flex-col gap-4 animate-fadeIn pb-12">
      {avisoCompra && (
        <AvisoInterfaz tono="exito">Compra anotada en este celular.</AvisoInterfaz>
      )}
      {avisosUnidad.map((aviso) => (
        <AvisoInterfaz key={aviso} tono="informacion">
          {aviso}
        </AvisoInterfaz>
      ))}

      {/* Cabecera compacta + Frase de resumen en lenguaje simple */}
      <div className="rounded-3xl border border-brand-border/80 bg-brand-card p-5 shadow-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-black text-brand-ink">Resumen del mes</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMostrarConfigUmbrales(true)}
              className="flex min-h-10 items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-bold text-brand-ink hover:bg-brand-sand active:scale-95"
            >
              <IconFilter className="h-4 w-4 text-brand-terracotta-deep" />
              <span>Metas</span>
            </button>
            {onAbrirGestionCuentas && (
              <button
                type="button"
                onClick={onAbrirGestionCuentas}
                className="flex min-h-10 items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-bold text-brand-ink hover:bg-brand-sand active:scale-95"
              >
                <IconUser className="h-4 w-4 text-brand-terracotta-deep" />
                <span>Usuarios</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => abrirModalCompra(false)}
              className="flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-terracotta-deep px-3.5 py-2 text-xs font-bold text-white shadow-brand active:scale-95"
            >
              <IconPlus className="h-4 w-4" />
              <span>Anotar compra</span>
            </button>
          </div>
        </div>

        {/* Frase resumen arriba */}
        <div className="rounded-2xl bg-brand-sand-deep/60 p-3.5 text-sm leading-snug text-brand-ink space-y-1">
          {cargando ? (
            <p className="font-semibold text-brand-ink/75">Cargando datos del mes...</p>
          ) : hayDatosMes ? (
            <p className="font-semibold">
              {semMes.frase} Hasta hoy te ha dejado{" "}
              <strong className="font-black">
                {formatoPesos(margenAvanzado.margenRealMonto)}
              </strong>
              .
            </p>
          ) : (
            <p className="font-semibold">Recién empieza el mes, sin movimientos aún.</p>
          )}
          {!cargando && (
            <p className="text-xs font-bold text-stone-700" data-testid="resumen-vigencia-costos">
              {vigencia.etiquetaFechaAlDia}
              {vigencia.esProvisional ? " · Provisional" : ""}
            </p>
          )}
          {!cargando && (
            <p className="text-xs text-brand-ink/80">
              {metricasConciliacion.pendientesJustificar > 0
                ? `Hay ${metricasConciliacion.pendientesJustificar} raciones con diferencia por justificar, repartidas en ${metricasConciliacion.diasConDescuadre.length} ${metricasConciliacion.diasConDescuadre.length === 1 ? "día" : "días"}.`
                : "No tienes diferencias por justificar."}
            </p>
          )}
        </div>

        {/* Recordatorio de compras o botón "Esta semana no hubo compras" */}
        {vigencia.mostrarRecordatorio && (
          <div className="rounded-2xl border border-stone-300 bg-stone-100/90 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <p className="text-xs sm:text-sm font-black text-stone-800">
              {vigencia.mensajeRecordatorio}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <BotonSinComprasSemana usuarioId={usuarioId} vigencia={vigencia} />
            </div>
          </div>
        )}

        {/* Alerta objetiva independiente si se sirvió más de lo comprado */}
        {hayConsumoSobreCompras && (
          <div
            role="alert"
            data-testid="alerta-stock-negativo-resumen"
            className="rounded-2xl border border-orange-300 bg-orange-50 p-3.5 flex items-start gap-2.5 text-xs sm:text-sm text-orange-950"
          >
            <IconAlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-orange-700" />
            <div className="space-y-0.5">
              <p className="font-black">Se sirvió más de lo que se registró como comprado</p>
              <p className="text-orange-950/90">
                Anota las compras pendientes con su fecha real para mantener el stock al día.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* BLOQUE 1: Qué hacer hoy (máximo 3 tareas con un botón cada una) */}
      <section id="tour-tareas-hoy" className="rounded-3xl border border-brand-border/80 bg-brand-card p-5 shadow-card space-y-3">
        <h3 className="font-display text-base font-black text-brand-ink">Qué hacer hoy</h3>
        {tareasHoy.length === 0 ? (
          <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-sm font-semibold text-emerald-900">
            <IconCheckCircle className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>Todo al día por hoy.</span>
          </div>
        ) : (
          <div className="space-y-2">
            {tareasHoy.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-brand-border/60 bg-white p-3"
              >
                <span className="text-sm font-semibold text-brand-ink">{t.texto}</span>
                <button
                  type="button"
                  onClick={t.onClick}
                  className="min-h-10 shrink-0 rounded-xl bg-brand-terracotta-deep px-3.5 py-2 text-xs font-bold text-white active:scale-95"
                >
                  {t.boton}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* BLOQUE 2: ¿Cómo va el mes? (fuente única: margenContratos.ts) */}
      <section id="tour-chart-tacometro" className={`rounded-3xl border bg-brand-card p-5 shadow-card space-y-3 ${semMes.borde}`}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-black text-brand-ink">¿Cómo va el mes?</h3>
          {hayDatosMes && (
            <span className={`rounded-full border px-3 py-1 text-xs font-black ${semMes.badge}`}>
              {semMes.palabra}
            </span>
          )}
        </div>

        {hayDatosMes ? (
          <>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span
                className="font-display text-3xl font-black text-brand-ink"
                data-testid="resumen-margen-real"
              >
                {formatoPesos(margenAvanzado.margenRealMonto)}
              </span>
              <span className={`font-display text-base font-black ${semMes.texto}`}>
                {margenAvanzado.margenRealPct}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-2xl bg-brand-sand-deep/60 p-3">
                <span className="block font-semibold text-brand-ink/75">Cobrado hasta hoy</span>
                <span
                  className="mt-0.5 block font-display text-base font-black text-brand-ink"
                  data-testid="resumen-ingresos-real"
                >
                  {formatoPesos(margenAvanzado.ingresosDevengadosTotal)}
                </span>
              </div>
              <div className="rounded-2xl bg-brand-sand-deep/60 p-3">
                <span className="block font-semibold text-brand-ink/75">Gastado hasta hoy</span>
                <span
                  className="mt-0.5 block font-display text-base font-black text-brand-terracotta-deep"
                  data-testid="resumen-costo-real"
                >
                  {formatoPesos(margenAvanzado.costoRealTotal)}
                </span>
              </div>
            </div>

            {!vigencia.esProvisional &&
              (margenAvanzado.estadoSemaforoReal === "amarillo" ||
                margenAvanzado.estadoSemaforoReal === "rojo") && (
                <p
                  data-testid="recomendacion-margen-resumen"
                  className={`rounded-2xl border p-3 text-xs sm:text-sm font-semibold leading-snug ${semMes.badge}`}
                >
                  {generarRecomendacionMargen({
                    margenPorcentaje: margenAvanzado.margenRealPct,
                    costoDiarioTrabajador: margenAvanzado.costoDiarioPorPersona,
                    tarifaMinimaSugerida: margenAvanzado.tarifaMinimaSugerida
                  })}
                </p>
              )}
          </>
        ) : (
          <p className="text-sm text-brand-ink/75">Aún no hay movimientos este mes.</p>
        )}
      </section>

      {/* BLOQUE 3: Empresas (ordenadas por ganancia, toque abre detalle) */}
      <section id="tour-chart-raciones" className="rounded-3xl border border-brand-border/80 bg-brand-card p-5 shadow-card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <IconBriefcase className="h-4 w-4 text-brand-terracotta-deep" />
            <h3 className="font-display text-base font-black text-brand-ink">Empresas</h3>
          </div>
          <span className="text-xs text-brand-ink/70">Toca una para ver detalle</span>
        </div>

        {empresasOrdenadas.length === 0 ? (
          <p className="text-sm text-brand-ink/75">Sin contratos activos este mes.</p>
        ) : (
          <div className="space-y-2">
            {empresasOrdenadas.map((c) => {
              const sem = SEMAFORO_UI[c.estadoSemaforo];
              return (
                <button
                  key={c.contratoId}
                  type="button"
                  onClick={() => setContratoSeleccionado(c)}
                  className="flex w-full min-h-14 items-center justify-between gap-3 rounded-2xl border border-brand-border/70 bg-white px-4 py-3 text-left transition hover:bg-brand-sand/50 active:scale-[0.99]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-black text-brand-ink">
                      {c.razonSocial}
                    </p>
                    <p className="text-xs text-brand-ink/75">
                      {c.headcount} personas · ${c.tarifaConvenida.toLocaleString("es-CL")}/día
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <p className="font-display text-sm font-black text-brand-ink">
                        {formatoPesos(c.margenMonto)}
                      </p>
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-black ${sem.badge}`}
                      >
                        {sem.palabra}
                      </span>
                    </div>
                    <IconChevronRight className="h-4 w-4 text-brand-ink/60" />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {margenAvanzado.turistas.nochesHastaHoy > 0 && (
          <p className="pt-1 text-xs text-brand-ink/75 border-t border-brand-border/50">
            Turistas: <strong>{formatoPesos(margenAvanzado.turistas.ingresoDevengado)}</strong> (solo
            noches, sin comidas).
          </p>
        )}
      </section>

      {/* BLOQUE 4: Se acaba pronto (solo monta queries de stock si recetas está activo) */}
      {interruptores.recetasHabilitado && (
        <BloqueSeAcabaPronto onIrACostos={onIrACostos} />
      )}

      {/* BLOQUE 5 compacto: Conciliación y Ocupación */}
      <section className="grid grid-cols-2 gap-3">
        <button
          id="tour-kpi-conciliacion"
          type="button"
          onClick={() => setKpiModalAbierto("conciliacion")}
          className="flex flex-col justify-between rounded-3xl border border-brand-border/80 bg-brand-card p-4 text-left shadow-card hover:bg-brand-sand/40 active:scale-[0.99]"
        >
          <span className="text-xs font-bold uppercase tracking-wide text-brand-ink/75">
            Conciliación
          </span>
          {/*
            P-10: esta tarjeta mostraba siempre los días SIN diferencias
            y el texto "Sin diferencias este mes", aunque arriba hubiera
            un aviso de diferencias por justificar. Leído de corrido, el
            panel se contradecía. Ahora, si hay días con diferencia, la
            tarjeta muestra esos y lo dice. La buena noticia solo aparece
            cuando de verdad no hay nada pendiente.
          */}
          {metricasConciliacion.diasConDescuadre.length > 0 ? (
            <>
              <p className="mt-1.5 font-display text-xl font-black text-brand-ink">
                {metricasConciliacion.diasConDescuadre.length}{" "}
                {metricasConciliacion.diasConDescuadre.length === 1 ? "día" : "días"}
              </p>
              <p className="mt-0.5 text-xs text-brand-ink/75">
                Con diferencias por justificar. {metricasConciliacion.diasSinDiferencias} sin diferencias.
              </p>
            </>
          ) : (
            <>
              <p className="mt-1.5 font-display text-xl font-black text-brand-ink">
                {metricasConciliacion.diasSinDiferencias} días
              </p>
              <p className="mt-0.5 text-xs text-brand-ink/75">Sin diferencias este mes.</p>
            </>
          )}
        </button>

        <button
          id="tour-kpi-ocupacion"
          type="button"
          onClick={onIrACalendario}
          className="flex flex-col justify-between rounded-3xl border border-brand-border/80 bg-brand-card p-4 text-left shadow-card hover:bg-brand-sand/40 active:scale-[0.99]"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-brand-ink/75">
              Ocupación
            </span>
            <IconBed className="h-4 w-4 text-brand-terracotta-deep" />
          </div>
          <p className="mt-1.5 font-display text-xl font-black text-brand-ink">
            {metricasOcupacion.ocupadas} de {metricasOcupacion.totalHabitaciones} piezas
          </p>
          <span className="mt-0.5 text-xs font-bold text-brand-terracotta-deep">
            Ver calendario →
          </span>
        </button>
      </section>

      {/* Botón único hacia pantalla secundaria con todo lo técnico */}
      <button
        type="button"
        onClick={() => setVistaDetalleCostos(true)}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-brand-border bg-white px-4 py-3 text-sm font-black text-brand-ink shadow-sm hover:bg-brand-sand active:scale-[0.99]"
      >
        <IconChartBar className="h-4 w-4 text-brand-terracotta-deep" />
        <span>Ver detalle de costos</span>
      </button>

      {/* HU-37: Modal guía contextual al tocar la tarjeta de Conciliación */}
      <ModalPlanAccionKpi
        abierto={kpiModalAbierto !== null}
        tipoKpi={kpiModalAbierto}
        onCerrar={() => setKpiModalAbierto(null)}
        metricasMargen={{
          margenPorcentaje: margenAvanzado.margenRealPct,
          margenNetoMonto: margenAvanzado.margenRealMonto,
          estadoSemaforo:
            margenAvanzado.estadoSemaforoReal === "gris"
              ? "amarillo"
              : margenAvanzado.estadoSemaforoReal,
          ingresosTotales: metricasMargen.ingresosTotales,
          costosTotales: metricasMargen.costosTotales,
          comprasALaFecha: metricasMargen.comprasALaFecha,
          costoDiarioTrabajador: margenAvanzado.costoDiarioPorPersona,
          tarifaMinimaSugerida: margenAvanzado.tarifaMinimaSugerida,
          ingresosDevengados: margenAvanzado.ingresosDevengadosTotal,
          costoRealALaFecha: margenAvanzado.costoRealTotal,
          margenRealMonto: margenAvanzado.margenRealMonto,
          margenRealPorcentaje: margenAvanzado.margenRealPct,
          margenRealDisponible: hayDatosMes
        }}
        metricasConciliacion={metricasConciliacion}
        metricasOcupacion={metricasOcupacion}
        onIrACostos={onIrACostos}
        onIrAConciliacion={onIrAConciliacion}
        onIrAEmpresas={onIrAEmpresas}
        onIrACalendario={onIrACalendario}
        onAbrirRegistrarCompra={() => abrirModalCompra(false)}
      />

      {/* Modal de detalle al tocar una empresa */}
      {contratoSeleccionado && (
        <Dialogo
          titulo={contratoSeleccionado.razonSocial}
          onCerrar={() => setContratoSeleccionado(null)}
          className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-brand-border bg-brand-card p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-black text-brand-ink">
                  {contratoSeleccionado.razonSocial}
                </h3>
                <p className="text-xs text-brand-ink/75">
                  {contratoSeleccionado.headcount} personas · $
                  {contratoSeleccionado.tarifaConvenida.toLocaleString("es-CL")}/día ·{" "}
                  {contratoSeleccionado.diasActivosHastaHoy} días
                </p>
              </div>
              <button
                type="button"
                onClick={() => setContratoSeleccionado(null)}
                aria-label="Cerrar detalle de empresa"
                className="rounded-xl p-2 text-brand-ink/75 hover:bg-brand-sand"
              >
                <IconClose className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-2xl bg-brand-sand-deep/60 p-3">
                <span className="block text-brand-ink/75">Corresponde cobrar</span>
                <strong className="font-display text-base font-black text-brand-ink">
                  {formatoPesos(contratoSeleccionado.ingresoDevengado)}
                </strong>
              </div>
              <div className="rounded-2xl bg-brand-sand-deep/60 p-3">
                <span className="block text-brand-ink/75">Costo de comidas y gastos</span>
                <strong className="font-display text-base font-black text-brand-ink">
                  {formatoPesos(contratoSeleccionado.costoTotal)}
                </strong>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950">
              <span>Ingreso por contratados que no consumieron</span>
              <strong className="font-black">
                {formatoPesos(contratoSeleccionado.ingresoPorNoConsumidos)}
              </strong>
            </div>

            {contratoSeleccionado.tarifaBajoMinimo && (
              <div className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950">
                <IconAlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  Tarifa bajo el mínimo sugerido ($
                  {margenAvanzado.tarifaMinimaSugerida.toLocaleString("es-CL")}/día).
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setContratoSeleccionado(null)}
              className="min-h-11 w-full rounded-xl bg-brand-terracotta-deep py-2.5 text-sm font-bold text-white"
            >
              Cerrar
            </button>
          </div>
        </Dialogo>
      )}

      {mostrarModalCompra && (
        <RegistrarCompraModal
          usuarioId={usuarioId}
          enfocarRendimiento={enfocarRendimientoCompra}
          onCerrar={() => setMostrarModalCompra(false)}
          onCompraGuardada={(avisos?: string[]) => {
            setMostrarModalCompra(false);
            setAvisoCompra(true);
            setAvisosUnidad(avisos ?? []);
            setTimeout(() => setAvisoCompra(false), 5000);
          }}
        />
      )}

      {mostrarConfigUmbrales && (
        <ConfigUmbralesCostosModal onCerrar={() => setMostrarConfigUmbrales(false)} />
      )}
    </div>
  );
}

/**
 * Bloque 4 desacoplado: solo ejecuta `useStockInsumos()` cuando recetas está
 * habilitado, para no recargar el hilo SQLite WASM del Resumen del mes.
 */
function BloqueSeAcabaPronto({ onIrACostos }: { onIrACostos?: () => void }) {
  const resumenStock = useStockInsumos(30);
  const insumosUrgentes = useMemo(
    () =>
      resumenStock.filas.filter(
        (i) => i.sugerirRevisarReceta || (i.coberturaDias !== null && i.coberturaDias <= 3)
      ),
    [resumenStock.filas]
  );

  if (insumosUrgentes.length === 0) return null;

  return (
    <section className="rounded-3xl border border-amber-300 bg-amber-50/70 p-5 shadow-card space-y-3">
      <div className="flex items-center gap-2">
        <IconAlertTriangle className="h-4 w-4 text-amber-800" />
        <h3 className="font-display text-base font-black text-amber-950">Se acaba pronto</h3>
      </div>
      <div className="space-y-2">
        {insumosUrgentes.slice(0, 5).map((item) => (
          <button
            key={item.insumoId}
            type="button"
            onClick={onIrACostos}
            className="flex w-full min-h-12 items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-white px-3.5 py-2.5 text-left active:scale-[0.99]"
          >
            <span className="font-bold text-sm text-brand-ink">{item.nombre}</span>
            <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-black text-amber-950">
              {item.sugerirRevisarReceta
                ? "Revisar receta"
                : `Quedan ~${item.coberturaDias} días`}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
