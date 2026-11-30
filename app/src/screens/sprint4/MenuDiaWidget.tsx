import { useMemo, useState } from "react";
import { Dialogo } from "../../components/Dialogo";
import { useInterruptoresCostos } from "../../features/costos/useUmbralesCostos";
import {
  repetirMenuDeAyer,
  seleccionarMenuDia,
  useMenuHoyYAyer,
  usePlatos
} from "../../features/costos/usePlatosYRecetas";
import {
  ETIQUETA_TIPO_COMIDA,
  TIPOS_COMIDA,
  TipoComida,
  esActivo,
  resolverMenuDelDia,
  resolverPlatoEfectivo
} from "../../features/costos/recetas";
import {
  SERVICIOS_INFO,
  obtenerServicioSugeridoPorHora
} from "../../features/consumo/serviciosInfo";
import {
  IconCheck,
  IconChevronRight,
  IconClose,
  IconRefresh,
  IconSparkles,
  IconUtensils
} from "../../components/Icons";

interface MenuDiaWidgetProps {
  usuarioId: string;
}

const ESTILO_COMIDA: Record<
  TipoComida,
  { acento: string; chipActivo: string; iconoBg: string }
> = {
  desayuno: {
    acento: "text-amber-900",
    chipActivo: "bg-amber-50 border-amber-300 text-amber-950",
    iconoBg: "bg-amber-100 text-amber-900 border-amber-300"
  },
  almuerzo: {
    acento: "text-brand-terracotta-deep",
    chipActivo: "bg-orange-50 border-orange-300 text-orange-950",
    iconoBg: "bg-brand-terracotta-deep/12 text-brand-terracotta-deep border-brand-terracotta/25"
  },
  cena: {
    acento: "text-indigo-900",
    chipActivo: "bg-indigo-50 border-indigo-300 text-indigo-950",
    iconoBg: "bg-indigo-100 text-indigo-900 border-indigo-300"
  },
  colacion: {
    acento: "text-emerald-900",
    chipActivo: "bg-emerald-50 border-emerald-300 text-emerald-950",
    iconoBg: "bg-emerald-100 text-emerald-900 border-emerald-300"
  }
};

/**
 * Fase 2 (v2) — Tarjeta de "Menú de hoy" en Comidas.
 * - Destaca la comida que corresponde a la hora actual en una sola fila limpia.
 * - Muestra el resto de las comidas del día como accesos compactos con estado.
 * - Al tocar cualquier comida abre un diálogo limpio (no empuja el formulario de consumos).
 * - Máximo 2 toques por comida + botón "Repetir el de ayer".
 */
