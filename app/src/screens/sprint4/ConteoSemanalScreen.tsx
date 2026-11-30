import { useState, FormEvent } from "react";
import { useConteoSemanal } from "../../features/costos/useConteoStock";
import {
  registrarConteoSemanal,
  type MomentoConteo
} from "../../features/costos/registrarMovimientoStock";
import { fechaHoySantiago } from "../../lib/fechaNegocio";
import { AvisoInterfaz } from "../../components/MensajeInterfaz";
import { ConfigurarConteoModal } from "./ConfigurarConteoModal";
import { IconCheck, IconClipboardCheck } from "../../components/Icons";

interface ConteoSemanalScreenProps {
  usuarioId: string;
  esAdmin: boolean;
}

/**
 * Convierte el texto ingresado por la persona parada frente al estante.
 * - Vacío ("") -> null (no se contó hoy; guardado parcial permitido).
 * - "0" o "0,0" -> 0 (CERO ES UN DATO VÁLIDO: "no queda nada").
 * - Negativo o no numérico -> NaN (se avisa en el formulario).
 */
function parsearCantidadContada(valorTexto: string): number | null {
  const limpio = valorTexto.trim().replace(",", ".");
  if (limpio === "") return null;
  const num = Number(limpio);
  if (!Number.isFinite(num) || num < 0) return Number.NaN;
  return num;
}

