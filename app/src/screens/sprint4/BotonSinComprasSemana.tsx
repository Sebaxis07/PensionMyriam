import { useState } from "react";
import { Dialogo } from "../../components/Dialogo";
import { describirErrorUi } from "../../components/MensajeInterfaz";
import { registrarSemanaSinCompras } from "../../features/costos/declaracionSinCompras";
import type { EstadoVigenciaCostos } from "../../features/costos/vigenciaCostos";
import { IconCheckCircle } from "../../components/Icons";

interface BotonSinComprasSemanaProps {
  usuarioId: string;
  vigencia: EstadoVigenciaCostos;
  onConfirmado?: () => void;
  variante?: "primario" | "secundario";
}

/**
 * Botón + confirmación explícita para declarar "Esta semana no hubo compras".
 * Exige confirmar qué afirma exactamente ("Confirmo que no compré nada del
 * lunes a hoy") para que no sea un clic automático sin revisar.
 */
export function BotonSinComprasSemana({
  usuarioId,
  vigencia,
  onConfirmado,
  variante = "secundario"
}: BotonSinComprasSemanaProps) {
  const [abierto, setAbierto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (vigencia.yaDeclaroEstaSemana) {
    return (
      <span className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-300 bg-stone-100 px-3 py-2 text-xs font-bold text-stone-700">
        <IconCheckCircle className="h-4 w-4 shrink-0 text-stone-600" />
        <span>Semana sin compras confirmada</span>
      </span>
    );
  }

  async function handleConfirmar() {
    setGuardando(true);
    setError(null);
    try {
      await registrarSemanaSinCompras(usuarioId, vigencia.semanaActualHasta);
      setAbierto(false);
      onConfirmado?.();
    } catch (err) {
      setError(
        describirErrorUi(
          err instanceof Error ? err.message : String(err ?? ""),
          "No se pudo guardar la confirmación."
        )
      );
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setAbierto(true);
        }}
        className={
          variante === "primario"
            ? "inline-flex min-h-11 items-center justify-center rounded-xl border border-stone-400 bg-stone-800 px-3.5 py-2 text-xs sm:text-sm font-bold text-white shadow-sm active:scale-95"
            : "inline-flex min-h-11 items-center justify-center rounded-xl border border-brand-border bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-brand-ink hover:bg-brand-sand active:scale-95"
        }
      >
        Esta semana no hubo compras
      </button>

      {abierto && (
        <Dialogo
          onCerrar={() => {
            if (!guardando) setAbierto(false);
          }}
          titulo="Confirmar semana sin compras"
          className="w-full max-w-md rounded-3xl bg-brand-card p-5 shadow-2xl border border-brand-border"
        >
          <div className="space-y-4">
            <div className="rounded-2xl border border-stone-300 bg-stone-50 p-4 space-y-2">
              <p className="text-sm font-black text-brand-ink leading-snug">
                {vigencia.textoConfirmacionSinCompras}
              </p>
              <p className="text-xs text-brand-ink/80 leading-relaxed">
                Esto mantiene tus costos al día sin inventar compras en $0. Si después aparece una
                boleta atrasada, podrás anotarla con su fecha real.
              </p>
            </div>

            {error && (
              <p className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-900">
                {error}
              </p>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                disabled={guardando}
                onClick={handleConfirmar}
                className="flex-1 min-h-12 rounded-xl bg-brand-terracotta-deep px-4 py-2.5 text-sm font-black text-white shadow-brand active:scale-95 disabled:opacity-60"
              >
                {guardando ? "Guardando..." : "Sí, confirmar que no compré"}
              </button>
              <button
                type="button"
                disabled={guardando}
                onClick={() => setAbierto(false)}
                className="min-h-12 rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm font-bold text-brand-ink hover:bg-brand-sand"
              >
                Cancelar
              </button>
            </div>
          </div>
        </Dialogo>
      )}
    </>
  );
}