export function MenuDiaWidget({ usuarioId }: MenuDiaWidgetProps) {
  const { interruptores } = useInterruptoresCostos();
  const platos = usePlatos();
  const { hoy, ayer, registros } = useMenuHoyYAyer();

  const [tipoAbierto, setTipoAbierto] = useState<TipoComida | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const platosActivos = useMemo(() => platos.filter((p) => esActivo(p.activo)), [platos]);

  const tiposDisponibles = useMemo(
    () => TIPOS_COMIDA.filter((t) => platosActivos.some((p) => p.tipo_comida === t)),
    [platosActivos]
  );

  // Destaca la comida que toca según la hora de Chile (si tiene platos creados)
  const tipoPrincipal: TipoComida | null = useMemo(() => {
    if (tiposDisponibles.length === 0) return null;
    const sugerido = obtenerServicioSugeridoPorHora();
    if (sugerido !== "cama_noche" && tiposDisponibles.includes(sugerido)) {
      return sugerido;
    }
    return tiposDisponibles[0];
  }, [tiposDisponibles]);

  const otrosTipos = useMemo(
    () => tiposDisponibles.filter((t) => t !== tipoPrincipal),
    [tiposDisponibles, tipoPrincipal]
  );

  const hayMenuAyer = useMemo(
    () => TIPOS_COMIDA.some((t) => resolverMenuDelDia(registros, ayer, t) !== null),
    [registros, ayer]
  );

  if (!interruptores.recetasHabilitado) return null;

  if (platosActivos.length === 0 || !tipoPrincipal) {
    return (
      <div className="rounded-2xl border border-brand-border/70 bg-brand-card px-4 py-3 text-xs sm:text-sm text-brand-ink/85 shadow-card flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-sand-deep border border-brand-border/60 text-brand-terracotta-deep">
          <IconUtensils className="h-4 w-4" />
        </div>
        <span>Aún no hay platos. Puedes seguir registrando consumos como siempre.</span>
      </div>
    );
  }

  async function handleElegirPlato(tipo: TipoComida, platoId: string) {
    setGuardando(true);
    setAviso(null);
    try {
      await seleccionarMenuDia({
        tipoComida: tipo,
        platoId,
        registradoPor: usuarioId,
        fecha: hoy
      });
      setTipoAbierto(null);
    } finally {
      setGuardando(false);
    }
  }

  async function handleRepetirTodoAyer() {
    setGuardando(true);
    setAviso(null);
    try {
      const copiados = await repetirMenuDeAyer({
        registros,
        hoyYmd: hoy,
        ayerYmd: ayer,
        registradoPor: usuarioId
      });
      if (copiados > 0) {
        setAviso("Listo, se repitió el menú de ayer para hoy.");
        setTimeout(() => setAviso(null), 2600);
      }
    } finally {
      setGuardando(false);
    }
  }

  const efectivoPrincipal = resolverPlatoEfectivo(registros, platosActivos, hoy, tipoPrincipal);
  const estiloPrincipal = ESTILO_COMIDA[tipoPrincipal];
  const infoPrincipal = SERVICIOS_INFO[tipoPrincipal];

  const platosDelTipoAbierto = tipoAbierto
    ? platosActivos.filter((p) => p.tipo_comida === tipoAbierto)
    : [];
  const menuAyerTipoAbierto = tipoAbierto ? resolverMenuDelDia(registros, ayer, tipoAbierto) : null;
  const platoAyerTipoAbierto = menuAyerTipoAbierto
    ? platosActivos.find((p) => p.id === menuAyerTipoAbierto.plato_id) ?? null
    : null;

  return (
    <>
      <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-3.5 shadow-card space-y-2.5">
        {/* Fila principal: comida que toca ahora (1 línea clara y visual) */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setTipoAbierto(tipoPrincipal)}
            className="flex flex-1 items-center gap-3 min-w-0 text-left group"
          >
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border text-lg shadow-sm ${estiloPrincipal.iconoBg}`}
              aria-hidden="true"
            >
              {infoPrincipal.icon}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`text-[11px] font-black uppercase tracking-wider ${estiloPrincipal.acento}`}>
                  Hoy {ETIQUETA_TIPO_COMIDA[tipoPrincipal].toLowerCase()}
                </span>
                <span className="text-[11px] text-brand-muted hidden sm:inline">
                  · {infoPrincipal.horario}
                </span>
                {efectivoPrincipal?.origen === "menu_dia" ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                    <IconCheck className="h-2.5 w-2.5" />
                    Confirmado
                  </span>
                ) : efectivoPrincipal?.origen === "estandar" ? (
                  <span className="rounded-full bg-brand-sand-deep border border-brand-border/70 px-2 py-0.5 text-[10px] font-bold text-brand-ink/80">
                    Habitual
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                    Falta elegir
                  </span>
                )}
              </div>
              <p className="font-display text-base sm:text-lg font-black text-brand-ink truncate leading-tight mt-0.5 group-hover:text-brand-terracotta-deep transition">
                {efectivoPrincipal ? efectivoPrincipal.plato.nombre : "Toca para elegir el plato"}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {hayMenuAyer && (
              <button
                type="button"
                disabled={guardando}
                onClick={handleRepetirTodoAyer}
                title="Repetir el menú de ayer"
                className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-brand-border bg-brand-sand/60 px-2.5 py-1.5 text-xs font-bold text-brand-ink hover:bg-brand-sand active:scale-95 transition disabled:opacity-50"
              >
                <IconRefresh className="h-3.5 w-3.5 text-brand-terracotta-deep" />
                <span className="hidden sm:inline">Repetir ayer</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTipoAbierto(tipoPrincipal)}
              className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-brand-terracotta-deep px-3 py-1.5 text-xs font-black text-white shadow-sm active:scale-95 transition"
            >
              <span>{efectivoPrincipal ? "Cambiar" : "Elegir"}</span>
              <IconChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {aviso && (
          <p className="text-xs font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-1.5">
            {aviso}
          </p>
        )}

        {/* Otras comidas del día: tira compacta de 1 sola línea */}
        {otrosTipos.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-brand-border/50">
            {otrosTipos.map((tipo) => {
              const eff = resolverPlatoEfectivo(registros, platosActivos, hoy, tipo);
              const elegidoHoy = eff?.origen === "menu_dia";
              return (
                <button
                  key={tipo}
                  type="button"
                  onClick={() => setTipoAbierto(tipo)}
                  className={`inline-flex min-h-8 items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-bold transition active:scale-95 ${
                    elegidoHoy
                      ? ESTILO_COMIDA[tipo].chipActivo
                      : "bg-brand-sand-deep/50 border-brand-border/60 text-brand-ink hover:bg-brand-sand-deep"
                  }`}
                >
                  <span aria-hidden="true">{SERVICIOS_INFO[tipo].icon}</span>
                  <span>
                    {ETIQUETA_TIPO_COMIDA[tipo]}:{" "}
                    <strong className="font-black">
                      {eff ? eff.plato.nombre : "Sin elegir"}
                    </strong>
                  </span>
                </button>
              );
            })}
            {hayMenuAyer && (
              <button
                type="button"
                disabled={guardando}
                onClick={handleRepetirTodoAyer}
                className="sm:hidden inline-flex min-h-8 items-center gap-1 rounded-xl border border-brand-border bg-white px-2.5 py-1 text-xs font-bold text-brand-terracotta-deep active:scale-95"
              >
                <IconRefresh className="h-3 w-3" />
                <span>Repetir ayer</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Segundo toque: diálogo limpio para elegir el plato sin empujar la pantalla */}
      {tipoAbierto && (
        <Dialogo
          titulo={`Menú de ${ETIQUETA_TIPO_COMIDA[tipoAbierto].toLowerCase()}`}
          onCerrar={() => setTipoAbierto(null)}
          className="ui-operativa fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-brand-ink/50 p-3 sm:p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-brand-border/80 bg-brand-card p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-brand-border/60 pb-3">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border text-xl ${ESTILO_COMIDA[tipoAbierto].iconoBg}`}
                  aria-hidden="true"
                >
                  {SERVICIOS_INFO[tipoAbierto].icon}
                </div>
                <div>
                  <h3 className="font-display text-lg font-black text-brand-ink leading-tight">
                    {ETIQUETA_TIPO_COMIDA[tipoAbierto]} de hoy
                  </h3>
                  <p className="text-xs text-brand-muted">
                    {SERVICIOS_INFO[tipoAbierto].horario} · Toca el plato que se sirve hoy
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTipoAbierto(null)}
                aria-label="Cerrar"
                className="rounded-xl p-2 text-brand-ink/75 hover:bg-brand-sand-deep"
              >
                <IconClose className="h-5 w-5" />
              </button>
            </div>

            {/* Atajo de 1 toque si ayer se eligió un plato para esta comida */}
            {platoAyerTipoAbierto && (
              <button
                type="button"
                disabled={guardando}
                onClick={() => handleElegirPlato(tipoAbierto, platoAyerTipoAbierto.id)}
                className="w-full flex min-h-12 items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-left transition hover:bg-amber-100 active:scale-[0.99]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <IconRefresh className="h-4 w-4 shrink-0 text-amber-800" />
                  <div className="min-w-0">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-amber-900">
                      Repetir el de ayer
                    </span>
                    <span className="block text-sm font-black text-amber-950 truncate">
                      {platoAyerTipoAbierto.nombre}
                    </span>
                  </div>
                </div>
                <IconChevronRight className="h-4 w-4 shrink-0 text-amber-800" />
              </button>
            )}

            {/* Lista de platos grandes */}
            <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-0.5">
              {platosDelTipoAbierto.map((plato) => {
                const actual = resolverMenuDelDia(registros, hoy, tipoAbierto);
                const elegido = actual?.plato_id === plato.id;
                const esHabitual = esActivo(plato.es_estandar);

                return (
                  <button
                    key={plato.id}
                    type="button"
                    disabled={guardando}
                    onClick={() => handleElegirPlato(tipoAbierto, plato.id)}
                    className={`w-full flex min-h-14 items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition active:scale-[0.98] ${
                      elegido
                        ? "bg-brand-terracotta-deep text-white border-brand-terracotta-deep shadow-brand"
                        : "bg-white text-brand-ink border-brand-border hover:bg-brand-sand-deep"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="block font-display text-base font-black truncate">
                        {plato.nombre}
                      </span>
                      {esHabitual && (
                        <span
                          className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold ${
                            elegido ? "text-white/90" : "text-brand-muted"
                          }`}
                        >
                          <IconSparkles className="h-3 w-3" />
                          Plato habitual
                        </span>
                      )}
                    </div>
                    {elegido ? (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/20">
                        <IconCheck className="h-4 w-4 text-white" />
                      </div>
                    ) : (
                      <IconChevronRight className="h-4 w-4 shrink-0 text-brand-ink/50" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </Dialogo>
      )}
    </>
  );
}
