import { FormEvent, useEffect, useState } from "react";
import { Dialogo } from "../../components/Dialogo";
import { AvisoInterfaz, describirErrorUi } from "../../components/MensajeInterfaz";
import { IconCheck, IconClose, IconFilter } from "../../components/Icons";
import {
  UMBRALES_COSTOS_DEFAULT,
  UmbralesCostos,
  useInterruptoresCostos,
  useUmbralesCostos,
  type NombreInterruptor
} from "../../features/costos/useUmbralesCostos";

interface ConfigUmbralesCostosModalProps {
  onCerrar: () => void;
}

export function ConfigUmbralesCostosModal({ onCerrar }: ConfigUmbralesCostosModalProps) {
  const { umbrales, guardar, restaurarDefectos } = useUmbralesCostos();
  const { interruptores, cambiarInterruptor } = useInterruptoresCostos();

  const [form, setForm] = useState<UmbralesCostos>(umbrales);
  const [guardando, setGuardando] = useState(false);
  const [cambiandoFlag, setCambiandoFlag] = useState<NombreInterruptor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);

  const serializado = JSON.stringify(umbrales);
  useEffect(() => {
    setForm(JSON.parse(serializado));
  }, [serializado]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setExito(null);
    setGuardando(true);
    try {
      await guardar(form);
      setExito("Listo, tus metas quedaron guardadas.");
    } catch (err) {
      setError(
        describirErrorUi(err instanceof Error ? err.message : "No se pudieron guardar las metas.")
      );
    } finally {
      setGuardando(false);
    }
  }

  async function handleRestaurar() {
    setError(null);
    setExito(null);
    setGuardando(true);
    try {
      await restaurarDefectos();
      setExito("Se volvieron a poner los valores iniciales.");
    } catch (err) {
      setError(
        describirErrorUi(
          err instanceof Error ? err.message : "No se pudieron restaurar los valores iniciales."
        )
      );
    } finally {
      setGuardando(false);
    }
  }

  async function handleToggle(campo: NombreInterruptor, valorActual: boolean) {
    setError(null);
    setExito(null);
    setCambiandoFlag(campo);
    try {
      await cambiarInterruptor(campo, !valorActual);
      setExito("Cambio guardado.");
    } catch (err) {
      setError(
        describirErrorUi(err instanceof Error ? err.message : "No se pudo guardar el cambio.")
      );
    } finally {
      setCambiandoFlag(null);
    }
  }

  return (
    <Dialogo
      titulo="Metas de ganancia y avisos"
      onCerrar={onCerrar}
      className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-4 backdrop-blur-sm overflow-y-auto"
    >
      <div className="relative w-full max-w-xl rounded-3xl border border-brand-border/80 bg-brand-card p-5 sm:p-6 shadow-2xl my-6 space-y-5">
        {/* Cabecera clara */}
        <div className="flex items-start justify-between gap-3 border-b border-brand-border/60 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sand-deep border border-brand-border text-brand-terracotta-deep">
              <IconFilter className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-lg sm:text-xl font-black text-brand-ink leading-tight">
                Metas de ganancia y avisos
              </h3>
              <p className="text-xs sm:text-sm text-brand-ink/80">
                Solo lo ves tú en tu celular. La Encargada no ve estos números.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar diálogo"
            className="rounded-xl p-2 text-brand-ink/80 hover:bg-brand-sand-deep hover:text-brand-ink"
          >
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        {exito && <AvisoInterfaz tono="exito">{exito}</AvisoInterfaz>}
        {error && <AvisoInterfaz tono="error">{error}</AvisoInterfaz>}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3 text-xs leading-relaxed text-amber-950">
            Estos números son valores iniciales (<strong>Por validar con la Administradora</strong>).
            Cámbialos cuando quieras según la realidad de la pensión.
          </div>

          {/* Bloque 1: Semáforo de ganancia */}
          <div className="space-y-3 rounded-2xl border border-brand-border/70 bg-white p-4">
            <h4 className="font-display text-sm font-black text-brand-ink">
              1. Semáforo de ganancia del mes
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <CampoNumero
                id="cfg-margen-objetivo"
                label="Ganancia buena (verde) desde (%)"
                subtitulo={`Valor inicial: ${UMBRALES_COSTOS_DEFAULT.margenObjetivoPct}% (confirmar con la Administradora)`}
                value={form.margenObjetivoPct}
                onChange={(v) => setForm((f) => ({ ...f, margenObjetivoPct: v }))}
                min={1}
                max={99}
              />
              <CampoNumero
                id="cfg-margen-rojo"
                label="Avisar en rojo si baja de (%)"
                subtitulo={`Valor inicial: ${UMBRALES_COSTOS_DEFAULT.margenRojoPct}% (confirmar con la Administradora)`}
                value={form.margenRojoPct}
                onChange={(v) => setForm((f) => ({ ...f, margenRojoPct: v }))}
                min={0}
                max={98}
              />
              <div className="sm:col-span-2">
                <CampoNumero
                  id="cfg-supuesto-costo"
                  label="Gasto diario por persona de referencia ($ CLP)"
                  subtitulo={`Solo se usa a principio de mes cuando aún no hay compras anotadas. Valor inicial: $${UMBRALES_COSTOS_DEFAULT.supuestoCostoDiario.toLocaleString("es-CL")} (confirmar con la Administradora)`}
                  value={form.supuestoCostoDiario}
                  onChange={(v) => setForm((f) => ({ ...f, supuestoCostoDiario: v }))}
                  min={100}
                  max={500000}
                  step={500}
                />
              </div>
            </div>
          </div>

          {/* Bloque 2: Despensa y conteo */}
          <div className="space-y-3 rounded-2xl border border-brand-border/70 bg-white p-4">
            <h4 className="font-display text-sm font-black text-brand-ink">
              2. Avisos de despensa y conteo semanal
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <CampoNumero
                id="cfg-varianza-aceptable"
                label="Diferencia normal al contar (%)"
                subtitulo={`Hasta aquí está todo bien. Valor inicial: ${UMBRALES_COSTOS_DEFAULT.varianzaAceptablePct}% (confirmar con la Administradora)`}
                value={form.varianzaAceptablePct}
                onChange={(v) => setForm((f) => ({ ...f, varianzaAceptablePct: v }))}
                min={0}
                max={98}
              />
              <CampoNumero
                id="cfg-varianza-alerta"
                label="Avisar diferencia grande sobre (%)"
                subtitulo={`Para revisar mermas o platos sin anotar. Valor inicial: ${UMBRALES_COSTOS_DEFAULT.varianzaAlertaPct}% (confirmar con la Administradora)`}
                value={form.varianzaAlertaPct}
                onChange={(v) => setForm((f) => ({ ...f, varianzaAlertaPct: v }))}
                min={1}
                max={99}
              />
              <CampoNumero
                id="cfg-cobertura-conteo"
                label="Parte del gasto que debe contarse (%)"
                subtitulo={`Para comparar con confianza. Valor inicial: ${UMBRALES_COSTOS_DEFAULT.coberturaMinimaConteoPct}% (confirmar con la Administradora)`}
                value={form.coberturaMinimaConteoPct}
                onChange={(v) => setForm((f) => ({ ...f, coberturaMinimaConteoPct: v }))}
                min={1}
                max={100}
              />
              <CampoNumero
                id="cfg-minimo-rendimiento"
                label="Compras con platos estimados (%)"
                subtitulo={`Mínimo para mostrar costo por plato firme. Valor inicial: ${UMBRALES_COSTOS_DEFAULT.minimoRendimientoDeclaradoPct}% (confirmar con la Administradora)`}
                value={form.minimoRendimientoDeclaradoPct}
                onChange={(v) => setForm((f) => ({ ...f, minimoRendimientoDeclaradoPct: v }))}
                min={1}
                max={100}
              />
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleRestaurar}
              disabled={guardando}
              className="min-h-11 rounded-2xl border border-brand-border bg-white px-4 py-2.5 text-sm font-bold text-brand-ink hover:bg-brand-sand-deep transition disabled:opacity-50"
            >
              Volver a valores iniciales
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-5 py-3 text-sm font-black text-white shadow-brand transition active:scale-95 disabled:opacity-50"
            >
              <IconCheck className="h-4 w-4" />
              <span>{guardando ? "Guardando..." : "Guardar metas"}</span>
            </button>
          </div>
        </form>

        {/* Bloque 3: Herramientas opcionales */}
        <div className="border-t border-brand-border/70 pt-4 space-y-2.5">
          <h4 className="font-display text-sm font-black text-brand-ink">
            3. Herramientas opcionales
          </h4>
          <p className="text-xs text-brand-ink/75">
            Puedes prenderlas o apagarlas cuando quieras sin perder nada de lo anotado.
          </p>

          <FilaInterruptor
            titulo="Conteo semanal de despensa"
            descripcion="Muestra la lista corta para contar cuánto queda cada semana en los dos celulares."
            activo={interruptores.conteoStockHabilitado}
            cargando={cambiandoFlag === "conteo_stock_habilitado"}
            onToggle={() =>
              handleToggle("conteo_stock_habilitado", interruptores.conteoStockHabilitado)
            }
          />
          <FilaInterruptor
            titulo="Platos, recetas y menú del día"
            descripcion="Permite armar recetas por plato y elegir el menú del día para descontar la despensa."
            activo={interruptores.recetasHabilitado}
            cargando={cambiandoFlag === "recetas_habilitado"}
            onToggle={() => handleToggle("recetas_habilitado", interruptores.recetasHabilitado)}
          />
          <FilaInterruptor
            titulo="Compras desde el celular de la Encargada"
            descripcion="Reservado para una etapa futura. Por ahora solo tú anotas las compras."
            activo={interruptores.comprasEncargadaHabilitado}
            cargando={cambiandoFlag === "compras_encargada_habilitado"}
            onToggle={() =>
              handleToggle("compras_encargada_habilitado", interruptores.comprasEncargadaHabilitado)
            }
          />
        </div>
      </div>
    </Dialogo>
  );
}

