import { FormEvent, useEffect, useMemo, useState } from "react";
import { AvisoInterfaz } from "../../components/MensajeInterfaz";
import { useInsumos } from "../../features/costos/useInsumos";
import {
  cambiarEstadoPlato,
  crearPlato,
  duplicarPlatoConReceta,
  guardarNuevaVersionReceta,
  marcarPlatoEstandar,
  useMenuDiaRango,
  usePlatos,
  useRecetaItems,
  useRecetasVersiones,
  type ItemRecetaInput
} from "../../features/costos/usePlatosYRecetas";
import {
  ETIQUETA_TIPO_COMIDA,
  PlatoRow,
  TIPOS_COMIDA,
  TipoComida,
  calcularCantidadBruta,
  calcularCostoReceta,
  esActivo,
  resolverPlatoEfectivo,
  resolverRecetaVigente,
  validarVigenteDesde
} from "../../features/costos/recetas";
import { inferirUnidadBase } from "../../features/costos/unidadesBase";
import { fechaHoySantiago, sumarDiasYMD } from "../../lib/fechaNegocio";
import {
  IconAlertTriangle,
  IconCheck,
  IconClose,
  IconPlus,
  IconSearch,
  IconUtensils
} from "../../components/Icons";

interface PlatosRecetasScreenProps {
  usuarioId: string;
  platoIdInicial?: string | null;
  onPlatoInicialConsumido?: () => void;
}

