import type { ResultadoMargenAvanzado, NivelConfiabilidadMargen } from "../../features/costos/margenContratos";
import type { MetricasMargen, EstadoSemaforoMargen } from "../../features/costos/types";
import type { EstadoVigenciaCostos } from "../../features/costos/vigenciaCostos";
import { useStockInsumos } from "../../features/costos/useStockInsumos";
import { TarjetaCostoRacion } from "./TarjetaCostoRacion";
import { TarjetaDespensaEstimada } from "./TarjetaDespensaEstimada";
import { TarjetaTarifaSugerida } from "./TarjetaTarifaSugerida";
import { TarjetaCostoRealMedido } from "./TarjetaCostoRealMedido";
import { BotonExplicacion } from "../../components/BotonExplicacion";
import { IconAlertTriangle, IconChartBar } from "../../components/Icons";

interface DetalleCostosAdminProps {
  margenAvanzado: ResultadoMargenAvanzado;
  metricasCapaA: MetricasMargen;
  vigencia?: EstadoVigenciaCostos;
  recetasHabilitado: boolean;
  conteoHabilitado: boolean;
  onVolver: () => void;
  onAbrirCompraConRendimiento: () => void;
  onIrAConteo?: () => void;
  onConfigurarListaConteo: () => void;
}

const ESTILO_SEMAFORO: Record<EstadoSemaforoMargen, { badge: string; palabra: string }> = {
  verde: { badge: "bg-emerald-100 text-emerald-900 border-emerald-300", palabra: "Bien" },
  amarillo: { badge: "bg-amber-100 text-amber-900 border-amber-300", palabra: "Justa" },
  rojo: { badge: "bg-red-100 text-red-900 border-red-300", palabra: "Mal" },
  gris: { badge: "bg-stone-200 text-stone-800 border-stone-400", palabra: "Provisional" }
};

const ESTILO_CONFIABILIDAD: Record<NivelConfiabilidadMargen, { badge: string; label: string }> = {
  alta: { badge: "bg-emerald-100 text-emerald-900 border-emerald-300", label: "Confiabilidad Alta" },
  media: { badge: "bg-amber-100 text-amber-900 border-amber-300", label: "Confiabilidad Media" },
  parcial: { badge: "bg-orange-100 text-orange-950 border-orange-300", label: "Confiabilidad Parcial" }
};

function formatoPesos(valor: number): string {
  const signo = valor < 0 ? "-" : "";
  return `${signo}$${Math.abs(Math.round(valor)).toLocaleString("es-CL")}`;
}

/**
 * Pantalla secundaria "Ver detalle de costos" (solo Administradora).
 * Concentra todo el detalle técnico (proyección, tarifa mínima, confiabilidad,
 * desglose por método, costo por ración, despensa Capa A, conteo/calibración y varianza)
 * usando la misma fuente única de verdad (`margenAvanzado`) que el Resumen del mes.
 */
