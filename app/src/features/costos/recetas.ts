/**
 * Fase 2 (v2) — Lógica pura de platos, recetas versionadas y menú del día.
 * Sin React ni PowerSync para poder probar convergencia offline y
 * versionado histórico con pruebas unitarias deterministas.
 */

import type { InsumoRow } from "./types";

export const TIPOS_COMIDA = ["desayuno", "almuerzo", "cena", "colacion"] as const;
export type TipoComida = (typeof TIPOS_COMIDA)[number];

export const ETIQUETA_TIPO_COMIDA: Record<TipoComida, string> = {
  desayuno: "Desayuno",
  almuerzo: "Almuerzo",
  cena: "Cena",
  colacion: "Colación"
};

export interface PlatoRow {
  id: string;
  nombre: string;
  tipo_comida: TipoComida;
  activo: number | boolean;
  es_estandar: number | boolean;
  creado_por: string;
  uuid_idempotente: string;
  created_at: string;
}

export interface RecetaVersionRow {
  id: string;
  plato_id: string;
  vigente_desde: string; // YYYY-MM-DD
  creado_por: string;
  uuid_idempotente: string;
  created_at: string;
}

export interface RecetaItemRow {
  id: string;
  version_id: string;
  insumo_id: string;
  cantidad_neta: number;
  merma_pct: number;
  uuid_idempotente: string;
}

export interface MenuDiaRow {
  id: string;
  fecha: string; // YYYY-MM-DD (America/Santiago en el momento del toque)
  tipo_comida: TipoComida;
  plato_id: string;
  registrado_por: string;
  uuid_idempotente: string;
  created_at: string; // ISO UTC del celular en el momento del toque
}

export function esActivo(val: number | boolean | null | undefined): boolean {
  return val === true || Number(val) === 1;
}

/**
 * Cantidad bruta por ración considerando merma % de limpieza/cocción:
 *   cantidad_bruta = cantidad_neta / (1 - merma_pct / 100)
 */
export function calcularCantidadBruta(cantidadNeta: number, mermaPct: number = 0): number {
  if (!Number.isFinite(cantidadNeta) || cantidadNeta <= 0) return 0;
  const merma = Number.isFinite(mermaPct) ? Math.max(0, Math.min(99.99, mermaPct)) : 0;
  const bruta = cantidadNeta / (1 - merma / 100);
  return Math.round(bruta * 10000) / 10000;
}

/**
 * Valida la fecha "Aplicar desde" (`vigente_desde`):
 * acepta hoy o fechas pasadas (para cubrir consumos ya registrados)
 * y rechaza fechas futuras.
 */
export function validarVigenteDesde(vigenteDesde: string, hoySantiagoYmd: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vigenteDesde)) {
    return "Elige una fecha válida para aplicar la receta.";
  }
  if (vigenteDesde > hoySantiagoYmd) {
    return "La fecha 'Aplicar desde' no puede ser futura. Usa hoy o una fecha anterior.";
  }
  return null;
}

function compararTimestampDesc(aTs: string, bTs: string): number {
  const aMs = Date.parse(aTs);
  const bMs = Date.parse(bTs);
  if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) {
    return bMs - aMs;
  }
  return bTs.localeCompare(aTs);
}

/**
 * Devuelve la versión de receta vigente para un plato en una fecha dada:
 * la versión con `vigente_desde <= fechaYmd` más reciente.
 * Si hay dos versiones con el mismo `vigente_desde`, gana la de `created_at`
 * más reciente y desempata por `uuid_idempotente` descendente.
 */
export function resolverRecetaVigente(
  versiones: ReadonlyArray<RecetaVersionRow>,
  platoId: string,
  fechaYmd: string
): RecetaVersionRow | null {
  const candidatas = versiones.filter(
    (v) => v.plato_id === platoId && v.vigente_desde <= fechaYmd
  );
  if (candidatas.length === 0) return null;

  candidatas.sort((a, b) => {
    if (a.vigente_desde !== b.vigente_desde) {
      return b.vigente_desde.localeCompare(a.vigente_desde);
    }
    const cmpTs = compararTimestampDesc(a.created_at, b.created_at);
    if (cmpTs !== 0) return cmpTs;
    return b.uuid_idempotente.localeCompare(a.uuid_idempotente);
  });

  return candidatas[0];
}

