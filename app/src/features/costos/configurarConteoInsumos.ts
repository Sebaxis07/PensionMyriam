import { useMemo } from "react";
import { useQuery } from "@powersync/react";
import { powersync } from "../../lib/powersync";
import { mesHoySantiago } from "../../lib/fechaNegocio";

export interface ConteoInsumoConfigRow {
  id: string;
  insumo_id: string;
  nombre_visible: string;
  unidad_medida: string;
  orden: number;
  activo: number; // SQLite 0/1
  creado_por: string;
  created_at: string;
}

export interface SugerenciaConteoInsumo {
  insumoId: string;
  nombre: string;
  unidad: string;
  categoria: string;
  gastoMes: number;
}

const CATEGORIAS_COMIDA = new Set(["carnes", "verduras", "abarrotes"]);

/**
 * Hook exclusivo para la Administradora (Sección 10.3):
 * Lee la lista configurada en `conteo_insumo_config` y sugiere los 5 a 8
 * productos de mayor gasto de comida para armar un conteo cíclico corto.
 */
export function useConfigConteoInsumos() {
  const mesActual = useMemo(() => mesHoySantiago(), []);

  const { data: configurados } = useQuery<ConteoInsumoConfigRow>(
    `select id, insumo_id, nombre_visible, unidad_medida, orden, activo, creado_por, created_at
       from conteo_insumo_config
      order by activo desc, orden asc, nombre_visible asc`
  );

  const { data: insumosConGasto } = useQuery<{
    id: string;
    nombre: string;
    categoria: string;
    unidad_medida: string;
    gasto_mes: number;
  }>(
    `select i.id, i.nombre, i.categoria, i.unidad_medida,
            coalesce(sum(case when ci.fecha like ? then ci.monto_total else 0 end), 0) as gasto_mes
       from insumo i
       left join compra_insumo ci on ci.insumo_id = i.id
      group by i.id, i.nombre, i.categoria, i.unidad_medida
      order by gasto_mes desc, i.nombre asc`,
    [`${mesActual}%`]
  );

  return useMemo(() => {
    const lista = configurados ?? [];
    const activos = lista.filter((c) => Number(c.activo) === 1);
    const inactivos = lista.filter((c) => Number(c.activo) !== 1);
    const activosIds = new Set(activos.map((c) => c.insumo_id));

    const todosDisponibles: SugerenciaConteoInsumo[] = (insumosConGasto ?? [])
      .filter((i) => !activosIds.has(i.id))
      .map((i) => ({
        insumoId: i.id,
        nombre: i.nombre,
        unidad: i.unidad_medida,
        categoria: i.categoria,
        gastoMes: Number(i.gasto_mes ?? 0)
      }));

    // Sugerencias principales: prioriza alimentos y mayor gasto del mes (máx. 8).
    const sugeridos = [...todosDisponibles]
      .sort((a, b) => {
        const aComida = CATEGORIAS_COMIDA.has(a.categoria) ? 1 : 0;
        const bComida = CATEGORIAS_COMIDA.has(b.categoria) ? 1 : 0;
        if (aComida !== bComida) return bComida - aComida;
        if (b.gastoMes !== a.gastoMes) return b.gastoMes - a.gastoMes;
        return a.nombre.localeCompare(b.nombre, "es");
      })
      .slice(0, 8);

    const siguienteOrden =
      activos.length > 0 ? Math.max(...activos.map((a) => Number(a.orden ?? 0))) + 1 : 1;

    return {
      activos,
      inactivos,
      sugeridos,
      todosDisponibles,
      siguienteOrden
    };
  }, [configurados, insumosConGasto]);
}

/**
 * Agrega un insumo a `conteo_insumo_config` o lo reactiva si ya existía inactivo
 * (respeta el constraint UNIQUE(insumo_id) de la migración 0030).
 */
export async function agregarInsumoAConteo(
  usuarioId: string,
  params: {
    insumoId: string;
    nombreVisible: string;
    unidadMedida: string;
    orden?: number;
  }
): Promise<string> {
  const nombreLimpio = params.nombreVisible.trim();
  const unidadLimpia = params.unidadMedida.trim();
  if (!nombreLimpio) throw new Error("Falta el nombre visible del producto.");
  if (!unidadLimpia) throw new Error("Falta la unidad del producto.");

  const existente = await powersync.getOptional<{ id: string }>(
    "select id from conteo_insumo_config where insumo_id = ?",
    [params.insumoId]
  );

  if (existente) {
    await powersync.execute(
      "update conteo_insumo_config set activo = 1, nombre_visible = ?, orden = ? where id = ?",
      [nombreLimpio, params.orden ?? 0, existente.id]
    );
    return existente.id;
  }

  const id = crypto.randomUUID();
  await powersync.execute(
    `insert into conteo_insumo_config
       (id, insumo_id, nombre_visible, unidad_medida, orden, activo, creado_por, created_at)
     values (?, ?, ?, ?, ?, 1, ?, ?)`,
    [
      id,
      params.insumoId,
      nombreLimpio,
      unidadLimpia,
      params.orden ?? 0,
      usuarioId,
      new Date().toISOString()
    ]
  );
  return id;
}

export async function actualizarConteoInsumo(
  configId: string,
  cambios: {
    activo?: boolean;
    nombreVisible?: string;
    orden?: number;
  }
): Promise<void> {
  const sets: string[] = [];
  const params: Array<string | number> = [];

  if (cambios.activo !== undefined) {
    sets.push("activo = ?");
    params.push(cambios.activo ? 1 : 0);
  }
  if (cambios.nombreVisible !== undefined) {
    const limpio = cambios.nombreVisible.trim();
    if (!limpio) throw new Error("El nombre visible no puede quedar vacío.");
    sets.push("nombre_visible = ?");
    params.push(limpio);
  }
  if (cambios.orden !== undefined) {
    sets.push("orden = ?");
    params.push(cambios.orden);
  }

  if (sets.length === 0) return;
  params.push(configId);
  await powersync.execute(
    `update conteo_insumo_config set ${sets.join(", ")} where id = ?`,
    params
  );
}