export function DetalleCostosAdmin({
  margenAvanzado,
  metricasCapaA,
  vigencia,
  recetasHabilitado,
  conteoHabilitado,
  onVolver,
  onAbrirCompraConRendimiento,
  onIrAConteo,
  onConfigurarListaConteo
}: DetalleCostosAdminProps) {
  const esProvisional = Boolean(vigencia?.esProvisional);
  const semReal = ESTILO_SEMAFORO[esProvisional ? "gris" : margenAvanzado.estadoSemaforoReal];
  const semProy = ESTILO_SEMAFORO[esProvisional ? "gris" : margenAvanzado.estadoSemaforoProyectado];
  const badgeConf = ESTILO_CONFIABILIDAD[margenAvanzado.confiabilidad];

  return (
    <div className="ui-operativa mx-auto flex w-full max-w-5xl flex-col gap-5 animate-fadeIn pb-12">
      {/* Cabecera con botón volver */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-border/80 bg-brand-card p-4 shadow-card">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onVolver}
            className="min-h-11 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-sm font-bold text-brand-ink hover:bg-brand-sand active:scale-95"
          >
            ← Volver al resumen
          </button>
          <div>
            <h2 className="font-display text-lg font-black text-brand-ink leading-tight">
              Detalle de costos y proyección
            </h2>
            <p className="text-xs text-brand-ink/75">
              {vigencia?.etiquetaFechaAlDia ?? "Cifras técnicas calculadas desde la misma fuente del resumen."}
            </p>
          </div>
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs font-black ${badgeConf.badge}`}>
          {badgeConf.label}
        </span>
      </div>

      {/* 1. Real a la fecha vs Proyección del mes (misma fuente margenContratos.ts) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-3xl border border-brand-border/80 bg-brand-card p-5 shadow-card space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/80">
              Ganancia real a la fecha
            </span>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-black ${semReal.badge}`}>
              {semReal.palabra} · {margenAvanzado.margenRealPct}%
            </span>
          </div>
          <p className="font-display text-2xl font-black text-brand-ink" data-testid="detalle-margen-real">
            {formatoPesos(margenAvanzado.margenRealMonto)}
          </p>
          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            <div className="rounded-xl bg-brand-sand-deep/60 p-2.5">
              <span className="block text-brand-ink/75">Ingresos devengados</span>
              <strong className="font-display text-sm font-black text-brand-ink" data-testid="detalle-ingresos-real">
                {formatoPesos(margenAvanzado.ingresosDevengadosTotal)}
              </strong>
            </div>
            <div className="rounded-xl bg-brand-sand-deep/60 p-2.5">
              <span className="block text-brand-ink/75">Costo real total</span>
              <strong className="font-display text-sm font-black text-brand-ink" data-testid="detalle-costo-real">
                {formatoPesos(margenAvanzado.costoRealTotal)}
              </strong>
            </div>
          </div>
          <p className="text-xs text-brand-ink/75">
            Incluye {formatoPesos(margenAvanzado.costosIndirectosReal)} de indirectos (gas, aseo y
            otros) cargados completos.
          </p>
        </div>

        <div className="rounded-3xl border border-brand-border/80 bg-brand-card p-5 shadow-card space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/80">
              Proyección del mes completo
            </span>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-black ${semProy.badge}`}>
              {semProy.palabra} · {margenAvanzado.margenProyectadoPct}%
            </span>
          </div>
          <p className="font-display text-2xl font-black text-brand-ink" data-testid="detalle-margen-proyectado">
            {formatoPesos(margenAvanzado.margenProyectadoMonto)}
          </p>
          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            <div className="rounded-xl bg-brand-sand-deep/60 p-2.5">
              <span className="block text-brand-ink/75">Ingresos del mes</span>
              <strong className="font-display text-sm font-black text-brand-ink">
                {formatoPesos(margenAvanzado.ingresosProyectadosMes)}
              </strong>
            </div>
            <div className="rounded-xl bg-brand-sand-deep/60 p-2.5">
              <span className="block text-brand-ink/75">Costo proyectado</span>
              <strong className="font-display text-sm font-black text-brand-ink">
                {formatoPesos(margenAvanzado.costoProyectadoMes)}
              </strong>
            </div>
          </div>
          <p className="text-xs text-brand-ink/75">
            Indirectos prorrateados por persona-día:{" "}
            {formatoPesos(margenAvanzado.costosIndirectosProyectados)}.
          </p>
        </div>
      </div>

      {/* 2. Confiabilidad y desglose de método de valorización */}
      <div className="rounded-3xl border border-brand-border/80 bg-brand-card p-5 shadow-card space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <IconChartBar className="h-4 w-4 text-brand-terracotta-deep" />
            <h3 className="font-display text-base font-black text-brand-ink">
              Confiabilidad y método de cálculo
            </h3>
            <BotonExplicacion
              titulo="Cómo se valorizan las raciones"
              queEs="Cada ración servida busca primero el costo de su receta vigente; si no tiene, usa el rendimiento declarado en compras (Capa A) o el supuesto diario de Metas."
              comoSeUsa="Los costos usan el PMP vigente hoy (no el histórico diario). Las metas de colores se editan en el botón Metas."
              ejemplo="Con más recetas cargadas y conteos semanales al día, la insignia sube a Alta."
            />
          </div>
          <span className="text-xs font-bold text-brand-ink/80">
            {margenAvanzado.desgloseMetodos.etiquetaResumen}
          </span>
        </div>
        <p className="text-xs text-brand-ink/80">{margenAvanzado.motivoConfiabilidad}</p>
        {margenAvanzado.desgloseMetodos.insumosSinPrecioEnRecetas.length > 0 && (
          <p className="text-xs font-semibold text-amber-900">
            Insumos en recetas sin precio registrado:{" "}
            {margenAvanzado.desgloseMetodos.insumosSinPrecioEnRecetas.join(", ")}.
          </p>
        )}
      </div>

      {/* 3. Tarifa mínima sugerida (proyectada de Fase 4; oculta si Provisional) */}
      <TarjetaTarifaSugerida
        margenAvanzado={margenAvanzado}
        esProvisional={esProvisional}
        etiquetaFechaAlDia={vigencia?.etiquetaFechaAlDia}
        onAnotarCompra={onAbrirCompraConRendimiento}
      />

      {/* 4. Costo por ración y Despensa estimada (Capa A, sin negativos) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <TarjetaCostoRacion
          metricas={metricasCapaA}
          onAbrirCompraConRendimiento={onAbrirCompraConRendimiento}
        />
        <TarjetaDespensaEstimada metricas={metricasCapaA} />
      </div>

      {/* 5. Conteo semanal y calibración (si está habilitado) */}
      {conteoHabilitado && (
        <TarjetaCostoRealMedido
          costoPorRacionEstimado={metricasCapaA.costoPorRacion}
          onIrAConteo={onIrAConteo}
          onConfigurarLista={onConfigurarListaConteo}
        />
      )}

      {/* 6. Varianza por producto (solo monta queries si recetas está habilitado) */}
      {recetasHabilitado && <SeccionVarianzaDetalle />}
    </div>
  );
}

function SeccionVarianzaDetalle() {
  const resumenStock = useStockInsumos(30);
  const insumosConVarianza = resumenStock.filas.filter((i) => i.varianzaActual !== null);

  return (
    <div className="rounded-3xl border border-brand-border/80 bg-brand-card p-5 shadow-card space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-base font-black text-brand-ink">
          Varianza por insumo entre conteos
        </h3>
        <span className="text-xs font-semibold text-brand-ink/75">
          Cobertura recetas: {resumenStock.resumenConsumo.porcentajeCoberturaRecetas}%
        </span>
      </div>
      {insumosConVarianza.length === 0 ? (
        <p className="text-xs text-brand-ink/75">
          Aún no hay 2 conteos consecutivos de un mismo insumo para comparar consumo real contra
          teórico.
        </p>
      ) : (
        <div className="space-y-2">
          {insumosConVarianza.map((item) => {
            const v = item.varianzaActual!;
            return (
              <div
                key={item.insumoId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand-border/70 bg-white p-3 text-xs"
              >
                <div>
                  <p className="font-bold text-brand-ink">{item.nombre}</p>
                  <p className="text-brand-ink/75">
                    {v.varianzaPct !== null
                      ? `Diferencia: ${v.varianzaPct > 0 ? "+" : ""}${v.varianzaPct}% (${formatoPesos(v.varianzaPesos)})`
                      : `Sin base de comparación (${formatoPesos(v.varianzaPesos)})`}
                  </p>
                  {item.sugerirRevisarReceta && (
                    <p className="mt-0.5 flex items-center gap-1 font-bold text-red-700">
                      <IconAlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Revisar receta de {item.platosRelacionados[0]?.nombre ?? item.nombre}
                      </span>
                    </p>
                  )}
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-black ${
                    v.estado === "rojo"
                      ? "bg-red-100 text-red-900 border-red-300"
                      : v.estado === "amarillo"
                        ? "bg-amber-100 text-amber-900 border-amber-300"
                        : v.estado === "parcial"
                          ? "bg-orange-100 text-orange-950 border-orange-300"
                          : "bg-emerald-100 text-emerald-900 border-emerald-300"
                  }`}
                >
                  {v.estado === "rojo"
                    ? "Alta"
                    : v.estado === "amarillo"
                      ? "Revisar"
                      : v.estado === "parcial"
                        ? "Parcial"
                        : "Normal"}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
