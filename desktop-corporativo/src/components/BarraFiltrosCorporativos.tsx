import {
  AlertCircle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  SlidersHorizontal,
  Users
} from "lucide-react";
import {
  formatearCLP,
  formatearEtiquetaRango,
  type PresetRango,
  type RangoFechas
} from "../domain/fechasSemana";
import type { ContratoEmpresa } from "../lib/tipos";

interface Props {
  tituloVista: string;
  rango: RangoFechas;
  preset: PresetRango;
  onSeleccionarPreset: (preset: PresetRango) => void;
  onCambiarRangoPersonalizado: (rango: RangoFechas) => void;
  onDesplazarSemana: (delta: number) => void;
  contratoPrincipal: ContratoEmpresa | null;
  diasCubiertosContrato: number;
  onAbrirAjusteDotacion: () => void;
  cargando: boolean;
  onRecargar: () => void;
}

export function BarraFiltrosCorporativos({
  tituloVista,
  rango,
  preset,
  onSeleccionarPreset,
  onCambiarRangoPersonalizado,
  onDesplazarSemana,
  contratoPrincipal,
  diasCubiertosContrato,
  onAbrirAjusteDotacion,
  cargando,
  onRecargar
}: Props) {
  const contratoCubreRango = Boolean(contratoPrincipal) && diasCubiertosContrato > 0;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-800/80 bg-[#0D121F]/90 px-6 backdrop-blur-md">
      {/* Izquierda: título de vista + pill de dotación vigente */}
      <div className="flex min-w-0 items-center gap-3">
        <h1 className="truncate text-sm font-semibold tracking-tight text-slate-100">
          {tituloVista}
        </h1>

        {contratoPrincipal && (
          <button
            type="button"
            onClick={onAbrirAjusteDotacion}
            title={
              contratoCubreRango
                ? "Ajustar dotación o tarifa del contrato vigente"
                : `Contrato inicia el ${contratoPrincipal.vigencia_desde} (fuera del rango seleccionado)`
            }
            className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition sm:inline-flex ${
              contratoCubreRango
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                : "border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
            }`}
          >
            {contratoCubreRango ? (
              <Users className="h-3 w-3 text-emerald-400" />
            ) : (
              <AlertCircle className="h-3 w-3 text-amber-400" />
            )}
            <span className="num-tabular font-semibold">{contratoPrincipal.headcount} emp.</span>
            <span className="opacity-50">·</span>
            <span className="num-tabular">
              {formatearCLP(Number(contratoPrincipal.tarifa_convenida ?? 0))}/día
            </span>
            {!contratoCubreRango && (
              <span className="ml-0.5 rounded bg-amber-500/20 px-1.5 py-0.2 text-[10px] font-semibold">
                Fuera de rango
              </span>
            )}
            <SlidersHorizontal className="ml-0.5 h-3 w-3 opacity-70" />
          </button>
        )}
      </div>

      {/* Derecha: controles de período en 1 sola línea */}
      <div className="flex items-center gap-2">
        <div className="inline-flex items-center rounded-lg border border-slate-800 bg-[#111827] p-0.5">
          <button
            type="button"
            onClick={() => onDesplazarSemana(-1)}
            title="Semana anterior"
            className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="num-tabular flex items-center gap-1.5 px-2.5 text-xs font-medium text-slate-200">
            <Calendar className="h-3.5 w-3.5 text-blue-400" />
            {formatearEtiquetaRango(rango)}
          </span>
          <button
            type="button"
            onClick={() => onDesplazarSemana(1)}
            title="Semana siguiente"
            className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <select
          value={preset}
          onChange={(e) => onSeleccionarPreset(e.target.value as PresetRango)}
          className="rounded-lg border border-slate-800 bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-blue-500 focus:outline-none"
        >
          <option value="esta_semana">Esta semana</option>
          <option value="semana_pasada">Semana pasada</option>
          <option value="mes_actual">Mes actual</option>
          <option value="mes_anterior">Mes anterior</option>
          <option value="personalizado">Rango personalizado</option>
        </select>

        {preset === "personalizado" && (
          <div className="hidden items-center gap-1 text-xs xl:flex">
            <input
              type="date"
              value={rango.desde}
              onChange={(e) =>
                e.target.value &&
                onCambiarRangoPersonalizado({ desde: e.target.value, hasta: rango.hasta })
              }
              className="num-tabular rounded-lg border border-slate-800 bg-[#111827] px-2 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            />
            <span className="text-slate-600">–</span>
            <input
              type="date"
              value={rango.hasta}
              onChange={(e) =>
                e.target.value &&
                onCambiarRangoPersonalizado({ desde: rango.desde, hasta: e.target.value })
              }
              className="num-tabular rounded-lg border border-slate-800 bg-[#111827] px-2 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            />
          </div>
        )}

        <button
          type="button"
          onClick={onRecargar}
          disabled={cargando}
          title="Actualizar datos desde el servidor"
          className="rounded-lg border border-slate-800 bg-[#111827] p-1.5 text-slate-400 transition hover:border-slate-700 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${cargando ? "animate-spin text-blue-400" : ""}`} />
        </button>
      </div>
    </header>
  );
}