function CampoNumero({
  id,
  label,
  subtitulo,
  value,
  onChange,
  min,
  max,
  step = 1
}: {
  id: string;
  label: string;
  subtitulo: string;
  value: number;
  onChange: (val: number) => void;
  min: number;
  max: number;
  step?: number;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-bold text-brand-ink">
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full rounded-xl border border-brand-border bg-brand-card px-3.5 py-2.5 text-sm font-black text-brand-ink focus:border-brand-terracotta focus:ring-1 focus:ring-brand-terracotta"
        required
      />
      <p className="text-[11px] leading-snug text-brand-ink/70">{subtitulo}</p>
    </div>
  );
}

function FilaInterruptor({
  titulo,
  descripcion,
  activo,
  cargando,
  onToggle
}: {
  titulo: string;
  descripcion: string;
  activo: boolean;
  cargando: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-brand-border/70 bg-white p-3.5">
      <div className="min-w-0">
        <p className="text-sm font-bold text-brand-ink">{titulo}</p>
        <p className="text-xs text-brand-ink/75">{descripcion}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={activo}
        disabled={cargando}
        onClick={onToggle}
        className={`min-h-11 shrink-0 rounded-xl px-4 py-2 text-xs font-black transition disabled:opacity-50 ${
          activo
            ? "bg-emerald-600 text-white"
            : "bg-brand-sand-deep text-brand-ink/80 border border-brand-border"
        }`}
      >
        {activo ? "Prendido" : "Apagado"}
      </button>
    </div>
  );
}
