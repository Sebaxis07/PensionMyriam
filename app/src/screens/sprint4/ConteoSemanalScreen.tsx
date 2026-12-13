import { useState, FormEvent } from "react";
import { useConteoSemanal, type InsumoAContar } from "../../features/costos/useConteoStock";
import {
  registrarConteoSemanal,
  type MomentoConteo
} from "../../features/costos/registrarMovimientoStock";
import { fechaHoySantiago } from "../../lib/fechaNegocio";
import { AvisoInterfaz } from "../../components/MensajeInterfaz";
import { Dialogo } from "../../components/Dialogo";
import { ConfigurarConteoModal } from "./ConfigurarConteoModal";
import { IconAlertTriangle, IconCheck, IconClipboardCheck } from "../../components/Icons";

interface ConteoSemanalScreenProps {
  usuarioId: string;
  esAdmin: boolean;
}

interface ItemConteoPendiente {
  insumoId: string;
  nombre: string;
  cantidad: number;
  unidad: string;
  maximoEsperado: number | null;
}

/**
 * Convierte el texto ingresado por la persona parada frente al estante.
 * - Vacío ("") -> null (no se contó hoy; guardado parcial permitido).
 * - "0" o "0,0" -> 0 (CERO ES UN DATO VÁLIDO: "no queda nada").
 * - Negativo o no numérico -> NaN (se avisa en el formulario).
 */
function parsearCantidadContada(valorTexto: string): number | null {
  const limpio = valorTexto.trim().replace(",", ".");
  if (limpio === "") return null;
  const num = Number(limpio);
  if (!Number.isFinite(num) || num < 0) return Number.NaN;
  return num;
}

function describirReferencia(ins: InsumoAContar): string {
  const comprado = ins.compradoReferencia ?? null;
  const maximo = ins.maximoEsperado ?? null;
  if (ins.ultimaCantidad !== null && comprado !== null && comprado > 0) {
    return `Había ${ins.ultimaCantidad} + ${comprado} comprados (máx. ${maximo} ${ins.unidad})`;
  }
  if (ins.ultimaCantidad !== null && ins.ultimaFecha) {
    return `La vez pasada había ${ins.ultimaCantidad} ${ins.unidad} (${ins.ultimaFecha})`;
  }
  if (comprado !== null && comprado > 0) {
    return `Compraste ${comprado} ${ins.unidad} en total`;
  }
  return "Sin compras ni conteos previos";
}

