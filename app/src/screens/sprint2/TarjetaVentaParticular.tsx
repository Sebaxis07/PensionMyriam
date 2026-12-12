import { useMemo, useState } from "react";
import { Dialogo } from "../../components/Dialogo";
import { AvisoInterfaz, describirErrorUi } from "../../components/MensajeInterfaz";
import {
  anularVentaParticular,
  registrarVentaParticular,
  useHistorialVentasParticulares,
  useVentasParticularesHoy,
  type FiltroPeriodoHistorialVP,
  type TipoVentaParticular,
  type VentaParticularRow
} from "../../features/consumo/ventaParticular";
import { useProductosExtra } from "../../features/consumo/useProductosExtra";
import {
  SERVICIOS_INFO,
  obtenerServicioSugeridoPorHora
} from "../../features/consumo/serviciosInfo";
import { useConfigPension } from "../../features/perfil/useConfigPension";
import { IconPlus, IconUtensils } from "../../components/Icons";

function formatearPesos(monto: number): string {
  return `$${Math.round(monto).toLocaleString("es-CL")}`;
}

function formatearFechaHora(iso: string): string {
  try {
    const fecha = new Date(iso);
    const dia = fecha.toLocaleDateString("es-CL", {
      day: "2-digit",
      month: "2-digit",
      timeZone: "America/Santiago"
    });
    const hora = fecha.toLocaleTimeString("es-CL", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/Santiago"
    });
    return `${dia} · ${hora}`;
  } catch {
    return "";
  }
}

type OpcionModal = "desayuno" | "almuerzo" | "cena" | "cena_especial" | "colacion";

