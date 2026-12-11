import { useQuery } from "@powersync/react";
import { useEffect, useState } from "react";
import { powersync } from "../lib/powersync";
import { IconAlertTriangle, IconRefresh, IconWifiOff } from "./Icons";
import { useConexionInterfaz } from "./useConexionInterfaz";
import { useEstadoSesionSync } from "../features/sync/estadoSesionSync";

/**
 * HU-27/28/29: la usuaria nunca debe ver un error de red — solo un
 * indicador simple de si hay operaciones esperando salir. Se actualiza
 * con el propio stream de estado de PowerSync, sin polling manual.
 *
 * P-05 (cierre de entrega). Antes el aviso dependía solo de
 * `powersync.currentStatus.connected`. La auditoría del 30 de noviembre
 * midió que, al cortar la red, ese estado no cambia: el indicador siguió
 * diciendo "Al día" durante 120 segundos y nunca mostró "Sin red"
 * (hallazgo B-05, evidencia en auditoria/logs/latencia-offline.log).
 * El socket abierto no se entera de que no hay señal hasta que vence su
 * propio tiempo de espera, y en Paposo la señal se corta por horas.
 *
 * Ahora el aviso se decide con dos señales a la vez: el evento `offline`
 * del navegador, que llega de inmediato, y el estado de PowerSync, que
 * cubre el caso contrario (hay red pero el servidor no responde). Basta
 * que una de las dos diga que no hay enlace para avisar.
 */
