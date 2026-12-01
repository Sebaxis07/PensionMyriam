import { useMemo } from "react";
import { useQuery } from "@powersync/react";
import { powersync } from "../../lib/powersync";
import { nuevoUuidIdempotente } from "../../lib/idempotencia";
import { fechaHoySantiago, sumarDiasYMD } from "../../lib/fechaNegocio";
import {
  MenuDiaRow,
  PlatoRow,
  RecetaItemRow,
  RecetaVersionRow,
  TipoComida,
  TIPOS_COMIDA,
  resolverMenuDelDia,
  resolverRecetaVigente,
  validarVigenteDesde
} from "./recetas";

export function usePlatos(): PlatoRow[] {
  const { data } = useQuery<PlatoRow>(
    "select id, nombre, tipo_comida, activo, es_estandar, creado_por, uuid_idempotente, created_at from plato order by tipo_comida asc, nombre asc"
  );
  return data ?? [];
}

export function useRecetasVersiones(): RecetaVersionRow[] {
  const { data } = useQuery<RecetaVersionRow>(
    "select id, plato_id, vigente_desde, creado_por, uuid_idempotente, created_at from receta_version order by vigente_desde desc, created_at desc"
  );
  return data ?? [];
}

export function useRecetaItems(): RecetaItemRow[] {
  const { data } = useQuery<RecetaItemRow>(
    "select id, version_id, insumo_id, cantidad_neta, merma_pct, uuid_idempotente from receta_item"
  );
  return data ?? [];
}

export function useMenuDiaRango(desdeYmd: string, hastaYmd: string): MenuDiaRow[] {
  const { data } = useQuery<MenuDiaRow>(
    `select id, fecha, tipo_comida, plato_id, registrado_por, uuid_idempotente, created_at
       from menu_dia
      where fecha >= ? and fecha <= ?
      order by fecha desc, created_at desc`,
    [desdeYmd, hastaYmd]
  );
  return data ?? [];
}

export function useMenuHoyYAyer() {
  const hoy = useMemo(() => fechaHoySantiago(), []);
  const ayer = useMemo(() => sumarDiasYMD(hoy, -1), [hoy]);
  const registros = useMenuDiaRango(ayer, hoy);
  return { hoy, ayer, registros };
}

export interface CrearPlatoParams {
  nombre: string;
  tipoComida: TipoComida;
  esEstandar?: boolean;
  creadoPor: string;
}

export async function crearPlato(params: CrearPlatoParams): Promise<string> {
  const nombreLimpio = params.nombre.trim();
  if (!nombreLimpio) throw new Error("Escribe el nombre del plato.");

  const id = crypto.randomUUID();
  const ahora = new Date().toISOString();

  await powersync.writeTransaction(async (tx) => {
    if (params.esEstandar) {
      await tx.execute(
        "update plato set es_estandar = 0 where tipo_comida = ? and es_estandar = 1",
        [params.tipoComida]
      );
    }
    await tx.execute(
      `insert into plato (id, nombre, tipo_comida, activo, es_estandar, creado_por, uuid_idempotente, created_at)
       values (?, ?, ?, 1, ?, ?, ?, ?)`,
      [
        id,
        nombreLimpio,
        params.tipoComida,
        params.esEstandar ? 1 : 0,
        params.creadoPor,
        nuevoUuidIdempotente(),
        ahora
      ]
    );
  });

  return id;
}

export async function cambiarEstadoPlato(platoId: string, activo: boolean): Promise<void> {
  await powersync.execute(
    "update plato set activo = ?, es_estandar = case when ? = 0 then 0 else es_estandar end where id = ?",
    [activo ? 1 : 0, activo ? 1 : 0, platoId]
  );
}

/**
 * Marca (o desmarca) un plato como el estándar de su tipo de comida en
 * una sola transacción local. Si otro celular hizo lo mismo sin conexión
 * y el servidor rechaza por el índice único parcial, connector.ts lo
 * maneja sin trabar la cola ps_crud.
 */
export async function marcarPlatoEstandar(
  platoId: string,
  tipoComida: TipoComida,
  esEstandar: boolean
): Promise<void> {
  await powersync.writeTransaction(async (tx) => {
    if (esEstandar) {
      await tx.execute(
        "update plato set es_estandar = 0 where tipo_comida = ? and es_estandar = 1 and id <> ?",
        [tipoComida, platoId]
      );
      await tx.execute("update plato set es_estandar = 1, activo = 1 where id = ?", [platoId]);
    } else {
      await tx.execute("update plato set es_estandar = 0 where id = ?", [platoId]);
    }
  });
}

export interface ItemRecetaInput {
  insumoId: string;
  cantidadNeta: number;
  mermaPct: number;
}

/**
 * Crea una nueva versión inmutable de receta (`receta_version` + `receta_item`)
 * en una sola transacción. Nunca edita versiones anteriores.
 */
