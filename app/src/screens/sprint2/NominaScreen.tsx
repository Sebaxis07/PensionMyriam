import { useQuery } from "@powersync/react";
import { CuposEmpresaPanel } from "../../features/nomina/CuposEmpresaPanel";
import type { ContratoCupos } from "../../features/nomina/cuposEmpresa";
import { Dialogo } from "../../components/Dialogo";
import { FichaTrabajadorModal } from "./FichaTrabajadorModal";
import { useEffect, useState, useMemo } from "react";
import { useNomina, type TrabajadorRow } from "../../features/nomina/useNomina";
import {
  crearTrabajadores,
  camasLibresParaContrato,
  asignarTrabajador,
  desasignarTrabajador,
  eliminarTrabajador,
  type CamaLibreRow
} from "../../features/nomina/asignarTrabajador";
import {
  IconBed,
  IconCheck,
  IconCheckCircle,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconPlus,
  IconSearch,
  IconUser
} from "../../components/Icons";
import { fechaHoySantiago } from "../../lib/fechaNegocio";

interface NominaScreenProps {
  usuarioId: string;
  contratoEmpresaId: string;
  onVolver?: () => void;
  empresaNombre?: string;
}

type FiltroNomina = "todos" | "pendientes" | "asignados";

export function NominaScreen({
  usuarioId,
  contratoEmpresaId,
  onVolver
}: NominaScreenProps) {
  const nomina = useNomina(contratoEmpresaId);
  const { data: contratosCupos } = useQuery<ContratoCupos>(
    "select id, headcount, vigencia_desde, vigencia_hasta from contrato_empresa where id = ?",
    [contratoEmpresaId]
  );
  const contrato = contratosCupos?.[0];

  // Modales para agregar 1 persona o pegar lista de WhatsApp
  const [mostrarAgregarUno, setMostrarAgregarUno] = useState(false);
  const [nombreIndividual, setNombreIndividual] = useState("");
  const [mostrarPegarVarios, setMostrarPegarVarios] = useState(false);
  const [nombresMultiples, setNombresMultiples] = useState("");
  const [guardandoNombres, setGuardandoNombres] = useState(false);

  // Asignación de piezas
  const [camasLibres, setCamasLibres] = useState<CamaLibreRow[]>([]);
  const [trabajadorParaPieza, setTrabajadorParaPieza] = useState<TrabajadorRow | null>(null);
  const [asignandoCama, setAsignandoCama] = useState(false);

  // Ficha completa del trabajador (contrato, pieza/cama, consumos y opciones)
  const [trabajadorFicha, setTrabajadorFicha] = useState<TrabajadorRow | null>(null);
  const [mostrarCuposSinNombre, setMostrarCuposSinNombre] = useState(false);

  // Filtros, búsqueda y avisos
  const [filtro, setFiltro] = useState<FiltroNomina>("todos");
  const [busqueda, setBusqueda] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  const conCama = useMemo(() => nomina.filter((t) => !!t.cama_id), [nomina]);
  const sinCama = useMemo(() => nomina.filter((t) => !t.cama_id), [nomina]);

  useEffect(() => {
    camasLibresParaContrato(
      contrato?.vigencia_desde ?? fechaHoySantiago(),
      contrato?.vigencia_hasta ?? null,
      contratoEmpresaId
    )
      .then(setCamasLibres)
      .catch(() => setCamasLibres([]));
  }, [
    contratoEmpresaId,
    nomina.length,
    conCama.length,
    contrato?.vigencia_desde,
    contrato?.vigencia_hasta,
    trabajadorParaPieza
  ]);

  const habitacionesDisponibles = useMemo(() => {
    const mapa = new Map<number, { habitacionId: string; camas: CamaLibreRow[] }>();
    camasLibres.forEach((c) => {
      const actual = mapa.get(c.numero) || { habitacionId: c.habitacion_id, camas: [] };
      actual.camas.push(c);
      mapa.set(c.numero, actual);
    });
    return Array.from(mapa.entries()).map(([numero, info]) => ({
      numero,
      habitacionId: info.habitacionId,
      camasLibresCount: info.camas.length,
      primeraCamaId: info.camas[0].cama_id
    }));
  }, [camasLibres]);

  const nominaFiltrada = useMemo(() => {
    const base =
      filtro === "pendientes" ? sinCama : filtro === "asignados" ? conCama : nomina;
    if (!busqueda.trim()) return base;
    const q = busqueda.toLowerCase().trim();
    return base.filter((t) => t.nombre.toLowerCase().includes(q));
  }, [nomina, sinCama, conCama, filtro, busqueda]);

  const totalEsperado = contrato?.headcount || nomina.length || 1;
  const porcentajeConPieza = Math.min(100, Math.round((conCama.length / totalEsperado) * 100));

  async function handleAgregarIndividual(e: React.FormEvent) {
    e.preventDefault();
    if (!nombreIndividual.trim()) return;
    setGuardandoNombres(true);
    setError(null);
    setMensajeExito(null);
    try {
      const nombreLimpio = nombreIndividual.trim();
      await crearTrabajadores(contratoEmpresaId, [nombreLimpio]);
      setNombreIndividual("");
      setMostrarAgregarUno(false);
      setMensajeExito(`¡${nombreLimpio} agregado! Ahora puedes darle una pieza.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo agregar a la persona.");
    } finally {
      setGuardandoNombres(false);
    }
  }

  async function handleAgregarVarios() {
    const lineas = nombresMultiples
      .split("\n")
      .map((n) => n.trim())
      .filter(Boolean);
    if (!lineas.length) return;
    setGuardandoNombres(true);
    setError(null);
    setMensajeExito(null);
    try {
      await crearTrabajadores(contratoEmpresaId, lineas);
      setNombresMultiples("");
      setMostrarPegarVarios(false);
      setMensajeExito(
        `¡Se agregaron ${lineas.length} ${lineas.length === 1 ? "persona" : "personas"}!`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la lista.");
    } finally {
      setGuardandoNombres(false);
    }
  }

  async function handleElegirCama(camaId: string, habitacionNumero: number) {
    if (!trabajadorParaPieza) return;
    setAsignandoCama(true);
    setError(null);
    try {
      if (trabajadorParaPieza.cama_id) {
        await desasignarTrabajador(trabajadorParaPieza.id);
      }
      await asignarTrabajador(usuarioId, {
        contratoEmpresaId,
        trabajadorId: trabajadorParaPieza.id,
        camaId,
        fechaInicio: contrato?.vigencia_desde ?? fechaHoySantiago(),
        fechaFin: contrato?.vigencia_hasta ?? undefined
      });
      setMensajeExito(`¡Listo! ${trabajadorParaPieza.nombre} quedó en la Pieza #${habitacionNumero}.`);
      setTrabajadorParaPieza(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo asignar la pieza.");
    } finally {
      setAsignandoCama(false);
    }
  }

  async function handleDesasignarDesdeFicha() {
    if (!trabajadorFicha) return;
    setError(null);
    try {
      await desasignarTrabajador(trabajadorFicha.id);
      setMensajeExito(`Pieza liberada para ${trabajadorFicha.nombre}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo quitar la pieza.");
    }
  }

  async function handleEliminarDesdeFicha() {
    if (!trabajadorFicha) return;
    setError(null);
    try {
      await eliminarTrabajador(trabajadorFicha.id);
      setMensajeExito(`${trabajadorFicha.nombre} fue eliminado de la lista.`);
      setTrabajadorFicha(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar.");
    }
  }

  return (
    <div className="ui-operativa mx-auto flex w-full max-w-4xl flex-col gap-3">
      {onVolver && (
        <button
          type="button"
          onClick={onVolver}
          className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-xl bg-white border border-brand-border px-3.5 py-2 text-sm font-bold text-brand-ink hover:bg-brand-sand transition shadow-2xs"
        >
          <IconChevronLeft className="h-4 w-4" />
          <span>Volver</span>
        </button>
      )}

      {/* Mensajes de Éxito / Error */}
      {mensajeExito && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm font-bold text-emerald-950 shadow-2xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <IconCheckCircle className="h-5 w-5 text-emerald-700 shrink-0" />
            <span className="break-words">{mensajeExito}</span>
          </div>
          <button
            type="button"
            aria-label="Cerrar aviso"
            onClick={() => setMensajeExito(null)}
            className="text-emerald-800 hover:text-emerald-950 p-1 font-bold shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 p-3.5 text-sm font-semibold text-red-800"
        >
          ⚠️ {error}
        </div>
      )}

      {/* 1. Resumen claro + 2 botones grandes para agregar personas */}
      <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-4 shadow-card space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-sm font-bold text-brand-ink">
            <span>
              {nomina.length} {contrato ? `de ${contrato.headcount}` : ""} personas anotadas
            </span>
            <span className="text-emerald-800">{conCama.length} con pieza</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-brand-sand/80">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${porcentajeConPieza}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setMostrarAgregarUno(true);
            }}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-4 py-3 text-base font-black text-white shadow-brand active:scale-95 transition"
          >
            <IconPlus className="h-5 w-5" />
            <span>Agregar persona</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setError(null);
              setMostrarPegarVarios(true);
            }}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-brand-border bg-white px-4 py-3 text-base font-bold text-brand-ink hover:bg-brand-sand/50 active:scale-95 transition"
          >
            <span aria-hidden="true">📋</span>
            <span>Pegar lista de WhatsApp</span>
          </button>
        </div>
      </div>

      {/* 2. Filtros grandes en 3 columnas iguales + buscador si hay > 6 personas */}
      <div className="rounded-2xl border border-brand-border/70 bg-brand-card p-2.5 shadow-sm space-y-2.5">
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            aria-pressed={filtro === "todos"}
            onClick={() => setFiltro("todos")}
            className={`min-h-11 rounded-xl px-2 py-2 text-xs sm:text-sm font-black transition ${
              filtro === "todos"
                ? "bg-brand-terracotta-deep text-white shadow-sm"
                : "bg-brand-sand/50 text-brand-ink/80 hover:text-brand-ink"
            }`}
          >
            Todos ({nomina.length})
          </button>
          <button
            type="button"
            aria-pressed={filtro === "pendientes"}
            onClick={() => setFiltro("pendientes")}
            className={`min-h-11 rounded-xl px-2 py-2 text-xs sm:text-sm font-black transition ${
              filtro === "pendientes"
                ? "bg-amber-800 text-white shadow-sm"
                : "bg-brand-sand/50 text-brand-ink/80 hover:text-brand-ink"
            }`}
          >
            Sin pieza ({sinCama.length})
          </button>
          <button
            type="button"
            aria-pressed={filtro === "asignados"}
            onClick={() => setFiltro("asignados")}
            className={`min-h-11 rounded-xl px-2 py-2 text-xs sm:text-sm font-black transition ${
              filtro === "asignados"
                ? "bg-emerald-800 text-white shadow-sm"
                : "bg-brand-sand/50 text-brand-ink/80 hover:text-brand-ink"
            }`}
          >
            Con pieza ({conCama.length})
          </button>
        </div>

        {nomina.length > 6 && (
          <div className="relative">
            <IconSearch className="absolute left-3 top-3 h-4 w-4 text-brand-muted" />
            <input
              type="text"
              aria-label="Buscar persona por nombre"
              placeholder="Buscar persona por nombre…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="w-full min-h-11 rounded-xl border border-brand-border bg-white pl-9 pr-10 py-2 text-sm text-brand-ink placeholder:text-stone-400 focus:border-brand-terracotta focus:outline-none"
            />
            {busqueda && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setBusqueda("")}
                className="absolute right-0 top-0 min-h-11 min-w-11 text-sm font-bold text-brand-ink/80"
              >
                ✕
              </button>
            )}
          </div>
        )}
      </div>

      {/* 3. Tarjetas grandes y claras por persona */}
      <div className="space-y-2.5">
        {nominaFiltrada.map((t) => {
          const tienePieza = !!t.cama_id;

          return (
            <div
              key={t.id}
              className={`flex flex-col gap-3 rounded-2xl border p-4 shadow-sm transition-all ${
                tienePieza
                  ? "border-brand-border/80 bg-brand-card"
                  : "border-amber-300 bg-amber-50/50"
              }`}
            >
              <button
                type="button"
                onClick={() => setTrabajadorFicha(t)}
                className="flex items-center gap-3 min-w-0 text-left w-full"
              >
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl font-bold ${
                    tienePieza
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  <IconUser className="h-5 w-5" />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-bold text-brand-ink leading-tight break-words">
                    {t.nombre}
                  </p>

                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {tienePieza ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-0.5 text-xs font-black text-emerald-900 border border-emerald-300">
                        <IconBed className="h-3.5 w-3.5 text-emerald-700" />
                        <span>
                          Pieza #{t.habitacion_numero ?? "?"}
                          {t.cama_numero ? ` · Cama ${t.cama_numero}` : ""}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-0.5 text-xs font-black text-amber-950 border border-amber-300">
                        Falta darle pieza
                      </span>
                    )}
                    <span className="text-xs font-semibold text-brand-muted">
                      {t.comidas_mes && t.comidas_mes > 0
                        ? `· ${t.comidas_mes} ${t.comidas_mes === 1 ? "comida" : "comidas"} este mes`
                        : "· Sin comidas este mes"}
                    </span>
                  </div>
                </div>
              </button>

              {/* Botones claros y cómodos para el pulgar */}
              <div className="flex items-center gap-2">
                {!tienePieza && (
                  <button
                    type="button"
                    onClick={() => setTrabajadorParaPieza(t)}
                    className="flex-1 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-terracotta-deep px-4 py-2.5 text-sm sm:text-base font-black text-white shadow-sm active:scale-95 transition"
                  >
                    <IconBed className="h-5 w-5" />
                    <span>Dar pieza</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setTrabajadorFicha(t)}
                  className={`flex-1 inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-sm sm:text-base font-black active:scale-95 transition ${
                    tienePieza
                      ? "border-brand-border bg-white text-brand-ink hover:bg-brand-sand/50"
                      : "border-brand-border bg-white text-brand-ink hover:bg-brand-sand/50"
                  }`}
                >
                  <span>Ver ficha</span>
                  <IconChevronRight className="h-4 w-4 text-brand-terracotta-deep" />
                </button>
              </div>
            </div>
          );
        })}

        {!nominaFiltrada.length && (
          <div className="rounded-3xl border border-dashed border-brand-border bg-brand-card p-8 text-center text-sm font-semibold text-brand-muted">
            {nomina.length === 0
              ? "Todavía no hay personas anotadas. Toca «Agregar persona» o «Pegar lista de WhatsApp» arriba."
              : busqueda
              ? `No encontramos a nadie con "${busqueda}".`
              : "No hay personas en este filtro."}
          </div>
        )}
      </div>

      {/* 4. Panel opcional colapsado: Reservar camas sin nombres */}
      <div className="rounded-2xl border border-brand-border/70 bg-brand-card p-3 shadow-2xs space-y-3">
        <button
          type="button"
          onClick={() => setMostrarCuposSinNombre((v) => !v)}
          className="flex w-full min-h-11 items-center justify-between gap-2 px-1 text-left text-sm font-bold text-brand-ink"
        >
          <span>Reservar camas antes de tener los nombres</span>
          <span className="text-xs font-black text-brand-terracotta-deep shrink-0">
            {mostrarCuposSinNombre ? "Ocultar ▲" : "Abrir ▼"}
          </span>
        </button>
        {mostrarCuposSinNombre && (
          <CuposEmpresaPanel contrato={contrato} usuarioId={usuarioId} nomina={nomina} />
        )}
      </div>

      {/* Diálogo: Agregar 1 persona */}
      {mostrarAgregarUno && (
        <Dialogo
          titulo="Agregar persona"
          onCerrar={() => !guardandoNombres && setMostrarAgregarUno(false)}
          className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleAgregarIndividual}
            className="w-full max-w-md rounded-3xl border border-brand-border bg-brand-card p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-brand-border/60">
              <h3 className="font-display text-lg font-black text-brand-ink">Agregar persona</h3>
              <button
                type="button"
                onClick={() => setMostrarAgregarUno(false)}
                aria-label="Cerrar"
                className="rounded-xl p-2 text-brand-muted hover:bg-brand-sand"
              >
                <IconClose className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label htmlFor="nomina-nombre-uno" className="block text-sm font-bold text-brand-ink mb-1">
                Nombre y apellido
              </label>
              <input
                id="nomina-nombre-uno"
                type="text"
                autoFocus
                required
                placeholder="Ej: Manuel Rojas"
                value={nombreIndividual}
                onChange={(e) => setNombreIndividual(e.target.value)}
                className="w-full min-h-12 rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={guardandoNombres}
                onClick={() => setMostrarAgregarUno(false)}
                className="min-h-12 rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm font-bold text-brand-ink/80"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardandoNombres || !nombreIndividual.trim()}
                className="min-h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-brand-terracotta-deep px-5 py-2.5 text-base font-black text-white shadow-brand disabled:opacity-50"
              >
                <IconCheck className="h-5 w-5" />
                <span>{guardandoNombres ? "Guardando…" : "Guardar persona"}</span>
              </button>
            </div>
          </form>
        </Dialogo>
      )}

      {/* Diálogo: Pegar lista desde WhatsApp */}
      {mostrarPegarVarios && (
        <Dialogo
          titulo="Pegar lista de personas"
          onCerrar={() => !guardandoNombres && setMostrarPegarVarios(false)}
          className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl border border-brand-border bg-brand-card p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-brand-border/60">
              <div>
                <h3 className="font-display text-lg font-black text-brand-ink">
                  Pegar lista de WhatsApp
                </h3>
                <p className="text-xs text-brand-muted">Escribe o pega un nombre por línea</p>
              </div>
              <button
                type="button"
                onClick={() => setMostrarPegarVarios(false)}
                aria-label="Cerrar"
                className="rounded-xl p-2 text-brand-muted hover:bg-brand-sand"
              >
                <IconClose className="h-5 w-5" />
              </button>
            </div>

            <textarea
              aria-label="Nombres de trabajadores, uno por línea"
              rows={6}
              autoFocus
              value={nombresMultiples}
              onChange={(e) => setNombresMultiples(e.target.value)}
              placeholder={"Carlos Silva\nPedro Gómez\nAndrés Castro"}
              className="w-full rounded-xl border border-brand-border bg-white p-3 text-base text-brand-ink focus:border-brand-terracotta focus:outline-none"
            />

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={guardandoNombres}
                onClick={() => setMostrarPegarVarios(false)}
                className="min-h-12 rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm font-bold text-brand-ink/80"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={guardandoNombres || !nombresMultiples.trim()}
                onClick={handleAgregarVarios}
                className="min-h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-brand-terracotta-deep px-5 py-2.5 text-base font-black text-white shadow-brand disabled:opacity-50"
              >
                <IconCheck className="h-5 w-5" />
                <span>{guardandoNombres ? "Guardando…" : "Guardar lista"}</span>
              </button>
            </div>
          </div>
        </Dialogo>
      )}

      {/* Diálogo: Elegir Pieza Libre */}
      {trabajadorParaPieza && (
        <Dialogo
          titulo="Elegir pieza"
          onCerrar={() => setTrabajadorParaPieza(null)}
          className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl border border-brand-border bg-brand-card p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-brand-border/60">
              <div>
                <span className="text-xs font-black uppercase tracking-wider text-brand-terracotta-deep">
                  Elegir pieza para
                </span>
                <h3 className="font-display text-lg font-black text-brand-ink">
                  {trabajadorParaPieza.nombre}
                </h3>
                <p className="text-xs text-brand-muted mt-0.5">
                  Toca una pieza libre para asignarla al instante:
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTrabajadorParaPieza(null)}
                aria-label="Cerrar asignación de pieza"
                className="rounded-xl p-2 text-brand-muted hover:bg-brand-sand"
              >
                <IconClose className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {habitacionesDisponibles.map((h) => (
                <button
                  key={h.numero}
                  type="button"
                  disabled={asignandoCama}
                  onClick={() => handleElegirCama(h.primeraCamaId, h.numero)}
                  className="w-full flex min-h-16 items-center justify-between rounded-2xl border border-brand-border bg-white hover:border-brand-terracotta hover:bg-brand-sand/40 px-4 py-3 text-left shadow-2xs active:scale-[0.98] transition disabled:opacity-50"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-sand-deep text-brand-terracotta-deep">
                      <IconBed className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-display text-base font-black text-brand-ink">
                        Pieza #{h.numero}
                      </p>
                      <p className="text-xs font-bold text-emerald-800">
                        {h.camasLibresCount}{" "}
                        {h.camasLibresCount === 1 ? "cama libre" : "camas libres"}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-xl bg-brand-sand px-3 py-1.5 text-xs font-black text-brand-ink">
                    <span>Elegir</span>
                    <IconChevronRight className="h-3.5 w-3.5" />
                  </span>
                </button>
              ))}

              {habitacionesDisponibles.length === 0 && (
                <div
                  role="alert"
                  className="rounded-2xl border border-red-200 bg-red-50 p-4 text-center text-sm text-red-900 space-y-1"
                >
                  <p className="font-bold">No hay piezas libres en este momento</p>
                  <p className="text-xs text-red-800">
                    Revisa si hay camas que se puedan liberar o pasajeros que ya salieron.
                  </p>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-brand-border/60 flex justify-end">
              <button
                type="button"
                onClick={() => setTrabajadorParaPieza(null)}
                className="min-h-11 rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-bold text-brand-ink/80"
              >
                Cerrar
              </button>
            </div>
          </div>
        </Dialogo>
      )}

      {/* Ficha completa del trabajador (pieza/cama, contrato, consumos y opciones) */}
      {trabajadorFicha && (
        <FichaTrabajadorModal
          trabajadorId={trabajadorFicha.id}
          onCerrar={() => setTrabajadorFicha(null)}
          onCambiarPieza={() => {
            const actual = trabajadorFicha;
            setTrabajadorFicha(null);
            setTrabajadorParaPieza(actual);
          }}
          onQuitarPieza={handleDesasignarDesdeFicha}
          onEliminarTrabajador={handleEliminarDesdeFicha}
        />
      )}
    </div>
  );
}
