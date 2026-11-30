import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  BedDouble,
  BookLock,
  Briefcase,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  HardHat,
  Loader2,
  Phone,
  Save,
  ShieldAlert,
  Utensils,
  UtensilsCrossed
} from "lucide-react";
import { calcularDetalleFichaEmpleado } from "../domain/fichaEmpleado";
import { exportarFichaEmpleadoPdf } from "../domain/exportarReportes";
import {
  formatearCLP,
  formatearDiaMes,
  formatearEtiquetaRango,
  formatearFechaHoraSantiago,
  type RangoFechas
} from "../domain/fechasSemana";
import {
  actualizarTrabajadorNomina,
  cargarEstadiasTrabajador,
  listarCamasConDisponibilidad
} from "../lib/apiCorporativa";
import {
  cargarFichaRrhh,
  guardarFichaRrhh,
  TURNOS_PREDEFINIDOS
} from "../lib/fichaRrhhLocal";
import {
  ETIQUETAS_TIPO_CONSUMO,
  type CamaConDisponibilidad,
  type ConsumoVigente,
  type ContratoEmpresa,
  type Empresa,
  type EstadiaTrabajador,
  type FichaRrhhLocal,
  type ProductoExtra,
  type Trabajador
} from "../lib/tipos";

interface Props {
  empresa: Empresa;
  trabajador: Trabajador;
  trabajadoresEmpresa: Trabajador[];
  contratos: ContratoEmpresa[];
  consumos: ConsumoVigente[];
  productosExtra: ProductoExtra[];
  rango: RangoFechas;
  onVolver: () => void;
  onDatosActualizados: () => Promise<void>;
}

type TabFicha = "matriz" | "estadias" | "consumos" | "perfil";

const INPUT_DARK =
  "mt-1 w-full rounded-lg border border-slate-700 bg-[#161F31] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:opacity-50";