export function ConteoSemanalScreen({ usuarioId, esAdmin }: ConteoSemanalScreenProps) {
  const { insumos, tocaContar, diasDelMasAtrasado, nuncaSeHaContado, sinListaDefinida } =
    useConteoSemanal();

  const [valores, setValores] = useState<Record<string, string>>({});
  const [momento, setMomento] = useState<MomentoConteo>("cierre_de_dia");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [mostrarConfig, setMostrarConfig] = useState(false);

  // Diálogo de freno cuando alguien anota más de lo que tiene registrado
  const [pendienteConfirmar, setPendienteConfirmar] = useState<ItemConteoPendiente[] | null>(null);

  const cantidadCompletados = insumos.reduce((acc, ins) => {
    const parsed = parsearCantidadContada(valores[ins.insumoId] ?? "");
    return parsed !== null && !Number.isNaN(parsed) ? acc + 1 : acc;
  }, 0);

  async function ejecutarGuardado(aGuardar: ItemConteoPendiente[]) {
    setGuardando(true);
    setError(null);
    try {
      const payload = aGuardar.map((item) => ({
        insumoId: item.insumoId,
        cantidad: item.cantidad,
        unidad: item.unidad
      }));
      if (momento === "cierre_de_dia") {
        await registrarConteoSemanal(usuarioId, payload);
      } else {
        await registrarConteoSemanal(usuarioId, payload, fechaHoySantiago(), momento);
      }
      setValores({});
      setPendienteConfirmar(null);
      setMensajeExito(
        aGuardar.length === 1
          ? "Se guardó el conteo de 1 producto."
          : `Se guardó el conteo de ${aGuardar.length} productos.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el conteo.");
    } finally {
      setGuardando(false);
    }
  }

  async function handleGuardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMensajeExito(null);

    const aGuardar: ItemConteoPendiente[] = [];

    for (const ins of insumos) {
      const texto = valores[ins.insumoId] ?? "";
      const parsed = parsearCantidadContada(texto);
      if (parsed === null) continue;
      if (Number.isNaN(parsed)) {
        setError(`Revisa lo anotado en "${ins.nombre}": escribe un número mayor o igual a 0.`);
        return;
      }
      aGuardar.push({
        insumoId: ins.insumoId,
        nombre: ins.nombre,
        cantidad: parsed,
        unidad: ins.unidad,
        maximoEsperado: ins.maximoEsperado ?? null
      });
    }

    if (aGuardar.length === 0) {
      setError("Anota al menos un producto antes de guardar (si no queda nada, escribe 0).");
      return;
    }

    // Freno inteligente: si algún número supera lo comprado/disponible, pedir confirmación
    const excedidos = aGuardar.filter(
      (item) => item.maximoEsperado !== null && item.cantidad > item.maximoEsperado
    );
    if (excedidos.length > 0) {
      setPendienteConfirmar(aGuardar);
      return;
    }

    await ejecutarGuardado(aGuardar);
  }

  const excedidosEnDialogo =
    pendienteConfirmar?.filter(
      (item) => item.maximoEsperado !== null && item.cantidad > item.maximoEsperado
    ) ?? [];

  return (
    <div className="ui-operativa mx-auto flex w-full max-w-2xl flex-col gap-4 pb-12 animate-fadeIn">
      {/* Cabecera simple y humana */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-brand-border/80 bg-brand-card p-4 md:p-5 shadow-card">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-border bg-brand-sand-deep text-brand-terracotta-deep shadow-sm">
            <IconClipboardCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg md:text-2xl font-black text-brand-ink leading-tight">
              ¿Cuánto queda en la despensa?
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-brand-ink/80">
              Mira el estante o congelador y anota lo que queda hoy. Si se acabó, escribe 0.
            </p>
          </div>
        </div>

        {esAdmin && (
          <button
            type="button"
            onClick={() => setMostrarConfig(true)}
            className="min-h-11 shrink-0 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-brand-ink hover:bg-brand-sand-deep transition active:scale-95"
          >
            Elegir productos
          </button>
        )}
      </div>

      {/* Estado vacío: sin lista definida */}
      {sinListaDefinida ? (
        <div className="rounded-3xl border border-dashed border-brand-border/90 bg-brand-card p-8 text-center shadow-card space-y-3">
          <p className="font-display text-base sm:text-lg font-bold text-brand-ink">
            Todavía no se han elegido qué productos contar.
          </p>
          {esAdmin && (
            <button
              type="button"
              onClick={() => setMostrarConfig(true)}
              className="inline-flex min-h-12 items-center justify-center rounded-2xl bg-brand-terracotta-deep px-5 py-3 text-sm font-bold text-white shadow-brand transition active:scale-95"
            >
              Elegir productos para contar
            </button>
          )}
        </div>
      ) : (
        <>
          {nuncaSeHaContado && (
            <AvisoInterfaz tono="informacion">
              Este es el primer conteo. Anota cuánto queda hoy de cada producto para llevar el control real.
            </AvisoInterfaz>
          )}

          {tocaContar && diasDelMasAtrasado !== null && diasDelMasAtrasado >= 7 && (
            <AvisoInterfaz tono="informacion">
              Pasaron {diasDelMasAtrasado} días del último conteo.
            </AvisoInterfaz>
          )}

          {mensajeExito && <AvisoInterfaz tono="exito">{mensajeExito}</AvisoInterfaz>}
          {error && <AvisoInterfaz tono="error">{error}</AvisoInterfaz>}

          <form onSubmit={handleGuardar} noValidate className="space-y-3">
            <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-3.5 shadow-card space-y-2">
              <p className="text-xs sm:text-sm font-bold text-brand-ink">
                ¿Cuándo estás contando?
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMomento("inicio_de_dia")}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-xs sm:text-sm font-bold transition active:scale-95 ${
                    momento === "inicio_de_dia"
                      ? "bg-brand-terracotta-deep text-white border-brand-terracotta-deep shadow-sm"
                      : "bg-white text-brand-ink border-brand-border hover:bg-brand-sand-deep"
                  }`}
                >
                  Antes de cocinar
                </button>
                <button
                  type="button"
                  onClick={() => setMomento("cierre_de_dia")}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-xs sm:text-sm font-bold transition active:scale-95 ${
                    momento === "cierre_de_dia"
                      ? "bg-brand-terracotta-deep text-white border-brand-terracotta-deep shadow-sm"
                      : "bg-white text-brand-ink border-brand-border hover:bg-brand-sand-deep"
                  }`}
                >
                  Al terminar el día
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {insumos.map((ins) => {
                const inputId = `conteo-${ins.insumoId}`;
                const texto = valores[ins.insumoId] ?? "";
                const parsed = parsearCantidadContada(texto);
                const maximoEsperado = ins.maximoEsperado ?? null;
                const sePasa =
                  parsed !== null &&
                  !Number.isNaN(parsed) &&
                  maximoEsperado !== null &&
                  parsed > maximoEsperado;

                function ajustarCantidad(delta: number) {
                  setMensajeExito(null);
                  const actual = parsed !== null && !Number.isNaN(parsed) ? parsed : 0;
                  const siguiente = Math.max(0, Math.round((actual + delta) * 100) / 100);
                  setValores((prev) => ({
                    ...prev,
                    [ins.insumoId]: String(siguiente)
                  }));
                }

                return (
                  <div
                    key={ins.insumoId}
                    className={`rounded-3xl border p-4 shadow-card transition space-y-3 ${
                      sePasa
                        ? "border-2 border-red-400 bg-red-50/40"
                        : parsed !== null && !Number.isNaN(parsed)
                        ? "border-emerald-300 bg-emerald-50/20"
                        : ins.toca
                        ? "border-amber-300 bg-brand-card"
                        : "border-brand-border/75 bg-brand-card"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <label
                            htmlFor={inputId}
                            className="font-display text-lg font-black text-brand-ink break-words"
                          >
                            {ins.nombre}
                          </label>
                          {ins.toca && (
                            <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                              Toca contar
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs sm:text-sm font-semibold text-brand-muted">
                          {describirReferencia(ins)}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-xl border border-brand-border/60 bg-brand-sand-deep px-3 py-1.5 text-xs font-black text-brand-ink select-none">
                        {ins.unidad}
                      </span>
                    </div>

                    {/* Control táctil grande: [ - ] [ número ] [ + ] */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Restar 1 a ${ins.nombre}`}
                        onClick={() => ajustarCantidad(-1)}
                        className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-brand-border bg-white text-2xl font-black text-brand-ink hover:bg-brand-sand active:scale-95 transition"
                      >
                        −
                      </button>

                      <input
                        id={inputId}
                        type="text"
                        inputMode="decimal"
                        value={texto}
                        onChange={(e) => {
                          setMensajeExito(null);
                          setValores((prev) => ({
                            ...prev,
                            [ins.insumoId]: e.target.value
                          }));
                        }}
                        placeholder="0"
                        aria-label={`Cantidad actual de ${ins.nombre} en ${ins.unidad}`}
                        className={`min-h-12 w-full flex-1 rounded-2xl border-2 bg-white px-3 py-2 text-center font-display text-2xl font-black text-brand-ink focus:outline-none focus:ring-2 ${
                          sePasa
                            ? "border-red-500 focus:border-red-600 focus:ring-red-200"
                            : "border-brand-border focus:border-brand-terracotta focus:ring-brand-terracotta/20"
                        }`}
                      />

                      <button
                        type="button"
                        aria-label={`Sumar 1 a ${ins.nombre}`}
                        onClick={() => ajustarCantidad(1)}
                        className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-brand-terracotta-deep bg-brand-terracotta-deep text-2xl font-black text-white shadow-sm active:scale-95 transition"
                      >
                        +
                      </button>
                    </div>

                    {/* Botones de un solo toque */}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMensajeExito(null);
                          setValores((prev) => ({ ...prev, [ins.insumoId]: "0" }));
                        }}
                        className={`min-h-10 rounded-xl border px-3 py-1.5 text-xs font-black transition active:scale-95 ${
                          texto === "0"
                            ? "border-stone-700 bg-stone-800 text-white"
                            : "border-brand-border bg-brand-sand/50 text-brand-ink hover:bg-brand-sand"
                        }`}
                      >
                        Se acabó (0)
                      </button>

                      {ins.ultimaCantidad !== null && (
                        <button
                          type="button"
                          onClick={() => {
                            setMensajeExito(null);
                            setValores((prev) => ({
                              ...prev,
                              [ins.insumoId]: String(ins.ultimaCantidad)
                            }));
                          }}
                          className="min-h-10 rounded-xl border border-brand-border bg-white px-3 py-1.5 text-xs font-bold text-brand-ink hover:bg-brand-sand active:scale-95 transition"
                        >
                          Igual que antes ({ins.ultimaCantidad})
                        </button>
                      )}

                      {texto !== "" && (
                        <button
                          type="button"
                          onClick={() => {
                            setMensajeExito(null);
                            setValores((prev) => ({ ...prev, [ins.insumoId]: "" }));
                          }}
                          className="min-h-10 rounded-xl px-2.5 py-1.5 text-xs font-bold text-brand-muted hover:text-brand-ink"
                        >
                          Limpiar
                        </button>
                      )}
                    </div>

                    {sePasa && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs sm:text-sm font-bold text-red-900"
                      >
                        <IconAlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-700" />
                        <span>
                          Anotaste <strong>{parsed} {ins.unidad}</strong>, pero solo tienes{" "}
                          <strong>{ins.maximoEsperado} {ins.unidad}</strong> registrados. Revisa el número.
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Barra fija al alcance del pulgar */}
            <div className="sticky bottom-20 lg:bottom-4 z-10 rounded-2xl border border-brand-border/80 bg-brand-card/95 p-3 shadow-lg backdrop-blur-sm">
              <button
                type="submit"
                disabled={guardando}
                className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-5 py-3.5 text-base font-black text-white shadow-brand transition active:scale-95 disabled:opacity-50"
              >
                <IconCheck className="h-5 w-5" />
                <span>
                  {guardando
                    ? "Guardando conteo…"
                    : cantidadCompletados > 0
                    ? `Guardar conteo (${cantidadCompletados} de ${insumos.length})`
                    : "Guardar conteo"}
                </span>
              </button>
              <p className="mt-1.5 text-center text-xs text-brand-ink/75">
                Puedes guardar solo los productos que alcanzaste a contar hoy.
              </p>
            </div>
          </form>
        </>
      )}

      {/* Diálogo de verificación cuando alguna cantidad supera lo comprado */}
      {pendienteConfirmar && excedidosEnDialogo.length > 0 && (
        <Dialogo
          titulo="Revisa estas cantidades"
          onCerrar={() => !guardando && setPendienteConfirmar(null)}
          className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl border-2 border-red-300 bg-brand-card p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-red-100 text-red-800">
                <IconAlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-display text-lg font-black text-brand-ink">
                  Revisa estas cantidades
                </h3>
                <p className="mt-0.5 text-sm text-brand-ink/85">
                  Anotaste más de lo que tienes registrado en compras:
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {excedidosEnDialogo.map((item) => (
                <div
                  key={item.insumoId}
                  className="rounded-2xl border border-red-200 bg-red-50/80 px-3.5 py-2.5 text-sm text-red-950"
                >
                  <p className="font-display font-black">{item.nombre}</p>
                  <p className="text-xs sm:text-sm font-semibold">
                    Anotaste <strong>{item.cantidad} {item.unidad}</strong> · Registrado:{" "}
                    <strong>{item.maximoEsperado} {item.unidad}</strong>
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={guardando}
                onClick={() => setPendienteConfirmar(null)}
                className="w-full min-h-12 rounded-2xl bg-brand-terracotta-deep px-4 py-3 text-base font-black text-white shadow-brand active:scale-95 transition"
              >
                Volver a corregir
              </button>
              <button
                type="button"
                disabled={guardando}
                onClick={() => ejecutarGuardado(pendienteConfirmar)}
                className="w-full min-h-11 rounded-2xl border border-brand-border bg-white px-4 py-2.5 text-xs sm:text-sm font-bold text-brand-ink/80 hover:bg-brand-sand/50 transition disabled:opacity-50"
              >
                {guardando ? "Guardando…" : "Guardar igual (había stock anterior sin anotar)"}
              </button>
            </div>
          </div>
        </Dialogo>
      )}

      {mostrarConfig && esAdmin && (
        <ConfigurarConteoModal usuarioId={usuarioId} onCerrar={() => setMostrarConfig(false)} />
      )}
    </div>
  );
}
