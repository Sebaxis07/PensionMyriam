import { AvisoInterfaz, describirErrorUi } from "../../components/MensajeInterfaz";
import { Dialogo } from "../../components/Dialogo";
import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@powersync/react";
import {
  useConsumoHoy,
  useResumenConsumosDia,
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
  armarResumenDiaTexto,
  copiarResumenDiaTexto,
  abrirResumenDiaWhatsApp
} from "../../features/consumo/resumenDiaTexto";
import { CatalogoExtrasModal } from "../../components/CatalogoExtrasModal";
import {
  IconCheck,
  IconCheckCircle,
  IconSearch,
  IconPlus,
  IconUser
} from "../../components/Icons";

import {
  SERVICIOS_INFO,
  LISTA_SERVICIOS_ORDENADA,
  obtenerServicioSugeridoPorHora
} from "../../features/consumo/serviciosInfo";

// Tipos que facturan por CONTRATO COMPLETO (tipo_consumo_config) y por
// lo tanto generan fila en conciliacion_diaria — "colacion" no entra
// acá (se factura por consumo real, nunca tiene "faltantes" que
// justificar). Duplicado a propósito del mismo supuesto que ya deja
// explícito el comentario de useConciliacion.ts: no hay forma de leer
// tipo_consumo_config desde este componente sin una consulta aparte.
const TIPOS_CON_CONCILIACION: TipoConsumo[] = ["cama_noche", "desayuno", "almuerzo", "cena"];

// Nombre fijo del producto de catálogo que representa un segundo plato
// sin costo (decisión validada con el equipo: la repetición es solo
// una nota operativa, no cambia nada de lo facturado a la empresa,
// porque las comidas se cobran por contrato completo, no por consumo
// real — CLAUDE.md). Se crea solo una vez, la primera vez que alguien
// pide una repetición.
const NOMBRE_PRODUCTO_REPETICION = "Repetición (sin costo)";

type ConsumoRecienteRow = {
  id: string;
  tipo_consumo: TipoConsumo;
  recargo: number;
  fecha_hora: string;
  producto_nombre?: string | null;
};

interface ConsumoScreenProps {
  usuarioId: string;
  contratoEmpresaId: string;
  usuarioRol?: string;
  empresaNombre?: string;
  headcount?: number;
}

