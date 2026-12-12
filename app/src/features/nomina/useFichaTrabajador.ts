import { useMemo } from "react";
import { useQuery } from "@powersync/react";
import { fechaSantiago, mesHoySantiago } from "../../lib/fechaNegocio";

export interface ConsumoTrabajadorRow {
  id: string;
  tipo_consumo: "desayuno" | "almuerzo" | "cena" | "colacion" | "cama_noche" | string;
  fecha_hora: string;
  producto_extra_nombre?: string | null;
}

export interface ConteoConsumos {
  desayuno: number;
  almuerzo: number;
  cena: number;
  colacion: number;
  cama_noche: number;
  totalComidas: number;
}

export interface DiaConsumoResumen {
  fechaYmd: string;
  items: Array<{ tipo: string; etiqueta: string }>;
}

export interface ResumenConsumosTrabajador {
  esteMes: ConteoConsumos;
  todoContrato: ConteoConsumos;
  historialDiario: DiaConsumoResumen[];
}

const ETIQUETA_TIPO: Record<string, string> = {
  desayuno: "Desayuno",
  almuerzo: "Almuerzo",
  cena: "Cena",
  colacion: "Colación",
  cama_noche: "Noche"
};

function crearConteoVacio(): ConteoConsumos {
  return {
    desayuno: 0,
    almuerzo: 0,
    cena: 0,
    colacion: 0,
    cama_noche: 0,
    totalComidas: 0
  };
}

function sumarTipo(conteo: ConteoConsumos, tipo: string) {
  if (tipo === "desayuno") {
    conteo.desayuno += 1;
    conteo.totalComidas += 1;
  } else if (tipo === "almuerzo") {
    conteo.almuerzo += 1;
    conteo.totalComidas += 1;
  } else if (tipo === "cena") {
    conteo.cena += 1;
    conteo.totalComidas += 1;
  } else if (tipo === "colacion") {
    conteo.colacion += 1;
    conteo.totalComidas += 1;
  } else if (tipo === "cama_noche") {
    conteo.cama_noche += 1;
  }
}

/**
 * Función pura que resume los consumos vigentes de un trabajador
 * separados entre el mes actual (America/Santiago) y todo el contrato,
 * más el historial agrupado por día en orden descendente.
 */
export function resumirConsumosTrabajador(
  consumos: ReadonlyArray<ConsumoTrabajadorRow>,
  mesActualYm: string = mesHoySantiago()
): ResumenConsumosTrabajador {
  const esteMes = crearConteoVacio();
  const todoContrato = crearConteoVacio();
  const porDia = new Map<string, Array<{ tipo: string; etiqueta: string }>>();

  for (const c of consumos) {
    let fechaYmd: string;
    try {
      fechaYmd = fechaSantiago(c.fecha_hora);
    } catch {
      fechaYmd = String(c.fecha_hora || "").slice(0, 10);
    }
    if (!fechaYmd) continue;

    sumarTipo(todoContrato, c.tipo_consumo);
    if (fechaYmd.startsWith(mesActualYm)) {
      sumarTipo(esteMes, c.tipo_consumo);
    }

    const etiquetaBase = ETIQUETA_TIPO[c.tipo_consumo] ?? c.tipo_consumo;
    const etiqueta =
      c.tipo_consumo === "colacion" && c.producto_extra_nombre
        ? `Colación (${c.producto_extra_nombre})`
        : etiquetaBase;

    const lista = porDia.get(fechaYmd) ?? [];
    lista.push({ tipo: c.tipo_consumo, etiqueta });
    porDia.set(fechaYmd, lista);
  }

  const historialDiario: DiaConsumoResumen[] = Array.from(porDia.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([fechaYmd, items]) => ({ fechaYmd, items }));

  return { esteMes, todoContrato, historialDiario };
}

export interface FichaTrabajadorDatos {
  id: string;
  nombre: string;
  rut: string | null;
  anonimizado_at: string | null;
  cama_id: string | null;
  habitacion_numero: number | null;
  habitacion_estado: string | null;
  cama_numero: number | null;
  contrato_empresa_id: string;
  empresa_razon_social: string | null;
  vigencia_desde: string | null;
  vigencia_hasta: string | null;
  headcount: number | null;
  tarifa_convenida: number | null;
  incluye_desayuno: number | null;
  incluye_almuerzo: number | null;
  incluye_cena: number | null;
  reserva_fecha_inicio: string | null;
  reserva_fecha_fin: string | null;
  alojado_ahora: number;
}

/**
 * Lee toda la ficha del trabajador offline desde SQLite local:
 * identidad, pieza/cama, estado de check-in, contrato y consumos vigentes.
 */
export function useFichaTrabajador(trabajadorId: string | null) {
  const mesActualYm = mesHoySantiago();

  const { data: infoRows, isLoading: cargandoInfo } = useQuery<FichaTrabajadorDatos>(
    trabajadorId
      ? `select t.id, t.nombre, t.rut, t.anonimizado_at, t.cama_id, t.contrato_empresa_id,
                h.numero as habitacion_numero,
                h.estado as habitacion_estado,
                c.numero as cama_numero,
                e.razon_social as empresa_razon_social,
                ce.vigencia_desde, ce.vigencia_hasta, ce.headcount, ce.tarifa_convenida,
                ce.incluye_desayuno, ce.incluye_almuerzo, ce.incluye_cena,
                (select r.fecha_inicio from reserva r
                  where r.trabajador_id = t.id and r.estado = 'confirmada'
                  order by r.fecha_inicio desc limit 1) as reserva_fecha_inicio,
                (select r.fecha_fin from reserva r
                  where r.trabajador_id = t.id and r.estado = 'confirmada'
                  order by r.fecha_inicio desc limit 1) as reserva_fecha_fin,
                exists(
                  select 1 from reserva r
                  join checkin ci on ci.reserva_id = r.id
                  left join checkout co on co.checkin_id = ci.id
                  where r.trabajador_id = t.id and co.checkin_id is null
                ) as alojado_ahora
           from trabajador t
           left join cama c on c.id = t.cama_id
           left join habitacion h on h.id = c.habitacion_id
           left join contrato_empresa ce on ce.id = t.contrato_empresa_id
           left join empresa e on e.id = ce.empresa_id
          where t.id = ?`
      : "select null as id where 1 = 0",
    trabajadorId ? [trabajadorId] : []
  );

  const { data: consumosRows, isLoading: cargandoConsumos } = useQuery<ConsumoTrabajadorRow>(
    trabajadorId
      ? `select c.id, c.tipo_consumo, c.fecha_hora, pe.nombre as producto_extra_nombre
           from consumo c
           left join producto_extra pe on pe.id = c.producto_extra_id
          where c.trabajador_id = ?
            and c.id not in (
              select consumo_corregido_id from consumo where consumo_corregido_id is not null
            )
          order by c.fecha_hora desc`
      : "select null as id where 1 = 0",
    trabajadorId ? [trabajadorId] : []
  );

  const resumenConsumos = useMemo(
    () => resumirConsumosTrabajador(consumosRows ?? [], mesActualYm),
    [consumosRows, mesActualYm]
  );

  return {
    ficha: trabajadorId ? (infoRows?.[0] ?? null) : null,
    resumenConsumos,
    cargando: Boolean(trabajadorId) && (cargandoInfo || cargandoConsumos)
  };
}