export function SyncStatusBadge({
  onClick,
  compact = false
}: {
  onClick?: () => void;
  compact?: boolean;
}) {
  const { data: resumenRechazos, isLoading: revisandoRechazos, error: errorRechazos } = useQuery<{ n: number }>(
    "select count(*) as n from operacion_rechazada where resuelta is null or resuelta = 0"
  );
  const { data: resumenAvisos } = useQuery<{ n: number }>(
    "select count(*) as n from aviso_conflicto where resuelto is null or resuelto = 0"
  );
  const cantidadRechazos = resumenRechazos?.[0]?.n ?? 0;
  const cantidadAvisos = resumenAvisos?.[0]?.n ?? 0;
  const redDelNavegador = useConexionInterfaz();
  const sesionBloqueada = useEstadoSesionSync();
  const [connected, setConnected] = useState(powersync.currentStatus?.connected ?? false);
  // Estado de presentación del SDK: no interviene en la cola ni en los reintentos.
  const [enviando, setEnviando] = useState(Boolean(powersync.currentStatus?.dataFlowStatus?.uploading));
  const [huboError, setHuboError] = useState(Boolean(
    powersync.currentStatus?.dataFlowStatus?.uploadError || powersync.currentStatus?.dataFlowStatus?.downloadError
  ));
  const [pendingCount, setPendingCount] = useState(
    powersync.currentStatus?.dataFlowStatus?.uploading ? 1 : 0
  );

  // HU-29: "uploading" solo es verdadero mientras PowerSync está subiendo
  // en este instante — hay ventanas (reconexión recién lograda, pausas
  // entre reintentos) donde la cola en ps_crud sigue teniendo filas sin
  // que "uploading" esté activo, y el indicador mostraba "Sincronizado"
  // de forma engañosa. Se consulta la cola real, igual que ya hace
  // SyncStatusModal, en vez de depender solo de ese flag transitorio.
  useEffect(() => {
    async function actualizarPendientes() {
      try {
        const crud = await powersync.getAll<{ n: number }>("select count(*) as n from ps_crud");
        setPendingCount(crud[0]?.n ?? 0);
      } catch {
        setPendingCount(powersync.currentStatus?.dataFlowStatus?.uploading ? 1 : 0);
      }
    }

    actualizarPendientes();

    const unsubscribe = powersync.registerListener({
      statusChanged: (status) => {
        setConnected(status.connected);
        setEnviando(Boolean(status.dataFlowStatus?.uploading));
        setHuboError(Boolean(status.dataFlowStatus?.uploadError || status.dataFlowStatus?.downloadError));
        actualizarPendientes();
      }
    });
    return () => unsubscribe();
  }, []);

  // Hay enlace solo si el navegador ve red Y PowerSync está conectado.
  // Con una sola de las dos en falso ya se avisa, que es lo que protege
  // a la usuaria de creer que se está enviando algo que no sale.
  const hayEnlace = connected && redDelNavegador;

  const badgeContent = (() => {
    if (errorRechazos) {
      return <span className="inline-flex items-center gap-1.5 rounded-full border border-red-600/30 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-800"><IconAlertTriangle className="h-3.5 w-3.5 shrink-0" />Necesita atención · No se pudo revisar el estado</span>;
    }
    if (revisandoRechazos) {
      return <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-brand-card px-2.5 py-1 text-xs text-brand-ink"><IconRefresh className="h-3.5 w-3.5 motion-safe:animate-spin" />Revisando registros…</span>;
    }
    if (sesionBloqueada && pendingCount > 0) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/60 bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-950">
          <IconAlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-800" />
          <span>
            {compact
              ? `${pendingCount} sin enviar · Inicia sesión`
              : `Hay ${pendingCount} sin enviar · Vuelve a entrar con señal`}
          </span>
        </span>
      );
    }
    if (cantidadRechazos > 0) {
      return <span className="inline-flex items-center gap-1.5 rounded-full border border-red-600/30 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-800"><IconAlertTriangle className="h-3.5 w-3.5 shrink-0" /><span>{compact ? "Necesita atención" : `${cantidadRechazos} registro(s) necesitan revisión${hayEnlace ? "" : " · Sin conexión"}`}</span></span>;
    }
    if (cantidadAvisos > 0) {
      return <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/50 bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900"><IconAlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" /><span>{compact ? "Aviso" : `${cantidadAvisos} aviso(s) por revisar${hayEnlace ? "" : " · Sin conexión"}`}</span></span>;
    }
    if (!hayEnlace) {
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full border border-stone-400/40 bg-stone-200/90 text-stone-700 shadow-sm ${
          compact ? "px-2 py-1 text-xs font-bold" : "px-2.5 py-1 text-xs font-semibold"
        }`}>
          <IconWifiOff className="h-3.5 w-3.5 shrink-0 text-stone-600" />
          <span>{compact ? "Sin red" : pendingCount > 0 ? "Sin red · Cambios guardados en este celular" : "Sin red · Guardado local"}</span>
        </span>
      );
    }

    if (huboError) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-red-600/30 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-800">
          <IconAlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{compact ? "Revisar conexión" : "No se pudo actualizar · Revisa la conexión"}</span>
        </span>
      );
    }

    if (pendingCount > 0 || enviando) {
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-100/90 text-amber-900 shadow-sm ${
          compact ? "px-2 py-1 text-xs font-bold" : "px-2.5 py-1 text-xs font-semibold"
        }`}>
          <IconRefresh className={`h-3.5 w-3.5 shrink-0 text-amber-700 ${enviando ? "motion-safe:animate-spin" : ""}`} />
          <span>{enviando ? compact ? "Enviando…" : "Enviando pendientes…" : compact ? "Pendientes" : "Cambios pendientes de envío"}</span>
        </span>
      );
    }

    return (
      <span className={`inline-flex items-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-50/90 text-emerald-800 shadow-sm ${
        compact ? "px-2 py-1 text-xs font-bold" : "px-2.5 py-1 text-xs font-semibold"
      }`}>
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="absolute inline-flex h-full w-full motion-safe:animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
        </span>
        <span>{compact ? "Al día" : "Sincronizado"}</span>
      </span>
    );
  })();

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title="Toca para ver el estado detallado de sincronización y conectividad"
        aria-label={cantidadRechazos > 0 ? "Ver registros que necesitan atención" : cantidadAvisos > 0 ? "Ver avisos por revisar" : hayEnlace ? huboError ? "Ver problema de conexión" : pendingCount > 0 || enviando ? "Ver cambios pendientes de envío" : "Ver estado: registros al día" : "Ver estado: sin conexión, registros guardados en este celular"}
        className="ui-operativa inline-flex min-h-11 items-center transition-transform active:scale-95 focus:outline-none focus:ring-2 focus:ring-brand-terracotta/30 rounded-full cursor-pointer"
      >
        <span role="status" aria-live="polite">{badgeContent}</span>
      </button>
    );
  }

  return <span className="ui-operativa" role="status" aria-live="polite">{badgeContent}</span>;
}