export function ConsumoScreen({
  usuarioId,
  contratoEmpresaId,
  usuarioRol,
  empresaNombre,
  headcount
}: ConsumoScreenProps) {
  // Servicio sugerido según la hora
  const servicioSugeridoActual = useMemo(() => obtenerServicioSugeridoPorHora(), []);
  const [tipoRacion, setTipoRacion] = useState<TipoConsumo>(servicioSugeridoActual);

  const filas = useConsumoHoy(contratoEmpresaId, tipoRacion);
  const resumenDia = useResumenConsumosDia(contratoEmpresaId);

  const [seleccionados, setSeleccionados] = useState<string[]>([]);
  const [guardandoLote, setGuardandoLote] = useState(false);
  const [guardandoId, setGuardandoId] = useState<string | null>(null);
  const [mensajesError, setMensajesError] = useState<string[]>([]);
  const [mostrarResumen, setMostrarResumen] = useState(false);
  const [avisoResumen, setAvisoResumen] = useState<{ tono: "informacion" | "exito" | "error"; texto: string } | null>(null);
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
  const [productoExtraId, setProductoExtraId] = useState<string>("");
  const [recargoExtra, setRecargoExtra] = useState<number>(0);
  const [mostrarModalCatalogo, setMostrarModalCatalogo] = useState(false);

  // Sincronizar producto extra inicial
  useEffect(() => {
    if (!productoExtraId && productosExtra.length > 0) {
      setProductoExtraId(productosExtra[0].id);
      setRecargoExtra(productosExtra[0].precio_unitario);
    }
  }, [productosExtra, productoExtraId]);

  // Modal de opciones individuales / corrección
  const [trabajadorSeleccionado, setTrabajadorSeleccionado] = useState<TrabajadorConsumoRow | null>(null);
  const [guardandoAccion, setGuardandoAccion] = useState(false);
  const [consumoACorregir, setConsumoACorregir] = useState<ConsumoRecienteRow | null>(null);
  const [motivoCorreccion, setMotivoCorreccion] = useState("");

  // Búsqueda y filtros
  const [busquedaTrabajador, setBusquedaTrabajador] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<"todos" | "pendientes" | "servidos">("pendientes");

  // Consultar consumos del trabajador seleccionado para facilitar corrección
  const { data: consumosTrabajador } = useQuery<ConsumoRecienteRow>(
    `select c.id, c.tipo_consumo, c.recargo, c.fecha_hora, pe.nombre as producto_nombre
     from consumo c
     left join producto_extra pe on pe.id = c.producto_extra_id
     where c.trabajador_id = ? and c.consumo_corregido_id is null
     order by c.fecha_hora desc limit 8`,
    [trabajadorSeleccionado?.id ?? ""]
  );

  const pendientes = useMemo(() => filas.filter((f) => !f.ya_registrado), [filas]);
  const servidos = useMemo(() => filas.filter((f) => !!f.ya_registrado), [filas]);

  // Porcentaje completado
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

  // 1-Click: Marcado directo de un trabajador individual
  async function handleMarcarIndividual(trabajador: TrabajadorConsumoRow) {
    if (tipoRacion === "colacion" && !productoExtraId) {
      setMensajesError(["Primero selecciona un producto del catálogo para la colación."]);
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

      // Feedback rápido
      const info = SERVICIOS_INFO[tipoRacion];
      setToastExito(`✓ ${info.nombreCorto} registrado para ${trabajador.nombre}`);
      setTimeout(() => setToastExito(null), 3500);

      // Quitar de seleccionados si estaba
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
      setMensajesError(["Primero selecciona un producto del catálogo para la colación."]);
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
        setToastExito(`✓ Se registraron ${exitosos} ${info.nombreCorto.toLowerCase()}(s) en lote`);
        setTimeout(() => setToastExito(null), 4000);
      }

      // "Salto a alguien": si quedan personas sin esta comida registrada
      // y el tipo factura por contrato completo, se avisa altiro para
      // decidir si se justifica ahora o más tarde — nunca se pierde el
      // dato, porque el recálculo de abajo deja la fila de conciliación
      // de hoy marcada de cualquier forma (ver handleCerrarFaltantes).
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

  // Deja marcada la diferencia de hoy en conciliacion_diaria aunque la
  // Administradora no justifique ahora mismo ("más tarde" no debe
  // significar "se pierde"). Necesita conexión (recalcular_conciliacion
  // vive en Postgres); si falla, el cron de la noche lo recalculará
  // igual — no se le muestra un error a la Encargada por esto.
  async function recalcularSilencioso() {
    try {
      await recalcularConciliacion(contratoEmpresaId, fechaHoySantiago());
    } catch {
      // Silencioso a propósito: no es una acción que la usuaria haya
      // pedido explícitamente, y el cierre nocturno lo corrige igual.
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

  // Repetición: segundo plato sin costo (ver NOMBRE_PRODUCTO_REPETICION).
  // Se modela como una colación a $0 para reusar el mismo mecanismo ya
  // validado — no cambia nada de lo facturado a la empresa.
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
        justificacion: motivoCorreccion.trim()
      });
      setTrabajadorSeleccionado(null);
      setConsumoACorregir(null);
      setMotivoCorreccion("");
      setToastExito(`✓ Corrección guardada con éxito`);
      setTimeout(() => setToastExito(null), 3500);
    } catch (err) {
      setMensajesError([describirErrorUi(err instanceof Error ? err.message : "Error al guardar la corrección.")]);
    } finally {
      setGuardandoAccion(false);
    }
  }

  const esAdmin = usuarioRol === "administradora";
  const infoServicio = SERVICIOS_INFO[tipoRacion];

  return (
    <div className="ui-operativa flex w-full min-w-0 flex-col gap-3">
      {/* Toast flotante de éxito */}
      {toastExito && (
        <div role="status" aria-live="polite" className="flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-sm font-bold text-emerald-950">
          <IconCheckCircle className="h-5 w-5 shrink-0 text-emerald-700" />
          <span>{toastExito}</span>
        </div>
      )}

      {/* Selector directo de las 4 comidas del día (compacto, sin relleno) */}
      <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-3 shadow-card space-y-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {LISTA_SERVICIOS_ORDENADA.filter((t) => t !== "cama_noche").map((tipo) => {
            const info = SERVICIOS_INFO[tipo];
            const activo = tipoRacion === tipo;
            const esTurnoActual = servicioSugeridoActual === tipo;
            const itemResumen = resumenDia.find((r) => r.tipo_consumo === tipo);
            const conteoServidos = itemResumen?.total ?? (activo ? servidos.length : 0);

            return (
              <button
                key={tipo}
                type="button"
                aria-pressed={activo}
                onClick={() => {
                  setTipoRacion(tipo);
                  setSeleccionados([]);
                  setMensajesError([]);
                }}
                className={`relative flex flex-col items-center justify-center rounded-2xl border px-2 py-2.5 text-center transition-all cursor-pointer active:scale-95 ${
                  activo
                    ? "border-brand-terracotta bg-brand-terracotta-deep text-white shadow-brand ring-2 ring-brand-terracotta/30"
                    : "border-brand-border/70 bg-white text-brand-ink hover:bg-brand-sand/30 hover:border-brand-border"
                }`}
              >
                {esTurnoActual && (
                  <span
                    className={`absolute -top-2 right-2 rounded-full px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide shadow-sm ${
                      activo
                        ? "bg-amber-300 text-amber-950"
                        : "bg-brand-terracotta-deep text-white"
                    }`}
                  >
                    Ahora
                  </span>
                )}

                <div className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="text-lg">{info.icon}</span>
                  <span className="font-bold text-sm">{info.nombreCorto}</span>
                </div>

                <span
                  className={`mt-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                    activo
                      ? "bg-white/20 text-white"
                      : "bg-brand-sand/50 text-brand-ink"
                  }`}
                >
                  {tipo === "colacion"
                    ? `${conteoServidos} extra(s)`
                    : `${conteoServidos} de ${dotacionTotal}`}
                </span>
              </button>
            );
          })}
        </div>

        {/* Barra compacta de avance en 1 sola línea (reemplaza la Hero Card de 320px) */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <p className="text-xs sm:text-sm font-bold text-brand-ink">
            {tipoRacion === "cama_noche" ? (
              <span>🛏️ Noche de cama (manual): {servidos.length} de {dotacionTotal}</span>
            ) : pendientes.length === 0 ? (
              <span className="text-emerald-800">✓ Todos listos ({servidos.length} de {dotacionTotal})</span>
            ) : (
              <span>
                Ya comieron <strong className="text-emerald-800">{servidos.length}</strong> · Faltan{" "}
                <strong className="text-amber-800">{pendientes.length}</strong> de {dotacionTotal}
              </span>
            )}
          </p>
          <span className="text-xs font-bold text-brand-muted shrink-0">{porcentajeServido}%</span>
        </div>
        <div className="w-full bg-brand-sand/60 h-2 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-500 rounded-full ${
              porcentajeServido === 100
                ? "bg-emerald-600"
                : porcentajeServido > 0
                ? "bg-brand-terracotta-deep"
                : "bg-transparent"
            }`}
            style={{ width: `${porcentajeServido}%` }}
          />
        </div>

        {/* Panel específico si eligió Noche de Cama manual */}
        {tipoRacion === "cama_noche" && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3 text-xs text-blue-950 flex items-start gap-2">
            <span className="text-base shrink-0">🛏️</span>
            <p>
              Las noches de cama se anotan solas cada medianoche. Usa esta vista solo si alguien llegó de improvisto.
            </p>
          </div>
        )}

        {/* Panel específico si eligió Colación */}
        {tipoRacion === "colacion" && (
          <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-3 text-sm text-amber-950 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-xs sm:text-sm">🥪 Elige la colación o extra:</span>
              {(esAdmin || usuarioRol === "encargada") && (
                <button
                  type="button"
                  onClick={() => setMostrarModalCatalogo(true)}
                  className="text-xs font-bold text-brand-terracotta-deep underline"
                >
                  + Agregar extra
                </button>
              )}
            </div>

            {productosExtra.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label htmlFor="consumoscreen-productoextraid-1" className="text-xs font-bold text-amber-900 block mb-1">
                    Producto:
                  </label>
                  <select
                    id="consumoscreen-productoextraid-1"
                    value={productoExtraId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setProductoExtraId(id);
                      const prod = productosExtra.find((p) => p.id === id);
                      if (prod) setRecargoExtra(prod.precio_unitario);
                    }}
                    className="w-full rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-bold text-brand-ink focus:border-brand-terracotta focus:outline-none"
                  >
                    {productosExtra.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} — ${p.precio_unitario.toLocaleString("es-CL")}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="consumoscreen-recargoextra-1" className="text-xs font-bold text-amber-900 block mb-1">
                    Precio a cobrar:
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-brand-ink/80">$</span>
                    <input
                      id="consumoscreen-recargoextra-1"
                      type="number"
                      step="100"
                      value={recargoExtra}
                      onChange={(e) => setRecargoExtra(Number(e.target.value) || 0)}
                      className="w-full rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-bold text-brand-ink focus:border-brand-terracotta focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-amber-300 bg-white p-3 text-center">
                <p className="text-xs sm:text-sm font-semibold text-brand-ink">
                  Todavía no hay colaciones creadas.
                </p>
                {esAdmin ? (
                  <button
                    type="button"
                    onClick={() => setMostrarModalCatalogo(true)}
                    className="mt-2 rounded-xl bg-brand-terracotta-deep px-4 py-1.5 text-xs font-bold text-white shadow-sm"
                  >
                    Crear primera colación
                  </button>
                ) : (
                  <p className="text-xs text-brand-ink/80 mt-1">
                    Pide a la Administradora crear los precios de colaciones.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Barra de Búsqueda y Filtros Rápidos */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-brand-border/70 bg-brand-card p-2.5 shadow-sm">
        <div className="relative flex-1">
          <IconSearch className="absolute left-3 top-2.5 h-4 w-4 text-brand-muted" />
          <input
            type="text"
            aria-label="Buscar trabajador"
            placeholder="Buscar por nombre…"
            value={busquedaTrabajador}
            onChange={(e) => setBusquedaTrabajador(e.target.value)}
            className="w-full rounded-xl border border-brand-border bg-white pl-9 pr-8 py-2 text-sm text-brand-ink placeholder:text-stone-400 focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
          />
          {busquedaTrabajador && (
            <button
              type="button"
              aria-label="Limpiar búsqueda"
              onClick={() => setBusquedaTrabajador("")}
              className="absolute right-0 top-0 min-h-10 min-w-10 text-sm font-bold text-brand-ink/80 hover:text-brand-ink"
            >
              ✕
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 sm:flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={filtroEstado === "pendientes"}
            onClick={() => setFiltroEstado("pendientes")}
            className={`rounded-xl px-2.5 py-2 text-xs sm:text-sm font-bold transition-all ${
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
            className={`rounded-xl px-2.5 py-2 text-xs sm:text-sm font-bold transition-all ${
              filtroEstado === "servidos"
                ? "bg-emerald-700 text-white shadow-sm"
                : "bg-brand-sand/50 text-brand-ink/80 hover:text-brand-ink"
            }`}
          >
            Listos ({servidos.length})
          </button>
          <button
            type="button"
            aria-pressed={filtroEstado === "todos"}
            onClick={() => setFiltroEstado("todos")}
            className={`rounded-xl px-2.5 py-2 text-xs sm:text-sm font-bold transition-all ${
              filtroEstado === "todos"
                ? "bg-brand-terracotta-deep text-white shadow-sm"
                : "bg-brand-sand/50 text-brand-ink/80 hover:text-brand-ink"
            }`}
          >
            Todos ({filas.length})
          </button>
        </div>
      </div>

      {/* Barra de Acción Masiva */}
      {pendientes.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-brand-border/80 bg-brand-sand-deep/70 p-2.5 shadow-sm">
          <button
            type="button"
            onClick={alternarSeleccionarTodosPendientes}
            className="text-left text-sm font-bold text-brand-terracotta-deep hover:underline px-1"
          >
            {seleccionados.length === pendientes.length
              ? "Quitar selección"
              : `Seleccionar a los ${pendientes.length} que faltan`}
          </button>

          {seleccionados.length > 0 && (
            <button
              type="button"
              onClick={handleMarcarLote}
              disabled={guardandoLote || (tipoRacion === "colacion" && !productoExtraId)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-terracotta-deep px-4 py-2 text-sm font-bold text-white shadow-brand transition-all active:scale-95 disabled:opacity-40"
            >
              <IconCheck className="h-4 w-4" />
              <span>
                {guardandoLote
                  ? "Guardando…"
                  : `Marcar ${seleccionados.length} como servidos`}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Errores si los hay */}
      {mensajesError.length > 0 && (
        <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900 font-semibold space-y-1">
          {mensajesError.map((msg, i) => (
            <p key={i}>⚠️ {describirErrorUi(msg)}</p>
          ))}
        </div>
      )}

      {/* Lista de Trabajadores con Tarjetas Claras e Intuitivas */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {trabajadoresFiltrados.map((f) => {
          const yaRegistrado = !!f.ya_registrado;
          const seleccionado = seleccionados.includes(f.id);
          const estaGuardando = guardandoId === f.id;

          // Obtener iniciales para avatar
          const iniciales = f.nombre
            .split(" ")
            .map((p) => p[0])
            .slice(0, 2)
            .join("")
            .toUpperCase();

          // Formatear hora si está disponible
          const horaLegible = f.hora_consumo
            ? new Date(f.hora_consumo).toLocaleTimeString("es-CL", {
                hour: "2-digit",
                minute: "2-digit"
              })
            : null;

          return (
            <div
              key={f.id}
              className={`flex flex-col items-stretch justify-between gap-3 rounded-2xl border p-3.5 transition-all shadow-sm ${
                yaRegistrado
                  ? "border-emerald-300/80 bg-emerald-50/60"
                  : seleccionado
                  ? "border-brand-terracotta bg-white ring-2 ring-brand-terracotta/40 shadow-sm"
                  : "border-brand-border/80 bg-brand-card hover:bg-white hover:border-brand-border"
              }`}
            >
              {/* Checkbox y Datos del Trabajador */}
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <label className="flex min-h-11 min-w-11 items-center justify-center">
                <input
                  type="checkbox"
                  disabled={yaRegistrado}
                  checked={seleccionado || yaRegistrado}
                  onChange={() => !yaRegistrado && alternarSeleccion(f.id)}
                  aria-label={`Seleccionar a ${f.nombre} para ${infoServicio.nombreCorto}`}
                  title={yaRegistrado ? "Ya registrado" : "Seleccionar para marcar en lote"}
                  className="h-5 w-5 rounded-md border-brand-border text-brand-terracotta-deep focus:ring-brand-terracotta disabled:opacity-40 cursor-pointer"
                />

                </label>

                {/* Avatar con Iniciales */}
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl font-bold text-sm ${
                    yaRegistrado
                      ? "bg-emerald-800 text-white"
                      : "bg-brand-sand text-brand-ink"
                  }`}
                >
                  {yaRegistrado ? "✓" : iniciales}
                </div>

                <div className="min-w-0 flex-1">
                  <h4 className="break-words font-bold text-lg text-brand-ink">
                    {f.nombre}
                  </h4>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    {yaRegistrado ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                        <span>✓ {infoServicio.nombreCorto} registrado</span>
                        {horaLegible && (
                          <span className="text-emerald-800/80 font-normal">
                            ({horaLegible} hrs)
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                        <span>⏳ Pendiente de servicio</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Botón de Acción Principal (1 Toque) */}
              <div className="flex flex-wrap items-center gap-1.5">
                {!yaRegistrado ? (
                  <button
                    type="button"
                    onClick={() => handleMarcarIndividual(f)}
                    disabled={estaGuardando || (tipoRacion === "colacion" && !productoExtraId)}
                    title={`Marcar ${infoServicio.nombreCorto} para ${f.nombre}`}
                    className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
                  >
                    <span aria-hidden="true">{infoServicio.icon}</span>
                    <span>{estaGuardando ? "Guardando…" : infoServicio.verbo}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setTrabajadorSeleccionado(f);
                        setConsumoACorregir(null);
                        setMotivoCorreccion("");
                      }}
                      title="Ver historial o corregir error"
                      className="rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-sm font-bold text-emerald-800 hover:bg-emerald-50 transition"
                    >
                      Detalle
                    </button>
                    {infoServicio.esComidaComedor && (
                      <button
                        type="button"
                        onClick={() => handlePedirRepeticion(f)}
                        disabled={pidiendoRepeticion === f.id}
                        title={`Anotar repetición de ${infoServicio.nombreCorto.toLowerCase()} para ${f.nombre} (sin costo)`}
                        className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-800 hover:bg-amber-100 transition disabled:opacity-50"
                      >
                        {pidiendoRepeticion === f.id ? "Anotando…" : "+ Repetición"}
                      </button>
                    )}
                  </>
                )}

                {/* Botón secundario para opciones / extras */}
                {!yaRegistrado && (
                  <button
                    type="button"
                    onClick={() => {
                      setTrabajadorSeleccionado(f);
                      setConsumoACorregir(null);
                      setMotivoCorreccion("");
                    }}
                    aria-label={`Opciones de consumo de ${f.nombre}`}
                    title="Opciones adicionales (colación extra, correcciones)"
                    className="min-w-11 rounded-xl border border-brand-border/60 bg-white p-2 text-brand-ink/80 hover:bg-brand-sand hover:text-brand-ink transition"
                  >
                    ⋯
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {!trabajadoresFiltrados.length && (
          <div className="col-span-full rounded-3xl border border-dashed border-brand-border/70 bg-brand-card p-10 text-center text-sm text-brand-ink/80 space-y-2">
            <div className="text-3xl">🔍</div>
            <p className="font-bold text-sm text-brand-ink">
              {busquedaTrabajador
                ? `No se encontró ningún trabajador con "${busquedaTrabajador}".`
                : filtroEstado === "pendientes"
                ? "¡No quedan trabajadores pendientes en este turno!"
                : "No hay registros bajo este filtro."}
            </p>
            {busquedaTrabajador && (
              <button
                type="button"
                onClick={() => setBusquedaTrabajador("")}
                className="rounded-xl bg-brand-sand px-3 py-1.5 font-bold text-brand-ink hover:bg-brand-sand/80"
              >
                Limpiar búsqueda
              </button>
            )}
          </div>
        )}
      </div>

      {/* Opciones secundarias del día (agrupadas abajo para no estorbar el marcado diario) */}
      {(esAdmin || usuarioRol === "encargada") && (
        <div className="rounded-2xl border border-brand-border/70 bg-brand-card p-3.5 shadow-sm space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-muted">
            Otras opciones del día
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMostrarModalCatalogo(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-sm font-bold text-brand-ink hover:bg-brand-sand transition shadow-2xs"
            >
              <IconPlus className="h-4 w-4 text-brand-terracotta-deep" />
              <span>Extras / Colación ({productosExtra.length})</span>
            </button>

            {esAdmin && (
              <button
                type="button"
                onClick={() => setMostrarResumen(!mostrarResumen)}
                aria-expanded={mostrarResumen}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-terracotta-deep px-4 py-2 text-sm font-bold text-white shadow-2xs"
              >
                {mostrarResumen ? "Ocultar resumen del día" : "Resumen para WhatsApp"}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setTipoRacion(tipoRacion === "cama_noche" ? servicioSugeridoActual : "cama_noche");
                setSeleccionados([]);
                setMensajesError([]);
              }}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-bold transition ${
                tipoRacion === "cama_noche"
                  ? "border-blue-400 bg-blue-50 text-blue-900"
                  : "border-brand-border bg-brand-sand/40 text-brand-ink hover:bg-brand-sand"
              }`}
            >
              <span>🛏️ {tipoRacion === "cama_noche" ? "Volver a comidas" : "Registrar noche manual"}</span>
            </button>
          </div>

          {esAdmin && mostrarResumen && (
            <section aria-label="Resumen del día para compartir" className="space-y-3 border-t border-brand-border/60 pt-3">
              <div>
                <h3 className="font-display text-lg font-bold text-brand-ink">Resumen para enviar</h3>
                <p className="mt-0.5 text-xs text-brand-muted">
                  {empresaNombre ?? "Esta empresa"}. Revisa el texto antes de enviarlo por WhatsApp.
                </p>
              </div>
              <textarea
                id="resumen-dia-compartir"
                aria-label="Texto del resumen"
                readOnly
                rows={7}
                value={armarResumenDiaTexto(empresaNombre ?? "esta empresa", resumenDia, headcount)}
                className="w-full rounded-xl border border-brand-border bg-white p-3 text-sm leading-relaxed text-brand-ink"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const copiado = await copiarResumenDiaTexto(armarResumenDiaTexto(empresaNombre ?? "esta empresa", resumenDia, headcount));
                      setAvisoResumen(copiado ? { tono: "exito", texto: "Texto copiado. Ahora puedes pegarlo en WhatsApp." }
                        : { tono: "error", texto: "No se pudo copiar. Selecciona el texto manualmente." });
                    } catch {
                      setAvisoResumen({ tono: "error", texto: "No se pudo copiar. Selecciona el texto manualmente." });
                    }
                  }}
                  className="rounded-xl bg-brand-terracotta-deep px-4 py-3 text-sm font-bold text-white"
                >
                  Copiar texto
                </button>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      abrirResumenDiaWhatsApp(armarResumenDiaTexto(empresaNombre ?? "esta empresa", resumenDia, headcount));
                      setAvisoResumen({ tono: "informacion", texto: "Se abrió WhatsApp. Revisa el mensaje y pulsa Enviar allí." });
                    } catch {
                      setAvisoResumen({ tono: "error", texto: "No se pudo abrir WhatsApp. Puedes copiar el texto y pegarlo." });
                    }
                  }}
                  className="rounded-xl border border-brand-border bg-white px-4 py-3 text-sm font-bold text-brand-ink"
                >
                  Abrir WhatsApp
                </button>
              </div>
              {avisoResumen && <AvisoInterfaz tono={avisoResumen.tono}>{avisoResumen.texto}</AvisoInterfaz>}
            </section>
          )}
        </div>
      )}

      {/* Modal de Detalle Individual, Colación Extra y Corrección Inmutable */}
      {trabajadorSeleccionado && (
        <Dialogo titulo="Consumos de la persona seleccionada" onCerrar={() => setTrabajadorSeleccionado(null)} className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            className="w-full max-w-lg rounded-3xl border border-brand-border/80 bg-brand-card p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cabecera modal */}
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
                onClick={() => setTrabajadorSeleccionado(null)}
                aria-label="Cerrar diálogo" className="rounded-full p-1.5 text-brand-ink/80 hover:bg-brand-sand hover:text-brand-ink"
              >
                ✕
              </button>
            </div>

            {/* Sub-formulario de Corrección Activa */}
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
                  <textarea id="consumoscreen-motivocorreccion-1"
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
                    className="rounded-xl bg-brand-terracotta-deep px-4 py-2 text-sm font-bold text-white shadow-brand hover:bg-brand-terracotta-deep disabled:opacity-50"
                  >
                    {guardandoAccion ? "Guardando…" : "Confirmar anulación/corrección"}
                  </button>
                </div>
              </div>
            ) : null}

            {/* Listado de Consumos Recientes del Trabajador */}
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

            {/* Sección para registrar Colación Individual Extra */}
            <div className="border-t border-brand-border/60 pt-3 space-y-2.5">
              <h4 className="text-sm font-bold uppercase tracking-wider text-brand-ink">
                Entregar Colación de Terreno o Plato Especial
              </h4>

              {productosExtra.length > 0 ? (
                <div className="space-y-2">
                  <select aria-label="Colación o plato especial"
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
                    <input aria-label="Monto adicional de la colación"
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
                    className="w-full rounded-xl bg-brand-terracotta-deep py-2.5 text-sm font-bold text-white shadow-brand hover:bg-brand-terracotta-deep transition disabled:opacity-50"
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

      {/* Modal de Catálogo de Extras */}
      <CatalogoExtrasModal
        abierto={mostrarModalCatalogo}
        onCerrar={() => setMostrarModalCatalogo(false)}
        onProductoCreado={(nuevoId) => {
          setProductoExtraId(nuevoId);
        }}
      />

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