function iniciales(nombre: string, anonimizado: boolean): string {
  if (anonimizado) return "LP";
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "TR";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

export function VistaFichaEmpleado({
  empresa,
  trabajador,
  trabajadoresEmpresa,
  contratos,
  consumos,
  productosExtra,
  rango,
  onVolver,
  onDatosActualizados
}: Props) {
  const anonimizado = Boolean(trabajador.anonimizado_at);
  const [tab, setTab] = useState<TabFicha>("matriz");

  // Datos cargados bajo demanda desde Postgres
  const [estadias, setEstadias] = useState<EstadiaTrabajador[]>([]);
  const [cargandoEstadias, setCargandoEstadias] = useState(true);
  const [camas, setCamas] = useState<CamaConDisponibilidad[]>([]);

  // Formulario Servidor (Postgres)
  const [nombre, setNombre] = useState(trabajador.nombre);
  const [rut, setRut] = useState(trabajador.rut ?? "");
  const [contratoId, setContratoId] = useState(trabajador.contrato_empresa_id);
  const [camaId, setCamaId] = useState<string>(trabajador.cama_id ?? "");
  const [guardandoServidor, setGuardandoServidor] = useState(false);

  // Formulario Local RRHH / Cocina
  const [fichaRrhh, setFichaRrhh] = useState<FichaRrhhLocal>(() =>
    cargarFichaRrhh(trabajador.id)
  );
  const [guardandoLocal, setGuardandoLocal] = useState(false);

  // Exportación PDF y mensajes
  const [exportandoPdf, setExportandoPdf] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  useEffect(() => {
    setNombre(trabajador.nombre);
    setRut(trabajador.rut ?? "");
    setContratoId(trabajador.contrato_empresa_id);
    setCamaId(trabajador.cama_id ?? "");
    setFichaRrhh(cargarFichaRrhh(trabajador.id));
    setFeedback(null);
  }, [trabajador]);

  useEffect(() => {
    let cancelado = false;
    setCargandoEstadias(true);
    Promise.all([
      cargarEstadiasTrabajador(trabajador.id),
      listarCamasConDisponibilidad(trabajadoresEmpresa)
    ])
      .then(([est, cam]) => {
        if (cancelado) return;
        setEstadias(est);
        setCamas(cam);
      })
      .catch((err) => {
        if (cancelado) return;
        setFeedback({
          tipo: "error",
          texto: err instanceof Error ? err.message : String(err)
        });
      })
      .finally(() => {
        if (!cancelado) setCargandoEstadias(false);
      });

    return () => {
      cancelado = true;
    };
  }, [trabajador.id, trabajadoresEmpresa]);

  const detalle = useMemo(
    () =>
      calcularDetalleFichaEmpleado({
        trabajador,
        contratos,
        consumos,
        productosExtra,
        rango
      }),
    [trabajador, contratos, consumos, productosExtra, rango]
  );

  async function handleGuardarServidor(e: React.FormEvent) {
    e.preventDefault();
    if (anonimizado) return;
    setFeedback(null);
    setGuardandoServidor(true);
    try {
      await actualizarTrabajadorNomina(trabajador.id, {
        nombre,
        rut,
        contratoEmpresaId: contratoId,
        camaId: camaId || null
      });
      await onDatosActualizados();
      setFeedback({
        tipo: "ok",
        texto: "Datos del empleado actualizados correctamente en el servidor."
      });
    } catch (err) {
      setFeedback({
        tipo: "error",
        texto: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setGuardandoServidor(false);
    }
  }

  function handleGuardarLocal(e: React.FormEvent) {
    e.preventDefault();
    if (anonimizado) return;
    setFeedback(null);
    setGuardandoLocal(true);
    try {
      const guardada = guardarFichaRrhh(trabajador.id, fichaRrhh);
      setFichaRrhh(guardada);
      setFeedback({
        tipo: "ok",
        texto: "Ficha RRHH y restricciones alimentarias guardadas en este equipo."
      });
    } finally {
      setGuardandoLocal(false);
    }
  }

  async function handleExportarPdf() {
    setExportandoPdf(true);
    setFeedback(null);
    try {
      const ruta = await exportarFichaEmpleadoPdf({
        empresa,
        detalle,
        fichaRrhh,
        estadias
      });
      if (ruta) {
        setFeedback({ tipo: "ok", texto: `Ficha PDF guardada en: ${ruta}` });
      }
    } catch (err) {
      setFeedback({
        tipo: "error",
        texto: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setExportandoPdf(false);
    }
  }

  const nombreMostrar = anonimizado ? "Trabajador anonimizado (Ley 21.719)" : trabajador.nombre;

  return (
    <div className="space-y-6">
      {/* Navegación superior + Exportación PDF */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onVolver}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-slate-700 hover:bg-slate-800 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Volver a Nómina Empleados
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("perfil")}
            className="rounded-lg border border-slate-700 bg-[#111827] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
          >
            Editar ficha y cama
          </button>
          <button
            type="button"
            onClick={handleExportarPdf}
            disabled={exportandoPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
          >
            {exportandoPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileText className="h-3.5 w-3.5" />
            )}
            Exportar Ficha PDF
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.tipo === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {feedback.tipo === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span className="break-all">{feedback.texto}</span>
        </div>
      )}

      {/* Cabecera Ejecutiva del Empleado */}
      <div className="rounded-2xl border border-slate-800 bg-[#111827] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border text-base font-bold ${
                anonimizado
                  ? "border-slate-700 bg-slate-800 text-slate-400"
                  : "border-blue-500/30 bg-blue-600/20 text-blue-300"
              }`}
            >
              {iniciales(trabajador.nombre, anonimizado)}
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-slate-100">{nombreMostrar}</h2>
                {anonimizado ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[10px] font-semibold text-slate-400">
                    <ShieldAlert className="h-3 w-3" /> Ley 21.719
                  </span>
                ) : (
                  <>
                    {fichaRrhh.cargo && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-blue-500/25 bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-medium text-blue-300">
                        <HardHat className="h-3 w-3" /> {fichaRrhh.cargo}
                      </span>
                    )}
                    {fichaRrhh.turno && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-[#161F31] px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                        <Clock className="h-3 w-3 text-slate-400" /> Turno {fichaRrhh.turno}
                      </span>
                    )}
                  </>
                )}
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                <span className="num-tabular font-mono">
                  RUT: {anonimizado ? "Anonimizado" : trabajador.rut || "No registrado"}
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-slate-300">
                  <BedDouble className="h-3.5 w-3.5 text-emerald-400" />
                  {trabajador.cama_etiqueta ?? "Sin pieza/cama asignada"}
                </span>
                {!anonimizado && fichaRrhh.faena && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Briefcase className="h-3.5 w-3.5 text-slate-500" /> {fichaRrhh.faena}
                    </span>
                  </>
                )}
                {!anonimizado && fichaRrhh.telefono && (
                  <>
                    <span>·</span>
                    <span className="num-tabular inline-flex items-center gap-1">
                      <Phone className="h-3.5 w-3.5 text-slate-500" /> {fichaRrhh.telefono}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="text-right text-xs">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">Período activo</div>
            <div className="num-tabular mt-0.5 font-semibold text-slate-200">
              {formatearEtiquetaRango(rango)}
            </div>
            {detalle.contrato && (
              <div className="num-tabular mt-0.5 text-[11px] text-slate-400">
                Tarifa contrato: {formatearCLP(detalle.tarifaDiariaContrato)} / día
              </div>
            )}
          </div>
        </div>

        {/* Alerta destacada de cocina si tiene restricciones alimentarias */}
        {!anonimizado && fichaRrhh.restriccionesAlimentarias && (
          <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            <UtensilsCrossed className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <strong>Restricción alimentaria / Alergia:</strong>{" "}
              {fichaRrhh.restriccionesAlimentarias}
            </span>
          </div>
        )}
      </div>

      {/* 4 KPIs Individuales */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-[#111827] p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Noches Registradas
          </div>
          <div className="num-tabular mt-2 text-2xl font-semibold text-slate-100">
            {detalle.totalNoches}
            <span className="ml-1.5 text-xs font-normal text-slate-500">
              / {detalle.diasRango} días
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#111827] p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Comidas Servidas
          </div>
          <div className="num-tabular mt-2 text-2xl font-semibold text-slate-100">
            {detalle.totalComidas}
          </div>
          <div className="num-tabular mt-0.5 text-[11px] text-slate-500">
            Des: {detalle.totalDesayunos} · Alm: {detalle.totalAlmuerzos} · Cena:{" "}
            {detalle.totalCenas}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#111827] p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Colaciones / Extras
          </div>
          <div className="num-tabular mt-2 text-2xl font-semibold text-amber-300">
            {formatearCLP(detalle.montoExtras)}
          </div>
          <div className="num-tabular mt-0.5 text-[11px] text-slate-500">
            {detalle.totalColaciones} colación(es) extra en el rango
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            Asistencia Individual
          </div>
          <div className="num-tabular mt-2 text-2xl font-semibold text-emerald-300">
            {detalle.cumplimientoIndividualPct}%
          </div>
          <div className="num-tabular mt-0.5 text-[11px] text-slate-400">
            {detalle.diasConActividad} día(s) con actividad registrada
          </div>
        </div>
      </div>

      {/* Pestañas de la ficha */}
      <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-[#0D121F] p-1">
        {(
          [
            { id: "matriz", label: "Matriz Diaria", icon: <Utensils className="h-3.5 w-3.5" /> },
            {
              id: "estadias",
              label: `Estadías (${estadias.length})`,
              icon: <CalendarCheck2 className="h-3.5 w-3.5" />
            },
            {
              id: "consumos",
              label: `Consumos (${detalle.timelineConsumos.length})`,
              icon: <BookLock className="h-3.5 w-3.5" />
            },
            {
              id: "perfil",
              label: "Perfil, Cama y Ficha RRHH",
              icon: <Briefcase className="h-3.5 w-3.5" />
            }
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === t.id
                ? "bg-blue-600 text-white"
                : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Matriz Diaria */}
      {tab === "matriz" && (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#161F31] text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3 text-center">Cama / Noche</th>
                  <th className="px-4 py-3 text-center">Desayuno</th>
                  <th className="px-4 py-3 text-center">Almuerzo</th>
                  <th className="px-4 py-3 text-center">Cena</th>
                  <th className="px-4 py-3 text-right">Colaciones / Extras</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {detalle.matrizDiaria.map((d) => (
                  <tr key={d.fecha} className="transition hover:bg-slate-800/40">
                    <td className="num-tabular px-4 py-2.5 font-medium text-slate-200">
                      {formatearDiaMes(d.fecha)}{" "}
                      <span className="ml-1 font-mono text-[10px] text-slate-500">{d.fecha}</span>
                    </td>
                    {[d.camaNoche, d.desayuno, d.almuerzo, d.cena].map((activo, idx) => (
                      <td key={idx} className="px-4 py-2.5 text-center">
                        {activo ? (
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        ) : (
                          <span className="text-slate-700">—</span>
                        )}
                      </td>
                    ))}
                    <td className="num-tabular px-4 py-2.5 text-right">
                      {d.colacionesCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                          {d.colacionesCount} · {formatearCLP(d.colacionesMonto)}
                        </span>
                      ) : (
                        <span className="text-slate-700">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-[#0D121F] font-semibold text-slate-200">
                <tr>
                  <td className="px-4 py-3">Totales del rango</td>
                  <td className="num-tabular px-4 py-3 text-center">{detalle.totalNoches}</td>
                  <td className="num-tabular px-4 py-3 text-center">{detalle.totalDesayunos}</td>
                  <td className="num-tabular px-4 py-3 text-center">{detalle.totalAlmuerzos}</td>
                  <td className="num-tabular px-4 py-3 text-center">{detalle.totalCenas}</td>
                  <td className="num-tabular px-4 py-3 text-right text-amber-300">
                    {detalle.totalColaciones} ({formatearCLP(detalle.montoExtras)})
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Estadías */}
      {tab === "estadias" && (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]">
          {cargandoEstadias ? (
            <div className="flex items-center justify-center gap-2 p-10 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-blue-400" /> Cargando estadías...
            </div>
          ) : estadias.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Este trabajador no tiene reservas ni registros de check-in asociados en el servidor.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#161F31] text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Período Reserva</th>
                    <th className="px-4 py-3">Pieza / Cama</th>
                    <th className="px-4 py-3">Cupo</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Check-in</th>
                    <th className="px-4 py-3">Check-out</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {estadias.map((e) => (
                    <tr key={e.reservaId} className="transition hover:bg-slate-800/40">
                      <td className="num-tabular px-4 py-3 font-medium text-slate-200">
                        {e.fechaInicio} a {e.fechaFin ?? "Indefinido"}
                      </td>
                      <td className="px-4 py-3 text-slate-300">{e.camaEtiqueta}</td>
                      <td className="num-tabular px-4 py-3 text-slate-400">
                        {e.cupoNumero ? `#${e.cupoNumero}` : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                            e.estado === "confirmada"
                              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                          }`}
                        >
                          {e.estado}
                        </span>
                      </td>
                      <td className="num-tabular px-4 py-3 font-mono text-[11px] text-slate-300">
                        {e.checkinAt ? formatearFechaHoraSantiago(e.checkinAt) : "Pendiente"}
                      </td>
                      <td className="num-tabular px-4 py-3 font-mono text-[11px] text-slate-400">
                        {e.checkoutAt ? formatearFechaHoraSantiago(e.checkoutAt) : "En estadía"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Timeline Inmutable de Consumos */}
      {tab === "consumos" && (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]">
          {detalle.timelineConsumos.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No hay consumos registrados para este trabajador en el rango seleccionado.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#161F31] text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Fecha y Hora (Santiago)</th>
                    <th className="px-4 py-3">Servicio</th>
                    <th className="px-4 py-3">Detalle / Extra</th>
                    <th className="px-4 py-3 text-right">Monto Adicional</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {detalle.timelineConsumos.map((c) => (
                    <tr key={c.id} className="transition hover:bg-slate-800/40">
                      <td className="num-tabular px-4 py-3 font-mono text-[11px] text-slate-400">
                        {formatearFechaHoraSantiago(c.fechaHora)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-200">
                        {ETIQUETAS_TIPO_CONSUMO[c.tipoConsumo] ?? c.tipoConsumo}
                      </td>
                      <td className="px-4 py-3 text-slate-400">
                        {c.productoExtraNombre ??
                          (c.justificacionCorreccion
                            ? `Corrección: ${c.justificacionCorreccion}`
                            : "—")}
                      </td>
                      <td className="num-tabular px-4 py-3 text-right font-semibold text-slate-200">
                        {c.montoAdicional > 0 ? formatearCLP(c.montoAdicional) : "Incluido"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Perfil Editable (Postgres + Ficha RRHH Local) */}
      {tab === "perfil" && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {/* Panel A: Datos en PostgreSQL */}
          <form
            onSubmit={handleGuardarServidor}
            className="space-y-4 rounded-2xl border border-slate-800 bg-[#111827] p-6"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Datos Oficiales (Servidor PostgreSQL)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Se sincronizan directamente con la base de datos y la PWA móvil.
                </p>
              </div>
              <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                En servidor
              </span>
            </div>

            {anonimizado && (
              <div className="rounded-xl border border-slate-700 bg-slate-800/60 p-3 text-xs text-slate-300">
                Este registro fue anonimizado según la <strong>Ley 21.719</strong>. Sus datos
                personales están bloqueados en modo solo lectura.
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300">Nombre completo *</label>
              <input
                type="text"
                required
                disabled={anonimizado}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                className={INPUT_DARK}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300">RUT</label>
                <input
                  type="text"
                  disabled={anonimizado}
                  value={rut}
                  onChange={(e) => setRut(e.target.value)}
                  placeholder="18.234.567-8"
                  className={`${INPUT_DARK} num-tabular font-mono`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Contrato asignado</label>
                <select
                  disabled={anonimizado}
                  value={contratoId}
                  onChange={(e) => setContratoId(e.target.value)}
                  className={INPUT_DARK}
                >
                  {contratos.map((c) => (
                    <option key={c.id} value={c.id}>
                      Desde {c.vigencia_desde} ({c.headcount} emp.)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Habitación y Cama asignada
              </label>
              <select
                disabled={anonimizado}
                value={camaId}
                onChange={(e) => setCamaId(e.target.value)}
                className={INPUT_DARK}
              >
                <option value="">Sin cama asignada</option>
                {camas.map((c) => {
                  const ocupadaPorOtro =
                    Boolean(c.ocupadaPorTrabajadorId) &&
                    c.ocupadaPorTrabajadorId !== trabajador.id;
                  return (
                    <option key={c.id} value={c.id} disabled={ocupadaPorOtro}>
                      {c.etiqueta} ({c.habitacionEstado})
                      {ocupadaPorOtro ? ` — Ocupada por ${c.ocupadaPorNombre}` : ""}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={anonimizado || guardandoServidor}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
              >
                {guardandoServidor ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Guardar en Servidor
              </button>
            </div>
          </form>

          {/* Panel B: Ficha Extendida RRHH / Cocina (Local) */}
          <form
            onSubmit={handleGuardarLocal}
            className="space-y-4 rounded-2xl border border-slate-800 bg-[#111827] p-6"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Ficha RRHH, Faena y Cocina
                </h3>
                <p className="text-[11px] text-slate-400">
                  Información complementaria para gestión interna y exportación PDF.
                </p>
              </div>
              <span className="rounded-full border border-slate-700 bg-[#161F31] px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                Guardado local
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300">Cargo / Puesto</label>
                <input
                  type="text"
                  disabled={anonimizado}
                  value={fichaRrhh.cargo}
                  onChange={(e) => setFichaRrhh({ ...fichaRrhh, cargo: e.target.value })}
                  placeholder="Ej. Soldador Calificado"
                  className={INPUT_DARK}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300">Área / Faena</label>
                <input
                  type="text"
                  disabled={anonimizado}
                  value={fichaRrhh.faena}
                  onChange={(e) => setFichaRrhh({ ...fichaRrhh, faena: e.target.value })}
                  placeholder="Ej. Planta Concentradora"
                  className={INPUT_DARK}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300">Sistema de Turno</label>
                <select
                  disabled={anonimizado}
                  value={fichaRrhh.turno}
                  onChange={(e) => setFichaRrhh({ ...fichaRrhh, turno: e.target.value })}
                  className={INPUT_DARK}
                >
                  <option value="">Sin especificar</option>
                  {TURNOS_PREDEFINIDOS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Teléfono / WhatsApp
                </label>
                <input
                  type="text"
                  disabled={anonimizado}
                  value={fichaRrhh.telefono}
                  onChange={(e) => setFichaRrhh({ ...fichaRrhh, telefono: e.target.value })}
                  placeholder="+56 9 1234 5678"
                  className={`${INPUT_DARK} num-tabular`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Contacto de Emergencia (Nombre y Teléfono)
              </label>
              <input
                type="text"
                disabled={anonimizado}
                value={fichaRrhh.contactoEmergencia}
                onChange={(e) =>
                  setFichaRrhh({ ...fichaRrhh, contactoEmergencia: e.target.value })
                }
                placeholder="Ej. María Rojas (esposa) · +56 9..."
                className={INPUT_DARK}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-amber-300">
                Restricciones Alimentarias / Alergias (Aviso a Cocina)
              </label>
              <input
                type="text"
                disabled={anonimizado}
                value={fichaRrhh.restriccionesAlimentarias}
                onChange={(e) =>
                  setFichaRrhh({ ...fichaRrhh, restriccionesAlimentarias: e.target.value })
                }
                placeholder="Ej. Sin mariscos, hipertenso bajo en sodio, celíaco..."
                className={INPUT_DARK}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Observaciones administrativas
              </label>
              <textarea
                rows={2}
                disabled={anonimizado}
                value={fichaRrhh.observaciones}
                onChange={(e) => setFichaRrhh({ ...fichaRrhh, observaciones: e.target.value })}
                placeholder="Notas sobre ingreso, turnos especiales o requerimientos..."
                className={INPUT_DARK}
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={anonimizado || guardandoLocal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-600/20 px-4 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-600/30 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                Guardar Ficha RRHH
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
