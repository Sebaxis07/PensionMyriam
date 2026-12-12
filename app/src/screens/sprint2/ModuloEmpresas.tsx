import { useState } from "react";
import { EmpresasScreen } from "./EmpresasScreen";
import { ContratoScreen } from "./ContratoScreen";
import { NominaScreen } from "./NominaScreen";
import { ConciliacionScreen } from "./ConciliacionScreen";
import { useQuery } from "@powersync/react";
import { IconChevronLeft, IconClipboardCheck, IconFileText, IconUsers } from "../../components/Icons";
import { CierreMensualModal } from "./CierreMensualModal";
import { fechaHoySantiago } from "../../lib/fechaNegocio";
import { calcularEstimacionContrato } from "../../features/reservaEmpresa/estimacionContrato";
import { EstimacionContratoCard } from "../../features/reservaEmpresa/EstimacionContratoCard";
import { AjustarCantidadContratoDialogo } from "../../features/reservaEmpresa/AjustarCantidadContratoDialogo";

type VistaEmpresa = "lista" | "nuevo_contrato" | "detalle_contrato";
type SubTabContrato = "nomina" | "conciliacion" | "cierre";

type ContratoRow = {
  id: string;
  empresa_id: string;
  vigencia_desde: string;
  vigencia_hasta: string | null;
  headcount: number;
  tarifa_convenida: number | null;
  incluye_desayuno: number | null;
  incluye_almuerzo: number | null;
  incluye_cena: number | null;
  condicion_tributaria: "neto" | "con_iva" | null;
};

export type SeleccionEmpresaInicial = {
  empresaId: string;
  contratoId: string;
  trabajadorId?: string;
};