export function ConteoSemanalScreen({ usuarioId, esAdmin }: ConteoSemanalScreenProps) {
  const { insumos, tocaContar, diasDelMasAtrasado, nuncaSeHaContado, sinListaDefinida } =
    useConteoSemanal();

  const [valores, setValores] = useState<Record<string, string>>({});
  const [momento, setMomento] = useState<MomentoConteo>("cierre_de_dia");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [mostrarConfig, setMostrarConfig] = useState(false);

  const cantidadCompletados = insumos.reduce((acc, ins) => {
    const parsed = parsearCantidadContada(valores[ins.insumoId] ?? "");
    return parsed !== null && !Number.isNaN(parsed) ? acc + 1 : acc;
  }, 0);

  async function handleGuardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMensajeExito(null);

    const aGuardar: Array<{ insumoId: string; cantidad: number; unidad: string }> = [];

    for (const ins of insumos) {
      const texto = valores[ins.insumoId] ?? "";
      const parsed = parsearCantidadContada(texto);
      if (parsed === null) continue;
      if (Number.isNaN(parsed)) {
        setError(`Revisa lo anotado en "${ins.nombre}": escribe un número mayor o igual a 0.`);
        return;
      }
      aGuardar.push({
        insumoId: ins.insumoId,
        cantidad: parsed,
        unidad: ins.unidad
      });
    }

    if (aGuardar.length === 0) {
      setError("Anota al menos un producto antes de guardar (si no queda nada, escribe 0).");
      return;
    }

    setGuardando(true);
    try {
      if (momento === "cierre_de_dia") {
        await registrarConteoSemanal(usuarioId, aGuardar);
      } else {
        await registrarConteoSemanal(usuarioId, aGuardar, fechaHoySantiago(), momento);
      }
      setValores({});
      setMensajeExito(
        aGuardar.length === 1
          ? "Se guardó el conteo de 1 producto."
          : `Se guardó el conteo de ${aGuardar.length} productos.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el conteo.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="ui-operativa mx-auto flex w-full max-w-2xl flex-col gap-4 pb-12 animate-fadeIn">
      {/* Cabecera simple */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-brand-border/80 bg-brand-card p-4 md:p-5 shadow-card">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-border bg-brand-sand-deep text-brand-terracotta-deep shadow-sm">
            <IconClipboardCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg md:text-2xl font-black text-brand-ink leading-tight">
              Conteo de la semana
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-brand-ink/80">
              Anota cuánto queda en la despensa. Si no queda nada, escribe 0.
            </p>
          </div>
        </div>

        {esAdmin && (
          <button
            type="button"
            onClick={() => setMostrarConfig(true)}
            className="min-h-11 shrink-0 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-brand-ink hover:bg-brand-sand-deep transition active:scale-95"
          >
            Elegir productos
          </button>
        )}
      </div>

      {/* Estado vacío: sin lista definida */}
      {sinListaDefinida ? (
        <div className="rounded-3xl border border-dashed border-brand-border/90 bg-brand-card p-8 text-center shadow-card space-y-3">
          <p className="font-display text-base sm:text-lg font-bold text-brand-ink">
            María todavía no ha elegido qué productos contar.
          </p>
          {esAdmin && (
            <button
              type="button"
              onClick={() => setMostrarConfig(true)}
              className="inline-flex min-h-12 items-center justify-center rounded-2xl bg-brand-terracotta-deep px-5 py-3 text-sm font-bold text-white shadow-brand transition active:scale-95"
            >
              Configurar lista de productos
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Avisos de estado */}
          {nuncaSeHaContado && (
            <AvisoInterfaz tono="informacion">
              Este es el primer conteo. Después del segundo ya vas a poder ver cuánto se gastó de
              verdad.
            </AvisoInterfaz>
          )}

          {tocaContar && diasDelMasAtrasado !== null && diasDelMasAtrasado >= 7 && (
            <AvisoInterfaz tono="informacion">
              Pasaron {diasDelMasAtrasado} días del último conteo.
            </AvisoInterfaz>
          )}

          {mensajeExito && <AvisoInterfaz tono="exito">{mensajeExito}</AvisoInterfaz>}
          {error && <AvisoInterfaz tono="error">{error}</AvisoInterfaz>}

          {/* Recorrido por la despensa: selector simple de momento + un campo por producto */}
          <form onSubmit={handleGuardar} noValidate className="space-y-3">
            <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-3.5 shadow-card space-y-2">
              <p className="text-xs sm:text-sm font-bold text-brand-ink">
                ¿Contaste antes de empezar el día o al terminar?
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMomento("inicio_de_dia")}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-xs sm:text-sm font-bold transition active:scale-95 ${
                    momento === "inicio_de_dia"
                      ? "bg-brand-terracotta-deep text-white border-brand-terracotta-deep shadow-sm"
                      : "bg-white text-brand-ink border-brand-border hover:bg-brand-sand-deep"
                  }`}
                >
                  Antes de empezar el día
                </button>
                <button
                  type="button"
                  onClick={() => setMomento("cierre_de_dia")}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-xs sm:text-sm font-bold transition active:scale-95 ${
                    momento === "cierre_de_dia"
                      ? "bg-brand-terracotta-deep text-white border-brand-terracotta-deep shadow-sm"
                      : "bg-white text-brand-ink border-brand-border hover:bg-brand-sand-deep"
                  }`}
                >
                  Al terminar el día
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {insumos.map((ins) => {
                const inputId = `conteo-${ins.insumoId}`;
                return (
                  <div
                    key={ins.insumoId}
                    className={`rounded-2xl border p-4 shadow-card transition ${
                      ins.toca
                        ? "border-amber-300 bg-brand-card"
                        : "border-brand-border/75 bg-brand-card"
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <label
                            htmlFor={inputId}
                            className="font-display text-base font-black text-brand-ink"
                          >
                            {ins.nombre}
                          </label>
                          {ins.toca && (
                            <span className="rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                              Toca contar
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-brand-ink/80">
                          {ins.ultimaCantidad !== null && ins.ultimaFecha
                            ? `La vez pasada había ${ins.ultimaCantidad} ${ins.unidad} (${ins.ultimaFecha})`
                            : "Sin conteo previo"}
                        </p>
                      </div>

                      {/* Campo numérico + unidad fija (NO editable) */}
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          id={inputId}
                          type="text"
                          inputMode="decimal"
                          value={valores[ins.insumoId] ?? ""}
                          onChange={(e) => {
                            setMensajeExito(null);
                            setValores((prev) => ({
                              ...prev,
                              [ins.insumoId]: e.target.value
                            }));
                          }}
                          placeholder="Ej. 0"
                          aria-label={`Cantidad actual de ${ins.nombre} en ${ins.unidad}`}
                          className="min-h-12 w-28 rounded-xl border border-brand-border bg-white px-3 py-2 text-right font-display text-lg font-black text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-1 focus:ring-brand-terracotta"
                        />
                        <span className="min-w-[4.5rem] rounded-xl border border-brand-border/60 bg-brand-sand-deep px-3 py-3 text-center text-sm font-bold text-brand-ink select-none">
                          {ins.unidad}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={guardando}
                className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-5 py-3.5 text-base font-black text-white shadow-brand transition active:scale-95 disabled:opacity-50"
              >
                <IconCheck className="h-5 w-5" />
                <span>
                  {guardando
                    ? "Guardando conteo…"
                    : cantidadCompletados > 0
                      ? `Guardar conteo (${cantidadCompletados} de ${insumos.length})`
                      : "Guardar conteo"}
                </span>
              </button>
              <p className="mt-2 text-center text-xs text-brand-ink/75">
                Puedes guardar solo los productos que alcanzaste a contar hoy.
              </p>
            </div>
          </form>
        </>
      )}

      {mostrarConfig && esAdmin && (
        <ConfigurarConteoModal usuarioId={usuarioId} onCerrar={() => setMostrarConfig(false)} />
      )}
    </div>
  );
}
