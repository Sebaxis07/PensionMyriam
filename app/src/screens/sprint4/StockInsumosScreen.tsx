import { useState } from "react";
import { useStockInsumos } from "../../features/costos/useStockInsumos";
import { formatearCantidadBase } from "../../features/costos/unidadesBase";
import type { EstadoStockInsumo, EstadoVarianzaInsumo } from "../../features/costos/stockInsumos";
import { IconAlertTriangle, IconClipboardCheck, IconPackage, IconPlus } from "../../components/Icons";

interface StockInsumosScreenProps {
  onAbrirRecetaPlato?: (platoId: string) => void;
  onIrAConteo?: () => void;
  onAnotarCompraProducto?: (nombreInsumo: string) => void;
}

type FiltroStockSimple = "todos" | "se_acaba" | "falta_compra";

const ESTILO_STOCK: Record<EstadoStockInsumo, { badge: string; texto: string }> = {
  sin_base_conteo: {
    badge: "bg-stone-100 text-stone-800 border-stone-300",
    texto: "Sin contar aún"
  },
  verde: {
    badge: "bg-emerald-100 text-emerald-900 border-emerald-300",
    texto: "Alcanza bien"
  },
  amarillo: {
    badge: "bg-amber-100 text-amber-900 border-amber-300",
    texto: "Se acaba pronto"
  },
  rojo: {
    badge: "bg-orange-100 text-orange-950 border-orange-300",
    texto: "Falta revisar"
  }
};

const ESTILO_VARIANZA: Record<EstadoVarianzaInsumo, { badge: string; texto: string }> = {
  verde: {
    badge: "bg-emerald-100 text-emerald-900 border-emerald-300",
    texto: "Normal"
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
    texto: "Sin base aún"
  },
  parcial: {
    badge: "bg-amber-50 text-amber-950 border-amber-300",
    texto: "Faltó elegir menú"
  }
};

function formatoPesosSigno(valor: number): string {
  const signo = valor > 0 ? "+" : valor < 0 ? "-" : "";
  return `${signo}$${Math.abs(valor).toLocaleString("es-CL")}`;
}

