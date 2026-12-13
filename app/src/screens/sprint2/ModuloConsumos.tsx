import { useState, useMemo } from "react";
import { useQuery } from "@powersync/react";
import { ConsumoScreen } from "./ConsumoScreen";
import { TarjetaVentaParticular } from "./TarjetaVentaParticular";
import { ComidasStepperHeader, type PasoComidas } from "./ComidasStepperHeader";
import { PasoMenuComida } from "./PasoMenuComida";
import { AvisoCoberturaRaciones } from "../sprint4/AvisoCoberturaRaciones";
import { CatalogoExtrasModal } from "../../components/CatalogoExtrasModal";
import { AvisoInterfaz } from "../../components/MensajeInterfaz";
import { useResumenConsumosDia } from "../../features/consumo/useConsumoHoy";
import { useProductosExtra } from "../../features/consumo/useProductosExtra";
import {
  SERVICIOS_INFO,
  LISTA_SERVICIOS_ORDENADA,
  obtenerServicioSugeridoPorHora
} from "../../features/consumo/serviciosInfo";
import {
  armarResumenDiaTexto,
  copiarResumenDiaTexto,
  abrirResumenDiaWhatsApp
} from "../../features/consumo/resumenDiaTexto";
import type { TipoConsumo } from "../../features/consumo/registrarConsumo";
import { useInterruptoresCostos } from "../../features/costos/useUmbralesCostos";
import { usePlatos, useMenuHoyYAyer } from "../../features/costos/usePlatosYRecetas";
import { esActivo, resolverPlatoEfectivo, type TipoComida } from "../../features/costos/recetas";
import {
  IconBriefcase,
  IconChevronRight,
  IconPlus,
  IconSearch,
  IconUtensils
} from "../../components/Icons";

type ContratoActivoRow = {
  id: string;
  empresa_id: string;
  razon_social: string;
  headcount: number;
  vigencia_desde: string;
};

const COMIDAS_PRINCIPALES: TipoConsumo[] = LISTA_SERVICIOS_ORDENADA.filter(
  (t) => t !== "cama_noche"
);

