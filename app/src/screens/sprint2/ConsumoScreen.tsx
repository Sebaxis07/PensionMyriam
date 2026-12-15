import { AvisoInterfaz, describirErrorUi } from "../../components/MensajeInterfaz";
import { Dialogo } from "../../components/Dialogo";
import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@powersync/react";
import {
  useConsumoHoy,
  type TrabajadorConsumoRow
} from "../../features/consumo/useConsumoHoy";
import { consumoRapido } from "../../features/consumo/consumoRapido";
import { registrarConsumo, ConsumoDuplicadoError, type TipoConsumo } from "../../features/consumo/registrarConsumo";
import { corregirConsumo } from "../../features/consumo/corregirConsumo";
import { useProductosExtra } from "../../features/consumo/useProductosExtra";
import { crearProductoExtra } from "../../features/consumo/crearProductoExtra";
import {
  justificarDescuadre,
  MOTIVOS_DESCUADRE,
  ETIQUETAS_MOTIVO,
  type MotivoDescuadre
} from "../../features/conciliacion/justificarDescuadre";
import { recalcularConciliacion, obtenerConciliacionDeHoy } from "../../features/conciliacion/useConciliacion";
import { fechaHoySantiago } from "../../lib/fechaNegocio";
import {
  IconCheck,
  IconCheckCircle,
  IconSearch,
  IconUser
} from "../../components/Icons";
import {
  SERVICIOS_INFO,
  obtenerServicioSugeridoPorHora
} from "../../features/consumo/serviciosInfo";

// Tipos que facturan por CONTRATO COMPLETO (tipo_consumo_config) y por
// lo tanto generan fila en conciliacion_diaria — "colacion" no entra
// acá (se factura por consumo real, nunca tiene "faltantes" que
// justificar).
const TIPOS_CON_CONCILIACION: TipoConsumo[] = ["cama_noche", "desayuno", "almuerzo", "cena"];

const NOMBRE_PRODUCTO_REPETICION = "Repetición (sin costo)";

type ConsumoRecienteRow = {
  id: string;
  tipo_consumo: TipoConsumo;
  recargo: number;
  fecha_hora: string;
  producto_extra_id?: string | null;
  producto_nombre?: string | null;
};

interface ConsumoScreenProps {
  usuarioId: string;
  contratoEmpresaId: string;
  usuarioRol?: string;
  empresaNombre?: string;
  headcount?: number;
  tipoRacion?: TipoConsumo;
  productoExtraIdInicial?: string;
  recargoExtraInicial?: number;
  onCambiarComida?: () => void;
  onCambiarEmpresa?: () => void;
}

