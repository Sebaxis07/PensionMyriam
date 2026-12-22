import { AvisoInterfaz, describirErrorUi } from "../../components/MensajeInterfaz";
import { Dialogo } from "../../components/Dialogo";
import { useEffect, useState } from "react";
import { useQuery } from "@powersync/react";
import { useCierreMensual } from "../../features/cierre/useCierreMensual";
import {
  registrarCierreFacturacion,
  buscarCierrePeriodo,
  type CierreFacturacionRow
} from "../../features/cierre/registrarCierreFacturacion";
import { useConfigPension } from "../../features/perfil/useConfigPension";
import { useUsuarioActual } from "../../lib/useUsuarioActual";
import { conciliarPeriodo } from "../../features/conciliacion/useConciliacion";
import { descargarPreFacturaPdf } from "../../features/reportes/generarPreFacturaPdf";
import { descargarPlanillaExcel } from "../../features/reportes/generarPlanillaExcel";
import { formatearMonedaCLP } from "../../lib/pdf/pdfMakeConfig";
import { powersync } from "../../lib/powersync";
import {
  fechaHoySantiago,
  inicioDiaSantiagoUTC,
  finDiaSantiagoUTC,
  sqlFechaHoraNormalizada
} from "../../lib/fechaNegocio";
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClipboardCheck,
  IconClose,
  IconFileText
} from "../../components/Icons";

const NOMBRES_MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
];

const ETIQUETAS_TIPO: Record<string, string> = {
  cama_noche: "Noche de cama",
  desayuno: "Desayuno",
  almuerzo: "Almuerzo",
  cena: "Cena"
};

interface CierreMensualModalProps {
  contratoEmpresaId: string;
  razonSocialEmpresa: string;
  rutEmpresa?: string | null;
  onCerrar: () => void;
  onIrAConciliacion?: (fecha?: string) => void;
}

