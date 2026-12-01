import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  DollarSign,
  TrendingUp,
  Users
} from "lucide-react";
import type {
  ResumenCorporativoRango,
  SerieDiariaConciliacion
} from "../domain/calculoCorporativo";
import { formatearCLP, formatearDiaMes, formatearFechaCorta } from "../domain/fechasSemana";
import { ETIQUETAS_TIPO_CONSUMO } from "../lib/tipos";

interface Props {
  resumen: ResumenCorporativoRango;
  onIrAConciliacion: () => void;
  onIrAContratos: () => void;
  onIrAFechaContrato: (fechaYmd: string) => void;
}

export function VistaResumen({
  resumen,
  onIrAConciliacion,
  onIrAContratos,
  onIrAFechaContrato
}: Props) {
  const [diaHover, setDiaHover] = useState<SerieDiariaConciliacion | null>(null);

  const maxValorRaw = Math.max(
    4,
    ...resumen.serieDiaria.map((d) => Math.max(d.esperadoTotal, d.servidoTotal))
  );
  // Redondea el tope del eje Y hacia arriba a un múltiplo limpio
  const stepY = maxValorRaw <= 20 ? 5 : maxValorRaw <= 100 ? 25 : Math.ceil(maxValorRaw / 4 / 10) * 10;
  const maxY = Math.ceil(maxValorRaw / stepY) * stepY;
  const ticksY = [0, 0.25, 0.5, 0.75, 1].map((p) => Math.round(maxY * p));

  const svgHeight = 230;
  const padTop = 16;
  const padBottom = 30;
  const padLeft = 40;
  const padRight = 16;
  const plotHeight = svgHeight - padTop - padBottom;
  const slotWidth = Math.max(36, Math.min(68, Math.floor(620 / Math.max(1, resumen.serieDiaria.length))));
  const svgWidth = Math.max(540, padLeft + padRight + resumen.serieDiaria.length * slotWidth);

  return (
    <div className="space-y-6">
      {/* Banner inteligente cuando no hay cobertura de contrato en el rango */}
      {resumen.diasCubiertosContrato === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="flex items-center gap-2.5">
            <CalendarRange className="h-4 w-4 shrink-0 text-amber-400" />
            {resumen.contratoPrincipal ? (
              <span>
                El contrato registrado rige desde el{" "}
                <strong className="num-tabular text-amber-100">
                  {formatearFechaCorta(resumen.contratoPrincipal.vigencia_desde)}
                </strong>
                {resumen.contratoPrincipal.vigencia_hasta
                  ? ` hasta el ${formatearFechaCorta(resumen.contratoPrincipal.vigencia_hasta)}`
                  : ""}
                , fuera del rango seleccionado (
                <span className="num-tabular">
                  {formatearDiaMes(resumen.rango.desde)} – {formatearDiaMes(resumen.rango.hasta)}
                </span>
                ).
              </span>
            ) : (
              <span>Esta empresa aún no tiene un contrato registrado.</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {resumen.contratoPrincipal && (
              <button
                type="button"
                onClick={() => onIrAFechaContrato(resumen.contratoPrincipal!.vigencia_desde)}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
              >
                Ir al período del contrato <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onIrAContratos}
              className="rounded-lg border border-amber-500/40 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/15"
            >
              Ver contratos
            </button>
          </div>
        </div>
      )}

      {/* Alerta de descuadres pendientes */}
      {resumen.descuadresPendientes > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>
              Hay{" "}
              <strong className="num-tabular text-rose-100">
                {resumen.descuadresPendientes}
              </strong>{" "}
              diferencia(s) sin justificar en este período. Documenta motivo y supervisor.
            </span>
          </div>
          <button
            type="button"
            onClick={onIrAConciliacion}
            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500"
          >
            Revisar conciliación
          </button>
        </div>
      )}

      {/* 4 Tarjetas KPI Ejecutivas */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5 transition hover:border-slate-700">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Dotación Contratada
            </span>
            <div className="rounded-lg border border-blue-500/20 bg-blue-500/10 p-1.5 text-blue-400">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="num-tabular text-3xl font-semibold tracking-tight text-slate-100">
              {resumen.diasCubiertosContrato > 0
                ? (resumen.contratoPrincipal?.headcount ?? 0)
                : 0}
            </span>
            <span className="text-xs text-slate-400">empleados</span>
          </div>
          <p className="num-tabular mt-1.5 text-[11px] text-slate-500">
            {resumen.diasCubiertosContrato} de {resumen.diasTotales} días cubiertos ·{" "}
            {resumen.trabajadoresResumen.length} en nómina
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5 transition hover:border-slate-700">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Cumplimiento Servicios
            </span>
            <div className="rounded-lg border border-sky-500/20 bg-sky-500/10 p-1.5 text-sky-400">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="num-tabular text-3xl font-semibold tracking-tight text-slate-100">
              {resumen.cumplimientoGlobalPct}%
            </span>
            <span className="num-tabular text-xs text-slate-400">
              ({resumen.totalServidoServicios} / {resumen.totalEsperadoServicios})
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Raciones servidas frente a dotación pactada
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5 transition hover:border-slate-700">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Conciliación
            </span>
            <div
              className={`rounded-lg border p-1.5 ${
                resumen.descuadresPendientes > 0
                  ? "border-rose-500/25 bg-rose-500/10 text-rose-400"
                  : "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
              }`}
            >
              {resumen.descuadresPendientes > 0 ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="num-tabular text-3xl font-semibold tracking-tight text-slate-100">
              {resumen.descuadresPendientes}
            </span>
            <span className="text-xs text-slate-400">pendientes</span>
          </div>
          <p className="num-tabular mt-1.5 text-[11px] text-slate-500">
            {resumen.descuadresJustificados} justificadas · {resumen.diasCuadrados} cuadradas
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/10 via-[#111827] to-[#111827] p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
              Total a Facturar (c/ IVA)
            </span>
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/15 p-1.5 text-emerald-400">
              <DollarSign className="h-4 w-4" />
            </div>
          </div>
          <div className="num-tabular mt-3 text-3xl font-semibold tracking-tight text-emerald-300">
            {formatearCLP(resumen.totalFinalConIva)}
          </div>
          <p className="num-tabular mt-1.5 text-[11px] text-slate-400">
            Neto: {formatearCLP(resumen.subtotalNeto)} · Extras:{" "}
            {formatearCLP(resumen.subtotalExtras)}
          </p>
        </div>
      </div>

      {/* Gráfico SVG Interactivo + Desglose por Servicio */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5 xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Evolución Diaria: Pactado vs. Servido
              </h3>
              <p className="text-xs text-slate-400">
                Pasa el cursor sobre cada día para inspeccionar el detalle
              </p>
            </div>

            <div className="flex items-center gap-4 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-600" /> Pactado
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> Servido
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Con pendiente
              </span>
            </div>
          </div>

          {/* Barra de detalle interactivo del día en hover */}
          <div className="mb-3 flex min-h-[30px] items-center justify-between rounded-lg border border-slate-800/80 bg-[#0D121F] px-3 py-1.5 text-xs">
            {diaHover ? (
              <>
                <span className="num-tabular font-semibold text-slate-200">
                  {formatearFechaCorta(diaHover.fecha)} · Dotación {diaHover.headcountVigente} emp.
                </span>
                <div className="num-tabular flex items-center gap-4 text-[11px]">
                  <span className="text-slate-400">
                    Pactado: <strong className="text-slate-200">{diaHover.esperadoTotal}</strong>
                  </span>
                  <span className="text-blue-400">
                    Servido: <strong className="text-blue-300">{diaHover.servidoTotal}</strong>
                  </span>
                  <span
                    className={
                      diaHover.diferenciaTotal === 0
                        ? "text-emerald-400"
                        : diaHover.diferenciaTotal < 0
                          ? "text-rose-400"
                          : "text-amber-400"
                    }
                  >
                    Dif.:{" "}
                    <strong>
                      {diaHover.diferenciaTotal > 0
                        ? `+${diaHover.diferenciaTotal}`
                        : diaHover.diferenciaTotal}
                    </strong>
                  </span>
                </div>
              </>
            ) : (
              <span className="text-[11px] text-slate-500">
                Selecciona o pasa el cursor por una barra para ver métricas exactas del día.
              </span>
            )}
          </div>

          {resumen.serieDiaria.length === 0 ? (
            <div className="flex h-56 items-center justify-center text-xs text-slate-500">
              Sin días en el rango seleccionado.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <svg
                width={svgWidth}
                height={svgHeight}
                className="block min-w-full"
                onMouseLeave={() => setDiaHover(null)}
              >
                {/* Líneas de grilla y eje Y */}
                {ticksY.map((val) => {
                  const y = padTop + plotHeight - (val / maxY) * plotHeight;
                  return (
                    <g key={val}>
                      <line
                        x1={padLeft}
                        x2={svgWidth - padRight}
                        y1={y}
                        y2={y}
                        stroke="#1E293B"
                        strokeDasharray={val === 0 ? undefined : "3 3"}
                      />
                      <text
                        x={padLeft - 8}
                        y={y + 3}
                        textAnchor="end"
                        fill="#64748B"
                        fontSize={10}
                        className="num-tabular"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* Barras agrupadas por día */}
                {resumen.serieDiaria.map((d, i) => {
                  const xCenter = padLeft + i * slotWidth + slotWidth / 2;
                  const barW = Math.min(14, Math.max(7, Math.floor(slotWidth * 0.28)));
                  const hEsp = (d.esperadoTotal / maxY) * plotHeight;
                  const hServ = (d.servidoTotal / maxY) * plotHeight;
                  const yEsp = padTop + plotHeight - hEsp;
                  const yServ = padTop + plotHeight - hServ;
                  const activo = diaHover?.fecha === d.fecha;

                  return (
                    <g
                      key={d.fecha}
                      onMouseEnter={() => setDiaHover(d)}
                      className="cursor-pointer"
                    >
                      {activo && (
                        <rect
                          x={padLeft + i * slotWidth + 2}
                          y={padTop}
                          width={slotWidth - 4}
                          height={plotHeight}
                          rx={6}
                          fill="#1E293B"
                          opacity={0.45}
                        />
                      )}
                      <rect
                        x={xCenter - barW - 1.5}
                        y={Math.min(padTop + plotHeight - 2, yEsp)}
                        width={barW}
                        height={Math.max(2, hEsp)}
                        rx={3}
                        fill="#475569"
                      />
                      <rect
                        x={xCenter + 1.5}
                        y={Math.min(padTop + plotHeight - 2, yServ)}
                        width={barW}
                        height={Math.max(2, hServ)}
                        rx={3}
                        fill={d.pendientes > 0 ? "#F43F5E" : "#3B82F6"}
                      />
                      <text
                        x={xCenter}
                        y={svgHeight - 8}
                        textAnchor="middle"
                        fill={activo ? "#F1F5F9" : "#64748B"}
                        fontSize={10}
                        fontWeight={activo ? 600 : 400}
                      >
                        {formatearDiaMes(d.fecha)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        {/* Desglose por tipo de servicio */}
        <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="text-sm font-semibold text-slate-100">Desglose por Servicio</h3>
          <p className="mb-5 text-xs text-slate-400">
            Cumplimiento del período por tipo de prestación
          </p>

          <div className="space-y-4">
            {resumen.resumenPorTipo.map((r) => (
              <div key={r.tipo}>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">
                    {ETIQUETAS_TIPO_CONSUMO[r.tipo]}
                  </span>
                  <span className="num-tabular text-slate-400">
                    <strong className="text-slate-100">{r.servido}</strong> / {r.esperado}{" "}
                    <span className="text-slate-500">({r.cumplimientoPct}%)</span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      r.cumplimientoPct >= 95
                        ? "bg-emerald-500"
                        : r.cumplimientoPct >= 75
                          ? "bg-blue-500"
                          : r.esperado === 0
                            ? "bg-slate-700"
                            : "bg-rose-500"
                    }`}
                    style={{ width: `${Math.min(100, r.cumplimientoPct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {resumen.tramosContrato.length > 1 && (
            <div className="mt-6 rounded-xl border border-blue-500/25 bg-blue-500/10 p-3 text-xs text-blue-200">
              <strong>Prorrateo activo:</strong> se detectaron{" "}
              <span className="num-tabular font-semibold">{resumen.tramosContrato.length}</span>{" "}
              tramos de dotación/tarifa dentro de este rango.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