export function TarjetaVentaParticular({ usuarioId }: { usuarioId: string }) {
  const { config } = useConfigPension();
  const productosExtra = useProductosExtra();
  const { totalPlatos, totalMonto } = useVentasParticularesHoy();
  const [filtroHistorial, setFiltroHistorial] = useState<FiltroPeriodoHistorialVP>("hoy");
  const {
    ventas: ventasHistorial,
    totalPlatosVigentes,
    totalMontoVigentes,
    totalAnuladas
  } = useHistorialVentasParticulares(filtroHistorial);

  const precios = useMemo(
    () => ({
      desayuno: config.precioDesayunoParticular ?? 4500,
      almuerzo: config.precioAlmuerzoParticular ?? 7000,
      cena: config.precioCenaParticular ?? 7000,
      cena_especial: config.precioCenaEspecialParticular ?? 15000
    }),
    [config]
  );

  const turnoSugerido = useMemo<Exclude<TipoVentaParticular, "colacion">>(() => {
    const sug = obtenerServicioSugeridoPorHora();
    if (sug === "desayuno" || sug === "almuerzo" || sug === "cena") return sug;
    return "almuerzo";
  }, []);

  const precioRapido = precios[turnoSugerido];
  const nombreRapido = SERVICIOS_INFO[turnoSugerido].nombreCorto;

  const [guardandoRapido, setGuardandoRapido] = useState(false);
  const [aviso, setAviso] = useState<{ tono: "exito" | "error"; texto: string } | null>(null);

  // Modal de 2 toques (otro plato, cena especial, cantidad o colación)
  const [modalAbierto, setModalAbierto] = useState(false);
  const [opcion, setOpcion] = useState<OpcionModal>(turnoSugerido);
  const [cantidad, setCantidad] = useState(1);
  const [montoUnitario, setMontoUnitario] = useState<number>(precioRapido);
  const [productoExtraId, setProductoExtraId] = useState<string>("");
  const [referenciaCliente, setReferenciaCliente] = useState<string>("");
  const [guardandoModal, setGuardandoModal] = useState(false);
  const [errorModal, setErrorModal] = useState<string | null>(null);

  // Modal de listado y anulación de hoy
  const [historialAbierto, setHistorialAbierto] = useState(false);
  const [ventaAAnular, setVentaAAnular] = useState<VentaParticularRow | null>(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState("Error de toque");
  const [anulando, setAnulando] = useState(false);

  async function handleToqueRapido() {
    setGuardandoRapido(true);
    setAviso(null);
    try {
      await registrarVentaParticular(usuarioId, {
        tipoComida: turnoSugerido,
        cantidad: 1,
        montoUnitario: precioRapido
      });
      setAviso({
        tono: "exito",
        texto: `Anotado: +1 ${nombreRapido} particular (${formatearPesos(precioRapido)}).`
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAviso({ tono: "error", texto: describirErrorUi(msg) });
    } finally {
      setGuardandoRapido(false);
    }
  }

  function abrirModal() {
    setOpcion(turnoSugerido);
    setCantidad(1);
    setMontoUnitario(precioRapido);
    setProductoExtraId(productosExtra[0]?.id ?? "");
    setReferenciaCliente("");
    setErrorModal(null);
    setModalAbierto(true);
  }

  function elegirOpcion(nueva: OpcionModal) {
    setOpcion(nueva);
    setErrorModal(null);
    if (nueva === "colacion") {
      const prod =
        productosExtra.find((p) => p.id === productoExtraId) ?? productosExtra[0] ?? null;
      setProductoExtraId(prod?.id ?? "");
      setMontoUnitario(prod ? Number(prod.precio_unitario || 0) : 0);
    } else {
      setMontoUnitario(precios[nueva]);
    }
  }

  async function handleGuardarModal() {
    setGuardandoModal(true);
    setErrorModal(null);
    try {
      const tipoComida: TipoVentaParticular = opcion === "cena_especial" ? "cena" : opcion;
      await registrarVentaParticular(usuarioId, {
        tipoComida,
        cantidad,
        montoUnitario,
        productoExtraId: tipoComida === "colacion" ? productoExtraId || undefined : undefined,
        referenciaCliente: referenciaCliente.trim() || undefined
      });
      const etiqueta =
        opcion === "cena_especial"
          ? "Cena especial"
          : SERVICIOS_INFO[tipoComida].nombreCorto;
      setModalAbierto(false);
      setAviso({
        tono: "exito",
        texto: `Anotado: +${cantidad} ${etiqueta} (${formatearPesos(cantidad * montoUnitario)}).`
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorModal(describirErrorUi(msg));
    } finally {
      setGuardandoModal(false);
    }
  }

  async function handleConfirmarAnulacion() {
    if (!ventaAAnular) return;
    setAnulando(true);
    try {
      await anularVentaParticular(usuarioId, ventaAAnular, motivoAnulacion);
      setVentaAAnular(null);
      setMotivoAnulacion("Error de toque");
      setAviso({ tono: "exito", texto: "Venta particular anulada (registro inmutable guardado)." });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAviso({ tono: "error", texto: describirErrorUi(msg) });
    } finally {
      setAnulando(false);
    }
  }

  return (
    <section
      aria-label="Venta particular al paso"
      className="rounded-3xl border border-brand-terracotta/30 bg-gradient-to-br from-brand-sand/50 to-brand-card p-4 shadow-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-terracotta/15 text-brand-terracotta-deep">
            <IconUtensils className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-black text-brand-ink leading-tight">
              Venta particular / al paso
            </h3>
            <p className="text-xs font-medium text-brand-muted">
              Público general o turistas (sin pedir datos personales)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setHistorialAbierto(true)}
          className="shrink-0 rounded-full border border-brand-border bg-white px-3 py-1.5 text-xs font-bold text-brand-ink hover:border-brand-terracotta"
        >
          {totalPlatos > 0
            ? `Hoy: ${totalPlatos} · ${formatearPesos(totalMonto)}`
            : "Ver historial"}
        </button>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          disabled={guardandoRapido}
          onClick={handleToqueRapido}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-brand-terracotta px-4 py-3 text-base font-extrabold text-white shadow-sm hover:bg-brand-terracotta-deep active:scale-[0.99] disabled:opacity-60 transition"
        >
          <IconPlus className="h-5 w-5" />
          <span>
            {guardandoRapido
              ? "Anotando…"
              : `+1 ${nombreRapido} · ${formatearPesos(precioRapido)}`}
          </span>
        </button>

        <button
          type="button"
          onClick={abrirModal}
          className="flex min-h-14 items-center justify-center rounded-2xl border border-brand-border bg-white px-4 py-3 text-sm font-bold text-brand-ink hover:border-brand-terracotta active:scale-[0.99] transition"
        >
          Otro plato / cantidad / especial
        </button>
      </div>

      {aviso && (
        <div className="mt-2.5">
          <AvisoInterfaz tono={aviso.tono}>{aviso.texto}</AvisoInterfaz>
        </div>
      )}

      {/* Modal de registro detallado en 2 toques */}
      {modalAbierto && (
      <Dialogo
        onCerrar={() => setModalAbierto(false)}
        titulo="Venta particular / al paso"
        className="w-full max-w-md rounded-3xl bg-brand-card p-5 shadow-xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: "desayuno", label: "Desayuno", precio: precios.desayuno },
                { id: "almuerzo", label: "Almuerzo", precio: precios.almuerzo },
                { id: "cena", label: "Cena", precio: precios.cena },
                { id: "cena_especial", label: "Cena especial", precio: precios.cena_especial }
              ] as const
            ).map((op) => {
              const activo = opcion === op.id;
              return (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => elegirOpcion(op.id)}
                  className={`flex min-h-14 flex-col items-start justify-center rounded-2xl border p-3 text-left transition ${
                    activo
                      ? "border-brand-terracotta bg-brand-terracotta/10 text-brand-ink ring-2 ring-brand-terracotta/30"
                      : "border-brand-border bg-white text-brand-ink hover:border-brand-terracotta/60"
                  }`}
                >
                  <span className="text-sm font-extrabold">{op.label}</span>
                  <span className="text-xs font-semibold text-brand-muted">
                    {formatearPesos(op.precio)}
                    {op.id === "cena_especial" ? " (+IVA factura)" : ""}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => elegirOpcion("colacion")}
              className={`col-span-2 flex min-h-12 items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left transition ${
                opcion === "colacion"
                  ? "border-brand-terracotta bg-brand-terracotta/10 text-brand-ink ring-2 ring-brand-terracotta/30"
                  : "border-brand-border bg-white text-brand-ink hover:border-brand-terracotta/60"
              }`}
            >
              <span className="text-sm font-extrabold">Colación o producto extra</span>
              <span className="text-xs font-semibold text-brand-muted">Catálogo</span>
            </button>
          </div>

          {opcion === "colacion" && (
            <div>
              <label className="block text-xs font-bold text-brand-ink mb-1">
                Producto del catálogo
              </label>
              {productosExtra.length === 0 ? (
                <p className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                  No hay productos extra creados todavía. Crea uno desde el catálogo de extras.
                </p>
              ) : (
                <select
                  aria-label="Producto extra"
                  value={productoExtraId}
                  onChange={(e) => {
                    const idSel = e.target.value;
                    setProductoExtraId(idSel);
                    const prod = productosExtra.find((p) => p.id === idSel);
                    if (prod) setMontoUnitario(Number(prod.precio_unitario || 0));
                  }}
                  className="w-full min-h-12 rounded-xl border border-brand-border bg-white px-3 text-sm font-semibold text-brand-ink"
                >
                  {productosExtra.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} ({formatearPesos(p.precio_unitario)})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-brand-ink mb-1">Cantidad</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Restar cantidad"
                  onClick={() => setCantidad((c) => Math.max(1, c - 1))}
                  className="flex h-12 w-12 items-center justify-center rounded-xl border border-brand-border bg-white text-lg font-black"
                >
                  -
                </button>
                <span className="flex-1 text-center text-lg font-black text-brand-ink">
                  {cantidad}
                </span>
                <button
                  type="button"
                  aria-label="Sumar cantidad"
                  onClick={() => setCantidad((c) => Math.min(50, c + 1))}
                  className="flex h-12 w-12 items-center justify-center rounded-xl border border-brand-border bg-white text-lg font-black"
                >
                  +
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="vp-monto-unitario"
                className="block text-xs font-bold text-brand-ink mb-1"
              >
                Precio unitario ($)
              </label>
              <input
                id="vp-monto-unitario"
                type="number"
                min={0}
                step={500}
                value={montoUnitario}
                onChange={(e) => setMontoUnitario(Math.max(0, Number(e.target.value) || 0))}
                className="w-full min-h-12 rounded-xl border border-brand-border bg-white px-3 text-base font-bold text-brand-ink"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="vp-referencia-cliente"
              className="block text-xs font-bold text-brand-ink mb-1"
            >
              ¿Quién es el turista? <span className="font-normal text-brand-muted">(opcional)</span>
            </label>
            <input
              id="vp-referencia-cliente"
              type="text"
              maxLength={80}
              value={referenciaCliente}
              onChange={(e) => setReferenciaCliente(e.target.value)}
              placeholder="Ej. Pieza 3, Familia González, al paso…"
              className="w-full min-h-12 rounded-xl border border-brand-border bg-white px-3 text-sm font-semibold text-brand-ink placeholder:text-stone-400"
            />
          </div>

          {opcion === "cena_especial" && (
            <p className="rounded-xl bg-brand-sand/50 px-3 py-2 text-xs font-medium text-brand-ink/80">
              Cena en fecha importante: valor base {formatearPesos(precios.cena_especial)} (+ IVA
              si el cliente solicita factura).
            </p>
          )}

          {errorModal && <AvisoInterfaz tono="error">{errorModal}</AvisoInterfaz>}

          <button
            type="button"
            disabled={guardandoModal || (opcion === "colacion" && !productoExtraId)}
            onClick={handleGuardarModal}
            className="w-full min-h-14 rounded-2xl bg-brand-terracotta px-4 py-3 text-base font-extrabold text-white shadow-sm hover:bg-brand-terracotta-deep disabled:opacity-60"
          >
            {guardandoModal
              ? "Guardando…"
              : `Anotar venta · ${formatearPesos(cantidad * montoUnitario)}`}
          </button>
        </div>
      </Dialogo>
      )}

      {/* Modal de historial (Hoy / 7 días / Este mes / Todo) y anulación inmutable */}
      {historialAbierto && (
      <Dialogo
        onCerrar={() => {
          setHistorialAbierto(false);
          setVentaAAnular(null);
        }}
        titulo="Historial de comidas al paso"
        className="w-full max-w-md rounded-3xl bg-brand-card p-5 shadow-xl"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { id: "hoy", label: "Hoy" },
                { id: "7dias", label: "7 días" },
                { id: "mes", label: "Mes" },
                { id: "todo", label: "Todo" }
              ] as const
            ).map((f) => {
              const activo = filtroHistorial === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setFiltroHistorial(f.id);
                    setVentaAAnular(null);
                  }}
                  className={`min-h-10 rounded-xl border text-xs font-extrabold transition ${
                    activo
                      ? "border-brand-terracotta bg-brand-terracotta text-white"
                      : "border-brand-border bg-white text-brand-ink hover:border-brand-terracotta/60"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-brand-border/80 bg-brand-sand/40 px-3.5 py-2.5">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-brand-muted">
                Platos servidos
              </p>
              <p className="font-display text-lg font-black text-brand-ink">
                {totalPlatosVigentes}
                {totalAnuladas > 0 ? (
                  <span className="ml-1.5 text-xs font-semibold text-brand-muted">
                    ({totalAnuladas} {totalAnuladas === 1 ? "anulada" : "anuladas"})
                  </span>
                ) : null}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-bold uppercase tracking-wide text-brand-muted">
                Total cobrado
              </p>
              <p className="font-display text-lg font-black text-brand-terracotta-deep">
                {formatearPesos(totalMontoVigentes)}
              </p>
            </div>
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
            {ventasHistorial.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-brand-border bg-white p-4 text-center text-sm text-brand-muted">
                No hay comidas al paso registradas en este período.
              </p>
            ) : (
              ventasHistorial.map((v) => {
                const estaAnulada = Number(v.anulada) === 1;
                const subtotal = Number(v.cantidad || 0) * Number(v.monto_unitario || 0);
                return (
                  <div
                    key={v.id}
                    className={`flex items-center justify-between gap-2 rounded-2xl border p-3 ${
                      estaAnulada
                        ? "border-stone-200 bg-stone-50/80 opacity-75"
                        : "border-brand-border bg-white"
                    }`}
                  >
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-bold text-brand-ink ${
                          estaAnulada ? "line-through" : ""
                        }`}
                      >
                        {v.cantidad} × {SERVICIOS_INFO[v.tipo_comida]?.nombreCorto ?? v.tipo_comida}
                        {v.producto_nombre ? ` (${v.producto_nombre})` : ""}
                      </p>
                      <p className="text-xs font-semibold text-brand-terracotta-deep">
                        {v.referencia_cliente || "Turista al paso"}
                      </p>
                      <p className="text-xs text-brand-muted">
                        {formatearFechaHora(v.fecha_hora)} · {formatearPesos(v.monto_unitario)} c/u ·{" "}
                        <strong className="text-brand-ink">{formatearPesos(subtotal)}</strong>
                      </p>
                      {estaAnulada && (
                        <p className="mt-0.5 text-[11px] font-semibold text-rose-700">
                          Anulada{v.motivo_anulacion ? `: ${v.motivo_anulacion}` : ""}
                        </p>
                      )}
                    </div>
                    {estaAnulada ? (
                      <span className="shrink-0 rounded-full bg-stone-200 px-2.5 py-1 text-[11px] font-bold text-stone-700">
                        Anulada
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setVentaAAnular(v);
                          setMotivoAnulacion("Error de toque");
                        }}
                        className="shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                      >
                        Anular
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {ventaAAnular && (
            <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-3 space-y-2">
              <p className="text-xs font-bold text-rose-900">
                Anular {ventaAAnular.cantidad} ×{" "}
                {SERVICIOS_INFO[ventaAAnular.tipo_comida]?.nombreCorto ?? ventaAAnular.tipo_comida}
              </p>
              <input
                type="text"
                aria-label="Motivo de anulación"
                value={motivoAnulacion}
                onChange={(e) => setMotivoAnulacion(e.target.value)}
                placeholder="Motivo breve (ej. Error de toque)"
                className="w-full min-h-10 rounded-xl border border-rose-200 bg-white px-3 text-sm text-brand-ink"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={anulando}
                  onClick={handleConfirmarAnulacion}
                  className="flex-1 min-h-10 rounded-xl bg-rose-600 px-3 text-xs font-extrabold text-white"
                >
                  {anulando ? "Anulando…" : "Confirmar anulación"}
                </button>
                <button
                  type="button"
                  onClick={() => setVentaAAnular(null)}
                  className="min-h-10 rounded-xl border border-brand-border bg-white px-3 text-xs font-bold text-brand-ink"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </Dialogo>
      )}
    </section>
  );
}
