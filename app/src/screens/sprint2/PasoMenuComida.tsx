import { useMemo, useState, type FormEvent } from "react";
import {
  crearPlato,
  seleccionarMenuDia,
  useMenuHoyYAyer,
  usePlatos
} from "../../features/costos/usePlatosYRecetas";
import {
  ETIQUETA_TIPO_COMIDA,
  type TipoComida,
  esActivo,
  resolverMenuDelDia,
  resolverPlatoEfectivo
} from "../../features/costos/recetas";
import { SERVICIOS_INFO } from "../../features/consumo/serviciosInfo";
import {
  IconCheck,
  IconChevronRight,
  IconRefresh,
  IconSparkles
} from "../../components/Icons";

interface PasoMenuComidaProps {
  usuarioId: string;
  tipoComida: TipoComida;
  onContinuar: (platoNombre?: string) => void;
}

/**
 * Paso 3 del flujo de Comidas (Desayuno / Almuerzo / Cena).
 * Muestra solo los platos de la comida elegida en el Paso 2:
 * - Si ya se eligió un plato hoy: botón gigante "Seguir con [Plato]".
 * - Si ayer hubo un plato: atajo "Repetir el de ayer".
 * - Lista grande de platos disponibles (1 toque guarda y avanza al Paso 4).
 * - Botón "Omitir por ahora" para nunca bloquear el registro de personas.
 */