/**
 * Resuelve el registro ganador de `menu_dia` para `(fechaYmd, tipoComida)`:
 * gana la elección más reciente por hora del toque (`created_at` del celular),
 * con desempate determinista por `uuid_idempotente` descendente.
 *
 * Es independiente del orden en que las filas lleguen al sincronizar.
 */
export function resolverMenuDelDia(
  registros: ReadonlyArray<MenuDiaRow>,
  fechaYmd: string,
  tipoComida: TipoComida
): MenuDiaRow | null {
  const candidatos = registros.filter(
    (m) => m.fecha === fechaYmd && m.tipo_comida === tipoComida
  );
  if (candidatos.length === 0) return null;

  candidatos.sort((a, b) => {
    const cmpTs = compararTimestampDesc(a.created_at, b.created_at);
    if (cmpTs !== 0) return cmpTs;
    return b.uuid_idempotente.localeCompare(a.uuid_idempotente);
  });

  return candidatos[0];
}

export interface PlatoEfectivo {
  plato: PlatoRow;
  origen: "menu_dia" | "estandar";
}

/**
 * Determina qué plato aplica para `(fechaYmd, tipoComida)`:
 *   1. El elegido en `menu_dia` (si el plato existe).
 *   2. Si no se eligió menú, el plato estándar activo de ese tipo.
 *   3. Si tampoco hay estándar, devuelve null (cae a Capa A).
 */
export function resolverPlatoEfectivo(
  registrosMenu: ReadonlyArray<MenuDiaRow>,
  platos: ReadonlyArray<PlatoRow>,
  fechaYmd: string,
  tipoComida: TipoComida
): PlatoEfectivo | null {
  const porId = new Map(platos.map((p) => [p.id, p]));
  const elegido = resolverMenuDelDia(registrosMenu, fechaYmd, tipoComida);
  if (elegido) {
    const plato = porId.get(elegido.plato_id);
    if (plato) return { plato, origen: "menu_dia" };
  }

  const estandar = platos.find(
    (p) => p.tipo_comida === tipoComida && esActivo(p.activo) && esActivo(p.es_estandar)
  );
  if (estandar) return { plato: estandar, origen: "estandar" };

  return null;
}

export interface DetalleCostoItemReceta {
  insumoId: string;
  nombreInsumo: string;
  cantidadNeta: number;
  mermaPct: number;
  cantidadBruta: number;
  costoUnitarioBase: number;
  subtotal: number;
  sinPrecio: boolean;
}

export interface CostoRecetaCalculado {
  costoPorRacion: number;
  incompleto: boolean;
  insumosSinPrecio: string[];
  detalle: DetalleCostoItemReceta[];
}

/**
 * Calcula el costo por ración de una receta usando el PMP vigente de cada
 * insumo (en `unidad_base`). Si algún insumo tiene `costo_promedio <= 0`
 * o no existe en el catálogo, marca `incompleto = true` e informa cuáles faltan.
 */
export function calcularCostoReceta(
  items: ReadonlyArray<Pick<RecetaItemRow, "insumo_id" | "cantidad_neta" | "merma_pct">>,
  insumosPorId: ReadonlyMap<string, Pick<InsumoRow, "id" | "nombre" | "costo_promedio">>
): CostoRecetaCalculado {
  const detalle: DetalleCostoItemReceta[] = [];
  const insumosSinPrecio: string[] = [];
  let suma = 0;

  for (const item of items) {
    const insumo = insumosPorId.get(item.insumo_id);
    const nombre = insumo?.nombre ?? "Insumo desconocido";
    const pmp = Number(insumo?.costo_promedio ?? 0);
    const sinPrecio = !insumo || !Number.isFinite(pmp) || pmp <= 0;
    const bruta = calcularCantidadBruta(Number(item.cantidad_neta), Number(item.merma_pct || 0));
    const subtotal = sinPrecio ? 0 : bruta * pmp;

    if (sinPrecio) {
      insumosSinPrecio.push(nombre);
    } else {
      suma += subtotal;
    }

    detalle.push({
      insumoId: item.insumo_id,
      nombreInsumo: nombre,
      cantidadNeta: Number(item.cantidad_neta),
      mermaPct: Number(item.merma_pct || 0),
      cantidadBruta: bruta,
      costoUnitarioBase: pmp,
      subtotal: Math.round(subtotal),
      sinPrecio
    });
  }

  return {
    costoPorRacion: Math.round(suma),
    incompleto: insumosSinPrecio.length > 0,
    insumosSinPrecio,
    detalle
  };
}
