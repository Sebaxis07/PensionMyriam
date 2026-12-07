import { useState } from "react";
import { useStockInsumos } from "../../features/costos/useStockInsumos";
import { formatearCantidadBase } from "../../features/costos/unidadesBase";
import type { EstadoStockInsumo, EstadoVarianzaInsumo } from "../../features/costos/stockInsumos";
import { IconAlertTriangle, IconClipboardCheck, IconPackage } from "../../components/Icons";

interface StockInsumosScreenProps {
  onAbrirRecetaPlato?: (platoId: string) => void;
  onIrAConteo?: () => void;
}

const ESTILO_STOCK: Record<EstadoStockInsumo, { badge: string; texto: string }> = {
  sin_base_conteo: {
    badge: "bg-stone-100 text-stone-800 border-stone-300",
    texto: "Sin conteo inicial"
  },
  verde: {
    badge: "bg-emerald-100 text-emerald-900 border-emerald-300",
    texto: "Stock bien"
  },
  amarillo: {
    badge: "bg-amber-100 text-amber-900 border-amber-300",
    texto: "Stock justo"
  },
  rojo: {
    badge: "bg-orange-100 text-orange-950 border-orange-300",
    texto: "Revisar stock"
  }
};

const ESTILO_VARIANZA: Record<EstadoVarianzaInsumo, { badge: string; texto: string }> = {
  verde: {
    badge: "bg-emerald-100 text-emerald-900 border-emerald-300",
    texto: "Dentro de lo normal"
  },
  amarillo: {
    badge: "bg-amber-100 text-amber-900 border-amber-300",
    texto: "Diferencia para revisar"
  },
  rojo: {
    badge: "bg-orange-100 text-orange-950 border-orange-300",
    texto: "Diferencia grande"
  },
  sin_base: {
    badge: "bg-stone-100 text-stone-800 border-stone-300",
    texto: "Sin base de comparación"
  },
  parcial: {
    badge: "bg-amber-50 text-amber-950 border-amber-300",
    texto: "Parcial (faltó menú)"
  }
};

function formatoPesosSigno(valor: number): string {
  const signo = valor > 0 ? "+" : valor < 0 ? "-" : "";
  return `${signo}$${Math.abs(valor).toLocaleString("es-CL")}`;
}

