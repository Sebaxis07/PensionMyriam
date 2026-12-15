import { describirErrorUi } from "../../components/MensajeInterfaz";
import { Dialogo } from "../../components/Dialogo";
import { useState, useEffect, useRef, useMemo, FormEvent } from "react";
import { CategoriaCompra, MedioPagoCompra, UnidadBase } from "../../features/costos/types";
import { registrarCompraInsumo } from "../../features/costos/registrarCompraInsumo";
import { estimarRendimientoCompra } from "../../features/costos/rendimientoEstimado";
import { useConversionesInsumo, useInsumos } from "../../features/costos/useInsumos";
import {
  convertirAUnidadBase,
  formatearCantidadBase,
  inferirUnidadBase,
  resolverFactorConversion
} from "../../features/costos/unidadesBase";
import {
  IconApple,
  IconCheck,
  IconClose,
  IconDrumstick,
  IconFlame,
  IconPackage,
  IconShoppingCart,
  IconSparkles,
  IconTag
} from "../../components/Icons";
import { fechaHoySantiago, sumarDiasYMD } from "../../lib/fechaNegocio";

interface RegistrarCompraModalProps {
  usuarioId: string;
  onCerrar: () => void;
  /** Si viene desde la tarjeta "Costo por ración", abre opcionales y enfoca platos. */
  enfocarRendimiento?: boolean;
  /** Si viene desde una tarjeta de stock, prellena el producto y salta al paso 2. */
  productoInicial?: string;
  onCompraGuardada?: (advertencias?: string[]) => void;
}

type PasoCompra = 1 | 2 | 3;

const CATEGORIAS_CONFIG: Array<{
  id: CategoriaCompra;
  label: string;
  renderIcon: (className?: string) => JSX.Element;
  unidadDefault: string;
  ejemplos: string[];
}> = [
  {
    id: "carnes",
    label: "Carnes",
    renderIcon: (className) => <IconDrumstick className={className} />,
    unidadDefault: "kg",
    ejemplos: ["Carne de Vacuno", "Pechuga de Pollo", "Chuletas", "Carne Molida", "Pescado"]
  },
  {
    id: "verduras",
    label: "Verduras",
    renderIcon: (className) => <IconApple className={className} />,
    unidadDefault: "kg",
    ejemplos: ["Papas", "Tomates", "Cebollas", "Lechuga", "Zanahorias", "Fruta"]
  },
  {
    id: "abarrotes",
    label: "Abarrotes",
    renderIcon: (className) => <IconPackage className={className} />,
    unidadDefault: "kg",
    ejemplos: ["Arroz", "Fideos", "Aceite", "Pan", "Huevos", "Té / Café"]
  },
  {
    id: "gas_combustible",
    label: "Gas",
    renderIcon: (className) => <IconFlame className={className} />,
    unidadDefault: "cilindros",
    ejemplos: ["Cilindro Gas 45 kg", "Cilindro Gas 15 kg", "Combustible"]
  },
  {
    id: "aseo",
    label: "Aseo",
    renderIcon: (className) => <IconSparkles className={className} />,
    unidadDefault: "unidades",
    ejemplos: ["Detergente", "Cloro", "Papel higiénico", "Bolsas basura", "Lavalozas"]
  },
  {
    id: "otro",
    label: "Otros",
    renderIcon: (className) => <IconTag className={className} />,
    unidadDefault: "unidades",
    ejemplos: ["Envases", "Servilletas", "Mantención menor"]
  }
];

