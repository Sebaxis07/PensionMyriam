import {
  ArrowRight,
  CalendarClock,
  FileText,
  Plus,
  SlidersHorizontal
} from "lucide-react";
import { formatearCLP } from "../domain/fechasSemana";
import type { ContratoEmpresa, ContratoEmpresaAjuste } from "../lib/tipos";

interface Props {
  contratos: ContratoEmpresa[];
  ajustes: ContratoEmpresaAjuste[];
  contratoPrincipal: ContratoEmpresa | null;
  diasCubiertosContrato: number;
  onIrAFechaContrato: (fechaYmd: string) => void;
  onAbrirNuevoContrato: () => void;
  onAbrirAjusteDotacion: () => void;
}

export function VistaContratos({
  contratos,
  ajustes,
  contratoPrincipal,
  diasCubiertosContrato,
  onIrAFechaContrato,
  onAbrirNuevoContrato,
  onAbrirAjusteDotacion
}: Props) {
  function etiquetaTributaria(cond: ContratoEmpresa["condicion_tributaria"]) {
    if (cond === "neto") return "Neto (+ 19% IVA)";
    if (cond === "con_iva") return "Con IVA incluido";
    return "No especificada (IVA ref.)";
  }

  const cubreRango = Boolean(contratoPrincipal) && diasCubiertosContrato > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Contratos y Dotación Contratada
          </h2>
          <p className="text-xs text-slate-400">
            Los cambios de dotación o tarifa se versionan (cierre de vigencia + nueva versión +
            auditoría).
          </p>
        </div>

        <div className="flex items-center gap-2">
          {contratoPrincipal && (
            <button
              type="button"
              onClick={onAbrirAjusteDotacion}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-600/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-600/25"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" /> Ajustar Dotación / Tarifa
            </button>
          )}
          <button
            type="button"
            onClick={onAbrirNuevoContrato}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
          >
            <Plus className="h-3.5 w-3.5" /> Nuevo Contrato
          </button>
        </div>
      </div>

      {/* Tarjeta de contrato principal */}
      {contratoPrincipal ? (
        <div
          className={`rounded-2xl border p-6 ${
            cubreRango
              ? "border-emerald-500/25 bg-gradient-to-br from-emerald-500/10 via-[#111827] to-[#111827]"
              : "border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-[#111827] to-[#111827]"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {cubreRango ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Vigente en el período seleccionado
                  </span>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                      Fuera del rango de fechas seleccionado
                    </span>
                    <button
                      type="button"
                      onClick={() => onIrAFechaContrato(contratoPrincipal.vigencia_desde)}
                      className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-[11px] font-semibold text-slate-950 transition hover:bg-amber-400"
                    >
                      Ir a su período <ArrowRight className="h-3 w-3" />
                    </button>
                  </>
                )}
              </div>

              <h3 className="num-tabular mt-3 text-xl font-semibold text-slate-100">
                {contratoPrincipal.headcount} empleados contratados ·{" "}
                <span className="text-emerald-300">
                  {formatearCLP(Number(contratoPrincipal.tarifa_convenida ?? 0))}
                </span>{" "}
                <span className="text-sm font-normal text-slate-400">/ persona / día</span>
              </h3>
              <p className="num-tabular mt-1 text-xs text-slate-400">
                Vigencia:{" "}
                <strong className="text-slate-200">{contratoPrincipal.vigencia_desde}</strong> hasta{" "}
                <strong className="text-slate-200">
                  {contratoPrincipal.vigencia_hasta ?? "Indefinido"}
                </strong>{" "}
                · Condición:{" "}
                <strong className="text-slate-200">
                  {etiquetaTributaria(contratoPrincipal.condicion_tributaria)}
                </strong>
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <span className="rounded-md border border-blue-500/30 bg-blue-500/15 px-2.5 py-1 text-[11px] font-semibold text-blue-300">
                Alojamiento
              </span>
              {contratoPrincipal.incluye_desayuno !== false && (
                <span className="rounded-md border border-slate-700 bg-[#161F31] px-2.5 py-1 text-[11px] font-medium text-slate-300">
                  Desayuno
                </span>
              )}
              {contratoPrincipal.incluye_almuerzo !== false && (
                <span className="rounded-md border border-slate-700 bg-[#161F31] px-2.5 py-1 text-[11px] font-medium text-slate-300">
                  Almuerzo
                </span>
              )}
              {contratoPrincipal.incluye_cena !== false && (
                <span className="rounded-md border border-slate-700 bg-[#161F31] px-2.5 py-1 text-[11px] font-medium text-slate-300">
                  Cena
                </span>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-[#111827] p-10 text-center">
          <FileText className="mx-auto h-8 w-8 text-slate-600" />
          <p className="mt-2 text-sm font-semibold text-slate-300">
            Esta empresa aún no tiene contratos registrados.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Crea el primer contrato para definir dotación (headcount) y tarifa convenida.
          </p>
        </div>
      )}

      {/* Historial de versiones */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]">
        <div className="border-b border-slate-800 px-5 py-3.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Historial de Versiones de Contrato ({contratos.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#161F31] text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Vigencia Desde</th>
                <th className="px-4 py-3">Vigencia Hasta</th>
                <th className="px-4 py-3 text-right">Dotación</th>
                <th className="px-4 py-3 text-right">Tarifa / Día</th>
                <th className="px-4 py-3">Condición IVA</th>
                <th className="px-4 py-3">Servicios</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {contratos.map((c) => (
                <tr key={c.id} className="transition hover:bg-slate-800/40">
                  <td className="num-tabular px-4 py-3 font-medium text-slate-200">
                    {c.vigencia_desde}
                  </td>
                  <td className="num-tabular px-4 py-3 text-slate-400">
                    {c.vigencia_hasta ?? "Vigente"}
                  </td>
                  <td className="num-tabular px-4 py-3 text-right font-semibold text-slate-100">
                    {c.headcount} emp.
                  </td>
                  <td className="num-tabular px-4 py-3 text-right font-semibold text-emerald-300">
                    {formatearCLP(Number(c.tarifa_convenida ?? 0))}
                  </td>
                  <td className="px-4 py-3 text-slate-400">
                    {etiquetaTributaria(c.condicion_tributaria)}
                  </td>
                  <td className="px-4 py-3 text-slate-400">
                    {[
                      "Cama",
                      c.incluye_desayuno !== false ? "Des" : null,
                      c.incluye_almuerzo !== false ? "Alm" : null,
                      c.incluye_cena !== false ? "Cena" : null
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bitácora de ajustes */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]">
        <div className="flex items-center gap-2 border-b border-slate-800 px-5 py-3.5">
          <CalendarClock className="h-4 w-4 text-blue-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Bitácora de Ajustes de Dotación ({ajustes.length})
          </h3>
        </div>
        {ajustes.length === 0 ? (
          <div className="px-5 py-6 text-xs text-slate-500">
            No se han registrado ajustes de dotación en esta empresa.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#161F31] text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">Fecha Efectiva</th>
                  <th className="px-4 py-3 text-right">Anterior</th>
                  <th className="px-4 py-3 text-right">Nueva</th>
                  <th className="px-4 py-3">Motivo registrado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {ajustes.map((a) => (
                  <tr key={a.id} className="transition hover:bg-slate-800/40">
                    <td className="num-tabular px-4 py-3 font-medium text-slate-200">
                      {a.fecha_efectiva}
                    </td>
                    <td className="num-tabular px-4 py-3 text-right text-slate-400">
                      {a.cantidad_anterior} emp.
                    </td>
                    <td className="num-tabular px-4 py-3 text-right font-semibold text-emerald-400">
                      {a.cantidad_nueva} emp.
                    </td>
                    <td className="px-4 py-3 text-slate-300">{a.motivo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