export function ModuloConsumos({
  usuarioId,
  usuarioRol
}: {
  usuarioId: string;
  usuarioRol?: string;
}) {
  const [paso, setPaso] = useState<PasoComidas>(1);
  const [contratoIdSeleccionado, setContratoIdSeleccionado] = useState<string>("");
  const [busquedaEmpresa, setBusquedaEmpresa] = useState<string>("");
  const [tipoRacion, setTipoRacion] = useState<TipoConsumo | null>(null);
  const [menuNombreElegido, setMenuNombreElegido] = useState<string | undefined>(undefined);

  // Colación / Extra elegido en Paso 3
  const productosExtra = useProductosExtra();
  const [productoExtraId, setProductoExtraId] = useState<string>("");
  const [recargoExtra, setRecargoExtra] = useState<number>(0);
  const [mostrarModalCatalogo, setMostrarModalCatalogo] = useState(false);

  // Resumen para WhatsApp (opción secundaria en Paso 2, solo Administradora)
  const [mostrarResumen, setMostrarResumen] = useState(false);
  const [avisoResumen, setAvisoResumen] = useState<{
    tono: "informacion" | "exito" | "error";
    texto: string;
  } | null>(null);

  const { interruptores } = useInterruptoresCostos();
  const platos = usePlatos();
  const { hoy, registros: registrosMenu } = useMenuHoyYAyer();

  const { data: contratos } = useQuery<ContratoActivoRow>(
    `select c.id, c.empresa_id, e.razon_social, c.headcount, c.vigencia_desde
     from contrato_empresa c
     join empresa e on e.id = c.empresa_id
     order by e.razon_social`
  );

  const contratosFiltrados = useMemo(() => {
    if (!contratos) return [];
    if (!busquedaEmpresa.trim()) return contratos;
    const q = busquedaEmpresa.toLowerCase().trim();
    return contratos.filter((c) => c.razon_social.toLowerCase().includes(q));
  }, [contratos, busquedaEmpresa]);

  const contratoActivo = useMemo(() => {
    if (!contratos?.length || !contratoIdSeleccionado) return null;
    return contratos.find((c) => c.id === contratoIdSeleccionado) ?? null;
  }, [contratos, contratoIdSeleccionado]);

  const resumenDia = useResumenConsumosDia(contratoActivo?.id ?? "");
  const servicioSugeridoActual = useMemo(() => obtenerServicioSugeridoPorHora(), []);
  const platosActivos = useMemo(() => platos.filter((p) => esActivo(p.activo)), [platos]);

  const esAdmin = usuarioRol === "administradora";

  function tienePasoMenuPara(tipo: TipoConsumo): boolean {
    if (tipo === "colacion") return true;
    if (tipo === "cama_noche") return false;
    return interruptores.recetasHabilitado;
  }

  function handleElegirEmpresa(contrato: ContratoActivoRow) {
    setContratoIdSeleccionado(contrato.id);
    setTipoRacion(null);
    setMenuNombreElegido(undefined);
    setMostrarResumen(false);
    setAvisoResumen(null);
    setPaso(2);
  }

  function handleElegirComida(tipo: TipoConsumo) {
    setTipoRacion(tipo);
    setMostrarResumen(false);
    setAvisoResumen(null);

    if (tipo === "colacion") {
      setMenuNombreElegido(undefined);
      setPaso(3);
      return;
    }

    if (tienePasoMenuPara(tipo)) {
      const eff = resolverPlatoEfectivo(registrosMenu, platosActivos, hoy, tipo as TipoComida);
      setMenuNombreElegido(eff?.plato.nombre);
      setPaso(3);
    } else {
      setMenuNombreElegido(undefined);
      setPaso(4);
    }
  }

  function handleElegirColacion(id: string, nombre: string, precio: number) {
    setProductoExtraId(id);
    setRecargoExtra(precio);
    setMenuNombreElegido(`${nombre} ($${precio.toLocaleString("es-CL")})`);
    setPaso(4);
  }

  function handleVolver() {
    if (paso === 4) {
      if (tipoRacion && tienePasoMenuPara(tipoRacion)) {
        setPaso(3);
      } else {
        setPaso(2);
      }
      return;
    }
    if (paso === 3) {
      setPaso(2);
      return;
    }
    if (paso === 2) {
      setPaso(1);
    }
  }

  function handleIrAPaso(destino: PasoComidas) {
    if (destino === 3 && tipoRacion && !tienePasoMenuPara(tipoRacion)) {
      setPaso(2);
      return;
    }
    setPaso(destino);
  }

  if (!contratos?.length) {
    return (
      <div className="ui-operativa mx-auto flex w-full max-w-2xl flex-col gap-3">
        <TarjetaVentaParticular usuarioId={usuarioId} />
        <div className="rounded-3xl border border-brand-border/70 bg-brand-card p-8 text-center shadow-card">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-sand/60 text-brand-ink/80">
            <IconUtensils className="h-7 w-7" />
          </div>
          <h3 className="mt-4 font-display text-xl font-bold text-brand-ink">
            Sin empresas activas
          </h3>
          <p className="mt-1 text-sm text-brand-ink/80">
            Primero crea una empresa con contrato y sus trabajadores para poder anotar comidas de nómina.
          </p>
        </div>
      </div>
    );
  }

  const infoComidaActual = tipoRacion ? SERVICIOS_INFO[tipoRacion] : null;

  const textosHeader: Record<PasoComidas, { titulo: string; subtitulo: string }> = {
    1: {
      titulo: "¿De qué empresa son?",
      subtitulo: "Toca la empresa para empezar a anotar las comidas de hoy."
    },
    2: {
      titulo: "¿Qué comida vas a anotar?",
      subtitulo: "Elige el turno que estás sirviendo ahora."
    },
    3: {
      titulo:
        tipoRacion === "colacion"
          ? "¿Qué colación o extra se entrega?"
          : `¿Qué se sirve en el ${infoComidaActual?.nombreCorto.toLowerCase() ?? "turno"}?`,
      subtitulo:
        tipoRacion === "colacion"
          ? "Toca el producto que vas a entregar."
          : "Toca el plato de hoy para dejarlo anotado y pasar a la lista."
    },
    4: {
      titulo: `¿Quiénes comieron ${infoComidaActual?.nombreCorto.toLowerCase() ?? ""}?`,
      subtitulo: "Toca a cada persona que ya comió o marca varias juntas."
    }
  };

  return (
    <div id="tour-consumos-pasos" className="ui-operativa mx-auto flex w-full max-w-2xl flex-col gap-3">
      <AvisoCoberturaRaciones />

      <ComidasStepperHeader
        paso={paso}
        titulo={textosHeader[paso].titulo}
        subtitulo={textosHeader[paso].subtitulo}
        resumen={{
          empresaNombre: contratoActivo?.razon_social,
          comidaIcon: infoComidaActual?.icon,
          comidaLabel: infoComidaActual?.nombreCorto,
          menuNombre: menuNombreElegido
        }}
        onVolver={handleVolver}
        onIrAPaso={handleIrAPaso}
      />

      {/* ========================================================= */}
      {/* PASO 1: VENTA PARTICULAR + ELEGIR EMPRESA                 */}
      {/* ========================================================= */}
      {paso === 1 && (
        <div className="space-y-3">
          <TarjetaVentaParticular usuarioId={usuarioId} />
          {contratos.length > 4 && (
            <div className="relative">
              <IconSearch className="absolute left-3.5 top-3.5 h-4 w-4 text-brand-muted" />
              <input
                type="text"
                aria-label="Buscar empresa por nombre"
                placeholder="Buscar empresa por nombre…"
                value={busquedaEmpresa}
                onChange={(e) => setBusquedaEmpresa(e.target.value)}
                className="w-full min-h-12 rounded-2xl border border-brand-border bg-white pl-10 pr-10 py-2.5 text-base text-brand-ink placeholder:text-stone-400 focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
              />
              {busquedaEmpresa && (
                <button
                  type="button"
                  aria-label="Limpiar búsqueda de empresa"
                  onClick={() => setBusquedaEmpresa("")}
                  className="absolute right-1 top-1 min-h-10 min-w-10 text-sm font-bold text-brand-ink/80 hover:text-brand-ink"
                >
                  ✕
                </button>
              )}
            </div>
          )}

          <div className="space-y-2.5">
            {contratosFiltrados.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => handleElegirEmpresa(c)}
                className="w-full flex min-h-20 items-center justify-between gap-3 rounded-2xl border border-brand-border/80 bg-brand-card p-4 text-left shadow-card hover:border-brand-terracotta hover:bg-white active:scale-[0.99] transition"
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-terracotta-deep/12 text-brand-terracotta-deep border border-brand-terracotta/20">
                    <IconBriefcase className="h-6 w-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block font-display text-lg font-black text-brand-ink leading-tight break-words">
                      {c.razon_social}
                    </span>
                    <span className="mt-0.5 block text-sm font-semibold text-brand-muted">
                      {c.headcount} {c.headcount === 1 ? "persona" : "personas"}
                    </span>
                  </div>
                </div>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-sand/70 text-brand-terracotta-deep">
                  <IconChevronRight className="h-5 w-5" />
                </div>
              </button>
            ))}

            {!contratosFiltrados.length && (
              <p className="rounded-2xl border border-dashed border-brand-border bg-brand-card p-6 text-center text-sm font-semibold text-brand-ink/80">
                No se encontraron empresas con &ldquo;{busquedaEmpresa}&rdquo;.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* PASO 2: ELEGIR COMIDA (DESAYUNO / ALMUERZO / CENA / EXTRA)*/}
      {/* ========================================================= */}
      {paso === 2 && contratoActivo && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {COMIDAS_PRINCIPALES.map((tipo) => {
              const info = SERVICIOS_INFO[tipo];
              const esTurnoActual = servicioSugeridoActual === tipo;
              const itemResumen = resumenDia.find((r) => r.tipo_consumo === tipo);
              const conteoServidos = itemResumen?.total ?? 0;
              const completo = tipo !== "colacion" && conteoServidos >= contratoActivo.headcount && contratoActivo.headcount > 0;

              return (
                <button
                  key={tipo}
                  type="button"
                  onClick={() => handleElegirComida(tipo)}
                  className={`relative flex min-h-32 flex-col items-center justify-center gap-1.5 rounded-3xl border-2 p-4 text-center shadow-card transition active:scale-95 cursor-pointer ${
                    esTurnoActual
                      ? "border-brand-terracotta bg-brand-terracotta-deep text-white shadow-brand"
                      : completo
                      ? "border-emerald-300 bg-emerald-50 text-emerald-950 hover:bg-emerald-100/70"
                      : "border-brand-border/80 bg-brand-card text-brand-ink hover:border-brand-terracotta/60 hover:bg-white"
                  }`}
                >
                  {esTurnoActual && (
                    <span className="absolute -top-2.5 right-3 rounded-full bg-amber-300 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-amber-950 shadow-sm">
                      Ahora
                    </span>
                  )}

                  <span aria-hidden="true" className="text-3xl leading-none">
                    {info.icon}
                  </span>

                  <span className="font-display text-lg font-black leading-tight">
                    {info.nombreCorto}
                  </span>

                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      esTurnoActual
                        ? "bg-white/20 text-white"
                        : completo
                        ? "bg-emerald-200/80 text-emerald-950"
                        : "bg-brand-sand/80 text-brand-ink/85"
                    }`}
                  >
                    {tipo === "colacion"
                      ? `${conteoServidos} extra(s)`
                      : `${conteoServidos} de ${contratoActivo.headcount}`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Opciones secundarias discretas para no confundir los 4 botones */}
          <div className="rounded-2xl border border-brand-border/70 bg-brand-card p-3.5 shadow-sm space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-muted">
              Otras opciones del día
            </p>
            <div className="flex flex-wrap gap-2">
              {esAdmin && (
                <button
                  type="button"
                  onClick={() => setMostrarResumen(!mostrarResumen)}
                  aria-expanded={mostrarResumen}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-terracotta-deep px-4 py-2 text-sm font-bold text-white shadow-2xs active:scale-95 transition"
                >
                  {mostrarResumen ? "Ocultar resumen del día" : "Resumen para WhatsApp"}
                </button>
              )}

              <button
                type="button"
                onClick={() => handleElegirComida("cama_noche")}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-brand-border bg-brand-sand/50 px-3.5 py-2 text-sm font-bold text-brand-ink hover:bg-brand-sand active:scale-95 transition"
              >
                <span aria-hidden="true">🛏️</span>
                <span>Registrar noche manual</span>
              </button>
            </div>

            {esAdmin && mostrarResumen && (
              <section
                aria-label="Resumen del día para compartir"
                className="space-y-3 border-t border-brand-border/60 pt-3"
              >
                <div>
                  <h3 className="font-display text-lg font-bold text-brand-ink">
                    Resumen para enviar
                  </h3>
                  <p className="mt-0.5 text-xs text-brand-muted">
                    {contratoActivo.razon_social}. Revisa el texto antes de enviarlo por WhatsApp.
                  </p>
                </div>
                <textarea
                  id="resumen-dia-compartir"
                  aria-label="Texto del resumen"
                  readOnly
                  rows={7}
                  value={armarResumenDiaTexto(
                    contratoActivo.razon_social,
                    resumenDia,
                    contratoActivo.headcount
                  )}
                  className="w-full rounded-xl border border-brand-border bg-white p-3 text-sm leading-relaxed text-brand-ink"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const copiado = await copiarResumenDiaTexto(
                          armarResumenDiaTexto(
                            contratoActivo.razon_social,
                            resumenDia,
                            contratoActivo.headcount
                          )
                        );
                        setAvisoResumen(
                          copiado
                            ? {
                                tono: "exito",
                                texto: "Texto copiado. Ahora puedes pegarlo en WhatsApp."
                              }
                            : {
                                tono: "error",
                                texto: "No se pudo copiar. Selecciona el texto manualmente."
                              }
                        );
                      } catch {
                        setAvisoResumen({
                          tono: "error",
                          texto: "No se pudo copiar. Selecciona el texto manualmente."
                        });
                      }
                    }}
                    className="min-h-11 rounded-xl bg-brand-terracotta-deep px-4 py-2.5 text-sm font-bold text-white"
                  >
                    Copiar texto
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        abrirResumenDiaWhatsApp(
                          armarResumenDiaTexto(
                            contratoActivo.razon_social,
                            resumenDia,
                            contratoActivo.headcount
                          )
                        );
                        setAvisoResumen({
                          tono: "informacion",
                          texto: "Se abrió WhatsApp. Revisa el mensaje y pulsa Enviar allí."
                        });
                      } catch {
                        setAvisoResumen({
                          tono: "error",
                          texto: "No se pudo abrir WhatsApp. Puedes copiar el texto y pegarlo."
                        });
                      }
                    }}
                    className="min-h-11 rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm font-bold text-brand-ink"
                  >
                    Abrir WhatsApp
                  </button>
                </div>
                {avisoResumen && (
                  <AvisoInterfaz tono={avisoResumen.tono}>{avisoResumen.texto}</AvisoInterfaz>
                )}
              </section>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* PASO 3: MENÚ DEL DÍA O COLACIÓN EXTRA                     */}
      {/* ========================================================= */}
      {paso === 3 && contratoActivo && tipoRacion && tipoRacion !== "colacion" && tipoRacion !== "cama_noche" && (
        <PasoMenuComida
          usuarioId={usuarioId}
          tipoComida={tipoRacion}
          onContinuar={(platoNombre) => {
            setMenuNombreElegido(platoNombre);
            setPaso(4);
          }}
        />
      )}

      {paso === 3 && contratoActivo && tipoRacion === "colacion" && (
        <div className="space-y-3">
          {productosExtra.length > 0 ? (
            <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-3.5 shadow-card space-y-2.5">
              <p className="text-xs font-black uppercase tracking-wider text-brand-muted px-1">
                🥪 Elige la colación o extra:
              </p>
              <div className="space-y-2">
                {productosExtra.map((prod) => (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() =>
                      handleElegirColacion(prod.id, prod.nombre, prod.precio_unitario)
                    }
                    className="w-full flex min-h-16 items-center justify-between gap-3 rounded-2xl border border-brand-border bg-white px-4 py-3.5 text-left hover:border-brand-terracotta hover:bg-brand-sand/40 active:scale-[0.98] transition"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="block font-display text-base sm:text-lg font-black text-brand-ink break-words">
                        {prod.nombre}
                      </span>
                      <span className="block text-sm font-bold text-brand-terracotta-deep">
                        ${prod.precio_unitario.toLocaleString("es-CL")}
                      </span>
                    </div>
                    <IconChevronRight className="h-5 w-5 shrink-0 text-brand-ink/50" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-amber-300 bg-amber-50/70 p-6 text-center space-y-2">
              <p className="font-display text-base font-bold text-brand-ink">
                Todavía no hay colaciones creadas.
              </p>
              <p className="text-sm text-brand-ink/80">
                Crea la primera colación para poder entregarla.
              </p>
            </div>
          )}

          {/* Las dos administradoras pueden dar de alta colaciones (HU-41). */}
          <button
            type="button"
            onClick={() => setMostrarModalCatalogo(true)}
            className="w-full inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-brand-border bg-white px-4 py-3 text-sm font-bold text-brand-terracotta-deep hover:bg-brand-sand/40 active:scale-[0.99] transition"
          >
            <IconPlus className="h-4 w-4" />
            <span>Agregar nueva colación al catálogo</span>
          </button>
        </div>
      )}

      {/* ========================================================= */}
      {/* PASO 4: SELECCIONAR QUIÉN COMIÓ                           */}
      {/* ========================================================= */}
      {paso === 4 && contratoActivo && tipoRacion && (
        <ConsumoScreen
          usuarioId={usuarioId}
          contratoEmpresaId={contratoActivo.id}
          usuarioRol={usuarioRol}
          empresaNombre={contratoActivo.razon_social}
          headcount={contratoActivo.headcount}
          tipoRacion={tipoRacion}
          productoExtraIdInicial={productoExtraId}
          recargoExtraInicial={recargoExtra}
          onCambiarComida={() => setPaso(2)}
          onCambiarEmpresa={() => setPaso(1)}
        />
      )}

      <CatalogoExtrasModal
        abierto={mostrarModalCatalogo}
        onCerrar={() => setMostrarModalCatalogo(false)}
        onProductoCreado={(nuevoId) => {
          setProductoExtraId(nuevoId);
        }}
      />
    </div>
  );
}
