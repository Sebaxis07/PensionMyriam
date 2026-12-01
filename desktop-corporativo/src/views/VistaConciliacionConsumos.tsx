import { useMemo, useState } from "react";
import { BookLock, ClipboardCheck, Loader2, RefreshCw, Scale } from "lucide-react";
import type { DescuadreDetalle, ResumenCorporativoRango } from "../domain/calculoCorporativo";
import { formatearCLP, formatearFechaHoraSantiago } from "../domain/fechasSemana";
import {
  ETIQUETAS_MOTIVO,
  ETIQUETAS_TIPO_CONSUMO,
  type ConciliacionDiaria,
  type ConsumoVigente,
  type MotivoDescuadre,
  type ProductoExtra,
  type TipoConsumo,
  type Trabajador
} from "../lib/tipos";

interface Props {
  resumen: ResumenCorporativoRango;
  conciliaciones: ConciliacionDiaria[];
  consumos: ConsumoVigente[];
  trabajadores: Trabajador[];
  productosExtra: ProductoExtra[];
  recalculando: boolean;
  onRecalcularPeriodo: () => Promise<void>;
  onAbrirJustificar: (descuadre: DescuadreDetalle) => void;
}

export function VistaConciliacionConsumos({
  resumen,
  conciliaciones,
  consumos,
  trabajadores,
  productosExtra,
  recalculando,
  onRecalcularPeriodo,
  onAbrirJustificar
}: Props) {
  const [subTab, setSubTab] = useState<"conciliacion" | "ledger">("conciliacion");
  const [filtroTipo, setFiltroTipo] = useState<string>("todos");

  const trabPorId = useMemo(() => new Map(trabajadores.map((t) => [t.id, t])), [trabajadores]);
  const prodPorId = useMemo(
    () => new Map(productosExtra.map((p) => [p.id, p])),
    [productosExtra]
  );
  const descuadrePorId = useMemo(
    () => new Map(resumen.descuadresDetalle.map((d) => [d.conciliacionId, d])),
    [resumen.descuadresDetalle]
  );

  const consumosFiltrados = useMemo(() => {
    if (filtroTipo === "todos") return consumos;
    return consumos.filter((c) => c.tipo_consumo === filtroTipo);
  }, [consumos, filtroTipo]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-800 bg-[#0D121F] p-1">
          <button
            type="button"
            onClick={() => setSubTab("conciliacion")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === "conciliacion"
                ? "bg-blue-600 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Scale className="h-3.5 w-3.5" /> Conciliación Diaria ({conciliaciones.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("ledger")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === "ledger"
                ? "bg-blue-600 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <BookLock className="h-3.5 w-3.5" /> Libro Inmutable ({consumos.length})
          </button>
        </div>

        {subTab === "conciliacion" && resumen.contratoPrincipal && (
          <button
            type="button"
            onClick={onRecalcularPeriodo}
            disabled={recalculando}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-600/15 px-3.5 py-2 text-xs font-semibold text-blue-300 transition hover:bg-blue-600/25 disabled:opacity-50"
          >
            {recalculando ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Recalcular período en servidor
          </button>
        )}

        {subTab === "ledger" && (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-800 bg-[#111827] px-2.5 py-1 text-[11px] font-medium text-slate-400">
              <BookLock className="h-3 w-3 text-blue-400" /> Solo lectura (RNF-03)
            </span>
            <select
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value)}
              className="rounded-lg border border-slate-800 bg-[#111827] px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="todos">Todos los servicios</option>
              {(["cama_noche", "desayuno", "almuerzo", "cena", "colacion"] as TipoConsumo[]).map(
                (t) => (
                  <option key={t} value={t}>
                    {ETIQUETAS_TIPO_CONSUMO[t]}
                  </option>
                )
              )}
            </select>
          </div>
        )}
      </div>

      {subTab === "conciliacion" ? (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]">
          {conciliaciones.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              <ClipboardCheck className="mx-auto mb-2 h-8 w-8 text-slate-700" />
              No hay registros de conciliación calculados para este rango. Usa{" "}
              <strong className="text-slate-300">“Recalcular período en servidor”</strong> para
              generarlos.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#161F31] text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Servicio</th>
                    <th className="px-4 py-3 text-right">Pactado</th>
                    <th className="px-4 py-3 text-right">Servido</th>
                    <th className="px-4 py-3 text-right">Diferencia</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Respaldo / Supervisor</th>
                    <th className="px-4 py-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {conciliaciones.map((c) => {
                    const diff = c.cantidad_servida - c.cantidad_esperada;
                    const detalle = descuadrePorId.get(c.id);
                    return (
                      <tr key={c.id} className="transition hover:bg-slate-800/40">
                        <td className="num-tabular px-4 py-3 font-medium text-slate-200">
                          {c.fecha}
                        </td>
                        <td className="px-4 py-3 text-slate-300">
                          {ETIQUETAS_TIPO_CONSUMO[c.tipo] ?? c.tipo}
                        </td>
                        <td className="num-tabular px-4 py-3 text-right font-semibold text-slate-200">
                          {c.cantidad_esperada}
                        </td>
                        <td className="num-tabular px-4 py-3 text-right font-semibold text-slate-200">
                          {c.cantidad_servida}
                        </td>
                        <td
                          className={`num-tabular px-4 py-3 text-right font-bold ${
                            diff === 0
                              ? "text-emerald-400"
                              : diff < 0
                                ? "text-rose-400"
                                : "text-amber-400"
                          }`}
                        >
                          {diff > 0 ? `+${diff}` : diff}
                        </td>
                        <td className="px-4 py-3">
                          {c.estado === "cuadrado" && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              Cuadrado
                            </span>
                          )}
                          {c.estado === "con_diferencia_pendiente" && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                              Pendiente
                            </span>
                          )}
                          {c.estado === "con_diferencia_justificada" && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                              Justificada
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-400">
                          {detalle?.motivo ? (
                            <div>
                              <span className="font-medium text-slate-200">
                                {ETIQUETAS_MOTIVO[detalle.motivo as MotivoDescuadre] ??
                                  detalle.motivo}
                              </span>
                              {detalle.supervisor && (
                                <span className="block text-[11px] text-slate-500">
                                  Sup.: {detalle.supervisor}
                                </span>
                              )}
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {c.estado === "con_diferencia_pendiente" && detalle && (
                            <button
                              type="button"
                              onClick={() => onAbrirJustificar(detalle)}
                              className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-blue-500"
                            >
                              Justificar
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]">
          {consumosFiltrados.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              No hay consumos registrados en este rango para el filtro seleccionado.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#161F31] text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Fecha y Hora (Santiago)</th>
                    <th className="px-4 py-3">Trabajador</th>
                    <th className="px-4 py-3">Tipo de Servicio</th>
                    <th className="px-4 py-3">Detalle / Extra</th>
                    <th className="px-4 py-3 text-right">Monto Adicional</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {consumosFiltrados.map((c) => {
                    const trab = trabPorId.get(c.trabajador_id);
                    const nombreTrab = trab
                      ? trab.anonimizado_at
                        ? "Trabajador anonimizado (Ley 21.719)"
                        : trab.nombre
                      : "Trabajador sin registro";
                    const prod = c.producto_extra_id ? prodPorId.get(c.producto_extra_id) : null;
                    const montoExtra =
                      (c.tipo_consumo === "colacion" ? Number(prod?.precio_unitario ?? 0) : 0) +
                      Number(c.recargo ?? 0);

                    return (
                      <tr key={c.id} className="transition hover:bg-slate-800/40">
                        <td className="num-tabular px-4 py-3 font-mono text-[11px] text-slate-400">
                          {formatearFechaHoraSantiago(c.fecha_hora)}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-200">{nombreTrab}</td>
                        <td className="px-4 py-3 text-slate-300">
                          {ETIQUETAS_TIPO_CONSUMO[c.tipo_consumo] ?? c.tipo_consumo}
                        </td>
                        <td className="px-4 py-3 text-slate-400">
                          {prod?.nombre ??
                            (c.justificacion_correccion
                              ? `Corrección: ${c.justificacion_correccion}`
                              : "—")}
                        </td>
                        <td className="num-tabular px-4 py-3 text-right font-semibold text-slate-200">
                          {montoExtra > 0 ? formatearCLP(montoExtra) : "Incluido"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
