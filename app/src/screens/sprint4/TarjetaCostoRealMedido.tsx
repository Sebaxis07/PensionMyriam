import { useCostoRealMedido } from "../../features/costos/useConteoStock";
import type { CostoRealMedido, EstadoVarianza } from "../../features/costos/consumoRealInsumo";
import { IconAlertTriangle, IconClipboardCheck } from "../../components/Icons";

interface TarjetaCostoRealMedidoProps {
  costoPorRacionEstimado: number;
  onIrAConteo?: () => void;
  onConfigurarLista?: () => void;
  /** Solo para pruebas unitarias. */
  datosPrueba?: CostoRealMedido;
}

const ESTILOS_VARIANZA: Record<
  EstadoVarianza,
  { badge: string; texto: string; caja: string; etiqueta: string }
> = {
  verde: {
    badge: "bg-emerald-100 text-emerald-900 border-emerald-300",
    texto: "text-emerald-800",
    caja: "bg-emerald-50/70 border-emerald-300",
    etiqueta: "Dentro de lo esperado"
  },
  amarillo: {
    badge: "bg-amber-100 text-amber-900 border-amber-300",
    texto: "text-amber-800",
    caja: "bg-amber-50/70 border-amber-300",
    etiqueta: "Diferencia para revisar"
  },
  rojo: {
    badge: "bg-orange-100 text-orange-950 border-orange-300",
    texto: "text-orange-800",
    caja: "bg-orange-50/80 border-orange-300",
    etiqueta: "Diferencia grande"
  }
};

function formatoPesosConSigno(valor: number): string {
  const signo = valor > 0 ? "+" : valor < 0 ? "-" : "";
  return `${signo}$${Math.abs(valor).toLocaleString("es-CL")}`;
}