export function RegistrarCompraModal({
  usuarioId,
  onCerrar,
  enfocarRendimiento = false,
  productoInicial,
  onCompraGuardada
}: RegistrarCompraModalProps) {
  const insumosExistentes = useInsumos();
  const conversionesExistentes = useConversionesInsumo();
  const rendimientoInputRef = useRef<HTMLInputElement>(null);

  const [paso, setPaso] = useState<PasoCompra>(productoInicial ? 2 : 1);
  const [categoria, setCategoria] = useState<CategoriaCompra>("carnes");
  const [nombreInsumo, setNombreInsumo] = useState(productoInicial ?? "");
  const [montoTotal, setMontoTotal] = useState<number | "">("");
  const [cantidad, setCantidad] = useState<number | "">("");
  const [unidadMedida, setUnidadMedida] = useState("kg");
  const [esOtroEnvase, setEsOtroEnvase] = useState(false);
  const [unidadBaseManual, setUnidadBaseManual] = useState<UnidadBase | null>(null);
  const [contenidoEnvaseInput, setContenidoEnvaseInput] = useState<number | "">("");

  const [mostrarOpcionales, setMostrarOpcionales] = useState(enfocarRendimiento);
  const [rendimiento, setRendimiento] = useState<number | "">("");
  const [fecha, setFecha] = useState(fechaHoySantiago());
  const [proveedor, setProveedor] = useState("");
  const [medioPago, setMedioPago] = useState<MedioPagoCompra | "">("");
  const [referenciaComprobante, setReferenciaComprobante] = useState("");
  const [montoIva, setMontoIva] = useState<number | "">("");
  const [observaciones, setObservaciones] = useState("");

  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Si viene un producto prellenado y ya existe en catálogo, ajustar su categoría/unidad
  useEffect(() => {
    if (!productoInicial) return;
    const match = insumosExistentes.find(
      (i) => i.nombre.trim().toLowerCase() === productoInicial.trim().toLowerCase()
    );
    if (match) {
      setCategoria(match.categoria);
      setUnidadMedida(match.unidad_medida || "kg");
    }
  }, [productoInicial, insumosExistentes]);

  useEffect(() => {
    if (paso === 3 && enfocarRendimiento && rendimientoInputRef.current) {
      rendimientoInputRef.current.focus();
    }
  }, [paso, enfocarRendimiento]);

  const insumoExistente = useMemo(() => {
    const nombreLimpio = nombreInsumo.trim().toLowerCase();
    if (!nombreLimpio) return null;
    return (
      insumosExistentes.find((ins) => ins.nombre.trim().toLowerCase() === nombreLimpio) ?? null
    );
  }, [insumosExistentes, nombreInsumo]);

  const unidadBaseEfectiva: UnidadBase = useMemo(() => {
    if (insumoExistente) {
      const b = insumoExistente.unidad_base;
      if (b === "g" || b === "ml" || b === "unidad") return b;
      return inferirUnidadBase(insumoExistente.unidad_medida);
    }
    return unidadBaseManual ?? inferirUnidadBase(unidadMedida);
  }, [insumoExistente, unidadBaseManual, unidadMedida]);

  const factorResuelto = useMemo(() => {
    const convs = insumoExistente
      ? conversionesExistentes.filter((c) => c.insumo_id === insumoExistente.id)
      : [];
    return resolverFactorConversion(unidadMedida, unidadBaseEfectiva, convs);
  }, [insumoExistente, conversionesExistentes, unidadMedida, unidadBaseEfectiva]);

  const necesitaDefinirFactor =
    unidadMedida.trim().length > 0 &&
    factorResuelto === null &&
    (Boolean(insumoExistente) || esOtroEnvase || unidadBaseEfectiva !== "unidad");

  const multiplicadorPregunta = unidadBaseEfectiva === "g" || unidadBaseEfectiva === "ml" ? 1000 : 1;
  const etiquetaPreguntaEnvase =
    unidadBaseEfectiva === "g"
      ? "kilos"
      : unidadBaseEfectiva === "ml"
      ? "litros"
      : "unidades";

  const factorNuevoEnBase =
    contenidoEnvaseInput !== "" && Number(contenidoEnvaseInput) > 0
      ? Number(contenidoEnvaseInput) * multiplicadorPregunta
      : null;

  const factorActivo =
    factorResuelto ??
    factorNuevoEnBase ??
    (!insumoExistente && !esOtroEnvase && unidadBaseEfectiva === "unidad" ? 1 : null);

  const catActual = CATEGORIAS_CONFIG.find((c) => c.id === categoria) || CATEGORIAS_CONFIG[0];

  function handleSeleccionarCategoria(nuevaCat: CategoriaCompra) {
    setCategoria(nuevaCat);
    setEsOtroEnvase(false);
    setUnidadBaseManual(null);
    setContenidoEnvaseInput("");
    const conf = CATEGORIAS_CONFIG.find((c) => c.id === nuevaCat);
    if (conf) setUnidadMedida(conf.unidadDefault);
  }

  function handleElegirUnidadRapida(unidad: "kg" | "litro" | "unidad" | "otro") {
    setContenidoEnvaseInput("");
    if (unidad === "otro") {
      setEsOtroEnvase(true);
      setUnidadMedida("");
      return;
    }
    setEsOtroEnvase(false);
    setUnidadBaseManual(null);
    setUnidadMedida(unidad);
  }

  function avanzarDePaso1() {
    setError(null);
    if (!nombreInsumo.trim()) {
      setError("Toca un producto o escribe qué compraste.");
      return;
    }
    setPaso(2);
  }

  function avanzarDePaso2() {
    setError(null);
    const montoNum = Number(montoTotal);
    const cantNum = Number(cantidad);
    if (!montoTotal || montoNum <= 0) {
      setError("Escribe cuánto pagaste en total.");
      return;
    }
    if (!cantidad || cantNum <= 0) {
      setError("Escribe cuánto compraste.");
      return;
    }
    if (esOtroEnvase && !unidadMedida.trim()) {
      setError("Escribe el nombre del envase (por ejemplo: saco, caja o bidón).");
      return;
    }
    if (necesitaDefinirFactor && factorNuevoEnBase === null) {
      setError(`Indica cuántos ${etiquetaPreguntaEnvase} trae cada "${unidadMedida.trim()}".`);
      return;
    }
    setPaso(3);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (paso === 1) {
      avanzarDePaso1();
      return;
    }
    if (paso === 2) {
      avanzarDePaso2();
      return;
    }

    setError(null);
    const montoNum = Number(montoTotal);
    const cantNum = Number(cantidad);

    const ivaNum = montoIva === "" ? null : Number(montoIva);
    if (ivaNum != null && (ivaNum < 0 || ivaNum >= montoNum)) {
      setError("El IVA del comprobante debe ser menor que el total pagado.");
      return;
    }

    setGuardando(true);
    try {
      const resultado = await registrarCompraInsumo({
        insumoId: insumoExistente?.id ?? null,
        nombreInsumo: nombreInsumo.trim(),
        categoria,
        unidadMedida: unidadMedida.trim() || "unidad",
        unidadBase: unidadBaseEfectiva,
        factorConversionNuevo: necesitaDefinirFactor ? factorNuevoEnBase : null,
        montoTotal: montoNum,
        cantidad: cantNum,
        rendimientoEstimado:
          rendimiento !== ""
            ? Number(rendimiento)
            : (rendimientoSugerido?.cantidad ?? null),
        fecha,
        registradoPor: usuarioId,
        proveedor: proveedor.trim() || null,
        medioPago: medioPago || null,
        referenciaComprobante: referenciaComprobante.trim() || null,
        montoIva: ivaNum,
        montoNeto: ivaNum != null ? montoNum - ivaNum : null,
        observaciones: observaciones.trim() || null
      });

      onCompraGuardada?.(resultado.advertencias);
      onCerrar();
    } catch (err) {
      setError(
        describirErrorUi(
          err instanceof Error ? err.message : String(err ?? ""),
          "No se pudo guardar la compra."
        )
      );
    } finally {
      setGuardando(false);
    }
  }

  const costoUnitarioCalculado =
    montoTotal && cantidad && Number(cantidad) > 0
      ? Math.round(Number(montoTotal) / Number(cantidad))
      : null;

  const rendimientoSugerido = useMemo(
    () =>
      cantidad && Number(cantidad) > 0
        ? estimarRendimientoCompra(categoria, Number(cantidad), unidadMedida)
        : null,
    [categoria, cantidad, unidadMedida]
  );

  const hoyYmd = fechaHoySantiago();
  const ayerYmd = sumarDiasYMD(hoyYmd, -1);

  return (
    <Dialogo
      titulo="Anotar compra"
      onCerrar={onCerrar}
      className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-3 sm:p-4 backdrop-blur-sm animate-fadeIn overflow-y-auto"
    >
      <div className="relative w-full max-w-lg rounded-3xl border border-brand-border/80 bg-brand-card p-5 sm:p-6 shadow-2xl my-auto max-h-[92vh] overflow-y-auto">
        {/* Cabecera + indicador visual de 3 pasos */}
        <div className="flex items-start justify-between gap-3 border-b border-brand-border/60 pb-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-900 border border-amber-300">
              <IconShoppingCart className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-xl font-black text-brand-ink leading-tight">
                Anotar compra
              </h3>
              <p className="text-xs font-bold text-brand-terracotta-deep">
                Paso {paso} de 3 ·{" "}
                {paso === 1
                  ? "¿Qué compraste?"
                  : paso === 2
                  ? "Precio y cantidad"
                  : "Fecha y guardar"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar diálogo"
            className="rounded-xl p-2 text-brand-ink/80 hover:bg-brand-sand-deep"
          >
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        {/* Barra de progreso táctil de 3 pasos */}
        <div className="mt-3 grid grid-cols-3 gap-1.5" aria-label="Progreso del formulario">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`h-2 rounded-full transition-colors ${
                n <= paso ? "bg-brand-terracotta-deep" : "bg-brand-border/60"
              }`}
            />
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm font-bold text-red-900"
            >
              {error}
            </div>
          )}

          {/* ========================================================= */}
          {/* PASO 1: ¿QUÉ COMPRASTE?                                   */}
          {/* ========================================================= */}
          {paso === 1 && (
            <div className="space-y-4">
              <div>
                <p className="text-sm font-bold text-brand-ink mb-2">Toca el tipo de compra</p>
                <div className="grid grid-cols-3 gap-2">
                  {CATEGORIAS_CONFIG.map((c) => {
                    const seleccionada = categoria === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSeleccionarCategoria(c.id)}
                        className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border p-2 text-center transition active:scale-95 ${
                          seleccionada
                            ? "border-brand-terracotta bg-brand-terracotta-deep text-white font-black shadow-sm"
                            : "border-brand-border/80 bg-white text-brand-ink font-bold hover:bg-brand-sand/50"
                        }`}
                      >
                        {c.renderIcon(
                          `h-5 w-5 ${seleccionada ? "text-white" : "text-brand-terracotta-deep"}`
                        )}
                        <span className="text-xs">{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="registrarcompramodal-nombreinsumo-1"
                  className="block text-sm font-bold text-brand-ink mb-1.5"
                >
                  ¿Qué producto compraste?
                </label>
                <input
                  id="registrarcompramodal-nombreinsumo-1"
                  type="text"
                  value={nombreInsumo}
                  onChange={(e) => {
                    setError(null);
                    setNombreInsumo(e.target.value);
                  }}
                  placeholder="Ej. Pollo, Papas, Gas 45kg..."
                  className="w-full min-h-12 rounded-2xl border-2 border-brand-border bg-white px-4 py-2.5 text-base font-bold text-brand-ink focus:border-brand-terracotta focus:outline-none"
                />

                {/* Chips grandes de un toque */}
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {catActual.ejemplos.map((ej) => {
                    const activo = nombreInsumo.trim().toLowerCase() === ej.toLowerCase();
                    return (
                      <button
                        key={ej}
                        type="button"
                        onClick={() => {
                          setError(null);
                          setNombreInsumo(ej);
                        }}
                        className={`min-h-10 rounded-xl border px-3 py-1.5 text-xs sm:text-sm font-bold transition active:scale-95 ${
                          activo
                            ? "border-brand-ink bg-brand-ink text-white"
                            : "border-brand-border bg-brand-sand/50 text-brand-ink hover:bg-brand-sand"
                        }`}
                      >
                        {ej}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={avanzarDePaso1}
                className="w-full min-h-14 rounded-2xl bg-brand-terracotta-deep px-5 py-3.5 text-base font-black text-white shadow-brand active:scale-[0.99] transition"
              >
                Siguiente: Precio y cantidad →
              </button>
            </div>
          )}

          {/* ========================================================= */}
          {/* PASO 2: PRECIO Y CANTIDAD                                 */}
          {/* ========================================================= */}
          {paso === 2 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-2xl border border-brand-border/60 bg-brand-sand/50 px-3.5 py-2.5">
                <div className="min-w-0">
                  <span className="text-[11px] font-bold uppercase text-brand-muted">Producto</span>
                  <p className="font-display text-base font-black text-brand-ink truncate">
                    {nombreInsumo}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPaso(1)}
                  className="text-xs font-black text-brand-terracotta-deep underline shrink-0"
                >
                  Cambiar
                </button>
              </div>

              {/* Monto pagado */}
              <div>
                <label
                  htmlFor="registrarcompramodal-monto-1"
                  className="block text-sm font-bold text-brand-ink mb-1.5"
                >
                  ¿Cuánto pagaste en total? ($)
                </label>
                <input
                  id="registrarcompramodal-monto-1"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="any"
                  value={montoTotal}
                  onChange={(e) => {
                    setError(null);
                    setMontoTotal(e.target.value ? Number(e.target.value) : "");
                  }}
                  placeholder="Ej. 45000"
                  className="w-full min-h-14 rounded-2xl border-2 border-brand-border bg-white px-4 py-2.5 font-display text-2xl font-black text-brand-ink focus:border-brand-terracotta focus:outline-none"
                />
              </div>

              {/* Cantidad con botones - y + */}
              <div>
                <label
                  htmlFor="registrarcompramodal-cantidad-1"
                  className="block text-sm font-bold text-brand-ink mb-1.5"
                >
                  ¿Cuánto trajiste?
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Restar 1 a la cantidad"
                    onClick={() => {
                      const actual = Number(cantidad) || 0;
                      setCantidad(Math.max(1, actual - 1));
                    }}
                    className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-brand-border bg-white text-2xl font-black text-brand-ink active:scale-95"
                  >
                    −
                  </button>
                  <input
                    id="registrarcompramodal-cantidad-1"
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="any"
                    value={cantidad}
                    onChange={(e) => {
                      setError(null);
                      setCantidad(e.target.value ? Number(e.target.value) : "");
                    }}
                    placeholder="Ej. 10"
                    className="w-full min-h-12 flex-1 rounded-2xl border-2 border-brand-border bg-white px-3 py-2 text-center font-display text-2xl font-black text-brand-ink focus:border-brand-terracotta focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Sumar 1 a la cantidad"
                    onClick={() => {
                      const actual = Number(cantidad) || 0;
                      setCantidad(actual + 1);
                    }}
                    className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-brand-terracotta-deep bg-brand-terracotta-deep text-2xl font-black text-white active:scale-95"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Unidad rápida */}
              <div>
                <p className="text-sm font-bold text-brand-ink mb-1.5">¿En qué venía?</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: "kg", label: "Kilos (kg)" },
                      { id: "litro", label: "Litros" },
                      { id: "unidad", label: "Unidades" },
                      { id: "otro", label: "Saco / Caja" }
                    ] as const
                  ).map((u) => {
                    const activo =
                      u.id === "otro"
                        ? esOtroEnvase
                        : !esOtroEnvase &&
                          unidadMedida.trim().toLowerCase().startsWith(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => handleElegirUnidadRapida(u.id)}
                        className={`min-h-11 rounded-xl border px-3 py-2 text-xs sm:text-sm font-black transition active:scale-95 ${
                          activo
                            ? "border-brand-ink bg-brand-ink text-white"
                            : "border-brand-border bg-white text-brand-ink"
                        }`}
                      >
                        {u.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {esOtroEnvase && (
                <div className="space-y-2.5 rounded-2xl border border-brand-border bg-white p-3.5">
                  <label
                    htmlFor="registrarcompramodal-envase-1"
                    className="block text-xs font-bold text-brand-ink"
                  >
                    Nombre del envase (ej. saco, caja, bidón)
                  </label>
                  <input
                    id="registrarcompramodal-envase-1"
                    type="text"
                    value={unidadMedida}
                    onChange={(e) => setUnidadMedida(e.target.value)}
                    placeholder="Ej. saco"
                    className="w-full min-h-11 rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-bold text-brand-ink"
                  />
                  {!insumoExistente && (
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      {[
                        { id: "g" as const, label: "Peso (kg)" },
                        { id: "ml" as const, label: "Líquido (L)" },
                        { id: "unidad" as const, label: "Unidades" }
                      ].map((ub) => (
                        <button
                          key={ub.id}
                          type="button"
                          onClick={() => {
                            setUnidadBaseManual(ub.id);
                            setContenidoEnvaseInput("");
                          }}
                          className={`min-h-10 rounded-xl px-2 py-1.5 text-xs font-bold border ${
                            unidadBaseEfectiva === ub.id
                              ? "bg-brand-terracotta-deep text-white border-brand-terracotta-deep"
                              : "bg-brand-sand/50 text-brand-ink border-brand-border"
                          }`}
                        >
                          {ub.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {necesitaDefinirFactor && (
                <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3.5 space-y-2">
                  <label
                    htmlFor="registrarcompramodal-factor-conversion"
                    className="block text-sm font-black text-amber-950"
                  >
                    ¿Cuántos {etiquetaPreguntaEnvase} trae cada {unidadMedida.trim()}?
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="registrarcompramodal-factor-conversion"
                      type="number"
                      min="0.01"
                      step="any"
                      value={contenidoEnvaseInput}
                      onChange={(e) =>
                        setContenidoEnvaseInput(e.target.value ? Number(e.target.value) : "")
                      }
                      placeholder={unidadBaseEfectiva === "g" ? "Ej. 25" : "Ej. 10"}
                      className="w-full min-h-11 rounded-xl border border-amber-400 bg-white px-3 py-2 text-base font-black text-brand-ink"
                    />
                    <span className="shrink-0 text-sm font-bold text-amber-950">
                      {etiquetaPreguntaEnvase}
                    </span>
                  </div>
                </div>
              )}

              {/* Confirmación en vivo */}
              {costoUnitarioCalculado !== null && (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-center text-sm space-y-0.5">
                  <p className="font-bold text-emerald-950">
                    Te salió a{" "}
                    <span className="font-display text-base font-black text-emerald-900">
                      ${costoUnitarioCalculado.toLocaleString("es-CL")} por{" "}
                      {unidadMedida.trim() || "unidad"}
                    </span>
                  </p>
                  {factorActivo !== null && cantidad && Number(cantidad) > 0 && esOtroEnvase && (
                    <p className="text-xs font-semibold text-emerald-800">
                      Total:{" "}
                      {formatearCantidadBase(
                        convertirAUnidadBase(Number(cantidad), factorActivo),
                        unidadBaseEfectiva
                      )}
                    </p>
                  )}
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setPaso(1);
                  }}
                  className="min-h-14 rounded-2xl border border-brand-border bg-white px-4 py-3 text-sm font-bold text-brand-ink active:scale-95"
                >
                  ← Atrás
                </button>
                <button
                  type="button"
                  onClick={avanzarDePaso2}
                  className="flex-1 min-h-14 rounded-2xl bg-brand-terracotta-deep px-5 py-3 text-base font-black text-white shadow-brand active:scale-[0.99] transition"
                >
                  Siguiente: Fecha →
                </button>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* PASO 3: FECHA REAL Y GUARDAR                              */}
          {/* ========================================================= */}
          {paso === 3 && (
            <div className="space-y-4">
              {/* Resumen final antes de guardar */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-display text-base font-black text-emerald-950">
                    {nombreInsumo}
                  </p>
                  <p className="text-xs font-bold text-emerald-900">
                    {cantidad} {unidadMedida || "unidad"}
                  </p>
                </div>
                <p className="font-display text-xl font-black text-emerald-950">
                  ${Number(montoTotal || 0).toLocaleString("es-CL")}
                </p>
              </div>

              {/* Fecha real de la compra */}
              <div className="rounded-2xl border border-brand-border/80 bg-white p-4 space-y-3">
                <label
                  htmlFor="registrarcompramodal-fecha-1"
                  className="block text-sm font-black text-brand-ink"
                >
                  ¿Qué día hiciste esta compra?
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFecha(hoyYmd)}
                    className={`min-h-12 rounded-xl border px-3 py-2 text-sm font-black transition active:scale-95 ${
                      fecha === hoyYmd
                        ? "bg-brand-terracotta-deep text-white border-brand-terracotta-deep"
                        : "bg-brand-sand/50 text-brand-ink border-brand-border"
                    }`}
                  >
                    Hoy
                  </button>
                  <button
                    type="button"
                    onClick={() => setFecha(ayerYmd)}
                    className={`min-h-12 rounded-xl border px-3 py-2 text-sm font-black transition active:scale-95 ${
                      fecha === ayerYmd
                        ? "bg-brand-terracotta-deep text-white border-brand-terracotta-deep"
                        : "bg-brand-sand/50 text-brand-ink border-brand-border"
                    }`}
                  >
                    Ayer
                  </button>
                </div>

                <div>
                  <span className="block text-xs font-bold text-brand-muted mb-1">
                    O elige otra fecha anterior:
                  </span>
                  <input
                    id="registrarcompramodal-fecha-1"
                    type="date"
                    max={hoyYmd}
                    value={fecha}
                    onChange={(e) => setFecha(e.target.value)}
                    className="w-full min-h-12 rounded-xl border border-brand-border bg-white px-3 py-2 text-base font-bold text-brand-ink"
                  />
                </div>

                {fecha && fecha < hoyYmd && (
                  <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950">
                    Compra atrasada ({fecha.split("-").reverse().join("/")}): el costo y el margen
                    se recalcularán solos desde el historial.
                  </p>
                )}
              </div>

              {/* Bloque opcional colapsado: rendimiento estimado y boleta (HU-23) */}
              <div className="rounded-2xl border border-brand-border/80 bg-white p-3.5 space-y-2.5">
                {rendimientoSugerido && (
                  <p className="rounded-xl bg-brand-sand/50 px-3 py-2 text-xs font-bold text-brand-ink">
                    Rendimiento estimado:{" "}
                    <span className="text-brand-terracotta-deep">
                      {rendimiento !== ""
                        ? `${rendimiento} ${rendimientoSugerido.unidad}`
                        : rendimientoSugerido.etiqueta}
                    </span>
                  </p>
                )}
                <button
                  type="button"
                  aria-expanded={mostrarOpcionales}
                  onClick={() => setMostrarOpcionales((v) => !v)}
                  className="flex w-full min-h-10 items-center justify-between gap-2 text-left text-sm font-bold text-brand-ink"
                >
                  <span>
                    + Ajustar{" "}
                    {rendimientoSugerido?.unidad === "camas-noche" ? "camas-noche" : "raciones"} o
                    datos de boleta (opcional)
                  </span>
                  <span className="text-xs font-black text-brand-terracotta-deep shrink-0">
                    {mostrarOpcionales ? "Ocultar ▲" : "Abrir ▼"}
                  </span>
                </button>

                {mostrarOpcionales && (
                  <div className="mt-3.5 space-y-3 border-t border-brand-border/50 pt-3.5">
                    <div>
                      <label
                        htmlFor="registrarcompramodal-rendimiento-1"
                        className="block text-xs font-bold text-brand-ink mb-1"
                      >
                        {rendimientoSugerido?.unidad === "camas-noche"
                          ? "¿Para cuántas camas-noche alcanza?"
                          : "¿Para cuántas raciones alcanza?"}
                      </label>
                      <input
                        ref={rendimientoInputRef}
                        id="registrarcompramodal-rendimiento-1"
                        type="number"
                        min="1"
                        value={rendimiento}
                        onChange={(e) =>
                          setRendimiento(e.target.value ? Number(e.target.value) : "")
                        }
                        placeholder={
                          rendimientoSugerido
                            ? `Estimado: ${rendimientoSugerido.etiqueta}`
                            : "Ej. 80 raciones"
                        }
                        className="w-full min-h-11 rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-bold text-brand-ink"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="registrarcompramodal-proveedor-1"
                          className="block text-xs font-bold text-brand-ink/80 mb-1"
                        >
                          Dónde compraste
                        </label>
                        <input
                          id="registrarcompramodal-proveedor-1"
                          type="text"
                          value={proveedor}
                          onChange={(e) => setProveedor(e.target.value)}
                          placeholder="Ej. Feria, Copec…"
                          className="w-full min-h-11 rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-semibold text-brand-ink"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="registrarcompramodal-mediopago-1"
                          className="block text-xs font-bold text-brand-ink/80 mb-1"
                        >
                          Cómo pagaste
                        </label>
                        <select
                          id="registrarcompramodal-mediopago-1"
                          value={medioPago}
                          onChange={(e) => setMedioPago(e.target.value as MedioPagoCompra | "")}
                          className="w-full min-h-11 rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-semibold text-brand-ink"
                        >
                          <option value="">Sin especificar</option>
                          <option value="efectivo">Efectivo</option>
                          <option value="transferencia">Transferencia</option>
                          <option value="tarjeta_debito">Tarjeta débito</option>
                          <option value="tarjeta_credito">Tarjeta crédito</option>
                          <option value="otro">Otro</option>
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="registrarcompramodal-referencia-1"
                          className="block text-xs font-bold text-brand-ink/80 mb-1"
                        >
                          N° de boleta
                        </label>
                        <input
                          id="registrarcompramodal-referencia-1"
                          type="text"
                          value={referenciaComprobante}
                          onChange={(e) => setReferenciaComprobante(e.target.value)}
                          placeholder="Ej. 223505"
                          className="w-full min-h-11 rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-semibold text-brand-ink"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="registrarcompramodal-iva-1"
                          className="block text-xs font-bold text-brand-ink/80 mb-1"
                        >
                          IVA ($)
                        </label>
                        <input
                          id="registrarcompramodal-iva-1"
                          type="number"
                          min="0"
                          value={montoIva}
                          onChange={(e) =>
                            setMontoIva(e.target.value ? Number(e.target.value) : "")
                          }
                          placeholder="Opcional"
                          className="w-full min-h-11 rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-semibold text-brand-ink"
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="registrarcompramodal-obs-1"
                        className="block text-xs font-bold text-brand-ink/80 mb-1"
                      >
                        Nota (opcional)
                      </label>
                      <input
                        id="registrarcompramodal-obs-1"
                        type="text"
                        value={observaciones}
                        onChange={(e) => setObservaciones(e.target.value)}
                        placeholder="Algún detalle de la compra…"
                        className="w-full min-h-11 rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-semibold text-brand-ink"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={guardando}
                  onClick={() => {
                    setError(null);
                    setPaso(2);
                  }}
                  className="min-h-14 rounded-2xl border border-brand-border bg-white px-4 py-3 text-sm font-bold text-brand-ink active:scale-95"
                >
                  ← Atrás
                </button>
                <button
                  type="submit"
                  disabled={guardando}
                  className="flex-1 min-h-14 inline-flex items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-5 py-3 text-base font-black text-white shadow-brand active:scale-[0.99] transition disabled:opacity-60"
                >
                  <IconCheck className="h-5 w-5" />
                  <span>{guardando ? "Guardando..." : "Guardar compra"}</span>
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </Dialogo>
  );
}
