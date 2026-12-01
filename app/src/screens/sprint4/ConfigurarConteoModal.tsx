import { useState } from "react";
import { Dialogo } from "../../components/Dialogo";
import { AvisoInterfaz } from "../../components/MensajeInterfaz";
import {
  useConfigConteoInsumos,
  agregarInsumoAConteo,
  actualizarConteoInsumo,
  type ConteoInsumoConfigRow,
  type SugerenciaConteoInsumo
} from "../../features/costos/configurarConteoInsumos";
import { IconClose, IconPlus } from "../../components/Icons";

interface ConfigurarConteoModalProps {
  usuarioId: string;
  onCerrar: () => void;
}

export function ConfigurarConteoModal({ usuarioId, onCerrar }: ConfigurarConteoModalProps) {
  const { activos, sugeridos, siguienteOrden } = useConfigConteoInsumos();
  const [ocupadoId, setOcupadoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleAgregar(sug: SugerenciaConteoInsumo) {
    setError(null);
    setOcupadoId(sug.insumoId);
    try {
      await agregarInsumoAConteo(usuarioId, {
        insumoId: sug.insumoId,
        nombreVisible: sug.nombre,
        unidadMedida: sug.unidad,
        orden: siguienteOrden
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo agregar el producto.");
    } finally {
      setOcupadoId(null);
    }
  }

  async function handleQuitar(item: ConteoInsumoConfigRow) {
    setError(null);
    setOcupadoId(item.id);
    try {
      await actualizarConteoInsumo(item.id, { activo: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo quitar el producto.");
    } finally {
      setOcupadoId(null);
    }
  }

  async function handleMover(indice: number, direccion: -1 | 1) {
    const destino = indice + direccion;
    if (destino < 0 || destino >= activos.length) return;
    const actual = activos[indice];
    const vecino = activos[destino];
    setError(null);
    setOcupadoId(actual.id);
    try {
      await actualizarConteoInsumo(actual.id, { orden: Number(vecino.orden ?? destino + 1) });
      await actualizarConteoInsumo(vecino.id, { orden: Number(actual.orden ?? indice + 1) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cambiar el orden.");
    } finally {
      setOcupadoId(null);
    }
  }

  return (
    <Dialogo
      titulo="Elegir productos para el conteo semanal"
      onCerrar={onCerrar}
      className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-4 backdrop-blur-sm overflow-y-auto"
    >
      <div className="relative my-6 flex max-h-[90vh] w-full max-w-lg flex-col rounded-3xl border border-brand-border/80 bg-brand-card p-5 sm:p-6 shadow-2xl">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 border-b border-brand-border/60 pb-4 shrink-0">
          <div>
            <h3 className="font-display text-lg sm:text-xl font-black text-brand-ink leading-tight">
              Productos del conteo semanal
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-brand-ink/80">
              Elige entre 5 y 8 productos principales (los de mayor gasto). Una lista corta se
              mantiene fácil semana a semana.
            </p>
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

        <div className="mt-4 flex-1 space-y-5 overflow-y-auto pr-1">
          {error && <AvisoInterfaz tono="error">{error}</AvisoInterfaz>}

          {activos.length > 8 && (
            <AvisoInterfaz tono="informacion">
              Tienes {activos.length} productos elegidos. Conviene mantener entre 5 y 8 productos
              principales para que el conteo semanal sea rápido.
            </AvisoInterfaz>
          )}

          {/* Lista actual */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-brand-ink/80">
                En tu lista semanal ({activos.length})
              </h4>
              <span className="text-xs text-brand-ink/70">Unidad fija por producto</span>
            </div>

            {activos.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-brand-border bg-white/70 p-4 text-center text-sm text-brand-ink/80">
                Todavía no hay productos elegidos. Agrega algunos de la lista sugerida abajo.
              </div>
            ) : (
              <div className="space-y-2">
                {activos.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-brand-border/70 bg-white p-3 shadow-2xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-bold text-brand-ink">
                        {item.nombre_visible}
                      </p>
                      <p className="text-xs text-brand-ink/75">
                        Se cuenta en: <strong>{item.unidad_medida}</strong>
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0 || ocupadoId === item.id}
                        onClick={() => handleMover(idx, -1)}
                        aria-label={`Subir ${item.nombre_visible}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-brand-border/70 bg-brand-sand-deep text-xs font-bold text-brand-ink disabled:opacity-40"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === activos.length - 1 || ocupadoId === item.id}
                        onClick={() => handleMover(idx, 1)}
                        aria-label={`Bajar ${item.nombre_visible}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-brand-border/70 bg-brand-sand-deep text-xs font-bold text-brand-ink disabled:opacity-40"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        disabled={ocupadoId === item.id}
                        onClick={() => handleQuitar(item)}
                        className="min-h-9 rounded-xl border border-brand-border/80 bg-white px-2.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-40"
                      >
                        Quitar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Sugerencias por mayor gasto (máx 8, nunca "contar todo") */}
          <section className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-brand-ink/80">
              Sugeridos por mayor gasto del mes
            </h4>

            {sugeridos.length === 0 ? (
              <p className="rounded-2xl border border-brand-border/60 bg-brand-sand-deep/60 p-3.5 text-xs text-brand-ink/80">
                No hay más productos disponibles. Los productos aparecen aquí automáticamente cuando
                anotas compras de mercadería.
              </p>
            ) : (
              <div className="space-y-2">
                {sugeridos.map((sug) => (
                  <div
                    key={sug.insumoId}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-brand-border/60 bg-brand-sand-deep/50 p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-bold text-brand-ink">
                        {sug.nombre}
                      </p>
                      <p className="text-xs text-brand-ink/75">
                        Unidad: <strong>{sug.unidad}</strong>
                        {sug.gastoMes > 0
                          ? ` · Gastado este mes: $${sug.gastoMes.toLocaleString("es-CL")}`
                          : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={ocupadoId === sug.insumoId}
                      onClick={() => handleAgregar(sug)}
                      className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl bg-brand-terracotta-deep px-3 py-2 text-xs font-bold text-white shadow-sm active:scale-95 disabled:opacity-50"
                    >
                      <IconPlus className="h-3.5 w-3.5" />
                      <span>Agregar</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="mt-4 border-t border-brand-border/60 pt-3 shrink-0">
          <button
            type="button"
            onClick={onCerrar}
            className="min-h-11 w-full rounded-2xl border border-brand-border bg-white px-4 py-2.5 text-sm font-bold text-brand-ink hover:bg-brand-sand-deep"
          >
            Listo
          </button>
        </div>
      </div>
    </Dialogo>
  );
}