function TarjetaCostoRealMedidoContenido({
  medido,
  onIrAConteo,
  onConfigurarLista
}: {
  medido: CostoRealMedido;
  onIrAConteo?: () => void;
  onConfigurarLista?: () => void;
}) {
  const inconsistentes = medido.mediciones.filter((m) => m.hayInconsistencia);
  const coberturaPct = Math.round(medido.coberturaGasto * 100);
  const estilo = ESTILOS_VARIANZA[medido.estadoVarianza];

  // Prioridad estricta de estados (Sección 10.2):
  // 1. insumosMedidos === 0
  // 2. Alguna medicion.hayInconsistencia
  // 3. varianza === null (Conteo parcial)
  // 4. ventanasDesalineadas === true
  // 5. Normal
  const sinMediciones = medido.insumosMedidos === 0;

  return (
    <div className="rounded-3xl border border-brand-border/80 bg-brand-card p-5 md:p-6 shadow-card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-border/70 bg-brand-sand-deep text-brand-terracotta-deep">
            <IconClipboardCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/80">
                Costo real medido
              </span>
              <span className="rounded-full border border-brand-border/70 bg-brand-sand-deep px-2 py-0.5 text-[11px] font-bold text-brand-ink/80">
                Por validar
              </span>
            </div>
            <h3 className="font-display text-base sm:text-lg font-black text-brand-ink leading-tight">
              Calibración con conteo de despensa
            </h3>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {onConfigurarLista && (
            <button
              type="button"
              onClick={onConfigurarLista}
              className="min-h-10 rounded-xl border border-brand-border bg-white px-3 py-1.5 text-xs font-bold text-brand-ink hover:bg-brand-sand-deep"
            >
              Elegir productos
            </button>
          )}
          {onIrAConteo && (
            <button
              type="button"
              onClick={onIrAConteo}
              className="min-h-10 rounded-xl bg-brand-terracotta-deep px-3.5 py-1.5 text-xs font-bold text-white shadow-sm active:scale-95"
            >
              Ir a contar
            </button>
          )}
        </div>
      </div>

      {/* ESTADO 1: falta un conteo más */}
      {sinMediciones ? (
        <div className="rounded-2xl border border-brand-border/60 bg-brand-sand-deep/60 p-4 space-y-1.5">
          <p className="font-display text-base font-bold text-brand-ink">
            Falta un conteo más para calcular.
          </p>
          <p className="text-xs text-brand-ink/80 leading-relaxed">
            Cuando un producto tenga al menos dos conteos seguidos, aquí verás cuánto se gastó de
            verdad por cada plato y cuánto rinde cada kilo o unidad en la práctica.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* ESTADO 2: conteo imposible / inconsistencia */}
          {inconsistentes.length > 0 && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-orange-300 bg-orange-50 p-3.5 text-xs leading-relaxed text-orange-950">
              <IconAlertTriangle className="h-4 w-4 shrink-0 text-orange-700 mt-0.5" />
              <div>
                <p className="font-bold">
                  Revisa antes de creerle a esta comparación: hay un conteo inconsistente en{" "}
                  {inconsistentes.map((i) => i.nombre).join(", ")}.
                </p>
                <p className="mt-0.5">
                  Según lo anotado quedó más mercadería de la que podía haber (puede faltar anotar
                  una compra o haberse equivocado un número al contar).
                </p>
              </div>
            </div>
          )}

          {/* ESTADO 3: conteo parcial (varianza === null) */}
          {medido.varianza === null && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-950 space-y-2">
              <p className="font-bold">
                Conteo parcial ({coberturaPct}% del gasto en comida cubierto)
              </p>
              <p>
                Estos productos cubren solo una parte pequeña del gasto en comida, así que todavía
                no mostramos la diferencia total. Agrega los productos en los que más gastas para
                tener una comparación confiable.
              </p>
              {onConfigurarLista && (
                <button
                  type="button"
                  onClick={onConfigurarLista}
                  className="inline-flex min-h-9 items-center rounded-xl border border-amber-400 bg-white px-3 py-1.5 text-xs font-bold text-amber-950 hover:bg-amber-100"
                >
                  Agregar productos de mayor gasto
                </button>
              )}
            </div>
          )}

          {/* ESTADO 4: ventanas desalineadas */}
          {medido.ventanasDesalineadas && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-3 text-xs leading-relaxed text-amber-950">
              Los conteos no se hicieron todos el mismo día, así que la comparación es aproximada.
            </div>
          )}

          {/* Cifras principales */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-brand-border/60 bg-brand-sand-deep p-3.5">
              <span className="block text-xs font-semibold text-brand-ink/75">
                Costo medido por plato
              </span>
              <span className="mt-0.5 block font-display text-2xl font-black text-brand-ink">
                ${medido.costoRealPorRacion.toLocaleString("es-CL")}
              </span>
            </div>

            <div className="rounded-2xl border border-brand-border/60 bg-brand-sand-deep p-3.5">
              <span className="block text-xs font-semibold text-brand-ink/75">
                Estimado comparable
              </span>
              <span className="mt-0.5 block font-display text-2xl font-black text-brand-ink">
                ${medido.costoEstimadoComparable.toLocaleString("es-CL")}
              </span>
            </div>

            {medido.varianza !== null && (
              <div className={`rounded-2xl border p-3.5 ${estilo.caja}`}>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-brand-ink/80">Diferencia</span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${estilo.badge}`}
                  >
                    {estilo.etiqueta}
                  </span>
                </div>
                <p className={`mt-1 font-display text-xl font-black ${estilo.texto}`}>
                  {formatoPesosConSigno(medido.varianza.varianzaMonto)}
                  {medido.varianza.varianzaPorcentaje !== null && (
                    <span className="ml-1.5 text-sm font-bold">
                      ({medido.varianza.varianzaPorcentaje > 0 ? "+" : ""}
                      {medido.varianza.varianzaPorcentaje}%)
                    </span>
                  )}
                </p>
              </div>
            )}
          </div>

          {/* Explicación en palabras redactada por el hook (mostrar tal cual) */}
          <p className="rounded-2xl border border-brand-border/60 bg-white p-3.5 text-sm leading-relaxed text-brand-ink/90">
            {medido.mensaje}
          </p>

          {/* Detalle por producto: rendimientoDeclarado vs rendimientoReal lado a lado */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-brand-ink/80">
              Detalle por producto (anotado vs. medido)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {medido.mediciones
                .filter((item) => item.medible)
                .map((item) => (
                  <div
                    key={item.insumoId}
                    className={`rounded-2xl border p-3.5 text-xs space-y-2 ${
                      item.hayInconsistencia
                        ? "border-orange-300 bg-orange-50/70"
                        : "border-brand-border/70 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-black text-brand-ink">
                        {item.nombre}
                      </span>
                      <span className="font-semibold text-brand-ink/80">
                        Consumo: {item.consumoReal} {item.unidad}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-brand-sand-deep p-2 border border-brand-border/50">
                        <span className="block text-[11px] font-semibold text-brand-ink/75">
                          Rendimiento anotado
                        </span>
                        <span className="mt-0.5 block font-display text-sm font-black text-brand-ink">
                          {item.rendimientoDeclarado !== null
                            ? `${item.rendimientoDeclarado} platos/${item.unidad}`
                            : "Sin anotar"}
                        </span>
                      </div>
                      <div className="rounded-xl bg-brand-sand-deep p-2 border border-brand-border/50">
                        <span className="block text-[11px] font-semibold text-brand-ink/75">
                          Rendimiento real
                        </span>
                        <span className="mt-0.5 block font-display text-sm font-black text-brand-terracotta-deep">
                          {item.rendimientoReal !== null
                            ? `${item.rendimientoReal} platos/${item.unidad}`
                            : "Sin dato"}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TarjetaCostoRealMedidoConectada({
  costoPorRacionEstimado,
  onIrAConteo,
  onConfigurarLista
}: Omit<TarjetaCostoRealMedidoProps, "datosPrueba">) {
  const medido = useCostoRealMedido(costoPorRacionEstimado);
  return (
    <TarjetaCostoRealMedidoContenido
      medido={medido}
      onIrAConteo={onIrAConteo}
      onConfigurarLista={onConfigurarLista}
    />
  );
}

export function TarjetaCostoRealMedido({
  costoPorRacionEstimado,
  onIrAConteo,
  onConfigurarLista,
  datosPrueba
}: TarjetaCostoRealMedidoProps) {
  if (datosPrueba) {
    return (
      <TarjetaCostoRealMedidoContenido
        medido={datosPrueba}
        onIrAConteo={onIrAConteo}
        onConfigurarLista={onConfigurarLista}
      />
    );
  }
  return (
    <TarjetaCostoRealMedidoConectada
      costoPorRacionEstimado={costoPorRacionEstimado}
      onIrAConteo={onIrAConteo}
      onConfigurarLista={onConfigurarLista}
    />
  );
}
