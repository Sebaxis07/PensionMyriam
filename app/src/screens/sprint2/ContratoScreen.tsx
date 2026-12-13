import { useState, type FormEvent } from "react";
import { useEmpresas } from "../../features/empresas/useEmpresas";
import { crearContratoEmpresa, ContratoSolapadoError } from "../../features/reservaEmpresa/crearContratoEmpresa";
import {
  calcularEstimacionContrato,
  RangoVigenciaInvalidoError,
  serviciosIncluidosComoLista,
  type CondicionTributariaContrato
} from "../../features/reservaEmpresa/estimacionContrato";
import { EstimacionContratoCard } from "../../features/reservaEmpresa/EstimacionContratoCard";
import { IconCalendar, IconCheck, IconChevronLeft, IconUser, IconUsers } from "../../components/Icons";
import { fechaHoySantiago } from "../../lib/fechaNegocio";

const formatoCLP = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });

interface ContratoScreenProps {
  usuarioId: string;
  empresaIdInicial?: string;
  onContratoCreado?: (contratoId: string, empresaId: string) => void;
  onVolver?: () => void;
}

export function ContratoScreen({
  usuarioId,
  empresaIdInicial = "",
  onContratoCreado,
  onVolver
}: ContratoScreenProps) {
  const empresas = useEmpresas();
  const [empresaId, setEmpresaId] = useState(empresaIdInicial);
  const [vigenciaDesde, setVigenciaDesde] = useState(fechaHoySantiago());
  const [vigenciaHasta, setVigenciaHasta] = useState("");
  const [headcount, setHeadcount] = useState(10);
  const [tarifaConvenida, setTarifaConvenida] = useState(25000);
  const [incluyeDesayuno, setIncluyeDesayuno] = useState(true);
  const [incluyeAlmuerzo, setIncluyeAlmuerzo] = useState(true);
  const [incluyeCena, setIncluyeCena] = useState(true);
  const [condicionTributaria, setCondicionTributaria] = useState<CondicionTributariaContrato>(null);
  const [mostrarDetalles, setMostrarDetalles] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [contratoIdCreado, setContratoIdCreado] = useState<string | null>(null);

  let estimacion: ReturnType<typeof calcularEstimacionContrato> | null = null;
  let errorFechas: string | null = null;
  try {
    estimacion = calcularEstimacionContrato({
      headcount: Number(headcount) || 0,
      tarifaConvenida: Number(tarifaConvenida) || 0,
      vigenciaDesde,
      vigenciaHasta: vigenciaHasta || null
    });
  } catch (e) {
    errorFechas = e instanceof RangoVigenciaInvalidoError ? e.message : null;
  }

  async function handleGuardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (errorFechas) {
      setError(errorFechas);
      return;
    }
    setGuardando(true);
    try {
      const id = await crearContratoEmpresa(usuarioId, {
        empresaId,
        vigenciaDesde,
        vigenciaHasta: vigenciaHasta || undefined,
        headcount: Number(headcount),
        tarifaConvenida: Number(tarifaConvenida),
        incluyeDesayuno,
        incluyeAlmuerzo,
        incluyeCena,
        condicionTributaria
      });
      setContratoIdCreado(id);
      if (onContratoCreado) {
        onContratoCreado(id, empresaId);
      }
    } catch (err) {
      if (err instanceof ContratoSolapadoError) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "No se pudo guardar el contrato. Intenta de nuevo.");
      }
    } finally {
      setGuardando(false);
    }
  }

  const empresaSeleccionada = empresas.find((e) => e.id === empresaId);
  const resumenServicios = serviciosIncluidosComoLista({
    desayuno: incluyeDesayuno,
    almuerzo: incluyeAlmuerzo,
    cena: incluyeCena
  })
    .map((s) => (s === "Alojamiento" ? "Pieza" : s))
    .join(", ");

  const textoIvaResumen =
    condicionTributaria === "neto"
      ? "IVA aparte"
      : condicionTributaria === "con_iva"
        ? "Con IVA incluido"
        : "IVA sin definir";

  return (
    <div className="ui-operativa mx-auto flex w-full max-w-xl flex-col gap-3">
      {onVolver && (
        <button
          type="button"
          onClick={onVolver}
          className="inline-flex min-h-[44px] w-fit items-center gap-1.5 rounded-xl px-2 py-1.5 text-sm font-bold text-brand-ink/85 hover:bg-brand-sand/50 hover:text-brand-ink"
        >
          <IconChevronLeft className="h-5 w-5 shrink-0" />
          <span>Volver a empresas</span>
        </button>
      )}

      <div className="overflow-hidden rounded-2xl sm:rounded-3xl border border-brand-border/80 bg-brand-card p-4 sm:p-6 md:p-8 shadow-card">
        <div className="border-b border-brand-border/60 pb-3.5">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-terracotta-deep">
            Hospedaje para empresas
          </p>
          <h2 className="mt-0.5 font-display text-xl sm:text-2xl font-bold text-brand-ink">
            Nuevo contrato de hospedaje
          </h2>
          <p className="mt-1 text-sm text-brand-ink/80 leading-relaxed">
            Anota qué empresa viene, desde qué día, cuántas personas son y cuánto se cobra por persona al día.
          </p>
        </div>

        {contratoIdCreado ? (
          <div className="my-5 rounded-2xl border border-emerald-500/30 bg-emerald-50/80 p-5 text-center">
            <div className="ui-operativa mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white">
              <IconCheck className="h-6 w-6" />
            </div>
            <h3 className="mt-3 font-display text-lg font-bold text-emerald-950">
              ¡Contrato guardado!
            </h3>
            <p className="mt-1 text-sm text-emerald-900">
              Quedaron anotadas <strong>{headcount} personas</strong> para{" "}
              <strong>{empresaSeleccionada?.razon_social}</strong>.
            </p>
            <div className="mt-5 flex justify-center">
              {onContratoCreado && (
                <button
                  type="button"
                  onClick={() => onContratoCreado(contratoIdCreado, empresaId)}
                  className="min-h-[48px] w-full sm:w-auto rounded-xl bg-brand-terracotta-deep px-5 py-3 text-base font-bold text-white shadow-brand"
                >
                  Seguir a la lista de personas →
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Barra de pasos compacta en 3 columnas iguales para que no se desordene en celular */}
            <ol
              aria-label="Pasos del registro de empresa"
              className="my-4 grid grid-cols-3 gap-1.5 text-center text-xs sm:text-sm"
            >
              <li
                aria-current="step"
                className="rounded-xl bg-brand-sand-deep px-2 py-2 font-bold text-brand-terracotta-deep"
              >
                1. Contrato
              </li>
              <li className="rounded-xl border border-brand-border/80 bg-white/60 px-2 py-2 font-medium text-brand-ink/70">
                2. Personas
              </li>
              <li className="rounded-xl border border-brand-border/80 bg-white/60 px-2 py-2 font-medium text-brand-ink/70">
                3. Camas
              </li>
            </ol>

            <form onSubmit={handleGuardar} className="mt-4 flex flex-col gap-5">
              {/* 1. Selector de Empresa */}
              <div className="min-w-0">
                <label
                  htmlFor="contrato-empresa"
                  className="mb-1.5 block text-sm font-bold text-brand-ink"
                >
                  1. ¿Qué empresa contrata? <span className="text-brand-terracotta-deep">*</span>
                </label>
                <select
                  id="contrato-empresa"
                  required
                  value={empresaId}
                  onChange={(e) => setEmpresaId(e.target.value)}
                  className="min-h-[48px] w-full min-w-0 max-w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base font-semibold text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                >
                  <option value="">Toca aquí para elegir la empresa…</option>
                  {empresas.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.razon_social} {e.rut ? `(${e.rut})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Fechas del contrato */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="min-w-0">
                  <label
                    htmlFor="contrato-desde"
                    className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-brand-ink"
                  >
                    <IconCalendar className="h-4 w-4 shrink-0 text-brand-terracotta-deep" />
                    <span>2. ¿Desde qué día empieza? *</span>
                  </label>
                  <input
                    id="contrato-desde"
                    type="date"
                    required
                    value={vigenciaDesde}
                    onChange={(e) => setVigenciaDesde(e.target.value)}
                    className="min-h-[48px] w-full min-w-0 max-w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base font-semibold text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                  />
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="contrato-hasta"
                    className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-brand-ink"
                  >
                    <IconCalendar className="h-4 w-4 shrink-0 text-brand-ink/60" />
                    <span>¿Hasta qué día? (opcional)</span>
                  </label>
                  <input
                    id="contrato-hasta"
                    type="date"
                    value={vigenciaHasta}
                    onChange={(e) => setVigenciaHasta(e.target.value)}
                    className="min-h-[48px] w-full min-w-0 max-w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base font-semibold text-brand-ink focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                  />
                  <span className="mt-1 block text-xs text-brand-ink/75">
                    Si todavía no saben cuándo termina, déjalo vacío.
                  </span>
                </div>
              </div>

              {/* 3. Cantidad de personas y precio diario */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="min-w-0">
                  <label
                    htmlFor="contrato-personas"
                    className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-brand-ink"
                  >
                    <IconUsers className="h-4 w-4 shrink-0 text-brand-terracotta-deep" />
                    <span>3. ¿Cuántas personas son? *</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Restar una persona"
                      onClick={() => setHeadcount((n) => Math.max(1, n - 1))}
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-brand-border bg-white text-xl font-black text-brand-ink active:scale-95"
                    >
                      −
                    </button>
                    <input
                      id="contrato-personas"
                      type="number"
                      inputMode="numeric"
                      min="1"
                      required
                      value={headcount}
                      onChange={(e) => setHeadcount(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="min-h-[48px] w-full min-w-0 rounded-xl border border-brand-border bg-white px-3 py-2 text-center text-lg font-black text-brand-ink tabular-nums focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                    />
                    <button
                      type="button"
                      aria-label="Sumar una persona"
                      onClick={() => setHeadcount((n) => n + 1)}
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-brand-border bg-white text-xl font-black text-brand-ink active:scale-95"
                    >
                      +
                    </button>
                  </div>
                  <span className="mt-1.5 block text-xs text-brand-ink/75 leading-snug">
                    Siempre se cobra por esta cantidad de personas, aunque algún día coman menos.
                  </span>
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="contrato-tarifa"
                    className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-brand-ink"
                  >
                    <IconUser className="h-4 w-4 shrink-0 text-brand-terracotta-deep" />
                    <span>4. Precio por persona al día *</span>
                  </label>
                  <div className="relative flex items-center">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3.5 text-base font-black text-brand-ink/60"
                    >
                      $
                    </span>
                    <input
                      id="contrato-tarifa"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="500"
                      required
                      value={tarifaConvenida}
                      onChange={(e) => setTarifaConvenida(Math.max(0, parseInt(e.target.value, 10) || 0))}
                      className="min-h-[48px] w-full min-w-0 rounded-xl border border-brand-border bg-white pl-8 pr-3.5 py-2.5 text-lg font-black text-brand-ink tabular-nums focus:border-brand-terracotta focus:outline-none focus:ring-2 focus:ring-brand-terracotta/20"
                    />
                  </div>
                  <span className="mt-1.5 block text-xs font-semibold text-brand-terracotta-deep">
                    Son {formatoCLP.format(Number(tarifaConvenida) || 0)} por persona cada día
                  </span>
                </div>
              </div>

              {/* Opciones adicionales: comidas e IVA */}
              <div className="rounded-2xl border border-brand-border/80 bg-brand-sand/25 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setMostrarDetalles((v) => !v)}
                  aria-expanded={mostrarDetalles}
                  className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left"
                >
                  <div className="min-w-0">
                    <span className="block text-sm font-bold text-brand-ink">
                      Cambiar comidas incluidas o IVA (opcional)
                    </span>
                    <span className="mt-0.5 block text-xs text-brand-ink/75 break-words">
                      Ahora incluye: {resumenServicios} · {textoIvaResumen}
                    </span>
                  </div>
                  <IconChevronLeft
                    className={`h-5 w-5 shrink-0 text-brand-terracotta-deep transition-transform ${
                      mostrarDetalles ? "rotate-90" : "-rotate-90"
                    }`}
                  />
                </button>

                {mostrarDetalles && (
                  <div className="flex flex-col gap-4 border-t border-brand-border/60 bg-white/60 p-4">
                    <div>
                      <p className="mb-2 text-sm font-bold text-brand-ink">
                        ¿Qué comidas van dentro de este precio?
                      </p>
                      <div className="flex flex-col gap-2">
                        <label className="flex min-h-[48px] items-center gap-3 rounded-xl border border-brand-border bg-brand-sand/30 px-3.5 py-2.5 text-sm font-semibold text-brand-ink/70">
                          <input type="checkbox" checked disabled className="h-5 w-5 shrink-0" />
                          <span>Pieza / cama (siempre incluida)</span>
                        </label>
                        <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base font-semibold text-brand-ink">
                          <input
                            type="checkbox"
                            checked={incluyeDesayuno}
                            onChange={(e) => setIncluyeDesayuno(e.target.checked)}
                            className="h-5 w-5 shrink-0 accent-brand-terracotta-deep"
                          />
                          <span>Desayuno</span>
                        </label>
                        <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base font-semibold text-brand-ink">
                          <input
                            type="checkbox"
                            checked={incluyeAlmuerzo}
                            onChange={(e) => setIncluyeAlmuerzo(e.target.checked)}
                            className="h-5 w-5 shrink-0 accent-brand-terracotta-deep"
                          />
                          <span>Almuerzo</span>
                        </label>
                        <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base font-semibold text-brand-ink">
                          <input
                            type="checkbox"
                            checked={incluyeCena}
                            onChange={(e) => setIncluyeCena(e.target.checked)}
                            className="h-5 w-5 shrink-0 accent-brand-terracotta-deep"
                          />
                          <span>Cena</span>
                        </label>
                      </div>
                      <p className="mt-1.5 text-xs text-brand-ink/75">
                        Lo que marques aquí ya está incluido en el precio diario y no se cobra aparte.
                      </p>
                    </div>

                    <div className="min-w-0">
                      <label htmlFor="contrato-iva" className="mb-1.5 block text-sm font-bold text-brand-ink">
                        ¿Este precio incluye IVA?
                      </label>
                      <select
                        id="contrato-iva"
                        value={condicionTributaria ?? ""}
                        onChange={(e) =>
                          setCondicionTributaria(
                            e.target.value ? (e.target.value as CondicionTributariaContrato) : null
                          )
                        }
                        className="min-h-[48px] w-full min-w-0 max-w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-base font-semibold text-brand-ink"
                      >
                        <option value="">Todavía no está definido</option>
                        <option value="neto">No, el IVA se suma aparte</option>
                        <option value="con_iva">Sí, ya tiene el IVA incluido</option>
                      </select>
                      <p className="mt-1.5 text-xs text-brand-ink/75">
                        Si no estás segura, déjalo en &quot;Todavía no está definido&quot;.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {estimacion && (
                <EstimacionContratoCard
                  embebida
                  headcount={Number(headcount) || 0}
                  tarifaConvenida={Number(tarifaConvenida) || 0}
                  vigenciaDesde={vigenciaDesde}
                  vigenciaHasta={vigenciaHasta || null}
                  servicios={{ desayuno: incluyeDesayuno, almuerzo: incluyeAlmuerzo, cena: incluyeCena }}
                  condicionTributaria={condicionTributaria}
                  estimacion={estimacion}
                />
              )}

              {(error || errorFechas) && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-300 bg-red-50 p-3.5 text-sm font-semibold text-red-700"
                >
                  {error || errorFechas}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                {!empresaId && (
                  <p className="text-center text-xs font-semibold text-brand-terracotta-deep">
                    Primero elige una empresa arriba (paso 1) para poder guardar.
                  </p>
                )}
                <button
                  type="submit"
                  disabled={guardando || !empresaId || !!errorFechas}
                  className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-4 py-3.5 text-base font-bold text-white shadow-brand transition-all active:scale-[0.98] disabled:opacity-50"
                >
                  <IconCheck className="h-5 w-5 shrink-0" />
                  <span>{guardando ? "Guardando contrato…" : "Guardar contrato"}</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