export function PlatosRecetasScreen({
  usuarioId,
  platoIdInicial,
  onPlatoInicialConsumido
}: PlatosRecetasScreenProps) {
  const hoy = useMemo(() => fechaHoySantiago(), []);
  const hace6Dias = useMemo(() => sumarDiasYMD(hoy, -6), [hoy]);

  const platos = usePlatos();
  const versiones = useRecetasVersiones();
  const todosItems = useRecetaItems();
  const insumos = useInsumos();
  const menusSemana = useMenuDiaRango(hace6Dias, hoy);

  const [filtroTipo, setFiltroTipo] = useState<TipoComida | "todos">("todos");
  const [mostrarNuevoPlato, setMostrarNuevoPlato] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [nuevoTipo, setNuevoTipo] = useState<TipoComida>("almuerzo");
  const [nuevoEstandar, setNuevoEstandar] = useState(false);

  // Editor de receta
  const [platoEditando, setPlatoEditando] = useState<PlatoRow | null>(null);
  const [vigenteDesde, setVigenteDesde] = useState(hoy);
  const [itemsDraft, setItemsDraft] = useState<ItemRecetaInput[]>([]);
  const [busquedaInsumo, setBusquedaInsumo] = useState("");
  const [mostrarSemana, setMostrarSemana] = useState(false);

  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "exito" | "error"; texto: string } | null>(null);

  const insumosPorId = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);

  const platosFiltrados = useMemo(
    () =>
      platos.filter((p) => (filtroTipo === "todos" ? true : p.tipo_comida === filtroTipo)),
    [platos, filtroTipo]
  );

  const costoEnVivo = useMemo(
    () =>
      calcularCostoReceta(
        itemsDraft.map((it) => ({
          insumo_id: it.insumoId,
          cantidad_neta: it.cantidadNeta,
          merma_pct: it.mermaPct
        })),
        insumosPorId
      ),
    [itemsDraft, insumosPorId]
  );

  const insumosFiltradosBusqueda = useMemo(() => {
    const q = busquedaInsumo.trim().toLowerCase();
    const yaAgregados = new Set(itemsDraft.map((i) => i.insumoId));
    return insumos
      .filter((i) => !yaAgregados.has(i.id))
      .filter((i) => !q || i.nombre.toLowerCase().includes(q))
      .slice(0, 8);
  }, [insumos, busquedaInsumo, itemsDraft]);

  function abrirEditorReceta(plato: PlatoRow) {
    setMensaje(null);
    const versionActual = resolverRecetaVigente(versiones, plato.id, hoy);
    const itemsActuales = versionActual
      ? todosItems
          .filter((it) => it.version_id === versionActual.id)
          .map((it) => ({
            insumoId: it.insumo_id,
            cantidadNeta: Number(it.cantidad_neta),
            mermaPct: Number(it.merma_pct || 0)
          }))
      : [];
    setPlatoEditando(plato);
    setVigenteDesde(hoy);
    setItemsDraft(itemsActuales);
    setBusquedaInsumo("");
  }

  useEffect(() => {
    if (!platoIdInicial || platos.length === 0) return;
    const encontrado = platos.find((p) => p.id === platoIdInicial);
    if (encontrado) {
      abrirEditorReceta(encontrado);
      onPlatoInicialConsumido?.();
    }
  }, [platoIdInicial, platos]);

  function handleCopiarRecetaDeOtro(platoOrigenId: string) {
    if (!platoOrigenId) return;
    const versionOrigen = resolverRecetaVigente(versiones, platoOrigenId, hoy);
    if (!versionOrigen) {
      setMensaje({ tipo: "error", texto: "Ese plato todavía no tiene receta para copiar." });
      return;
    }
    const itemsOrigen = todosItems
      .filter((it) => it.version_id === versionOrigen.id)
      .map((it) => ({
        insumoId: it.insumo_id,
        cantidadNeta: Number(it.cantidad_neta),
        mermaPct: Number(it.merma_pct || 0)
      }));
    setItemsDraft(itemsOrigen);
    setMensaje({ tipo: "exito", texto: "Receta copiada. Revisa las cantidades y guarda." });
  }

  async function handleCrearPlato(e: FormEvent) {
    e.preventDefault();
    setMensaje(null);
    setGuardando(true);
    try {
      await crearPlato({
        nombre: nuevoNombre,
        tipoComida: nuevoTipo,
        esEstandar: nuevoEstandar,
        creadoPor: usuarioId
      });
      setNuevoNombre("");
      setNuevoEstandar(false);
      setMostrarNuevoPlato(false);
      setMensaje({ tipo: "exito", texto: "Plato creado. Ahora puedes armar su receta." });
    } catch (err) {
      setMensaje({
        tipo: "error",
        texto: err instanceof Error ? err.message : "No se pudo crear el plato."
      });
    } finally {
      setGuardando(false);
    }
  }

  async function handleGuardarReceta(e: FormEvent) {
    e.preventDefault();
    if (!platoEditando) return;
    setMensaje(null);

    const errFecha = validarVigenteDesde(vigenteDesde, hoy);
    if (errFecha) {
      setMensaje({ tipo: "error", texto: errFecha });
      return;
    }

    setGuardando(true);
    try {
      await guardarNuevaVersionReceta({
        platoId: platoEditando.id,
        vigenteDesde,
        creadoPor: usuarioId,
        items: itemsDraft
      });
      setPlatoEditando(null);
      setMensaje({
        tipo: "exito",
        texto: `Receta guardada para aplicar desde ${vigenteDesde}. Los días anteriores no cambian.`
      });
    } catch (err) {
      setMensaje({
        tipo: "error",
        texto: err instanceof Error ? err.message : "No se pudo guardar la receta."
      });
    } finally {
      setGuardando(false);
    }
  }

  async function handleDuplicar(plato: PlatoRow) {
    setMensaje(null);
    setGuardando(true);
    try {
      await duplicarPlatoConReceta({
        platoOrigen: plato,
        versiones,
        todosItems,
        creadoPor: usuarioId
      });
      setMensaje({ tipo: "exito", texto: `Se duplicó "${plato.nombre}" junto con su receta.` });
    } catch (err) {
      setMensaje({
        tipo: "error",
        texto: err instanceof Error ? err.message : "No se pudo duplicar el plato."
      });
    } finally {
      setGuardando(false);
    }
  }

  const platosConReceta = useMemo(() => {
    return platos.filter((p) => resolverRecetaVigente(versiones, p.id, hoy) !== null);
  }, [platos, versiones, hoy]);

  const diasSemana = useMemo(() => {
    const arr: string[] = [];
    for (let i = 0; i < 7; i++) arr.push(sumarDiasYMD(hoy, -i));
    return arr;
  }, [hoy]);

  return (
    <div className="space-y-4">
      {mensaje && (
        <AvisoInterfaz tono={mensaje.tipo === "exito" ? "exito" : "error"}>
          {mensaje.texto}
        </AvisoInterfaz>
      )}

      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-brand-border/80 bg-brand-card p-4 shadow-card">
        <div>
          <h3 className="font-display text-lg font-black text-brand-ink">Platos y recetas</h3>
          <p className="text-xs sm:text-sm text-brand-ink/80">
            Arma recetas por ración para calcular cuánto cuesta cada plato y qué se usa de la despensa.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setMostrarSemana((s) => !s)}
            className="min-h-11 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-brand-ink hover:bg-brand-sand-deep"
          >
            {mostrarSemana ? "Ocultar semana" : "Menú de la semana"}
          </button>
          <button
            type="button"
            onClick={() => setMostrarNuevoPlato((v) => !v)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-terracotta-deep px-4 py-2 text-xs sm:text-sm font-black text-white shadow-brand active:scale-95"
          >
            <IconPlus className="h-4 w-4" />
            <span>Nuevo plato</span>
          </button>
        </div>
      </div>

      {/* Formulario rápido para crear plato */}
      {mostrarNuevoPlato && (
        <form
          onSubmit={handleCrearPlato}
          className="rounded-3xl border border-brand-border/80 bg-white p-4 sm:p-5 shadow-card space-y-3"
        >
          <h4 className="font-display text-base font-black text-brand-ink">Crear plato nuevo</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="plato-nuevo-nombre" className="block text-xs font-bold text-brand-ink mb-1">
                Nombre del plato
              </label>
              <input
                id="plato-nuevo-nombre"
                type="text"
                value={nuevoNombre}
                onChange={(e) => setNuevoNombre(e.target.value)}
                placeholder="Ej. Cazuela de vacuno, Pollo arvejado..."
                className="w-full rounded-xl border border-brand-border bg-brand-card px-3.5 py-2.5 text-sm font-semibold text-brand-ink"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-brand-ink mb-1">Tipo de comida</label>
              <div className="grid grid-cols-2 gap-1.5">
                {TIPOS_COMIDA.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setNuevoTipo(t)}
                    className={`min-h-10 rounded-xl border px-2.5 py-1.5 text-xs font-bold ${
                      nuevoTipo === t
                        ? "bg-brand-terracotta-deep text-white border-brand-terracotta-deep"
                        : "bg-brand-sand-deep/60 text-brand-ink border-brand-border"
                    }`}
                  >
                    {ETIQUETA_TIPO_COMIDA[t]}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-brand-ink">
            <input
              type="checkbox"
              checked={nuevoEstandar}
              onChange={(e) => setNuevoEstandar(e.target.checked)}
              className="h-4 w-4 rounded border-brand-border"
            />
            <span>Usar como plato estándar si un día no se elige menú</span>
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMostrarNuevoPlato(false)}
              className="min-h-10 rounded-xl border border-brand-border bg-white px-4 py-2 text-xs font-bold text-brand-ink"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="min-h-10 rounded-xl bg-brand-terracotta-deep px-4 py-2 text-xs font-black text-white shadow-brand"
            >
              Guardar plato
            </button>
          </div>
        </form>
      )}

      {/* Vista rápida del menú de la semana */}
      {mostrarSemana && (
        <div className="rounded-3xl border border-brand-border/80 bg-white p-4 shadow-card space-y-2.5">
          <h4 className="font-display text-sm font-black text-brand-ink">
            Menú de los últimos 7 días
          </h4>
          <div className="space-y-1.5 text-xs">
            {diasSemana.map((dia) => (
              <div
                key={dia}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-border/50 bg-brand-sand-deep/40 px-3 py-2"
              >
                <span className="font-bold text-brand-ink">{dia === hoy ? `${dia} (Hoy)` : dia}</span>
                <div className="flex flex-wrap gap-1.5">
                  {TIPOS_COMIDA.map((t) => {
                    const eff = resolverPlatoEfectivo(menusSemana, platos, dia, t);
                    if (!eff) return null;
                    return (
                      <span
                        key={t}
                        className="rounded-lg bg-white border border-brand-border/60 px-2 py-0.5 text-brand-ink"
                      >
                        <strong>{ETIQUETA_TIPO_COMIDA[t]}:</strong> {eff.plato.nombre}
                        {eff.origen === "estandar" ? " (estándar)" : ""}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Editor de receta versionada */}
      {platoEditando && (
        <form
          onSubmit={handleGuardarReceta}
          className="rounded-3xl border-2 border-brand-terracotta/50 bg-white p-4 sm:p-5 shadow-card space-y-4"
        >
          <div className="flex items-start justify-between gap-3 border-b border-brand-border/60 pb-3">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-brand-terracotta-deep">
                Receta por 1 plato (ración)
              </span>
              <h4 className="font-display text-lg font-black text-brand-ink">
                {platoEditando.nombre} ({ETIQUETA_TIPO_COMIDA[platoEditando.tipo_comida]})
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setPlatoEditando(null)}
              aria-label="Cerrar editor de receta"
              className="rounded-xl p-2 text-brand-ink/80 hover:bg-brand-sand-deep"
            >
              <IconClose className="h-5 w-5" />
            </button>
          </div>

          {/* Aplicar desde + Copiar receta de otro plato */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="receta-vigente-desde" className="block text-xs font-bold text-brand-ink mb-1">
                Aplicar desde (hoy o fecha pasada)
              </label>
              <input
                id="receta-vigente-desde"
                type="date"
                max={hoy}
                value={vigenteDesde}
                onChange={(e) => setVigenteDesde(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-brand-card px-3 py-2 text-sm font-bold text-brand-ink"
                required
              />
              <p className="text-[11px] text-brand-ink/70 mt-0.5">
                Los días anteriores conservan la versión previa de la receta.
              </p>
            </div>

            {platosConReceta.length > 0 && (
              <div>
                <label htmlFor="receta-copiar-de" className="block text-xs font-bold text-brand-ink mb-1">
                  Copiar receta de otro plato
                </label>
                <select
                  id="receta-copiar-de"
                  defaultValue=""
                  onChange={(e) => {
                    handleCopiarRecetaDeOtro(e.target.value);
                    e.target.value = "";
                  }}
                  className="w-full rounded-xl border border-brand-border bg-brand-card px-3 py-2 text-sm font-semibold text-brand-ink"
                >
                  <option value="">Elegir plato para copiar...</option>
                  {platosConReceta
                    .filter((p) => p.id !== platoEditando.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} ({ETIQUETA_TIPO_COMIDA[p.tipo_comida]})
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          {/* Buscador de insumos para agregar */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-brand-ink">
              Agregar ingrediente del catálogo de compras
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-ink/70">
                <IconSearch className="h-4 w-4" />
              </span>
              <input
                type="text"
                value={busquedaInsumo}
                onChange={(e) => setBusquedaInsumo(e.target.value)}
                placeholder="Buscar insumo (ej. Carne, Papas, Arroz)..."
                className="w-full rounded-xl border border-brand-border bg-brand-card pl-9 pr-3 py-2 text-sm font-semibold text-brand-ink"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {insumosFiltradosBusqueda.map((ins) => (
                <button
                  key={ins.id}
                  type="button"
                  onClick={() =>
                    setItemsDraft((prev) => [
                      ...prev,
                      { insumoId: ins.id, cantidadNeta: 100, mermaPct: 0 }
                    ])
                  }
                  className="rounded-xl border border-brand-border bg-brand-sand-deep/70 px-2.5 py-1.5 text-xs font-bold text-brand-ink hover:bg-brand-sand"
                >
                  + {ins.nombre} ({ins.unidad_base || inferirUnidadBase(ins.unidad_medida)})
                </button>
              ))}
            </div>
          </div>

          {/* Lista de ingredientes agregados */}
          <div className="space-y-2">
            {itemsDraft.length === 0 ? (
              <p className="rounded-xl border border-dashed border-brand-border p-3 text-xs text-brand-ink/75 text-center">
                Toca los insumos de arriba para agregar ingredientes a este plato.
              </p>
            ) : (
              itemsDraft.map((item, idx) => {
                const ins = insumosPorId.get(item.insumoId);
                const unidad = ins?.unidad_base || (ins ? inferirUnidadBase(ins.unidad_medida) : "g");
                const bruta = calcularCantidadBruta(item.cantidadNeta, item.mermaPct);
                const sinPrecio = !ins || Number(ins.costo_promedio) <= 0;

                return (
                  <div
                    key={item.insumoId}
                    className="rounded-2xl border border-brand-border/70 bg-brand-sand-deep/40 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-brand-ink">
                        {ins?.nombre ?? "Insumo"}
                        {sinPrecio && (
                          <span className="ml-2 rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                            Sin precio aún
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setItemsDraft((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-xs font-bold text-red-700 hover:underline"
                      >
                        Quitar
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-brand-ink/80">
                          Cantidad por plato ({unidad})
                        </label>
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={item.cantidadNeta}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setItemsDraft((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, cantidadNeta: val } : x))
                            );
                          }}
                          className="w-full rounded-xl border border-brand-border bg-white px-2.5 py-1.5 text-sm font-black text-brand-ink"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-brand-ink/80">
                          Merma % (opcional)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="99"
                          step="1"
                          value={item.mermaPct}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setItemsDraft((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, mermaPct: val } : x))
                            );
                          }}
                          className="w-full rounded-xl border border-brand-border bg-white px-2.5 py-1.5 text-sm font-black text-brand-ink"
                        />
                      </div>
                    </div>
                    {item.mermaPct > 0 && (
                      <p className="text-[11px] text-brand-ink/75">
                        Con {item.mermaPct}% de merma se necesitan <strong>{bruta} {unidad}</strong> por plato.
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Costo por ración en vivo + aviso de insumos sin precio */}
          <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-3.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-brand-ink/80">
                Costo estimado por plato (en vivo)
              </span>
              <span className="font-display text-xl font-black text-brand-terracotta-deep">
                ${costoEnVivo.costoPorRacion.toLocaleString("es-CL")}
              </span>
            </div>
            {costoEnVivo.incompleto && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950">
                <IconAlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                <span>
                  <strong>Costo incompleto:</strong> todavía no tienen precio registrado:{" "}
                  {costoEnVivo.insumosSinPrecio.join(", ")}.
                </span>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPlatoEditando(null)}
              className="min-h-11 rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-bold text-brand-ink"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-terracotta-deep px-5 py-2 text-sm font-black text-white shadow-brand active:scale-95"
            >
              <IconCheck className="h-4 w-4" />
              <span>{guardando ? "Guardando..." : "Guardar receta"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Filtros por tipo de comida */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setFiltroTipo("todos")}
          className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
            filtroTipo === "todos"
              ? "bg-brand-ink text-white"
              : "bg-brand-sand-deep text-brand-ink"
          }`}
        >
          Todos ({platos.length})
        </button>
        {TIPOS_COMIDA.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setFiltroTipo(t)}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
              filtroTipo === t
                ? "bg-brand-ink text-white"
                : "bg-brand-sand-deep text-brand-ink"
            }`}
          >
            {ETIQUETA_TIPO_COMIDA[t]}
          </button>
        ))}
      </div>

      {/* Listado de platos */}
      {platosFiltrados.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-brand-border/90 bg-brand-card p-10 text-center space-y-2">
          <IconUtensils className="h-9 w-9 text-brand-ink/50 mx-auto" />
          <p className="font-display text-base font-bold text-brand-ink">
            Aún no hay recetas. Puedes seguir trabajando por raciones.
          </p>
          <p className="text-xs text-brand-ink/80">
            Crea un plato con el botón &ldquo;Nuevo plato&rdquo; cuando quieras empezar a usar recetas.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {platosFiltrados.map((plato) => {
            const activo = esActivo(plato.activo);
            const estandar = esActivo(plato.es_estandar);
            const versionVigente = resolverRecetaVigente(versiones, plato.id, hoy);
            const itemsReceta = versionVigente
              ? todosItems.filter((it) => it.version_id === versionVigente.id)
              : [];
            const costo =
              itemsReceta.length > 0 ? calcularCostoReceta(itemsReceta, insumosPorId) : null;

            return (
              <div
                key={plato.id}
                className={`rounded-3xl border p-4 shadow-card space-y-3 ${
                  activo ? "border-brand-border/80 bg-brand-card" : "border-brand-border/50 bg-stone-50 opacity-75"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-display text-base font-black text-brand-ink">
                      {plato.nombre}
                    </h4>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      <span className="rounded-full bg-brand-sand-deep px-2 py-0.5 text-[11px] font-bold text-brand-ink">
                        {ETIQUETA_TIPO_COMIDA[plato.tipo_comida]}
                      </span>
                      {estandar && (
                        <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                          Plato estándar
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    {costo ? (
                      <>
                        <p className="font-display text-lg font-black text-brand-terracotta-deep">
                          ${costo.costoPorRacion.toLocaleString("es-CL")}
                        </p>
                        <p className="text-[11px] text-brand-ink/75">
                          {costo.incompleto ? "Incompleto" : "por plato"}
                        </p>
                      </>
                    ) : (
                      <span className="text-xs font-semibold text-brand-ink/60">Sin receta</span>
                    )}
                  </div>
                </div>

                {versionVigente && (
                  <p className="text-xs text-brand-ink/75">
                    {itemsReceta.length} ingredientes · vigente desde <strong>{versionVigente.vigente_desde}</strong>
                  </p>
                )}

                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-brand-border/50">
                  <button
                    type="button"
                    onClick={() => abrirEditorReceta(plato)}
                    className="min-h-9 rounded-xl bg-brand-terracotta-deep px-3 py-1.5 text-xs font-bold text-white"
                  >
                    {versionVigente ? "Editar receta" : "Armar receta"}
                  </button>
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={() => handleDuplicar(plato)}
                    className="min-h-9 rounded-xl border border-brand-border bg-white px-3 py-1.5 text-xs font-bold text-brand-ink hover:bg-brand-sand-deep"
                  >
                    Duplicar plato
                  </button>
                  <button
                    type="button"
                    onClick={() => marcarPlatoEstandar(plato.id, plato.tipo_comida, !estandar)}
                    className="min-h-9 rounded-xl border border-brand-border bg-white px-3 py-1.5 text-xs font-bold text-brand-ink hover:bg-brand-sand-deep"
                  >
                    {estandar ? "Quitar estándar" : "Hacer estándar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => cambiarEstadoPlato(plato.id, !activo)}
                    className="min-h-9 rounded-xl border border-brand-border bg-white px-2.5 py-1.5 text-xs font-semibold text-brand-ink/75"
                  >
                    {activo ? "Ocultar" : "Activar"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