export function StockInsumosScreen({
  onAbrirRecetaPlato,
  onIrAConteo
}: StockInsumosScreenProps) {
  const { filas, resumenConsumo, insumosEnAlerta } = useStockInsumos();
  const [soloAlerta, setSoloAlerta] = useState(false);

  const insumosNegativos = filas.filter(
    (f) => f.stockTeoricoBase !== null && f.stockTeoricoBase < 0
  );
  const filasVisibles = soloAlerta ? insumosEnAlerta : filas;

  return (
    <div className="space-y-4">
      {/* Cabecera + filtro Solo en alerta */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-brand-border/80 bg-brand-card p-4 shadow-card">
        <div>
          <h3 className="font-display text-lg font-black text-brand-ink">
            Stock por producto y diferencias
          </h3>
          <p className="text-xs sm:text-sm text-brand-ink/80">
            Calculado desde tu último conteo más compras menos lo servido según recetas (
            <strong>{resumenConsumo.porcentajeCoberturaRecetas}%</strong> de comidas cubiertas por receta).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSoloAlerta((v) => !v)}
            className={`min-h-11 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-bold transition active:scale-95 ${
              soloAlerta
                ? "bg-orange-600 text-white border-orange-600 shadow-sm"
                : "bg-white text-brand-ink border-brand-border hover:bg-brand-sand-deep"
            }`}
          >
            Solo en alerta ({insumosEnAlerta.length})
          </button>
          {onIrAConteo && (
            <button
              type="button"
              onClick={onIrAConteo}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-terracotta-deep px-4 py-2 text-xs sm:text-sm font-black text-white shadow-brand active:scale-95"
            >
              <IconClipboardCheck className="h-4 w-4" />
              <span>Ir a contar</span>
            </button>
          )}
        </div>
      </div>

      {/* Alerta objetiva cuando se sirvió más de lo comprado */}
      {insumosNegativos.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-orange-300 bg-orange-50 px-4 py-3.5 text-xs sm:text-sm text-orange-950 space-y-1"
        >
          <div className="flex items-center gap-2 font-black">
            <IconAlertTriangle className="h-4 w-4 shrink-0 text-orange-700" />
            <span>Se sirvió más de lo que se registró como comprado</span>
          </div>
          <p className="text-orange-950/90 leading-relaxed">
            {insumosNegativos.length === 1
              ? `El producto ${insumosNegativos[0].nombre} quedó con stock teórico negativo.`
              : `${insumosNegativos.length} productos quedaron con stock teórico negativo (${insumosNegativos
                  .slice(0, 3)
                  .map((i) => i.nombre)
                  .join(", ")}${insumosNegativos.length > 3 ? "…" : ""}).`}{" "}
            Anota las compras faltantes con su fecha real o revisa el conteo de despensa.
          </p>
        </div>
      )}

      {/* Nota fija obligatoria sobre turistas */}
      <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs sm:text-sm text-amber-950">
        <strong>Nota:</strong> Las comidas de turistas no descuentan stock. El conteo semanal lo refleja
        como varianza.
      </div>

      {/* Listado por insumo */}
      {filasVisibles.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-brand-border/90 bg-brand-card p-10 text-center space-y-2">
          <IconPackage className="h-9 w-9 text-brand-ink/50 mx-auto" />
          <p className="font-display text-base font-bold text-brand-ink">
            {soloAlerta
              ? "No hay productos en alerta en este momento."
              : "Todavía no hay productos registrados."}
          </p>
          <p className="text-xs text-brand-ink/80">
            {soloAlerta
              ? "Desactiva el filtro para ver todos los productos de tu despensa."
              : "Anota una compra y haz un primer conteo para ver el stock estimado aquí."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filasVisibles.map((f) => {
            const estiloStock = ESTILO_STOCK[f.estadoStock];
            const v = f.varianzaActual;
            const estiloVar = v ? ESTILO_VARIANZA[v.estado] : null;
            const primerPlato = f.platosRelacionados[0];

            return (
              <div
                key={f.insumoId}
                className="rounded-3xl border border-brand-border/80 bg-brand-card p-4 shadow-card space-y-3"
              >
                {/* Nombre + estado stock */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-display text-base font-black text-brand-ink">
                      {f.nombre}
                    </h4>
                    <p className="text-xs text-brand-ink/75">
                      {f.ultimoConteoFecha
                        ? `Último conteo: ${f.ultimoConteoFecha} (${
                            f.ultimoConteoMomento === "inicio_de_dia"
                              ? "antes de empezar"
                              : "al terminar el día"
                          })`
                        : "Aún sin conteo inicial"}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${estiloStock.badge}`}
                  >
                    {estiloStock.texto}
                  </span>
                </div>

                {/* Stock teórico y cobertura */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-2xl border border-brand-border/60 bg-brand-sand-deep/60 p-3">
                    <span className="block text-[11px] font-bold text-brand-ink/75">
                      Stock estimado
                    </span>
                    <span
                      className={`mt-0.5 block font-display text-base font-black ${
                        f.hayDescuadre ? "text-orange-800" : "text-brand-ink"
                      }`}
                    >
                      {f.stockTeoricoBase === null
                        ? "Sin base de conteo"
                        : formatearCantidadBase(f.stockTeoricoBase, f.unidadBase)}
                    </span>
                  </div>
                  <div className="rounded-2xl border border-brand-border/60 bg-brand-sand-deep/60 p-3">
                    <span className="block text-[11px] font-bold text-brand-ink/75">
                      Alcanza para
                    </span>
                    <span className="mt-0.5 block font-display text-base font-black text-brand-ink">
                      {f.estadoCobertura === "sin_base_conteo"
                        ? "Sin conteo"
                        : f.estadoCobertura === "datos_insuficientes"
                        ? "Datos insuficientes"
                        : f.hayDescuadre
                        ? "Revisar compras"
                        : `~${f.coberturaDias} días`}
                    </span>
                  </div>
                </div>

                {f.hayDescuadre && (
                  <p className="rounded-xl border border-orange-300 bg-orange-50 p-2.5 text-xs text-orange-950">
                    El stock estimado quedó negativo. Esto no bloquea anotar comidas; revisa si falta
                    registrar una compra o un conteo.
                  </p>
                )}

                {/* Varianza entre los 2 últimos conteos */}
                {v && estiloVar && (
                  <div className="rounded-2xl border border-brand-border/70 bg-white p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-brand-ink">
                        Diferencia ({v.fechaAnterior} → {v.fechaActual})
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${estiloVar.badge}`}
                      >
                        {estiloVar.texto}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-brand-ink/90">
                      <span>
                        Sin explicar:{" "}
                        <strong>
                          {v.varianzaCantidadBase > 0 ? "+" : ""}
                          {formatearCantidadBase(v.varianzaCantidadBase, f.unidadBase)}
                        </strong>{" "}
                        ({formatoPesosSigno(v.varianzaPesos)})
                      </span>
                      <span className="font-bold">
                        {v.varianzaPct === null
                          ? "sin base de comparación"
                          : `${v.varianzaPct > 0 ? "+" : ""}${v.varianzaPct}%`}
                      </span>
                    </div>

                    {v.mermaRegistradaBase > 0 && (
                      <p className="text-brand-ink/75">
                        Merma ya anotada en el período (descontada):{" "}
                        <strong>{formatearCantidadBase(v.mermaRegistradaBase, f.unidadBase)}</strong>
                      </p>
                    )}

                    {!v.esConfiable && (
                      <p className="rounded-xl border border-amber-300 bg-amber-50 p-2 text-amber-950">
                        Faltó elegir el menú en <strong>{v.diasSinMenu}</strong>{" "}
                        {v.diasSinMenu === 1 ? "día" : "días"}, la varianza puede no ser confiable.
                      </p>
                    )}
                  </div>
                )}

                {/* Sugerencia tras 2 conteos seguidos con varianza confiable */}
                {f.sugerirRevisarReceta && primerPlato && (
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-orange-300 bg-orange-50 p-3 text-xs text-orange-950">
                    <div className="flex items-center gap-2">
                      <IconAlertTriangle className="h-4 w-4 shrink-0 text-orange-700" />
                      <span>
                        <strong>Revisar la receta de {primerPlato.nombre}</strong> (2 conteos
                        seguidos con diferencia).
                      </span>
                    </div>
                    {onAbrirRecetaPlato && (
                      <button
                        type="button"
                        onClick={() => onAbrirRecetaPlato(primerPlato.id)}
                        className="shrink-0 rounded-xl bg-brand-terracotta-deep px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Abrir receta
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
