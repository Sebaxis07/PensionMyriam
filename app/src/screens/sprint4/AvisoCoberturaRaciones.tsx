import { useMargenProyectado } from "../../features/costos/useMargenProyectado";
import { IconAlertTriangle } from "../../components/Icons";

interface AvisoCoberturaRacionesProps {
  /**
   * Prop opcional para pruebas unitarias (permite inyectar datos sin montar PowerSync).
   * En producción se omite y el componente lee directamente desde `useMargenProyectado()`.
   */
  datosPrueba?: {
    racionesCompradas: number;
    hayDescuadreStock: boolean;
    coberturaDias: number | null;
  };
}

/**
 * Sección 6 del contrato EP-04: aviso de EP-04 que se muestra en el módulo de consumos.
 * Prohibido mostrar cifras de dinero, costo por ración o margen.
 *
 * Resguardo de replicación: en `infra/powersync/config.yaml` el bucket
 * `costos_insumos` solo replica `compra_insumo` a la Administradora, por lo que
 * en un celular sin compras registradas `racionesCompradas` es 0 mientras no exista un
 * bucket no monetario. Exigir `racionesCompradas > 0` evita falsas alarmas
 * permanentes cuando la tabla local está vacía.
 */
export function debeMostrarAvisoCoberturaRaciones(datos: {
  racionesCompradas: number;
  hayDescuadreStock: boolean;
  coberturaDias: number | null;
}): boolean {
  if (datos.racionesCompradas <= 0) return false;
  return datos.hayDescuadreStock || (datos.coberturaDias !== null && datos.coberturaDias < 3);
}

function AvisoCoberturaRacionesContenido({
  racionesCompradas,
  hayDescuadreStock,
  coberturaDias
}: {
  racionesCompradas: number;
  hayDescuadreStock: boolean;
  coberturaDias: number | null;
}) {
  if (!debeMostrarAvisoCoberturaRaciones({ racionesCompradas, hayDescuadreStock, coberturaDias })) {
    return null;
  }

  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-2xl border border-orange-300 bg-orange-50 px-4 py-3 text-sm font-bold text-orange-950 shadow-sm"
    >
      <IconAlertTriangle className="h-5 w-5 shrink-0 text-orange-700" />
      <span>Queda poca mercadería según lo anotado. Avísale a María.</span>
    </div>
  );
}

function AvisoCoberturaRacionesConectado() {
  const m = useMargenProyectado();
  return (
    <AvisoCoberturaRacionesContenido
      racionesCompradas={m.racionesCompradas}
      hayDescuadreStock={m.hayDescuadreStock}
      coberturaDias={m.coberturaDias}
    />
  );
}

export function AvisoCoberturaRaciones({ datosPrueba }: AvisoCoberturaRacionesProps) {
  if (datosPrueba) {
    return <AvisoCoberturaRacionesContenido {...datosPrueba} />;
  }
  return <AvisoCoberturaRacionesConectado />;
}