export function StockInsumosScreen({
  onAbrirRecetaPlato,
  onIrAConteo,
  onAnotarCompraProducto
}: StockInsumosScreenProps) {
  const { filas, insumosEnAlerta } = useStockInsumos();
  const [filtro, setFiltro] = useState<FiltroStockSimple>("todos");
  const [detallesAbiertos, setDetallesAbiertos] = useState<Record<string, boolean>>({});

  const insumosNegativos = filas.filter(
    (f) => f.stockTeoricoBase !== null && f.stockTeoricoBase < 0
  );
  const insumosPorAcabarse = insumosEnAlerta.filter((f) => !f.hayDescuadre);

  const filasVisibles =
    filtro === "falta_compra"
      ? insumosNegativos
      : filtro === "se_acaba"
      ? insumosPorAcabarse
      : filas;

  function toggleDetalle(insumoId: string) {
    setDetallesAbiertos((prev) => ({ ...prev, [insumoId]: !prev[insumoId] }));
  }

  return (
    <div className="space-y-4">
      {/* Cabecera simple */}
      <div className="rounded-3xl border border-brand-border/80 bg-brand-card p-4 sm:p-5 shadow-card space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-black text-brand-ink">
              ¿Qué queda en la despensa?
            </h3>
            <p className="text-xs sm:text-sm text-brand-ink/80">
              Estimado según tu último conteo, tus compras y las comidas servidas.
            </p>
          </div>

          {onIrAConteo && (
            <button
              type="button"
              onClick={onIrAConteo}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-4 py-2.5 text-sm font-black text-white shadow-brand active:scale-95"
            >
              <IconClipboardCheck className="h-5 w-5" />
              <span>Contar ahora</span>
            </button>
          )}
        </div>

        {/* 3 botones grandes de filtro */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => setFiltro("todos")}
            className={`min-h-11 rounded-xl border px-2 py-2 text-xs font-black transition active:scale-95 ${
              filtro === "todos"
                ? "bg-brand-ink text-white border-brand-ink shadow-sm"
                : "bg-white text-brand-ink border-brand-border"
            }`}
          >
            Todos ({filas.length})
          </button>
          <button
            type="button"
            onClick={() => setFiltro("se_acaba")}
            className={`min-h-11 rounded-xl border px-2 py-2 text-xs font-black transition active:scale-95 ${
              filtro === "se_acaba"
                ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                : "bg-amber-50 text-amber-950 border-amber-300"
            }`}
          >
            Se acaba ({insumosPorAcabarse.length})
          </button>
          <button
            type="button"
            onClick={() => setFiltro("falta_compra")}
            className={`min-h-11 rounded-xl border px-2 py-2 text-xs font-black transition active:scale-95 ${
              filtro === "falta_compra"
                ? "bg-orange-600 text-white border-orange-600 shadow-sm"
                : "bg-orange-50 text-orange-950 border-orange-300"
            }`}
          >
            Falta compra ({insumosNegativos.length})
          </button>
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
              ? `${insumosNegativos[0].nombre} quedó con stock negativo.`
              : `${insumosNegativos.length} productos quedaron con stock negativo (${insumosNegativos
                  .slice(0, 3)
                  .map((i) => i.nombre)
                  .join(", ")}${insumosNegativos.length > 3 ? "…" : ""}).`}{" "}
            Anota las compras faltantes con su fecha real o haz un conteo nuevo.
          </p>
        </div>
      )}

      {/* Listado de productos simplificado */}
      {filasVisibles.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-brand-border/90 bg-brand-card p-10 text-center space-y-2">
          <IconPackage className="h-9 w-9 text-brand-ink/50 mx-auto" />
          <p className="font-display text-base font-bold text-brand-ink">
            {filtro === "todos"
              ? "Todavía no hay productos registrados."
              : "Todo bien en este grupo."}
          </p>
          <p className="text-xs text-brand-ink/80">
            {filtro === "todos"
              ? "Anota una compra y haz un primer conteo para ver cuánto queda aquí."
              : "Toca \"Todos\" arriba para ver la despensa completa."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filasVisibles.map((f) => {
            const estiloStock = f.hayDescuadre
              ? { badge: "bg-orange-100 text-orange-950 border-orange-300", texto: "Falta anotar compra" }
              : ESTILO_STOCK[f.estadoStock];
            const v = f.varianzaActual;
            const estiloVar = v ? ESTILO_VARIANZA[v.estado] : null;
            const primerPlato = f.platosRelacionados[0];
            const detalleAbierto = Boolean(detallesAbiertos[f.insumoId]);

            return (
              <div
                key={f.insumoId}
                className="rounded-3xl border border-brand-border/80 bg-brand-card p-4 shadow-card space-y-3"
              >
                {/* 1. Nombre + semáforo humano */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-display text-lg font-black text-brand-ink leading-tight">
                      {f.nombre}
                    </h4>
                    <p className="mt-0.5 text-xs text-brand-ink/75">
                      {f.ultimoConteoFecha
                        ? `Contado el ${f.ultimoConteoFecha.split("-").reverse().join("/")}`
                        : "Falta contar por primera vez"}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-black ${estiloStock.badge}`}
                  >
                    {estiloStock.texto}
                  </span>
                </div>

                {/* 2. Solo 2 datos grandes y fáciles de leer */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl border border-brand-border/60 bg-brand-sand-deep/60 p-3">
                    <span className="block text-xs font-bold text-brand-ink/75">Queda aprox.</span>
                    <span
                      className={`mt-0.5 block font-display text-lg font-black ${
                        f.hayDescuadre ? "text-orange-800" : "text-brand-ink"
                      }`}
                    >
                      {f.stockTeoricoBase === null
                        ? "Sin contar"
                        : f.hayDescuadre
                        ? "Revisar"
                        : formatearCantidadBase(f.stockTeoricoBase, f.unidadBase)}
                    </span>
                  </div>
                  <div className="rounded-2xl border border-brand-border/60 bg-brand-sand-deep/60 p-3">
                    <span className="block text-xs font-bold text-brand-ink/75">Alcanza para</span>
                    <span className="mt-0.5 block font-display text-lg font-black text-brand-ink">
                      {f.estadoCobertura === "sin_base_conteo"
                        ? "Sin contar"
                        : f.estadoCobertura === "datos_insuficientes"
                        ? "Pocos datos"
                        : f.hayDescuadre
                        ? "Falta compra"
                        : `~${f.coberturaDias} días`}
                    </span>
                  </div>
                </div>

                {/* 3. Botón de acción directa según el estado */}
                {(f.hayDescuadre || f.estadoStock === "amarillo" || f.estadoStock === "rojo") &&
                  onAnotarCompraProducto && (
                    <button
                      type="button"
                      onClick={() => onAnotarCompraProducto(f.nombre)}
                      className="w-full min-h-11 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-brand-terracotta-deep px-4 py-2.5 text-sm font-black text-white shadow-sm active:scale-95 transition"
                    >
                      <IconPlus className="h-4 w-4" />
                      <span>Anotar compra de {f.nombre}</span>
                    </button>
                  )}

                {f.estadoStock === "sin_base_conteo" && onIrAConteo && (
                  <button
                    type="button"
                    onClick={onIrAConteo}
                    className="w-full min-h-11 inline-flex items-center justify-center gap-1.5 rounded-2xl border border-brand-border bg-white px-4 py-2.5 text-sm font-black text-brand-ink hover:bg-brand-sand active:scale-95 transition"
                  >
                    <IconClipboardCheck className="h-4 w-4 text-brand-terracotta-deep" />
                    <span>Contar este producto</span>
                  </button>
                )}

                {/* Sugerencia de receta solo cuando aplica */}
                {f.sugerirRevisarReceta && primerPlato && (
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-orange-300 bg-orange-50 p-3 text-xs text-orange-950">
                    <div className="flex items-center gap-2">
                      <IconAlertTriangle className="h-4 w-4 shrink-0 text-orange-700" />
                      <span>
                        <strong>Revisar la receta de {primerPlato.nombre}</strong>
                      </span>
                    </div>
                    {onAbrirRecetaPlato && (
                      <button
                        type="button"
                        onClick={() => onAbrirRecetaPlato(primerPlato.id)}
                        className="shrink-0 min-h-9 rounded-xl bg-brand-terracotta-deep px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Abrir
                      </button>
                    )}
                  </div>
                )}

                {/* Detalle técnico de varianza oculto tras botón opcional */}
                {v && estiloVar && (
                  <div className="border-t border-brand-border/50 pt-2">
                    <button
                      type="button"
                      onClick={() => toggleDetalle(f.insumoId)}
                      className="flex w-full min-h-9 items-center justify-between text-xs font-bold text-brand-muted hover:text-brand-ink"
                    >
                      <span>Ver diferencia con el conteo</span>
                      <span>{detalleAbierto ? "Ocultar ▲" : "Abrir ▼"}</span>
                    </button>

                    {detalleAbierto && (
                      <div className="mt-2 rounded-2xl border border-brand-border/70 bg-white p-3 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-brand-ink">
                            {v.fechaAnterior} → {v.fechaActual}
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
                              ? "sin base"
                              : `${v.varianzaPct > 0 ? "+" : ""}${v.varianzaPct}%`}
                          </span>
                        </div>
                        {v.mermaRegistradaBase > 0 && (
                          <p className="text-brand-ink/75">
                            Merma anotada:{" "}
                            <strong>
                              {formatearCantidadBase(v.mermaRegistradaBase, f.unidadBase)}
                            </strong>
                          </p>
                        )}
                        {!v.esConfiable && (
                          <p className="rounded-xl border border-amber-300 bg-amber-50 p-2 text-amber-950">
                            Faltó elegir el menú en <strong>{v.diasSinMenu}</strong>{" "}
                            {v.diasSinMenu === 1 ? "día" : "días"}.
                          </p>
                        )}
                      </div>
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