export function ModuloEmpresas({
  usuarioId,
  seleccionInicial
}: {
  usuarioId: string;
  seleccionInicial?: SeleccionEmpresaInicial | null;
}) {
  const [vista, setVista] = useState<VistaEmpresa>(seleccionInicial ? "detalle_contrato" : "lista");
  const [empresaIdSeleccionada, setEmpresaIdSeleccionada] = useState<string | null>(
    seleccionInicial?.empresaId ?? null
  );
  const [contratoIdSeleccionado, setContratoIdSeleccionado] = useState<string | null>(
    seleccionInicial?.contratoId ?? null
  );
  const [subTab, setSubTab] = useState<SubTabContrato>("nomina");
  const [fechaConciliacionInicial, setFechaConciliacionInicial] = useState<string | undefined>(
    undefined
  );
  const [ajustando, setAjustando] = useState(false);
  const [mostrarDetalleContrato, setMostrarDetalleContrato] = useState(false);

  const { data: contratos, isLoading } = useQuery<ContratoRow>(
    `select id, empresa_id, vigencia_desde, vigencia_hasta, headcount, tarifa_convenida,
            incluye_desayuno, incluye_almuerzo, incluye_cena, condicion_tributaria
       from contrato_empresa where empresa_id = ? order by vigencia_desde desc`,
    [empresaIdSeleccionada ?? ""]
  );

  const { data: empresasInfo } = useQuery<{ id: string; razon_social: string }>(
    "select id, razon_social from empresa where id = ?",
    [empresaIdSeleccionada ?? ""]
  );

  function handleSeleccionarEmpresa(
    empresaId: string,
    contratoId?: string,
    tabInicial: SubTabContrato = "nomina"
  ) {
    setEmpresaIdSeleccionada(empresaId);
    setContratoIdSeleccionado(contratoId ?? null);
    setSubTab(tabInicial);
    setMostrarDetalleContrato(false);
    setVista("detalle_contrato");
  }

  function handleNuevoContrato(empresaId: string) {
    setEmpresaIdSeleccionada(empresaId);
    setVista("nuevo_contrato");
  }

  function handleContratoCreado(contratoId: string, empresaId?: string) {
    if (empresaId) setEmpresaIdSeleccionada(empresaId);
    setContratoIdSeleccionado(contratoId);
    setVista("detalle_contrato");
    setSubTab("nomina");
  }

  if (vista === "nuevo_contrato") {
    return (
      <ContratoScreen
        usuarioId={usuarioId}
        empresaIdInicial={empresaIdSeleccionada ?? ""}
        onContratoCreado={handleContratoCreado}
        onVolver={() => setVista("lista")}
      />
    );
  }

  if (vista === "detalle_contrato" && empresaIdSeleccionada) {
    if (isLoading) {
      return (
        <div className="ui-operativa mx-auto flex w-full max-w-4xl justify-center py-12">
          <div className="h-8 w-8 motion-safe:animate-spin rounded-full border-4 border-brand-terracotta border-t-transparent" />
        </div>
      );
    }

    const hoyIso = fechaHoySantiago();
    const contratoActivo = contratoIdSeleccionado
      ? (contratos?.find((c) => c.id === contratoIdSeleccionado) ?? contratos?.[0])
      : (contratos?.find((c) => c.vigencia_desde <= hoyIso && (!c.vigencia_hasta || c.vigencia_hasta >= hoyIso)) ?? contratos?.[0]);

    const razonSocialEmpresa = empresasInfo?.[0]?.razon_social;

    return (
      <div className="ui-operativa mx-auto flex w-full max-w-4xl flex-col gap-3">
        {/* Cabecera unificada: Volver + Nombre + resumen del contrato expandible */}
        <div className="rounded-2xl border border-brand-border/80 bg-brand-card p-3.5 sm:p-4 shadow-card space-y-3">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setVista("lista");
                  setEmpresaIdSeleccionada(null);
                  setContratoIdSeleccionado(null);
                  setMostrarDetalleContrato(false);
                }}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-brand-border bg-brand-sand/60 hover:bg-brand-sand px-3.5 py-2 text-sm font-bold text-brand-ink transition active:scale-95"
              >
                <IconChevronLeft className="h-4 w-4 text-brand-terracotta-deep" />
                <span>Empresas</span>
              </button>

              {razonSocialEmpresa && (
                <h2 className="font-display font-black text-brand-ink text-lg sm:text-xl leading-tight break-words">
                  {razonSocialEmpresa}
                </h2>
              )}
            </div>
          </div>

          {contratoActivo && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-border/50 pt-2.5">
              <p className="text-sm font-bold text-brand-ink">
                <span>{contratoActivo.headcount} personas</span>
                {contratoActivo.tarifa_convenida != null && (
                  <>
                    <span className="text-brand-muted"> · </span>
                    <span className="text-brand-terracotta-deep">
                      ${contratoActivo.tarifa_convenida.toLocaleString("es-CL")}/día
                    </span>
                  </>
                )}
              </p>

              <button
                type="button"
                aria-expanded={mostrarDetalleContrato}
                onClick={() => setMostrarDetalleContrato((v) => !v)}
                className="min-h-10 rounded-xl border border-brand-border bg-white px-3.5 py-1.5 text-xs sm:text-sm font-bold text-brand-ink hover:bg-brand-sand/50 active:scale-95 transition"
              >
                {mostrarDetalleContrato ? "Ocultar contrato ▲" : "Ver contrato ▼"}
              </button>
            </div>
          )}

          {/* Panel expandible: selector de contratos anteriores, detalle económico y ajuste de personas */}
          {contratoActivo && mostrarDetalleContrato && (
            <div className="space-y-3 border-t border-brand-border/60 pt-3">
              {contratos && contratos.length > 1 && (
                <div>
                  <label
                    htmlFor="selector-contrato-empresa"
                    className="block text-xs font-bold text-brand-muted mb-1"
                  >
                    Contrato seleccionado ({contratos.length} registrados):
                  </label>
                  <select
                    id="selector-contrato-empresa"
                    aria-label="Contrato de la empresa"
                    value={contratoActivo.id}
                    onChange={(e) => setContratoIdSeleccionado(e.target.value)}
                    className="w-full min-h-11 rounded-xl border border-brand-border bg-white px-3 py-2 text-sm font-bold text-brand-ink focus:border-brand-terracotta focus:outline-none"
                  >
                    {contratos.map((c) => {
                      const esVigente =
                        c.vigencia_desde <= hoyIso &&
                        (!c.vigencia_hasta || c.vigencia_hasta >= hoyIso);
                      const estadoTag = esVigente
                        ? "🟢 Activo"
                        : c.vigencia_hasta && c.vigencia_hasta < hoyIso
                        ? "⚪ Finalizado"
                        : "🟡 Futuro";
                      return (
                        <option key={c.id} value={c.id}>
                          {estadoTag} · {c.vigencia_desde}
                          {c.vigencia_hasta ? ` al ${c.vigencia_hasta}` : ""} ({c.headcount} pers.)
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {contratoActivo.tarifa_convenida != null && (
                <>
                  <EstimacionContratoCard
                    headcount={contratoActivo.headcount}
                    tarifaConvenida={contratoActivo.tarifa_convenida}
                    vigenciaDesde={contratoActivo.vigencia_desde}
                    vigenciaHasta={contratoActivo.vigencia_hasta}
                    servicios={{
                      desayuno: Boolean(contratoActivo.incluye_desayuno),
                      almuerzo: Boolean(contratoActivo.incluye_almuerzo),
                      cena: Boolean(contratoActivo.incluye_cena)
                    }}
                    condicionTributaria={contratoActivo.condicion_tributaria}
                    estimacion={calcularEstimacionContrato({
                      headcount: contratoActivo.headcount,
                      tarifaConvenida: contratoActivo.tarifa_convenida,
                      vigenciaDesde: contratoActivo.vigencia_desde,
                      vigenciaHasta: contratoActivo.vigencia_hasta
                    })}
                  />

                  <button
                    type="button"
                    onClick={() => setAjustando(true)}
                    className="w-full sm:w-auto min-h-11 rounded-xl border border-brand-terracotta/40 bg-white px-4 py-2 text-sm font-bold text-brand-terracotta-deep hover:bg-brand-sand/40 active:scale-95 transition"
                  >
                    Cambiar cantidad de personas del contrato
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {contratoActivo ? (
          <div className="space-y-3">
            {ajustando && contratoActivo.tarifa_convenida != null && (
              <AjustarCantidadContratoDialogo
                usuarioId={usuarioId}
                contrato={{
                  id: contratoActivo.id,
                  headcount: contratoActivo.headcount,
                  tarifa_convenida: contratoActivo.tarifa_convenida,
                  vigencia_desde: contratoActivo.vigencia_desde,
                  vigencia_hasta: contratoActivo.vigencia_hasta
                }}
                onCerrar={() => setAjustando(false)}
                onAjustado={(contratoNuevoId) => {
                  setAjustando(false);
                  setContratoIdSeleccionado(contratoNuevoId);
                }}
              />
            )}

            {/* 3 Pestañas grandes y muy claras (ícono + texto legible en celular) */}
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-brand-border/80 bg-brand-sand/50 p-1.5 shadow-2xs">
              <button
                type="button"
                onClick={() => setSubTab("nomina")}
                className={`flex min-h-14 flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 rounded-xl px-2 py-2 text-xs sm:text-sm font-black transition-all ${
                  subTab === "nomina"
                    ? "bg-brand-terracotta-deep text-white shadow-sm"
                    : "text-brand-ink/80 hover:bg-white/60"
                }`}
              >
                <IconUsers className="h-5 w-5 shrink-0" />
                <span>Personas</span>
              </button>

              <button
                type="button"
                onClick={() => setSubTab("conciliacion")}
                className={`flex min-h-14 flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 rounded-xl px-2 py-2 text-xs sm:text-sm font-black transition-all ${
                  subTab === "conciliacion"
                    ? "bg-brand-terracotta-deep text-white shadow-sm"
                    : "text-brand-ink/80 hover:bg-white/60"
                }`}
              >
                <IconClipboardCheck className="h-5 w-5 shrink-0" />
                <span>Cuadratura</span>
              </button>

              <button
                id="tour-empresa-tab-cierre"
                type="button"
                onClick={() => setSubTab("cierre")}
                className={`flex min-h-14 flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 rounded-xl px-2 py-2 text-xs sm:text-sm font-black transition-all ${
                  subTab === "cierre"
                    ? "bg-brand-terracotta-deep text-white shadow-sm"
                    : "text-brand-ink/80 hover:bg-white/60"
                }`}
              >
                <IconFileText className="h-5 w-5 shrink-0" />
                <span>Cobro del mes</span>
              </button>
            </div>

            {subTab === "nomina" && (
              <NominaScreen
                empresaNombre={razonSocialEmpresa ?? undefined}
                usuarioId={usuarioId}
                contratoEmpresaId={contratoActivo.id}
              />
            )}

            {subTab === "conciliacion" && (
              <ConciliacionScreen
                usuarioId={usuarioId}
                contratoEmpresaId={contratoActivo.id}
                fechaInicial={fechaConciliacionInicial}
                onAbrirCierre={() => setSubTab("cierre")}
              />
            )}

            {subTab === "cierre" && (
              <CierreMensualModal
                contratoEmpresaId={contratoActivo.id}
                razonSocialEmpresa={razonSocialEmpresa || "Empresa Contratista"}
                onCerrar={() => setSubTab("conciliacion")}
                onIrAConciliacion={(fecha) => {
                  setFechaConciliacionInicial(fecha);
                  setSubTab("conciliacion");
                }}
              />
            )}
          </div>
        ) : (
          <div className="rounded-3xl border border-brand-border bg-brand-card p-8 text-center space-y-3">
            <p className="text-base font-bold text-brand-ink">
              Esta empresa todavía no tiene contrato.
            </p>
            <button
              type="button"
              onClick={() => handleNuevoContrato(empresaIdSeleccionada)}
              className="min-h-12 rounded-2xl bg-brand-terracotta-deep px-5 py-3 text-sm font-black text-white shadow-brand active:scale-95 transition"
            >
              Crear primer contrato
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <EmpresasScreen
      onSeleccionarEmpresa={handleSeleccionarEmpresa}
      onNuevoContrato={handleNuevoContrato}
    />
  );
}