export function PasoMenuComida({
  usuarioId,
  tipoComida,
  onContinuar
}: PasoMenuComidaProps) {
  const platos = usePlatos();
  const { hoy, ayer, registros } = useMenuHoyYAyer();
  const [guardandoId, setGuardandoId] = useState<string | null>(null);
  const [nuevoPlatoNombre, setNuevoPlatoNombre] = useState("");
  const [creandoPlato, setCreandoPlato] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const platosDelTipo = useMemo(
    () => platos.filter((p) => esActivo(p.activo) && p.tipo_comida === tipoComida),
    [platos, tipoComida]
  );

  const efectivoHoy = useMemo(
    () => resolverPlatoEfectivo(registros, platosDelTipo, hoy, tipoComida),
    [registros, platosDelTipo, hoy, tipoComida]
  );

  const registroHoy = useMemo(
    () => resolverMenuDelDia(registros, hoy, tipoComida),
    [registros, hoy, tipoComida]
  );

  const platoAyer = useMemo(() => {
    const regAyer = resolverMenuDelDia(registros, ayer, tipoComida);
    if (!regAyer) return null;
    return platosDelTipo.find((p) => p.id === regAyer.plato_id) ?? null;
  }, [registros, ayer, tipoComida, platosDelTipo]);

  const info = SERVICIOS_INFO[tipoComida];
  const etiqueta = ETIQUETA_TIPO_COMIDA[tipoComida];

  async function handleElegirPlato(platoId: string, platoNombre: string) {
    setGuardandoId(platoId);
    setError(null);
    try {
      await seleccionarMenuDia({
        tipoComida,
        platoId,
        registradoPor: usuarioId,
        fecha: hoy
      });
      onContinuar(platoNombre);
    } catch {
      setError("No se pudo guardar el plato. Puedes intentarlo de nuevo o omitir por ahora.");
    } finally {
      setGuardandoId(null);
    }
  }

  async function handleCrearYElegirPlato(e: FormEvent) {
    e.preventDefault();
    const limpio = nuevoPlatoNombre.trim();
    if (!limpio) return;
    setCreandoPlato(true);
    setError(null);
    try {
      const platoId = await crearPlato({
        nombre: limpio,
        tipoComida,
        creadoPor: usuarioId
      });
      await seleccionarMenuDia({
        tipoComida,
        platoId,
        registradoPor: usuarioId,
        fecha: hoy
      });
      setNuevoPlatoNombre("");
      onContinuar(limpio);
    } catch {
      setError("No se pudo crear el plato. Puedes intentarlo de nuevo o omitir por ahora.");
    } finally {
      setCreandoPlato(false);
    }
  }

  return (
    <div className="space-y-3">
      {/* Si ya se eligió el plato hoy, permitir confirmar y seguir en 1 toque */}
      {efectivoHoy?.origen === "menu_dia" && (
        <button
          type="button"
          disabled={guardandoId !== null}
          onClick={() => onContinuar(efectivoHoy.plato.nombre)}
          className="w-full flex min-h-20 items-center justify-between gap-3 rounded-2xl border-2 border-emerald-600 bg-emerald-800 px-5 py-4 text-left text-white shadow-brand active:scale-[0.99] transition"
        >
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
              <IconCheck className="h-3 w-3" />
              Elegido para hoy
            </span>
            <span className="mt-1 block font-display text-lg sm:text-xl font-black leading-tight break-words">
              Seguir con {efectivoHoy.plato.nombre}
            </span>
            <span className="mt-0.5 block text-xs text-white/90">
              Toca aquí para pasar directo a anotar quién comió
            </span>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20">
            <IconChevronRight className="h-5 w-5 text-white" />
          </div>
        </button>
      )}

      {/* Atajo de 1 toque si ayer se sirvió un plato distinto al ya elegido hoy */}
      {platoAyer && registroHoy?.plato_id !== platoAyer.id && (
        <button
          type="button"
          disabled={guardandoId !== null}
          onClick={() => handleElegirPlato(platoAyer.id, platoAyer.nombre)}
          className="w-full flex min-h-16 items-center justify-between gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-3.5 text-left transition hover:bg-amber-100 active:scale-[0.99] disabled:opacity-50"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-200/80 text-amber-900">
              <IconRefresh className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="block text-[11px] font-black uppercase tracking-wider text-amber-900">
                Repetir el de ayer
              </span>
              <span className="block font-display text-base font-black text-amber-950 break-words">
                {guardandoId === platoAyer.id ? "Guardando…" : platoAyer.nombre}
              </span>
            </div>
          </div>
          <IconChevronRight className="h-5 w-5 shrink-0 text-amber-900" />
        </button>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950"
        >
          ⚠️ {error}
        </p>
      )}

      {/* Lista de platos grandes para esta comida */}
      <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-3.5 shadow-card space-y-2.5">
        <p className="text-xs font-black uppercase tracking-wider text-brand-muted px-1">
          {platosDelTipo.length === 0
            ? `${info.icon} Todavía no tienes platos de ${etiqueta.toLowerCase()}`
            : efectivoHoy?.origen === "menu_dia"
              ? `O cambia el plato de ${etiqueta.toLowerCase()}:`
              : `${info.icon} Elige el plato de ${etiqueta.toLowerCase()}:`}
        </p>

        {platosDelTipo.length === 0 ? (
          <form onSubmit={handleCrearYElegirPlato} className="space-y-2.5 px-1 pt-1">
            <p className="text-sm text-brand-ink/80 leading-relaxed">
              Puedes anotar qué se sirve hoy en el {etiqueta.toLowerCase()} (se guarda para la próxima vez) o pasar directo a anotar quién comió.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={nuevoPlatoNombre}
                onChange={(e) => setNuevoPlatoNombre(e.target.value)}
                placeholder={
                  tipoComida === "desayuno"
                    ? "Ej: Pan con huevo y té"
                    : tipoComida === "cena"
                      ? "Ej: Tallarines con salsa"
                      : "Ej: Cazuela de vacuno"
                }
                aria-label={`Nombre del plato de ${etiqueta.toLowerCase()}`}
                className="min-h-[48px] flex-1 min-w-0 rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base text-brand-ink placeholder:text-stone-400 focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
              />
              <button
                type="submit"
                disabled={creandoPlato || !nuevoPlatoNombre.trim()}
                className="min-h-[48px] shrink-0 rounded-xl bg-brand-terracotta-deep px-4 py-2.5 text-sm font-bold text-white shadow-brand active:scale-[0.98] disabled:opacity-50"
              >
                {creandoPlato ? "Guardando…" : "Guardar y seguir →"}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-2">
            {platosDelTipo.map((plato) => {
              const esElegidoHoy = registroHoy?.plato_id === plato.id;
              const esHabitual = esActivo(plato.es_estandar);
              const guardandoEste = guardandoId === plato.id;

              return (
                <button
                  key={plato.id}
                  type="button"
                  disabled={guardandoId !== null}
                  onClick={() => handleElegirPlato(plato.id, plato.nombre)}
                  className={`w-full flex min-h-16 items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition active:scale-[0.98] disabled:opacity-60 ${
                    esElegidoHoy
                      ? "bg-brand-terracotta-deep text-white border-brand-terracotta-deep shadow-brand"
                      : "bg-white text-brand-ink border-brand-border hover:bg-brand-sand/50"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <span className="block font-display text-base sm:text-lg font-black break-words">
                      {guardandoEste ? "Guardando…" : plato.nombre}
                    </span>
                    {esHabitual && (
                      <span
                        className={`mt-0.5 inline-flex items-center gap-1 text-xs font-bold ${
                          esElegidoHoy ? "text-white/90" : "text-brand-muted"
                        }`}
                      >
                        <IconSparkles className="h-3.5 w-3.5" />
                        Plato habitual
                      </span>
                    )}
                  </div>

                  {esElegidoHoy ? (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/20">
                      <IconCheck className="h-4 w-4 text-white" />
                    </div>
                  ) : (
                    <IconChevronRight className="h-5 w-5 shrink-0 text-brand-ink/50" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Salida sin bloqueo */}
      <button
        type="button"
        onClick={() => onContinuar(efectivoHoy?.plato.nombre)}
        className="w-full min-h-12 rounded-2xl border border-brand-border bg-white px-4 py-3 text-sm font-bold text-brand-ink/80 hover:bg-brand-sand/40 active:scale-[0.99] transition"
      >
        Omitir por ahora e ir a anotar personas →
      </button>
    </div>
  );
}
