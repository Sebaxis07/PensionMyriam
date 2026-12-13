import { useState } from "react";
import { CheckCircle2, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import type { ResumenCorporativoRango } from "../domain/calculoCorporativo";
import {
  exportarExcelCorporativo,
  exportarPreFacturaPdfCorporativa
} from "../domain/exportarReportes";
import { formatearCLP, formatearEtiquetaRango } from "../domain/fechasSemana";
import type { ConsumoVigente, Empresa, ProductoExtra, Trabajador } from "../lib/tipos";

interface Props {
  empresa: Empresa;
  resumen: ResumenCorporativoRango;
  consumos: ConsumoVigente[];
  trabajadores: Trabajador[];
  productosExtra: ProductoExtra[];
}

export function VistaReportes({
  empresa,
  resumen,
  consumos,
  trabajadores,
  productosExtra
}: Props) {
  const [exportando, setExportando] = useState<"excel" | "pdf" | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  async function handleExportarExcel() {
    setExportando("excel");
    setMensaje(null);
    try {
      const ruta = await exportarExcelCorporativo({
        empresa,
        resumen,
        consumos,
        trabajadores,
        productosExtra
      });
      if (ruta) {
        setMensaje({ tipo: "ok", texto: `Planilla Excel guardada en: ${ruta}` });
      }
    } catch (err) {
      setMensaje({
        tipo: "error",
        texto: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setExportando(null);
    }
  }

  async function handleExportarPdf() {
    setExportando("pdf");
    setMensaje(null);
    try {
      const ruta = await exportarPreFacturaPdfCorporativa({
        empresa,
        resumen,
        consumos,
        trabajadores,
        productosExtra
      });
      if (ruta) {
        setMensaje({ tipo: "ok", texto: `Pre-Factura PDF guardada en: ${ruta}` });
      }
    } catch (err) {
      setMensaje({
        tipo: "error",
        texto: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setExportando(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Pre-Factura Corporativa y Exportación
          </h2>
          <p className="text-xs text-slate-400">
            {empresa.razon_social} · {formatearEtiquetaRango(resumen.rango)}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportarExcel}
            disabled={exportando !== null}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-600/20 px-4 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-600/30 disabled:opacity-50"
          >
            {exportando === "excel" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-4 w-4" />
            )}
            Exportar Excel (.xlsx)
          </button>

          <button
            type="button"
            onClick={handleExportarPdf}
            disabled={exportando !== null}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
          >
            {exportando === "pdf" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileText className="h-4 w-4" />
            )}
            Exportar Pre-Factura (.pdf)
          </button>
        </div>
      </div>

      {mensaje && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            mensaje.tipo === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {mensaje.tipo === "ok" && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
          <span className="break-all">{mensaje.texto}</span>
        </div>
      )}

      {/* Vista previa de pre-factura en modo oscuro ejecutivo */}
      <div className="space-y-6 rounded-2xl border border-slate-800 bg-[#111827] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="text-sm font-bold tracking-wide text-slate-100">
              PENSIÓN SEÑORA MYRIAM
            </div>
            <div className="text-xs text-slate-400">
              Caleta Paposo · Comuna de Taltal · Región de Antofagasta
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs font-bold uppercase tracking-wider text-blue-400">
              Resumen de Pre-Facturación
            </div>
            <div className="num-tabular mt-0.5 text-xs font-medium text-slate-300">
              {formatearEtiquetaRango(resumen.rango)}
            </div>
          </div>
        </div>

        {/* Tramos de contrato completo */}
        <div>
          <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            1. Tramos de Contrato Completo (Dotación × Tarifa × Días)
          </h3>
          {resumen.tramosContrato.length === 0 ? (
            <p className="text-xs text-slate-500">
              No hay contrato vigente cubriendo este rango de fechas.
            </p>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#161F31] text-[11px] text-slate-400">
                  <tr>
                    <th className="px-3.5 py-2.5">Tramo</th>
                    <th className="px-3.5 py-2.5 text-right">Días</th>
                    <th className="px-3.5 py-2.5 text-right">Dotación</th>
                    <th className="px-3.5 py-2.5 text-right">Tarifa / Día</th>
                    <th className="px-3.5 py-2.5 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {resumen.tramosContrato.map((t, idx) => (
                    <tr key={`${t.contratoId}-${idx}`}>
                      <td className="num-tabular px-3.5 py-2.5 font-medium text-slate-200">
                        {t.desde} a {t.hasta}
                      </td>
                      <td className="num-tabular px-3.5 py-2.5 text-right text-slate-300">
                        {t.dias}
                      </td>
                      <td className="num-tabular px-3.5 py-2.5 text-right font-semibold text-slate-200">
                        {t.headcount} emp.
                      </td>
                      <td className="num-tabular px-3.5 py-2.5 text-right text-slate-300">
                        {formatearCLP(t.tarifaDiaria)}
                      </td>
                      <td className="num-tabular px-3.5 py-2.5 text-right font-semibold text-emerald-300">
                        {formatearCLP(t.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Colaciones extras */}
        {resumen.colacionesDetalle.length > 0 && (
          <div>
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              2. Colaciones y Extras (Por Consumo Real)
            </h3>
            <div className="overflow-hidden rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#161F31] text-[11px] text-slate-400">
                  <tr>
                    <th className="px-3.5 py-2.5">Producto</th>
                    <th className="px-3.5 py-2.5 text-right">Cantidad</th>
                    <th className="px-3.5 py-2.5 text-right">Precio Unit.</th>
                    <th className="px-3.5 py-2.5 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {resumen.colacionesDetalle.map((e) => (
                    <tr key={e.productoId}>
                      <td className="px-3.5 py-2.5 font-medium text-slate-200">{e.nombre}</td>
                      <td className="num-tabular px-3.5 py-2.5 text-right text-slate-300">
                        {e.cantidad}
                      </td>
                      <td className="num-tabular px-3.5 py-2.5 text-right text-slate-300">
                        {formatearCLP(e.precioUnitario)}
                      </td>
                      <td className="num-tabular px-3.5 py-2.5 text-right font-semibold text-amber-300">
                        {formatearCLP(e.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Totales finales */}
        <div className="flex justify-end">
          <div className="num-tabular w-full max-w-sm space-y-2 rounded-xl border border-slate-800 bg-[#0D121F] p-4 text-xs">
            <div className="flex justify-between text-slate-400">
              <span>Subtotal Neto</span>
              <span className="font-semibold text-slate-200">
                {formatearCLP(resumen.subtotalNeto)}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>
                {resumen.condicionTributaria === "con_iva"
                  ? "IVA (19% incluido)"
                  : resumen.condicionTributaria === "neto"
                    ? "IVA Débito Fiscal (19%)"
                    : "IVA (19% referencial)"}
              </span>
              <span className="font-semibold text-slate-200">{formatearCLP(resumen.montoIva)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-800 pt-2.5 text-sm font-bold text-emerald-300">
              <span>TOTAL A FACTURAR</span>
              <span>{formatearCLP(resumen.totalFinalConIva)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