export async function guardarNuevaVersionReceta(params: {
  platoId: string;
  vigenteDesde: string;
  creadoPor: string;
  items: ItemRecetaInput[];
}): Promise<string> {
  const hoy = fechaHoySantiago();
  const errorFecha = validarVigenteDesde(params.vigenteDesde, hoy);
  if (errorFecha) throw new Error(errorFecha);

  if (params.items.length === 0) {
    throw new Error("Agrega al menos un ingrediente a la receta.");
  }

  for (const it of params.items) {
    if (!Number.isFinite(it.cantidadNeta) || it.cantidadNeta <= 0) {
      throw new Error("Cada ingrediente debe tener una cantidad mayor a 0.");
    }
    if (!Number.isFinite(it.mermaPct) || it.mermaPct < 0 || it.mermaPct >= 100) {
      throw new Error("La merma debe estar entre 0% y 99%.");
    }
  }

  const versionId = crypto.randomUUID();
  const ahora = new Date().toISOString();

  await powersync.writeTransaction(async (tx) => {
    await tx.execute(
      `insert into receta_version (id, plato_id, vigente_desde, creado_por, uuid_idempotente, created_at)
       values (?, ?, ?, ?, ?, ?)`,
      [versionId, params.platoId, params.vigenteDesde, params.creadoPor, nuevoUuidIdempotente(), ahora]
    );

    for (const it of params.items) {
      await tx.execute(
        `insert into receta_item (id, version_id, insumo_id, cantidad_neta, merma_pct, uuid_idempotente)
         values (?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          versionId,
          it.insumoId,
          it.cantidadNeta,
          it.mermaPct,
          nuevoUuidIdempotente()
        ]
      );
    }
  });

  return versionId;
}

/** Duplica un plato junto con su receta vigente (si tiene) en una sola transacción. */
export async function duplicarPlatoConReceta(params: {
  platoOrigen: PlatoRow;
  versiones: ReadonlyArray<RecetaVersionRow>;
  todosItems: ReadonlyArray<RecetaItemRow>;
  creadoPor: string;
}): Promise<string> {
  const hoy = fechaHoySantiago();
  const ahora = new Date().toISOString();
  const nuevoPlatoId = crypto.randomUUID();
  const nombreCopia = `${params.platoOrigen.nombre} (copia)`;
  const versionVigente = resolverRecetaVigente(params.versiones, params.platoOrigen.id, hoy);
  const itemsOrigen = versionVigente
    ? params.todosItems.filter((it) => it.version_id === versionVigente.id)
    : [];

  await powersync.writeTransaction(async (tx) => {
    await tx.execute(
      `insert into plato (id, nombre, tipo_comida, activo, es_estandar, creado_por, uuid_idempotente, created_at)
       values (?, ?, ?, 1, 0, ?, ?, ?)`,
      [
        nuevoPlatoId,
        nombreCopia,
        params.platoOrigen.tipo_comida,
        params.creadoPor,
        nuevoUuidIdempotente(),
        ahora
      ]
    );

    if (itemsOrigen.length > 0) {
      const nuevaVersionId = crypto.randomUUID();
      await tx.execute(
        `insert into receta_version (id, plato_id, vigente_desde, creado_por, uuid_idempotente, created_at)
         values (?, ?, ?, ?, ?, ?)`,
        [nuevaVersionId, nuevoPlatoId, hoy, params.creadoPor, nuevoUuidIdempotente(), ahora]
      );
      for (const it of itemsOrigen) {
        await tx.execute(
          `insert into receta_item (id, version_id, insumo_id, cantidad_neta, merma_pct, uuid_idempotente)
           values (?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            nuevaVersionId,
            it.insumo_id,
            it.cantidad_neta,
            it.merma_pct,
            nuevoUuidIdempotente()
          ]
        );
      }
    }
  });

  return nuevoPlatoId;
}

/**
 * Registra la elección del menú del día.
 * `fecha` (America/Santiago) y `created_at` (ISO UTC del toque) se calculan
 * en el celular en este instante y se envían explícitos en el INSERT para
 * que dos celulares offline converjan por hora real del toque.
 */
export async function seleccionarMenuDia(params: {
  tipoComida: TipoComida;
  platoId: string;
  registradoPor: string;
  fecha?: string;
}): Promise<string> {
  const id = crypto.randomUUID();
  const fechaLocal = params.fecha ?? fechaHoySantiago();
  const horaToque = new Date().toISOString();

  await powersync.execute(
    `insert into menu_dia (id, fecha, tipo_comida, plato_id, registrado_por, uuid_idempotente, created_at)
     values (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      fechaLocal,
      params.tipoComida,
      params.platoId,
      params.registradoPor,
      nuevoUuidIdempotente(),
      horaToque
    ]
  );

  return id;
}

/** Copia en una sola transacción el menú elegido ayer hacia hoy. */
export async function repetirMenuDeAyer(params: {
  registros: ReadonlyArray<MenuDiaRow>;
  hoyYmd: string;
  ayerYmd: string;
  registradoPor: string;
}): Promise<number> {
  const eleccionesAyer: Array<{ tipo: TipoComida; platoId: string }> = [];

  for (const tipo of TIPOS_COMIDA) {
    const ganadorAyer = resolverMenuDelDia(params.registros, params.ayerYmd, tipo);
    if (ganadorAyer) {
      eleccionesAyer.push({ tipo, platoId: ganadorAyer.plato_id });
    }
  }

  if (eleccionesAyer.length === 0) return 0;

  const horaToque = new Date().toISOString();

  await powersync.writeTransaction(async (tx) => {
    for (const el of eleccionesAyer) {
      await tx.execute(
        `insert into menu_dia (id, fecha, tipo_comida, plato_id, registrado_por, uuid_idempotente, created_at)
         values (?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          params.hoyYmd,
          el.tipo,
          el.platoId,
          params.registradoPor,
          nuevoUuidIdempotente(),
          horaToque
        ]
      );
    }
  });

  return eleccionesAyer.length;
}