export function ConsumoScreen({
  usuarioId,
  contratoEmpresaId,
  headcount,
  tipoRacion: tipoRacionProp,
  productoExtraIdInicial = "",
  recargoExtraInicial = 0,
  onCambiarComida,
  onCambiarEmpresa
}: ConsumoScreenProps) {
  const servicioSugeridoActual = useMemo(() => obtenerServicioSugeridoPorHora(), []);
  const tipoRacion: TipoConsumo = tipoRacionProp ?? servicioSugeridoActual;

  const filas = useConsumoHoy(contratoEmpresaId, tipoRacion);

  const [seleccionados, setSeleccionados] = useState<string[]>([]);
  const [guardandoLote, setGuardandoLote] = useState(false);
  const [guardandoId, setGuardandoId] = useState<string | null>(null);
  const [mensajesError, setMensajesError] = useState<string[]>([]);
  const [toastExito, setToastExito] = useState<string | null>(null);

  // Modal de "quedaron faltantes" tras un registro en lote
  const [faltantesPendientes, setFaltantesPendientes] = useState<number | null>(null);
  const [justificandoFaltante, setJustificandoFaltante] = useState(false);
  const [motivoFaltante, setMotivoFaltante] = useState<MotivoDescuadre>("ausencia_justificada");
  const [supervisorFaltante, setSupervisorFaltante] = useState("");
  const [errorFaltante, setErrorFaltante] = useState<string | null>(null);

  // Repetición (segundo plato, sin costo)
  const [pidiendoRepeticion, setPidiendoRepeticion] = useState<string | null>(null);

  // Catálogo de productos extra para colación
  const productosExtra = useProductosExtra();
  const [productoExtraId, setProductoExtraId] = useState<string>(productoExtraIdInicial);
  const [recargoExtra, setRecargoExtra] = useState<number>(recargoExtraInicial);

  useEffect(() => {
    if (productoExtraIdInicial) {
      setProductoExtraId(productoExtraIdInicial);
      setRecargoExtra(recargoExtraInicial);
    }
  }, [productoExtraIdInicial, recargoExtraInicial]);

  useEffect(() => {
    if (!productoExtraId && productosExtra.length > 0) {
      setProductoExtraId(productosExtra[0].id);
      setRecargoExtra(productosExtra[0].precio_unitario);
    }
  }, [productosExtra, productoExtraId]);

  // Limpiar selección al cambiar empresa o tipo de comida
  useEffect(() => {
    setSeleccionados([]);
    setMensajesError([]);
  }, [contratoEmpresaId, tipoRacion]);

  // Modal de opciones individuales / corrección
  const [trabajadorSeleccionado, setTrabajadorSeleccionado] = useState<TrabajadorConsumoRow | null>(null);
  const [guardandoAccion, setGuardandoAccion] = useState(false);
  const [consumoACorregir, setConsumoACorregir] = useState<ConsumoRecienteRow | null>(null);
  const [motivoCorreccion, setMotivoCorreccion] = useState("");

  // Búsqueda y 2 pestañas claras (Faltan / Ya comieron)
  const [busquedaTrabajador, setBusquedaTrabajador] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<"pendientes" | "servidos">("pendientes");

  const { data: consumosTrabajador } = useQuery<ConsumoRecienteRow>(
    `select c.id, c.tipo_consumo, c.recargo, c.fecha_hora, c.producto_extra_id, pe.nombre as producto_nombre
     from consumo c
     left join producto_extra pe on pe.id = c.producto_extra_id
     where c.trabajador_id = ? and c.consumo_corregido_id is null
     order by c.fecha_hora desc limit 8`,
    [trabajadorSeleccionado?.id ?? ""]
  );

  const pendientes = useMemo(() => filas.filter((f) => !f.ya_registrado), [filas]);
  const servidos = useMemo(() => filas.filter((f) => !!f.ya_registrado), [filas]);

  const dotacionTotal = headcount || filas.length || 1;
  const porcentajeServido = Math.min(100, Math.round((servidos.length / dotacionTotal) * 100));

  const trabajadoresFiltrados = useMemo(() => {
    return filas.filter((f) => {
      if (filtroEstado === "pendientes" && f.ya_registrado) return false;
      if (filtroEstado === "servidos" && !f.ya_registrado) return false;
      if (busquedaTrabajador.trim()) {
        const q = busquedaTrabajador.toLowerCase().trim();
        return f.nombre.toLowerCase().includes(q);
      }
      return true;
    });
  }, [filas, filtroEstado, busquedaTrabajador]);

  function alternarSeleccion(id: string) {
    setSeleccionados((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function alternarSeleccionarTodosPendientes() {
    if (seleccionados.length === pendientes.length) {
      setSeleccionados([]);
    } else {
      setSeleccionados(pendientes.map((p) => p.id));
    }
  }

  // 1-Toque: Marcado directo de un trabajador individual
  async function handleMarcarIndividual(trabajador: TrabajadorConsumoRow) {
    if (tipoRacion === "colacion" && !productoExtraId) {
      setMensajesError(["Primero elige una colación en el paso anterior."]);
      return;
    }

    setGuardandoId(trabajador.id);
    setMensajesError([]);
    try {
      const opciones =
        tipoRacion === "colacion"
          ? {
              productoExtraId,
              recargo: Number(recargoExtra) || 0
            }
          : undefined;

      await registrarConsumo(usuarioId, {
        trabajadorId: trabajador.id,
        tipoConsumo: tipoRacion,
        productoExtraId: opciones?.productoExtraId,
        recargo: opciones?.recargo
      });

      const info = SERVICIOS_INFO[tipoRacion];
      setToastExito(`✓ ${info.nombreCorto} anotado para ${trabajador.nombre}`);
      setTimeout(() => setToastExito(null), 3500);

      setSeleccionados((prev) => prev.filter((id) => id !== trabajador.id));
    } catch (err) {
      setMensajesError([describirErrorUi(err instanceof Error ? err.message : "Error al registrar la ración.")]);
    } finally {
      setGuardandoId(null);
    }
  }

  // Marcado múltiple en lote
  async function handleMarcarLote() {
    if (!seleccionados.length) return;

    if (tipoRacion === "colacion" && !productoExtraId) {
      setMensajesError(["Primero elige una colación en el paso anterior."]);
      return;
    }

    setGuardandoLote(true);
    setMensajesError([]);
    try {
      const opciones =
        tipoRacion === "colacion"
          ? {
              productoExtraId,
              recargo: Number(recargoExtra) || 0
            }
          : undefined;

      const resultados = await consumoRapido(usuarioId, seleccionados, tipoRacion, opciones);
      const fallidos = resultados.filter((r) => !r.ok && r.error);
      const exitosos = resultados.filter((r) => r.ok).length;

      if (fallidos.length) {
        setMensajesError(fallidos.map((f) => f.error!));
      }
      if (exitosos > 0) {
        const info = SERVICIOS_INFO[tipoRacion];
        setToastExito(`✓ Se anotaron ${exitosos} ${info.nombreCorto.toLowerCase()}(s)`);
        setTimeout(() => setToastExito(null), 4000);
      }

      const quedanSinRegistrar = pendientes.length - exitosos;
      if (quedanSinRegistrar > 0 && headcount && TIPOS_CON_CONCILIACION.includes(tipoRacion)) {
        setFaltantesPendientes(quedanSinRegistrar);
        setMotivoFaltante("ausencia_justificada");
        setSupervisorFaltante("");
        setErrorFaltante(null);
      }

      setSeleccionados([]);
    } finally {
      setGuardandoLote(false);
    }
  }

  async function recalcularSilencioso() {
    try {
      await recalcularConciliacion(contratoEmpresaId, fechaHoySantiago());
    } catch {
      // Silencioso: el cierre nocturno recalcula igual si está offline.
    }
  }

  async function handleCerrarFaltantesMasTarde() {
    setFaltantesPendientes(null);
    await recalcularSilencioso();
  }

  async function handleJustificarFaltanteAhora() {
    if (!supervisorFaltante.trim()) {
      setErrorFaltante("Escribe el nombre del supervisor que autorizó.");
      return;
    }
    setJustificandoFaltante(true);
    setErrorFaltante(null);
    try {
      await recalcularConciliacion(contratoEmpresaId, fechaHoySantiago());
      const conciliacionId = await obtenerConciliacionDeHoy(contratoEmpresaId, fechaHoySantiago(), tipoRacion);
      if (!conciliacionId) {
        throw new Error("No se pudo encontrar la conciliación de hoy para este servicio. Inténtalo desde Conciliación más tarde.");
      }
      await justificarDescuadre(usuarioId, {
        conciliacionDiariaId: conciliacionId,
        motivo: motivoFaltante,
        supervisorNombre: supervisorFaltante.trim()
      });
      setFaltantesPendientes(null);
      setToastExito("✓ Motivo guardado. Queda visible en Conciliación.");
      setTimeout(() => setToastExito(null), 4000);
    } catch (err) {
      setErrorFaltante(describirErrorUi(err instanceof Error ? err.message : "No se pudo guardar el motivo."));
    } finally {
      setJustificandoFaltante(false);
    }
  }

  async function handlePedirRepeticion(trabajador: TrabajadorConsumoRow) {
    setPidiendoRepeticion(trabajador.id);
    setMensajesError([]);
    try {
      let repeticionId = productosExtra.find((p) => p.nombre === NOMBRE_PRODUCTO_REPETICION)?.id;
      if (!repeticionId) {
        repeticionId = await crearProductoExtra({ nombre: NOMBRE_PRODUCTO_REPETICION, precioUnitario: 0 });
      }
      await registrarConsumo(usuarioId, {
        trabajadorId: trabajador.id,
        tipoConsumo: "colacion",
        productoExtraId: repeticionId,
        recargo: 0
      });
      setToastExito(`✓ Repetición anotada para ${trabajador.nombre} (sin costo)`);
      setTimeout(() => setToastExito(null), 3500);
    } catch (err) {
      if (err instanceof ConsumoDuplicadoError) {
        setMensajesError([`${trabajador.nombre} ya tiene una colación o repetición registrada hoy. Solo se puede anotar una por día.`]);
      } else {
        setMensajesError([describirErrorUi(err instanceof Error ? err.message : "No se pudo anotar la repetición.")]);
      }
    } finally {
      setPidiendoRepeticion(null);
    }
  }

  async function handleGuardarColacionIndividual() {
    if (!trabajadorSeleccionado || !productoExtraId) return;
    setGuardandoAccion(true);
    try {
      await registrarConsumo(usuarioId, {
        trabajadorId: trabajadorSeleccionado.id,
        tipoConsumo: "colacion",
        productoExtraId,
        recargo: Number(recargoExtra) || 0
      });
      setTrabajadorSeleccionado(null);
      setToastExito(`✓ Colación registrada para ${trabajadorSeleccionado.nombre}`);
      setTimeout(() => setToastExito(null), 3500);
    } catch (err) {
      setMensajesError([describirErrorUi(err instanceof Error ? err.message : "Error al registrar la colación.")]);
    } finally {
      setGuardandoAccion(false);
    }
  }

  async function handleGuardarCorreccion() {
    if (!trabajadorSeleccionado || !motivoCorreccion.trim() || !consumoACorregir) return;
    setGuardandoAccion(true);
    try {
      await corregirConsumo(usuarioId, {
        consumoOriginalId: consumoACorregir.id,
        trabajadorId: trabajadorSeleccionado.id,
        tipoConsumo: consumoACorregir.tipo_consumo,
        productoExtraId: consumoACorregir.producto_extra_id ?? undefined,
        recargo: consumoACorregir.recargo ?? 0,
        justificacion: motivoCorreccion.trim()
      });
      setTrabajadorSeleccionado(null);
      setConsumoACorregir(null);
      setMotivoCorreccion("");
      setToastExito("✓ Corrección guardada con éxito");
      setTimeout(() => setToastExito(null), 3500);
    } catch (err) {
      setMensajesError([describirErrorUi(err instanceof Error ? err.message : "Error al guardar la corrección.")]);
    } finally {
      setGuardandoAccion(false);
    }
  }

  const infoServicio = SERVICIOS_INFO[tipoRacion];
  const textoBotonUno =
    tipoRacion === "colacion"
      ? "Entregar"
      : tipoRacion === "cama_noche"
      ? "Anotar"
      : "Comió";

  return (
    <div className="ui-operativa flex w-full min-w-0 flex-col gap-3 pb-4">
      {/* Toast flotante de éxito */}
      {toastExito && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-3.5 py-3 text-sm font-bold text-emerald-950 shadow-sm"
        >
          <IconCheckCircle className="h-5 w-5 shrink-0 text-emerald-700" />
          <span>{toastExito}</span>
        </div>
      )}

      {/* Resumen de avance limpio */}
      <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-3.5 shadow-card space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-bold text-brand-ink">
            {tipoRacion === "cama_noche" ? (
              <span>🛏️ Noche de cama (manual): {servidos.length} de {dotacionTotal}</span>
            ) : pendientes.length === 0 ? (
              <span className="text-emerald-800">
                ✓ Todos listos ({servidos.length} de {dotacionTotal})
              </span>
            ) : (
              <span>
                Ya comieron <strong className="text-emerald-800">{servidos.length}</strong> · Faltan{" "}
                <strong className="text-amber-800">{pendientes.length}</strong> de {dotacionTotal}
              </span>
            )}
          </p>
          <span className="text-xs font-black text-brand-muted shrink-0">{porcentajeServido}%</span>
        </div>

        <div className="h-2.5 w-full overflow-hidden rounded-full bg-brand-sand/70">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              porcentajeServido === 100
                ? "bg-emerald-600"
                : porcentajeServido > 0
                ? "bg-brand-terracotta-deep"
                : "bg-transparent"
            }`}
            style={{ width: `${porcentajeServido}%` }}
          />
        </div>

        {tipoRacion === "cama_noche" && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3 text-xs text-blue-950 flex items-start gap-2">
            <span className="text-base shrink-0">🛏️</span>
            <p>
              Las noches de cama se anotan solas cada medianoche. Usa esta vista solo si alguien llegó de improvisto.
            </p>
          </div>
        )}

        {tipoRacion === "colacion" && productoExtraId && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs">
            <span className="font-bold text-amber-950">Precio a cobrar por esta entrega:</span>
            <div className="flex items-center gap-1">
              <span className="font-bold text-amber-900">$</span>
              <input
                aria-label="Precio a cobrar por la colación"
                type="number"
                step="100"
                value={recargoExtra}
                onChange={(e) => setRecargoExtra(Number(e.target.value) || 0)}
                className="w-24 rounded-lg border border-amber-300 bg-white px-2 py-1 text-right text-sm font-bold text-brand-ink focus:border-brand-terracotta focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>

      {/* 2 Pestañas grandes y claras: Faltan | Ya comieron */}
      <div className="rounded-2xl border border-brand-border/70 bg-brand-card p-2.5 shadow-sm space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={filtroEstado === "pendientes"}
            onClick={() => setFiltroEstado("pendientes")}
            className={`min-h-12 rounded-xl px-3 py-2 text-sm font-black transition-all ${
              filtroEstado === "pendientes"
                ? "bg-amber-800 text-white shadow-sm"
                : "bg-brand-sand/50 text-brand-ink/80 hover:text-brand-ink"
            }`}
          >
            Faltan ({pendientes.length})
          </button>
          <button
            type="button"
            aria-pressed={filtroEstado === "servidos"}
            onClick={() => setFiltroEstado("servidos")}
            className={`min-h-12 rounded-xl px-3 py-2 text-sm font-black transition-all ${
              filtroEstado === "servidos"
                ? "bg-emerald-700 text-white shadow-sm"
                : "bg-brand-sand/50 text-brand-ink/80 hover:text-brand-ink"
            }`}
          >
            Ya comieron ({servidos.length})
          </button>
        </div>

        {/* Buscador solo cuando la lista es larga (> 6 personas) */}
        {filas.length > 6 && (
          <div className="relative">
            <IconSearch className="absolute left-3 top-3 h-4 w-4 text-brand-muted" />
            <input
              type="text"
              aria-label="Buscar trabajador"
              placeholder="Buscar persona por nombre…"
              value={busquedaTrabajador}
              onChange={(e) => setBusquedaTrabajador(e.target.value)}
              className="w-full min-h-11 rounded-xl border border-brand-border bg-white pl-9 pr-10 py-2 text-sm text-brand-ink placeholder:text-stone-400 focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
            />
            {busquedaTrabajador && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setBusquedaTrabajador("")}
                className="absolute right-0 top-0 min-h-11 min-w-11 text-sm font-bold text-brand-ink/80 hover:text-brand-ink"
              >
                ✕
              </button>
            )}
          </div>
        )}
      </div>

      {/* Atajo para seleccionar pendientes + botón inmediato de Marcar seleccionados */}
      {filtroEstado === "pendientes" && (pendientes.length > 1 || seleccionados.length > 0) && (
        <div className="space-y-2">
          {pendientes.length > 1 && (
            <button
              type="button"
              onClick={alternarSeleccionarTodosPendientes}
              className="w-full min-h-12 rounded-2xl border border-brand-terracotta/40 bg-brand-sand-deep/80 px-4 py-2.5 text-sm font-black text-brand-terracotta-deep hover:bg-brand-sand-deep active:scale-[0.99] transition"
            >
              {seleccionados.length === pendientes.length
                ? "Quitar selección de todos"
                : `Seleccionar a los ${pendientes.length} que faltan`}
            </button>
          )}

          {seleccionados.length > 0 && (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={handleMarcarLote}
                disabled={guardandoLote || (tipoRacion === "colacion" && !productoExtraId)}
                className="w-full inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-5 py-3 text-base font-black text-white shadow-brand active:scale-[0.98] transition disabled:opacity-50"
              >
                <IconCheck className="h-5 w-5" />
                <span>
                  {guardandoLote
                    ? "Guardando…"
                    : `Marcar ${seleccionados.length} ${
                        seleccionados.length === 1 ? "seleccionado" : "seleccionados"
                      }`}
                </span>
              </button>

              {pendientes.length - seleccionados.length > 0 &&
                TIPOS_CON_CONCILIACION.includes(tipoRacion) && (
                  <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950">
                    ⚠️ Quedan <strong>{pendientes.length - seleccionados.length}</strong> sin marcar: al guardar te preguntaremos si quieres justificar ahora o dejarlo para más tarde.
                  </p>
                )}
            </div>
          )}
        </div>
      )}

      {/* Errores si los hay */}
      {mensajesError.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900 font-semibold space-y-1"
        >
          {mensajesError.map((msg, i) => (
            <p key={i}>⚠️ {describirErrorUi(msg)}</p>
          ))}
        </div>
      )}

      {/* Lista de Trabajadores */}
      <div className="space-y-2.5">
        {trabajadoresFiltrados.map((f) => {
          const yaRegistrado = !!f.ya_registrado;
          const seleccionado = seleccionados.includes(f.id);
          const estaGuardando = guardandoId === f.id;

          const iniciales = f.nombre
            .split(" ")
            .map((p) => p[0])
            .slice(0, 2)
            .join("")
            .toUpperCase();

          const horaLegible = f.hora_consumo
            ? new Date(f.hora_consumo).toLocaleTimeString("es-CL", {
                hour: "2-digit",
                minute: "2-digit"
              })
            : null;

          return (
            <div
              key={f.id}
              className={`flex flex-col gap-3 rounded-2xl border p-3.5 transition-all shadow-sm ${
                yaRegistrado
                  ? "border-emerald-300/80 bg-emerald-50/60"
                  : seleccionado
                  ? "border-brand-terracotta bg-white ring-2 ring-brand-terracotta/40"
                  : "border-brand-border/80 bg-brand-card"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                {!yaRegistrado && (
                  <label className="flex min-h-11 min-w-11 shrink-0 items-center justify-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={seleccionado}
                      onChange={() => alternarSeleccion(f.id)}
                      aria-label={`Seleccionar a ${f.nombre} para ${infoServicio.nombreCorto}`}
                      className="h-6 w-6 rounded-md border-brand-border text-brand-terracotta-deep focus:ring-brand-terracotta cursor-pointer"
                    />
                  </label>
                )}

                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl font-bold text-sm ${
                    yaRegistrado
                      ? "bg-emerald-800 text-white"
                      : "bg-brand-sand text-brand-ink"
                  }`}
                >
                  {yaRegistrado ? "✓" : iniciales}
                </div>

                <div className="min-w-0 flex-1">
                  <h4 className="break-words font-display font-bold text-lg text-brand-ink leading-tight">
                    {f.nombre}
                  </h4>
                  {yaRegistrado ? (
                    <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-emerald-800">
                      <span>✓ {infoServicio.nombreCorto} anotado</span>
                      {horaLegible && (
                        <span className="font-normal text-emerald-800/80">
                          ({horaLegible} hrs)
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                      ⏳ Falta anotar
                    </span>
                  )}
                </div>
              </div>

              {/* Botones de acción grandes y claros */}
              <div className="flex items-center gap-2">
                {!yaRegistrado ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleMarcarIndividual(f)}
                      disabled={estaGuardando || (tipoRacion === "colacion" && !productoExtraId)}
                      title={`Marcar ${infoServicio.nombreCorto} para ${f.nombre}`}
                      className="flex-1 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-base font-black text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
                    >
                      <IconCheck className="h-4 w-4" />
                      <span>{estaGuardando ? "Guardando…" : textoBotonUno}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setTrabajadorSeleccionado(f);
                        setConsumoACorregir(null);
                        setMotivoCorreccion("");
                      }}
                      aria-label={`Opciones de consumo de ${f.nombre}`}
                      title="Opciones adicionales (colación extra, correcciones)"
                      className="min-h-[48px] min-w-[48px] rounded-xl border border-brand-border/80 bg-white px-3 text-base font-bold text-brand-ink/80 hover:bg-brand-sand hover:text-brand-ink transition"
                    >
                      ⋯
                    </button>
                  </>
                ) : (
                  <>
                    {infoServicio.esComidaComedor && (
                      <button
                        type="button"
                        onClick={() => handlePedirRepeticion(f)}
                        disabled={pidiendoRepeticion === f.id}
                        title={`Anotar repetición de ${infoServicio.nombreCorto.toLowerCase()} para ${f.nombre} (sin costo)`}
                        className="flex-1 min-h-[44px] rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900 hover:bg-amber-100 active:scale-95 transition disabled:opacity-50"
                      >
                        {pidiendoRepeticion === f.id ? "Anotando…" : "+ Repetición"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setTrabajadorSeleccionado(f);
                        setConsumoACorregir(null);
                        setMotivoCorreccion("");
                      }}
                      title="Ver historial o corregir error"
                      className="min-h-[44px] rounded-xl border border-emerald-300 bg-white px-4 py-2 text-sm font-bold text-emerald-900 hover:bg-emerald-50 active:scale-95 transition"
                    >
                      Corregir / Detalle
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}

        {/* Estado vacío o completado */}
        {!trabajadoresFiltrados.length && (
          <div className="rounded-3xl border border-dashed border-brand-border/80 bg-brand-card p-7 text-center space-y-4">
            {busquedaTrabajador ? (
              <>
                <div className="text-3xl">🔍</div>
                <p className="font-bold text-base text-brand-ink">
                  No se encontró a nadie con &ldquo;{busquedaTrabajador}&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => setBusquedaTrabajador("")}
                  className="min-h-11 rounded-xl bg-brand-sand px-4 py-2 text-sm font-bold text-brand-ink hover:bg-brand-sand-deep"
                >
                  Limpiar búsqueda
                </button>
              </>
            ) : filtroEstado === "pendientes" ? (
              <>
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-800">
                  <IconCheckCircle className="h-8 w-8" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-black text-emerald-900">
                    ¡Todos listos!
                  </h3>
                  <p className="mt-1 text-sm text-brand-ink/80">
                    Toda la empresa ya tiene su {infoServicio.nombreCorto.toLowerCase()} anotado hoy.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  {onCambiarComida && (
                    <button
                      type="button"
                      onClick={onCambiarComida}
                      className="flex-1 min-h-12 rounded-2xl bg-brand-terracotta-deep px-4 py-3 text-sm font-black text-white shadow-brand active:scale-95 transition"
                    >
                      Anotar otra comida
                    </button>
                  )}
                  {onCambiarEmpresa && (
                    <button
                      type="button"
                      onClick={onCambiarEmpresa}
                      className="flex-1 min-h-12 rounded-2xl border border-brand-border bg-white px-4 py-3 text-sm font-bold text-brand-ink hover:bg-brand-sand/50 active:scale-95 transition"
                    >
                      Cambiar de empresa
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="text-3xl">🍽️</div>
                <p className="font-bold text-sm text-brand-ink">
                  Todavía no hay personas anotadas en este turno.
                </p>
              </>
            )}
          </div>
        )}
      </div>

      {/* Barra fija inferior para guardar selección múltiple sin hacer scroll */}
      {seleccionados.length > 0 && (
        <div className="sticky bottom-20 lg:bottom-3 z-20 pt-2">
          <button
            type="button"
            onClick={handleMarcarLote}
            disabled={guardandoLote || (tipoRacion === "colacion" && !productoExtraId)}
            className="w-full inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-5 py-3 text-base font-black text-white shadow-2xl ring-2 ring-white/80 active:scale-[0.98] transition disabled:opacity-50"
          >
            <IconCheck className="h-5 w-5" />
            <span>
              {guardandoLote
                ? "Guardando…"
                : `Marcar ${seleccionados.length} ${
                    seleccionados.length === 1 ? "seleccionado" : "seleccionados"
                  }`}
            </span>
          </button>
        </div>
      )}

      {/* Modal de Detalle Individual, Colación Extra y Corrección Inmutable */}
      {trabajadorSeleccionado && (
        <Dialogo
          titulo="Consumos de la persona seleccionada"
          onCerrar={() => setTrabajadorSeleccionado(null)}
          className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-4 backdrop-blur-sm animate-in fade-in duration-150"
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-brand-border/80 bg-brand-card p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-brand-border/60 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-sand text-brand-ink font-bold">
                  <IconUser className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-brand-ink">
                    {trabajadorSeleccionado.nombre}
                  </h3>
                  <p className="text-sm text-brand-ink/80">Historial y opciones de consumo</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTrabajadorSeleccionado(null)}
                aria-label="Cerrar diálogo"
                className="rounded-full p-1.5 text-brand-ink/80 hover:bg-brand-sand hover:text-brand-ink"
              >
                ✕
              </button>
            </div>

            {consumoACorregir ? (
              <div className="rounded-2xl border border-amber-300 bg-amber-50/80 p-4 space-y-3">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-900">
                    Corrección de Ración
                  </span>
                  <h4 className="font-display text-base font-bold text-brand-ink">
                    Corregir {SERVICIOS_INFO[consumoACorregir.tipo_consumo]?.label}
                  </h4>
                  <p className="text-xs text-brand-ink/80 mt-0.5">
                    El registro original se conserva. La corrección queda anotada aparte con su motivo; no borra lo registrado ni cambia la tarifa pactada del contrato.
                  </p>
                </div>

                <div>
                  <label htmlFor="consumoscreen-motivocorreccion-1" className="block text-sm font-bold text-brand-ink mb-1">
                    Motivo obligatorio de la corrección <span className="text-brand-terracotta-deep">*</span>
                  </label>
                  <textarea
                    id="consumoscreen-motivocorreccion-1"
                    rows={2}
                    required
                    placeholder="Ej: Turno extraordinario en faena / Marcado por error en mesón"
                    value={motivoCorreccion}
                    onChange={(e) => setMotivoCorreccion(e.target.value)}
                    className="w-full rounded-xl border border-brand-border bg-white p-2.5 text-sm text-brand-ink focus:border-brand-terracotta focus:outline-none"
                  />
                </div>

                <div className="flex gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setConsumoACorregir(null);
                      setMotivoCorreccion("");
                    }}
                    className="rounded-xl border border-brand-border bg-white px-3.5 py-2 text-sm font-bold text-brand-ink/80 hover:text-brand-ink"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleGuardarCorreccion}
                    disabled={!motivoCorreccion.trim() || guardandoAccion}
                    className="rounded-xl bg-brand-terracotta-deep px-4 py-2 text-sm font-bold text-white shadow-brand disabled:opacity-50"
                  >
                    {guardandoAccion ? "Guardando…" : "Confirmar anulación/corrección"}
                  </button>
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <h4 className="text-sm font-bold uppercase tracking-wider text-brand-ink/80">
                Raciones registradas recientemente
              </h4>

              {consumosTrabajador && consumosTrabajador.length > 0 ? (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {consumosTrabajador.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded-xl border border-brand-border/60 bg-white p-3 shadow-sm"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="text-xl">{SERVICIOS_INFO[c.tipo_consumo]?.icon}</span>
                        <div>
                          <p className="text-sm font-bold text-brand-ink">
                            {c.producto_nombre
                              ? `${c.producto_nombre} (Colación)`
                              : SERVICIOS_INFO[c.tipo_consumo]?.label}
                          </p>
                          <p className="text-xs text-brand-ink/80">
                            {new Date(c.fecha_hora).toLocaleTimeString("es-CL", {
                              hour: "2-digit",
                              minute: "2-digit"
                            })}{" "}
                            hrs · {new Date(c.fecha_hora).toLocaleDateString("es-CL")}
                            {c.recargo > 0 && ` · Cobro: $${c.recargo.toLocaleString("es-CL")}`}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setConsumoACorregir(c);
                          setMotivoCorreccion("");
                        }}
                        className="rounded-lg border border-brand-border bg-brand-sand/30 px-2.5 py-1 text-xs font-bold text-brand-ink/80 hover:border-brand-terracotta hover:text-brand-terracotta-deep transition"
                      >
                        Corregir
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl border border-brand-border/40 bg-brand-sand/20 p-3 text-center text-sm text-brand-ink/80">
                  No hay consumos registrados para este trabajador hoy.
                </p>
              )}
            </div>

            <div className="border-t border-brand-border/60 pt-3 space-y-2.5">
              <h4 className="text-sm font-bold uppercase tracking-wider text-brand-ink">
                Entregar Colación de Terreno o Plato Especial
              </h4>

              {productosExtra.length > 0 ? (
                <div className="space-y-2">
                  <select
                    aria-label="Colación o plato especial"
                    value={productoExtraId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setProductoExtraId(id);
                      const prod = productosExtra.find((p) => p.id === id);
                      if (prod) setRecargoExtra(prod.precio_unitario);
                    }}
                    className="w-full rounded-xl border border-brand-border bg-white p-2.5 text-sm font-bold text-brand-ink focus:border-brand-terracotta focus:outline-none"
                  >
                    {productosExtra.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} — ${p.precio_unitario.toLocaleString("es-CL")}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-brand-ink/80">Monto adicional:</span>
                    <input
                      aria-label="Monto adicional de la colación"
                      type="number"
                      step="100"
                      value={recargoExtra}
                      onChange={(e) => setRecargoExtra(Number(e.target.value) || 0)}
                      className="w-full rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-bold text-brand-ink focus:border-brand-terracotta focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleGuardarColacionIndividual}
                    disabled={guardandoAccion || !productoExtraId}
                    className="w-full rounded-xl bg-brand-terracotta-deep py-2.5 text-sm font-bold text-white shadow-brand transition disabled:opacity-50"
                  >
                    {guardandoAccion ? "Guardando…" : "Registrar colación para este trabajador"}
                  </button>
                </div>
              ) : (
                <p className="text-sm text-brand-ink/80">
                  No hay productos cargados en el catálogo de colaciones.
                </p>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setTrabajadorSeleccionado(null)}
                className="rounded-xl border border-brand-border bg-brand-sand/40 px-4 py-2 text-sm font-bold text-brand-ink hover:bg-brand-sand"
              >
                Cerrar
              </button>
            </div>
          </div>
        </Dialogo>
      )}

      {/* Modal: quedaron personas sin esta comida registrada tras el lote */}
      {faltantesPendientes !== null && (
        <Dialogo
          titulo="Personas sin registrar"
          onCerrar={() => {
            if (!justificandoFaltante) handleCerrarFaltantesMasTarde();
          }}
          className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-amber-300 bg-brand-card p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl">⚠️</span>
              <div>
                <h3 className="font-display text-lg font-bold text-brand-ink">
                  Quedaron {faltantesPendientes} sin {infoServicio.nombreCorto.toLowerCase()}
                </h3>
                <p className="text-sm text-brand-ink/80 mt-0.5">
                  La empresa se sigue facturando por el contrato completo. Puedes dejar el motivo ahora o más tarde desde Conciliación — ningún dato se pierde.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="consumoscreen-motivofaltante" className="block text-sm font-bold text-brand-ink mb-1">
                Motivo
              </label>
              <select
                id="consumoscreen-motivofaltante"
                disabled={justificandoFaltante}
                value={motivoFaltante}
                onChange={(e) => setMotivoFaltante(e.target.value as MotivoDescuadre)}
                className="w-full rounded-xl border border-brand-border bg-white p-2.5 text-sm font-bold text-brand-ink focus:border-brand-terracotta focus:outline-none"
              >
                {MOTIVOS_DESCUADRE.map((m) => (
                  <option key={m} value={m}>
                    {ETIQUETAS_MOTIVO[m]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="consumoscreen-supervisorfaltante" className="block text-sm font-bold text-brand-ink mb-1">
                Supervisor que autorizó <span className="text-brand-terracotta-deep">*</span>
              </label>
              <input
                id="consumoscreen-supervisorfaltante"
                type="text"
                disabled={justificandoFaltante}
                placeholder="Nombre del supervisor"
                value={supervisorFaltante}
                onChange={(e) => setSupervisorFaltante(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-white p-2.5 text-sm text-brand-ink focus:border-brand-terracotta focus:outline-none"
              />
            </div>

            {errorFaltante && <AvisoInterfaz tono="error">{errorFaltante}</AvisoInterfaz>}

            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={justificandoFaltante}
                onClick={handleCerrarFaltantesMasTarde}
                className="rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm font-bold text-brand-ink/80 hover:text-brand-ink"
              >
                Más tarde
              </button>
              <button
                type="button"
                disabled={justificandoFaltante}
                onClick={handleJustificarFaltanteAhora}
                className="rounded-xl bg-brand-terracotta-deep px-4 py-2.5 text-sm font-bold text-white shadow-brand disabled:opacity-50"
              >
                {justificandoFaltante ? "Guardando…" : "Justificar ahora"}
              </button>
            </div>
          </div>
        </Dialogo>
      )}
    </div>
  );
}