export function CierreMensualModal({
  contratoEmpresaId,
  razonSocialEmpresa,
  rutEmpresa,
  onCerrar,
  onIrAConciliacion
}: CierreMensualModalProps) {
  const hoy = new Date();
  const [anio, setAnio] = useState(hoy.getFullYear());
  const [mes, setMes] = useState(hoy.getMonth() + 1);
  const [descargandoPdf, setDescargandoPdf] = useState(false);
  const [descargandoExcel, setDescargandoExcel] = useState(false);
  const [procesandoPeriodo, setProcesandoPeriodo] = useState(false);
  const [mostrarDetalleIva, setMostrarDetalleIva] = useState(false);
  const [mostrarListaPendientes, setMostrarListaPendientes] = useState(false);

  const [avisoReporte, setAvisoReporte] = useState<string | null>(null);
  const [errorReporte, setErrorReporte] = useState<string | null>(null);

  function cambiarMes(delta: number) {
    let nuevoMes = mes + delta;
    let nuevoAnio = anio;
    if (nuevoMes < 1) {
      nuevoMes = 12;
      nuevoAnio -= 1;
    } else if (nuevoMes > 12) {
      nuevoMes = 1;
      nuevoAnio += 1;
    }
    setMes(nuevoMes);
    setAnio(nuevoAnio);
  }

  async function presentarDescarga(accion: () => Promise<void>, mensaje: string) {
    setAvisoReporte(null);
    setErrorReporte(null);
    try {
      await accion();
      setAvisoReporte(mensaje);
    } catch (error) {
      setErrorReporte(
        describirErrorUi(
          error instanceof Error ? error.message : "No se pudo preparar el archivo. Intenta nuevamente."
        )
      );
    }
  }

  const cierre = useCierreMensual(contratoEmpresaId, anio, mes);
  const periodoTexto = `${NOMBRES_MESES[mes - 1]} ${anio}`;

  const { data: vigenciaRows } = useQuery<{ vigencia_desde: string; vigencia_hasta: string | null }>(
    "select vigencia_desde, vigencia_hasta from contrato_empresa where id = ?",
    [contratoEmpresaId]
  );
  const vigenciaContrato = vigenciaRows?.[0];

  const usuarioActual = useUsuarioActual();
  const { config } = useConfigPension();
  const [cierreRegistrado, setCierreRegistrado] = useState<CierreFacturacionRow | null>(null);
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const [registrandoCierre, setRegistrandoCierre] = useState(false);
  const [errorCierre, setErrorCierre] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    setCierreRegistrado(null);
    setConfirmarCierre(false);
    setErrorCierre(null);
    buscarCierrePeriodo(contratoEmpresaId, anio, mes)
      .then((fila) => {
        if (vigente) setCierreRegistrado(fila);
      })
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [contratoEmpresaId, anio, mes]);

  async function handleRegistrarCierre() {
    if (!usuarioActual) return;
    setRegistrandoCierre(true);
    setErrorCierre(null);
    try {
      const fila = await registrarCierreFacturacion({
        contratoEmpresaId,
        anio,
        mes,
        totalFacturado: cierre.totalFinalConIva,
        cerradoPor: usuarioActual.id
      });
      setCierreRegistrado(fila);
      setConfirmarCierre(false);
    } catch (err: any) {
      setErrorCierre(err?.message || "No se pudo cerrar el cobro del mes.");
    } finally {
      setRegistrandoCierre(false);
    }
  }

  async function handleConciliarPendientes() {
    setProcesandoPeriodo(true);
    setErrorReporte(null);
    setAvisoReporte(null);
    try {
      const mesPadded = String(mes).padStart(2, "0");
      const primerDiaMes = `${anio}-${mesPadded}-01`;
      const hoyStr = fechaHoySantiago();
      const ultimoDiaNum = String(new Date(anio, mes, 0).getDate()).padStart(2, "0");
      const ultimoDiaMes = `${anio}-${mesPadded}-${ultimoDiaNum}`;

      const vigDesde = vigenciaContrato?.vigencia_desde
        ? vigenciaContrato.vigencia_desde.slice(0, 10)
        : null;
      const vigHasta = vigenciaContrato?.vigencia_hasta
        ? vigenciaContrato.vigencia_hasta.slice(0, 10)
        : null;

      const desde = vigDesde && vigDesde > primerDiaMes ? vigDesde : primerDiaMes;
      let hasta = hoyStr < ultimoDiaMes ? hoyStr : ultimoDiaMes;
      if (vigHasta && vigHasta < hasta) {
        hasta = vigHasta;
      }

      if (desde > hasta) {
        setErrorReporte("Este contrato no estuvo activo en este mes.");
        return;
      }

      const res = await conciliarPeriodo(contratoEmpresaId, desde, hasta);
      const diasTxt = res?.diasProcesados
        ? `${res.diasProcesados} ${res.diasProcesados === 1 ? "día" : "días"}`
        : "los días del mes";
      if (res?.modo === "local") {
        setAvisoReporte(
          `¡Listo! Se calcularon ${diasTxt} ahora mismo en este celular (no necesita internet). Ya puedes bajar el PDF/Excel o cerrar el mes.`
        );
      } else {
        setAvisoReporte(`¡Listo! Se revisaron ${diasTxt} del mes.`);
      }
    } catch (err) {
      console.error("Error al calcular días del mes:", err);
      setErrorReporte(
        describirErrorUi(
          err instanceof Error && err.message
            ? err.message
            : "No se pudieron calcular los días del mes en este celular."
        )
      );
    } finally {
      setProcesandoPeriodo(false);
    }
  }

  async function handleDescargarPdf() {
    try {
      setDescargandoPdf(true);
      descargarPreFacturaPdf({
        razonSocialEmpresa,
        rutEmpresa,
        periodoMes: periodoTexto,
        folioContrato: contratoEmpresaId,
        cierre
      });
    } finally {
      setDescargandoPdf(false);
    }
  }

  async function handleDescargarExcel() {
    try {
      setDescargandoExcel(true);
      const mesPadded = String(mes).padStart(2, "0");
      const primerDia = `${anio}-${mesPadded}-01`;
      const ultimoDia = `${anio}-${mesPadded}-${new Date(anio, mes, 0).getDate()}`;

      const consumosRaw = await powersync.getAll<{
        fecha_hora: string;
        trabajador_nombre: string;
        tipo_consumo: string;
        producto_extra_nombre: string | null;
        recargo: number;
      }>(
        `select c.fecha_hora, t.nombre as trabajador_nombre, c.tipo_consumo,
                p.nombre as producto_extra_nombre, c.recargo
         from consumo c
         join trabajador t on t.id = c.trabajador_id
         left join producto_extra p on p.id = c.producto_extra_id
         where t.contrato_empresa_id = ?
           and ${sqlFechaHoraNormalizada("c.fecha_hora")} >= ${sqlFechaHoraNormalizada("?")}
           and ${sqlFechaHoraNormalizada("c.fecha_hora")} < ${sqlFechaHoraNormalizada("?")}
           and c.consumo_corregido_id is null
         order by c.fecha_hora asc`,
        [
          contratoEmpresaId,
          inicioDiaSantiagoUTC(primerDia).toISOString(),
          finDiaSantiagoUTC(ultimoDia).toISOString()
        ]
      );

      const descuadresRaw = await powersync.getAll<{
        fecha: string;
        tipo: string;
        cantidad_esperada: number;
        cantidad_servida: number;
        motivo: string;
        supervisor_nombre: string;
      }>(
        `select cd.fecha, cd.tipo, cd.cantidad_esperada, cd.cantidad_servida,
                j.motivo, j.supervisor_nombre
         from justificacion_descuadre j
         join conciliacion_diaria cd on cd.id = j.conciliacion_diaria_id
         where cd.contrato_empresa_id = ?
           and cd.fecha >= ? and cd.fecha <= ?
         order by cd.fecha, cd.tipo`,
        [contratoEmpresaId, primerDia, ultimoDia]
      );

      await descargarPlanillaExcel({
        razonSocialEmpresa,
        periodoMes: periodoTexto,
        consumos: consumosRaw.map((c) => ({
          fechaHora: c.fecha_hora,
          trabajadorNombre: c.trabajador_nombre,
          tipoConsumo: c.tipo_consumo,
          productoExtra: c.producto_extra_nombre || "",
          recargo: Number(c.recargo || 0)
        })),
        descuadres: descuadresRaw.map((d) => ({
          fecha: d.fecha,
          tipo: d.tipo,
          esperado: d.cantidad_esperada,
          servido: d.cantidad_servida,
          diferencia: Math.abs(d.cantidad_esperada - d.cantidad_servida),
          motivo: d.motivo,
          supervisor: d.supervisor_nombre
        }))
      });
    } finally {
      setDescargandoExcel(false);
    }
  }

  return (
    <Dialogo
      titulo="Cobro del mes"
      onCerrar={() => {
        if (!registrandoCierre) onCerrar();
      }}
      className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/50 p-3 sm:p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-3xl border border-brand-border bg-brand-card shadow-2xl overflow-hidden">
        {/* Cabecera limpia */}
        <div className="flex items-center justify-between border-b border-brand-border/70 p-4 sm:p-5 bg-brand-sand/30">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-wider text-brand-terracotta-deep">
              Cobro del mes
            </p>
            <h3 className="font-display text-xl font-black text-brand-ink truncate">
              {razonSocialEmpresa}
            </h3>
          </div>
          <button
            disabled={registrandoCierre}
            onClick={onCerrar}
            aria-label="Cerrar diálogo"
            className="rounded-xl p-2 text-brand-ink/80 hover:bg-brand-sand shrink-0"
          >
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        {/* Contenido desplazable */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Selector táctil grande de Mes (◀ Diciembre 2026 ▶) */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-brand-border/80 bg-white p-2 shadow-2xs">
            <button
              type="button"
              aria-label="Mes anterior"
              onClick={() => cambiarMes(-1)}
              className="flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-brand-border bg-brand-sand/40 text-brand-ink active:scale-95"
            >
              <IconChevronLeft className="h-5 w-5" />
            </button>
            <span className="font-display text-lg font-black text-brand-ink">{periodoTexto}</span>
            <button
              type="button"
              aria-label="Mes siguiente"
              onClick={() => cambiarMes(1)}
              className="flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-brand-border bg-brand-sand/40 text-brand-ink active:scale-95"
            >
              <IconChevronRight className="h-5 w-5" />
            </button>
          </div>

          {errorReporte && <AvisoInterfaz tono="error">{errorReporte}</AvisoInterfaz>}
          {avisoReporte && <AvisoInterfaz tono="exito">{avisoReporte}</AvisoInterfaz>}

          {cierre.isLoading ? (
            <div
              role="status"
              aria-label="Cargando cobro del mes"
              className="flex flex-col items-center justify-center gap-3 py-10"
            >
              <div className="h-8 w-8 motion-safe:animate-spin rounded-full border-4 border-brand-terracotta border-t-transparent" />
              <p className="text-sm font-semibold text-brand-muted">Calculando cobro de {periodoTexto}…</p>
            </div>
          ) : (
            <div className="space-y-4">
              {!cierre.estaCerrable && (() => {
                const diasSinCalcular = cierre.diasSinCalcular ?? cierre.diasPendientes;
                const diasPorExplicar = cierre.diasPorExplicar ?? [];
                const haySinCalcular = diasSinCalcular.length > 0;
                const listaMostrar = haySinCalcular ? diasSinCalcular : diasPorExplicar;
                return (
                  /* HU-18: bloqueo del cierre mensual cuando faltan días por conciliar o justificar */
                  <div className="rounded-3xl border border-amber-300 bg-amber-50 p-5 space-y-4">
                    <div className="space-y-1">
                      <p className="font-display text-lg font-black text-amber-950">
                        {haySinCalcular
                          ? `Faltan ${diasSinCalcular.length} ${
                              diasSinCalcular.length === 1 ? "día" : "días"
                            } por calcular`
                          : `Hay ${diasPorExplicar.length} ${
                              diasPorExplicar.length === 1 ? "día" : "días"
                            } con diferencias sin explicar`}
                      </p>
                      <p className="text-sm text-amber-900 leading-snug">
                        {haySinCalcular
                          ? "Para descargar la pre-factura, el Excel o cerrar el mes, primero calcula los días pendientes abajo (funciona sin internet). El monto del contrato no cambia."
                          : "Para descargar la pre-factura, el Excel o cerrar el mes, primero justifica las diferencias pendientes en Revisión. El monto del contrato se cobra completo igual."}
                      </p>
                    </div>

                    <div className="flex flex-col gap-2.5">
                      {haySinCalcular && (
                        <button
                          type="button"
                          onClick={handleConciliarPendientes}
                          disabled={procesandoPeriodo}
                          className="w-full min-h-14 rounded-2xl bg-brand-terracotta-deep px-4 py-3 text-base font-black text-white shadow-brand active:scale-[0.99] disabled:opacity-50"
                        >
                          {procesandoPeriodo
                            ? "Calculando días…"
                            : `Calcular ${diasSinCalcular.length} ${
                                diasSinCalcular.length === 1 ? "día faltante" : "días faltantes"
                              } ahora`}
                        </button>
                      )}

                      {onIrAConciliacion && (
                        <button
                          type="button"
                          onClick={() => {
                            const primeraFecha = (diasPorExplicar[0] ?? diasSinCalcular[0])?.fecha;
                            onCerrar();
                            onIrAConciliacion(primeraFecha);
                          }}
                          className="w-full min-h-12 rounded-2xl border border-amber-400 bg-white px-4 py-2.5 text-sm font-black text-amber-950 active:scale-95"
                        >
                          Ir a explicar diferencias →
                        </button>
                      )}
                    </div>

                    {/* Detalle colapsable de días — cada fila es tocable para ir directo a ese día */}
                    {listaMostrar.length > 0 && (
                      <div className="border-t border-amber-200 pt-2">
                        <button
                          type="button"
                          onClick={() => setMostrarListaPendientes((v) => !v)}
                          className="flex w-full min-h-10 items-center justify-between text-xs font-black text-amber-950"
                        >
                          <span>
                            {haySinCalcular
                              ? `Ver qué días faltan (${listaMostrar.length})`
                              : `Ver días con diferencias (${listaMostrar.length})`}
                          </span>
                          <span>{mostrarListaPendientes ? "Ocultar ▲" : "Abrir ▼"}</span>
                        </button>
                        {mostrarListaPendientes && (
                          <div className="mt-2 max-h-48 overflow-y-auto rounded-2xl border border-amber-200 bg-white p-2 space-y-1 text-xs">
                            {listaMostrar.map((d) =>
                              onIrAConciliacion ? (
                                <button
                                  key={d.fecha}
                                  type="button"
                                  onClick={() => {
                                    onCerrar();
                                    onIrAConciliacion(d.fecha);
                                  }}
                                  className="flex w-full min-h-10 items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left hover:bg-amber-50 active:bg-amber-100 border-b border-amber-100 last:border-0"
                                >
                                  <span className="font-black text-brand-ink">{d.fecha}</span>
                                  <span className="text-amber-900 font-semibold text-right">
                                    {d.tiposPendientes.map((t) => ETIQUETAS_TIPO[t] || t).join(", ")} →
                                  </span>
                                </button>
                              ) : (
                                <div
                                  key={d.fecha}
                                  className="flex items-center justify-between gap-2 px-2 py-1 border-b border-amber-100 last:border-0"
                                >
                                  <span className="font-black text-brand-ink">{d.fecha}</span>
                                  <span className="text-amber-800 font-semibold">
                                    {d.tiposPendientes.map((t) => ETIQUETAS_TIPO[t] || t).join(", ")}
                                  </span>
                                </div>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Tarjeta principal con el TOTAL A COBRAR gigante */}
              <div className="rounded-3xl border-2 border-emerald-300 bg-emerald-50/70 p-5 text-center space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-xs font-black text-white">
                  <IconCheck className="h-3.5 w-3.5" />
                  <span>{cierre.estaCerrable ? "Listo para cobrar" : "Resumen del mes"}</span>
                </span>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-900 pt-1">
                  Total a cobrar ({periodoTexto})
                </p>
                <p className="font-display text-4xl font-black text-brand-ink">
                  {formatearMonedaCLP(cierre.totalFinalConIva)}
                </p>
                <p className="text-sm font-bold text-emerald-950">
                  {cierre.headcountContratado} personas × {cierre.totalDiasContrato} días (
                  {formatearMonedaCLP(cierre.tarifaPactadaDiaria)}/día)
                </p>

                {cierre.colacionesDetalle.length > 0 && (
                  <p className="text-xs font-bold text-emerald-900">
                    + Colaciones extras incluidas
                  </p>
                )}

                {/* Detalle de IVA colapsado para no confundir */}
                <div className="pt-2 border-t border-emerald-200/80">
                  <button
                    type="button"
                    onClick={() => setMostrarDetalleIva((v) => !v)}
                    className="text-xs font-black text-emerald-900 underline"
                  >
                    {mostrarDetalleIva ? "Ocultar detalle de IVA ▲" : "Ver detalle de IVA ▼"}
                  </button>
                  {mostrarDetalleIva && (
                    <div className="mt-2 rounded-2xl bg-white p-3 text-left text-xs space-y-1 border border-emerald-200">
                      <div className="flex justify-between">
                        <span className="text-brand-muted">Contrato completo:</span>
                        <strong className="text-brand-ink">
                          {formatearMonedaCLP(cierre.totalContratoCompleto)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-brand-muted">Neto:</span>
                        <strong className="text-brand-ink">
                          {formatearMonedaCLP(cierre.subtotalNeto)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-brand-muted">IVA (19%):</span>
                        <strong className="text-brand-ink">
                          {formatearMonedaCLP(cierre.montoIva)}
                        </strong>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Paso 1: Descargar archivos */}
              <div className="space-y-2.5">
                <p className="text-xs font-black uppercase tracking-wider text-brand-muted px-1">
                  1. Descargar archivos
                </p>
                <button
                  type="button"
                  onClick={() =>
                    presentarDescarga(
                      handleDescargarPdf,
                      "Se descargó la cuenta en PDF. Revísala en tus descargas."
                    )
                  }
                  disabled={descargandoPdf || !cierre.estaCerrable}
                  className="w-full min-h-14 flex items-center justify-center gap-2 rounded-2xl bg-brand-terracotta-deep px-5 py-3.5 text-base font-black text-white shadow-brand active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <IconFileText className="h-5 w-5" />
                  <span>{descargandoPdf ? "Preparando PDF…" : "Descargar cuenta en PDF"}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    presentarDescarga(
                      handleDescargarExcel,
                      "Se descargó el Excel para la contadora."
                    )
                  }
                  disabled={descargandoExcel || !cierre.estaCerrable}
                  className="w-full min-h-14 flex items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-5 py-3.5 text-base font-black text-white shadow-sm active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <IconClipboardCheck className="h-5 w-5" />
                  <span>
                    {descargandoExcel ? "Preparando Excel…" : "Descargar Excel para contadora"}
                  </span>
                </button>
                {!cierre.estaCerrable && (
                  <p className="text-xs font-bold text-amber-900 px-1 leading-snug">
                    La pre-factura en PDF y el Excel se habilitan al resolver los días pendientes.
                  </p>
                )}
              </div>

              {/* Paso 2: Marcar mes como cerrado */}
              {usuarioActual?.rol === "administradora" && (
                <div className="space-y-2.5 rounded-2xl border border-brand-border bg-white p-4">
                  <p className="text-xs font-black uppercase tracking-wider text-brand-muted">
                    2. Marcar cobro como cerrado
                  </p>
                  {cierreRegistrado ? (
                    <AvisoInterfaz tono="exito">
                      <p className="font-black">¡Cobro de {periodoTexto} cerrado!</p>
                      <p className="text-xs">
                        Guardado el {new Date(cierreRegistrado.cerrado_at).toLocaleDateString("es-CL")}.
                      </p>
                    </AvisoInterfaz>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setConfirmarCierre(true)}
                        disabled={registrandoCierre || !cierre.estaCerrable}
                        className="w-full min-h-12 rounded-2xl border-2 border-brand-ink bg-brand-ink px-4 py-3 text-sm sm:text-base font-black text-white active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        Cerrar cobro de {periodoTexto}
                      </button>
                      {!cierre.estaCerrable && (
                        <p className="text-xs font-bold text-amber-900 leading-snug">
                          Cierre bloqueado: primero revisa o justifica los días pendientes indicados arriba.
                        </p>
                      )}
                      <p className="text-xs text-brand-muted leading-snug">
                        Los montos y consumos quedan guardados siempre. Los nombres de trabajadores
                        se borran solos {config.diasGraciaAnonimizacion} días después de terminar el
                        contrato.
                      </p>
                    </>
                  )}

                  {errorCierre && <AvisoInterfaz tono="error">{describirErrorUi(errorCierre)}</AvisoInterfaz>}

                  {confirmarCierre && (
                    <Dialogo
                      titulo="Confirmar cierre del mes"
                      onCerrar={() => {
                        if (!registrandoCierre) setConfirmarCierre(false);
                      }}
                      className="ui-operativa fixed inset-0 z-[70] flex items-center justify-center bg-brand-ink/70 p-3"
                    >
                      <div className="w-full max-w-md space-y-4 rounded-3xl border border-brand-border bg-brand-card p-5 shadow-2xl">
                        <h3 className="font-display text-xl font-black text-brand-ink">
                          ¿Cerrar cobro de {periodoTexto}?
                        </h3>
                        <p className="text-sm font-bold text-brand-ink">
                          {razonSocialEmpresa} ·{" "}
                          <span className="text-brand-terracotta-deep">
                            {formatearMonedaCLP(cierre.totalFinalConIva)}
                          </span>
                        </p>
                        {/* Las dos administradoras pueden cerrar el mes, y el
                            cierre es inmutable (trigger app.bloquear_edicion_cierre,
                            migración 0018). Conviene decirlo antes, no después. */}
                        <p className="text-sm font-bold text-brand-ink">
                          Este cierre no se puede deshacer.
                        </p>
                        <p className="text-xs text-brand-muted">
                          Se guardará en este celular y se sincronizará con el servidor.
                        </p>
                        {errorCierre && (
                          <AvisoInterfaz tono="error">{describirErrorUi(errorCierre)}</AvisoInterfaz>
                        )}
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <button
                            type="button"
                            disabled={registrandoCierre}
                            onClick={handleRegistrarCierre}
                            className="flex-1 min-h-12 rounded-2xl bg-brand-terracotta-deep px-4 py-3 text-base font-black text-white"
                          >
                            {registrandoCierre ? "Guardando…" : "Sí, cerrar cobro"}
                          </button>
                          <button
                            type="button"
                            disabled={registrandoCierre}
                            onClick={() => setConfirmarCierre(false)}
                            className="min-h-12 rounded-2xl border border-brand-border bg-white px-4 py-3 text-sm font-bold text-brand-ink"
                          >
                            Volver
                          </button>
                        </div>
                      </div>
                    </Dialogo>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </Dialogo>
  );
}
