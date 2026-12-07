import { describirErrorUi } from "../../components/MensajeInterfaz";
import { Dialogo } from "../../components/Dialogo";
import { useState, useEffect, useRef, useMemo, FormEvent } from "react";
import { CategoriaCompra, MedioPagoCompra, UnidadBase } from "../../features/costos/types";
import { registrarCompraInsumo } from "../../features/costos/registrarCompraInsumo";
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
  onCompraGuardada?: (advertencias?: string[]) => void;
}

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
  onCompraGuardada
}: RegistrarCompraModalProps) {
  const insumosExistentes = useInsumos();
  const conversionesExistentes = useConversionesInsumo();
  const rendimientoInputRef = useRef<HTMLInputElement>(null);

  const [categoria, setCategoria] = useState<CategoriaCompra>("carnes");
  const [nombreInsumo, setNombreInsumo] = useState("");
  const [montoTotal, setMontoTotal] = useState<number | "">("");
  const [cantidad, setCantidad] = useState<number | "">("");
  const [unidadMedida, setUnidadMedida] = useState("kg");
  const [esOtroEnvase, setEsOtroEnvase] = useState(false);
  const [unidadBaseManual, setUnidadBaseManual] = useState<UnidadBase | null>(null);
  const [contenidoEnvaseInput, setContenidoEnvaseInput] = useState<number | "">("");

  // Bloque opcional unificado (platos, fecha, boleta/IVA) — cerrado por defecto para rapidez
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

  useEffect(() => {
    if (enfocarRendimiento && rendimientoInputRef.current) {
      rendimientoInputRef.current.focus();
      if (typeof rendimientoInputRef.current.scrollIntoView === "function") {
        rendimientoInputRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }, [enfocarRendimiento]);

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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const montoNum = Number(montoTotal);
    const cantNum = Number(cantidad);

    if (!nombreInsumo.trim()) {
      setError("Escribe qué producto compraste.");
      return;
    }
    if (!montoTotal || montoNum <= 0) {
      setError("Indica cuánto pagaste en total.");
      return;
    }
    if (!cantidad || cantNum <= 0) {
      setError("Indica cuánto compraste.");
      return;
    }

    const ivaNum = montoIva === "" ? null : Number(montoIva);
    if (ivaNum != null && (ivaNum < 0 || ivaNum >= montoNum)) {
      setError("El IVA del comprobante debe ser menor que el total pagado.");
      return;
    }

    if (esOtroEnvase && !unidadMedida.trim()) {
      setError("Escribe el nombre del envase (por ejemplo: saco, caja, bandeja o bidón).");
      return;
    }

    if (necesitaDefinirFactor && factorNuevoEnBase === null) {
      setError(`Indica cuántos ${etiquetaPreguntaEnvase} trae cada "${unidadMedida.trim()}".`);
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
        rendimientoEstimado: rendimiento ? Number(rendimiento) : null,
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
      setError(err instanceof Error ? err.message : "Error al guardar la compra.");
    } finally {
      setGuardando(false);
    }
  }

  const costoUnitarioCalculado =
    montoTotal && cantidad && Number(cantidad) > 0
      ? Math.round(Number(montoTotal) / Number(cantidad))
      : null;

  return (
    <Dialogo
      titulo="Anotar compra"
      onCerrar={onCerrar}
      className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-3 sm:p-4 backdrop-blur-sm animate-fadeIn overflow-y-auto"
    >
      <div className="relative w-full max-w-lg rounded-3xl border border-brand-border/80 bg-brand-card p-5 sm:p-6 shadow-2xl my-auto max-h-[92vh] overflow-y-auto">
        {/* Cabecera simple */}
        <div className="flex items-start justify-between gap-3 border-b border-brand-border/60 pb-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-900 border border-amber-300">
              <IconShoppingCart className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-xl font-black text-brand-ink leading-tight">
                Anotar compra
              </h3>
              <p className="text-xs sm:text-sm text-brand-muted">
                Solo anota qué compraste, cuánto pagaste y cuánto trajiste.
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* 1. Tipo de compra (grilla compacta 3x2) */}
          <div>
            <p className="text-sm font-bold text-brand-ink mb-2">1. Tipo de compra</p>
            <div className="grid grid-cols-3 gap-2">
              {CATEGORIAS_CONFIG.map((c) => {
                const seleccionada = categoria === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSeleccionarCategoria(c.id)}
                    className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl border p-2 text-center transition active:scale-95 ${
                      seleccionada
                        ? "border-brand-terracotta bg-brand-terracotta-deep text-white font-black shadow-sm"
                        : "border-brand-border/80 bg-white text-brand-ink font-bold hover:bg-brand-sand/50"
                    }`}
                  >
                    {c.renderIcon(`h-5 w-5 ${seleccionada ? "text-white" : "text-brand-terracotta-deep"}`)}
                    <span className="text-xs">{c.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Producto + atajos rápidos */}
          <div>
            <label htmlFor="registrarcompramodal-nombreinsumo-1" className="block text-sm font-bold text-brand-ink mb-1.5">
              2. ¿Qué compraste?
            </label>
            <input
              id="registrarcompramodal-nombreinsumo-1"
              type="text"
              list="insumos-sugeridos"
              value={nombreInsumo}
              onChange={(e) => setNombreInsumo(e.target.value)}
              placeholder="Ej. Pollo, Papas, Arroz, Gas 45kg…"
              className="w-full min-h-12 rounded-2xl border border-brand-border bg-white px-4 py-2.5 text-base font-semibold text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
              required
            />
            <datalist id="insumos-sugeridos">
              {insumosExistentes.map((ins) => (
                <option key={ins.id} value={ins.nombre} />
              ))}
            </datalist>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {catActual.ejemplos.map((ej) => (
                <button
                  key={ej}
                  type="button"
                  onClick={() => setNombreInsumo(ej)}
                  className="min-h-9 rounded-xl border border-brand-border/70 bg-brand-sand/60 px-2.5 py-1 text-xs font-bold text-brand-ink hover:bg-brand-sand active:scale-95 transition"
                >
                  + {ej}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Total pagado + Cantidad */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="registrarcompramodal-montototal-1" className="block text-sm font-bold text-brand-ink mb-1.5">
                3. ¿Cuánto pagaste?
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-black text-brand-muted text-base">
                  $
                </span>
                <input
                  id="registrarcompramodal-montototal-1"
                  type="number"
                  min="0"
                  step="100"
                  value={montoTotal}
                  onChange={(e) => setMontoTotal(e.target.value ? Number(e.target.value) : "")}
                  placeholder="45000"
                  className="w-full min-h-12 rounded-2xl border border-brand-border bg-white pl-8 pr-3 py-2.5 text-base font-black text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="registrarcompramodal-cantidad-1" className="block text-sm font-bold text-brand-ink mb-1.5">
                4. ¿Cuánto trajiste?
              </label>
              <input
                id="registrarcompramodal-cantidad-1"
                type="number"
                min="0.1"
                step="any"
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value ? Number(e.target.value) : "")}
                placeholder="10"
                className="w-full min-h-12 rounded-2xl border border-brand-border bg-white px-3.5 py-2.5 text-base font-black text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                required
              />
            </div>
          </div>

          {/* Unidad de medida (4 botones claros) */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: "kg" as const, label: "Kilos" },
                { id: "litro" as const, label: "Litros" },
                { id: "unidad" as const, label: "Unidades" },
                { id: "otro" as const, label: "Saco / Caja" }
              ].map((op) => {
                const activa =
                  op.id === "otro"
                    ? esOtroEnvase
                    : !esOtroEnvase && unidadMedida.trim().toLowerCase() === op.id;
                return (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => handleElegirUnidadRapida(op.id)}
                    className={`min-h-11 rounded-xl px-3 py-2 text-sm font-bold border transition active:scale-95 ${
                      activa
                        ? "bg-brand-ink text-white border-brand-ink shadow-sm"
                        : "bg-white text-brand-ink border-brand-border hover:bg-brand-sand/50"
                    }`}
                  >
                    {op.label}
                  </button>
                );
              })}
            </div>

            {esOtroEnvase && (
              <div className="pt-1 space-y-2">
                <input
                  aria-label="Nombre del envase"
                  type="text"
                  value={unidadMedida}
                  onChange={(e) => setUnidadMedida(e.target.value)}
                  placeholder="Ej. saco, caja, bandeja, bidón…"
                  className="w-full min-h-11 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-sm font-bold text-brand-ink"
                  required
                />
                <div className="flex flex-wrap gap-1.5">
                  {["saco", "caja", "bandeja", "bidón", "paquete"].map((env) => (
                    <button
                      key={env}
                      type="button"
                      onClick={() => setUnidadMedida(env)}
                      className="rounded-lg bg-brand-sand-deep px-2.5 py-1 text-xs font-bold text-brand-ink border border-brand-border/60"
                    >
                      + {env}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Preguntas de envase solo si corresponde */}
          {!insumoExistente && esOtroEnvase && nombreInsumo.trim().length > 0 && (
            <div className="rounded-2xl border border-brand-border/70 bg-white p-3.5 space-y-2">
              <p className="text-sm font-bold text-brand-ink">
                ¿Qué trae adentro este {unidadMedida.trim() || "envase"}?
              </p>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "g" as const, label: "Kilos" },
                  { id: "ml" as const, label: "Litros" },
                  { id: "unidad" as const, label: "Unidades" }
                ].map((ub) => (
                  <button
                    key={ub.id}
                    type="button"
                    onClick={() => {
                      setUnidadBaseManual(ub.id);
                      setContenidoEnvaseInput("");
                    }}
                    className={`min-h-11 rounded-xl px-3 py-2 text-sm font-bold border transition ${
                      unidadBaseEfectiva === ub.id
                        ? "bg-brand-terracotta-deep text-white border-brand-terracotta-deep"
                        : "bg-brand-sand/50 text-brand-ink border-brand-border"
                    }`}
                  >
                    {ub.label}
                  </button>
                ))}
              </div>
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
                  placeholder={
                    unidadBaseEfectiva === "g"
                      ? "Ej. 25"
                      : unidadBaseEfectiva === "ml"
                      ? "Ej. 5"
                      : "Ej. 30"
                  }
                  className="w-full min-h-11 rounded-xl border border-amber-400 bg-white px-3 py-2 text-base font-black text-brand-ink"
                  required
                />
                <span className="shrink-0 text-sm font-bold text-amber-950">
                  {etiquetaPreguntaEnvase}
                </span>
              </div>
              <p className="text-xs text-amber-900">
                Se guarda una sola vez para las próximas compras.
              </p>
            </div>
          )}

          {/* Confirmación instantánea en vivo */}
          {costoUnitarioCalculado !== null && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-center text-sm space-y-0.5">
              <p className="font-bold text-emerald-950">
                Te salió a{" "}
                <span className="font-display text-base font-black text-emerald-900">
                  ${costoUnitarioCalculado.toLocaleString("es-CL")} por {unidadMedida.trim() || "unidad"}
                </span>
              </p>
              {factorActivo !== null && cantidad && Number(cantidad) > 0 && esOtroEnvase && (
                <p className="text-xs font-semibold text-emerald-800">
                  Total comprado:{" "}
                  {formatearCantidadBase(
                    convertirAUnidadBase(Number(cantidad), factorActivo),
                    unidadBaseEfectiva
                  )}
                </p>
              )}
            </div>
          )}

          {/* Fecha real de la compra (siempre visible para compras tardías) */}
          <div className="rounded-2xl border border-brand-border/80 bg-white p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="registrarcompramodal-fecha-1"
                className="text-xs font-bold uppercase tracking-wider text-brand-ink/80"
              >
                Fecha real de la compra
              </label>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setFecha(fechaHoySantiago())}
                  className={`min-h-9 rounded-lg px-2.5 py-1 text-xs font-bold border transition ${
                    fecha === fechaHoySantiago()
                      ? "bg-brand-terracotta-deep text-white border-brand-terracotta-deep"
                      : "bg-brand-sand/50 text-brand-ink border-brand-border"
                  }`}
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => setFecha(sumarDiasYMD(fechaHoySantiago(), -1))}
                  className={`min-h-9 rounded-lg px-2.5 py-1 text-xs font-bold border transition ${
                    fecha === sumarDiasYMD(fechaHoySantiago(), -1)
                      ? "bg-brand-terracotta-deep text-white border-brand-terracotta-deep"
                      : "bg-brand-sand/50 text-brand-ink border-brand-border"
                  }`}
                >
                  Ayer
                </button>
              </div>
            </div>
            <input
              id="registrarcompramodal-fecha-1"
              type="date"
              max={fechaHoySantiago()}
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full min-h-11 rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-bold text-brand-ink"
            />
            {fecha && fecha < fechaHoySantiago() && (
              <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950">
                Compra atrasada: se anotará con su fecha real ({fecha.split("-").reverse().join("/")})
                y el costo y el margen se recalcularán automáticamente desde el historial.
              </p>
            )}
          </div>

          {/* Bloque opcional colapsado: platos y datos de boleta */}
          <div className="rounded-2xl border border-brand-border/80 bg-white p-3.5">
            <button
              type="button"
              aria-expanded={mostrarOpcionales}
              onClick={() => setMostrarOpcionales((v) => !v)}
              className="flex w-full min-h-10 items-center justify-between gap-2 text-left text-sm font-bold text-brand-ink"
            >
              <span>+ Más detalles opcionales (platos o boleta)</span>
              <span className="text-xs font-black text-brand-terracotta-deep shrink-0">
                {mostrarOpcionales ? "Ocultar ▲" : "Abrir ▼"}
              </span>
            </button>

            {mostrarOpcionales && (
              <div className="mt-3.5 space-y-3.5 border-t border-brand-border/50 pt-3.5">
                {/* Rendimiento en platos */}
                <div>
                  <label htmlFor="registrarcompramodal-rendimiento-1" className="block text-xs font-bold text-brand-ink mb-1">
                    ¿Para cuántos platos alcanza? (opcional)
                  </label>
                  <input
                    ref={rendimientoInputRef}
                    id="registrarcompramodal-rendimiento-1"
                    type="number"
                    min="1"
                    value={rendimiento}
                    onChange={(e) => setRendimiento(e.target.value ? Number(e.target.value) : "")}
                    placeholder="Ej. 80 platos"
                    className="w-full min-h-11 rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-bold text-brand-ink"
                  />
                </div>

                {/* Proveedor y Medio de pago */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="registrarcompramodal-proveedor-1" className="block text-xs font-bold text-brand-ink/80 mb-1">
                      Dónde compraste (proveedor)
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
                    <label htmlFor="registrarcompramodal-mediopago-1" className="block text-xs font-bold text-brand-ink/80 mb-1">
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

                {/* Boleta y IVA */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="registrarcompramodal-referencia-1" className="block text-xs font-bold text-brand-ink/80 mb-1">
                      N° de boleta o factura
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
                    <label htmlFor="registrarcompramodal-iva-1" className="block text-xs font-bold text-brand-ink/80 mb-1">
                      IVA ($ si lo indica)
                    </label>
                    <input
                      id="registrarcompramodal-iva-1"
                      type="number"
                      min="0"
                      step="1"
                      value={montoIva}
                      onChange={(e) => setMontoIva(e.target.value ? Number(e.target.value) : "")}
                      placeholder="Ej. 2687"
                      className="w-full min-h-11 rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-semibold text-brand-ink"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="registrarcompramodal-observaciones-1" className="block text-xs font-bold text-brand-ink/80 mb-1">
                    Nota extra
                  </label>
                  <input
                    id="registrarcompramodal-observaciones-1"
                    type="text"
                    value={observaciones}
                    onChange={(e) => setObservaciones(e.target.value)}
                    placeholder="Opcional"
                    className="w-full min-h-11 rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-semibold text-brand-ink"
                  />
                </div>
              </div>
            )}
          </div>

          {error && (
            <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-3.5 text-sm font-bold text-red-700">
              ⚠️ {describirErrorUi(error)}
            </div>
          )}

          {/* Botones de cierre grandes */}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-brand-border/60">
            <button
              type="button"
              onClick={onCerrar}
              className="min-h-12 rounded-2xl border border-brand-border bg-white px-4 py-3 text-sm font-bold text-brand-ink hover:bg-brand-sand/50 transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="min-h-14 flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-5 py-3 text-base font-black text-white shadow-brand transition active:scale-[0.98] disabled:opacity-50"
            >
              <IconCheck className="h-5 w-5" />
              <span>{guardando ? "Guardando…" : "Guardar compra"}</span>
            </button>
          </div>
        </form>
      </div>
    </Dialogo>
  );
}
