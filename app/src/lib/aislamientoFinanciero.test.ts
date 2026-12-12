import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Prueba automática BLOQUEANTE de aislamiento financiero en PowerSync.
 *
 * PowerSync replica con BYPASSRLS desde Postgres, así que
 * `infra/powersync/config.yaml` es la barrera real que garantiza que
 * precios, costos, márgenes y umbrales solo lleguen a cuentas activas
 * con rol `administradora`. Si alguien agrega por error cualquiera de
 * estas tablas al bucket operativo `operacion` o a un bucket sin filtro
 * `usuario.rol = 'administradora'` y `usuario.activa = true`, esta
 * prueba falla y bloquea el CI.
 */

interface BucketParsed {
  nombre: string;
  parameters: string;
  queries: string[];
}

function parsearBucketsPowerSync(yamlTexto: string): BucketParsed[] {
  const lineas = yamlTexto.split(/\r?\n/);
  const buckets: BucketParsed[] = [];
  let enBuckets = false;
  let actual: BucketParsed | null = null;

  for (const linea of lineas) {
    if (/^\s*bucket_definitions:\s*$/.test(linea)) {
      enBuckets = true;
      continue;
    }
    if (!enBuckets) continue;
    if (/^\s*#/.test(linea) || /^\s*$/.test(linea)) continue;

    // Nombre de bucket (6 espacios de indentación bajo bucket_definitions)
    const matchBucket = linea.match(/^ {6}([a-zA-Z0-9_]+):\s*$/);
    if (matchBucket) {
      if (actual) buckets.push(actual);
      actual = { nombre: matchBucket[1], parameters: "", queries: [] };
      continue;
    }

    if (!actual) continue;

    const matchParams = linea.match(/^ {8}parameters:\s*(.+)$/);
    if (matchParams) {
      actual.parameters = matchParams[1].trim();
      continue;
    }

    const matchQuery = linea.match(/^ {10}-\s*(.+)$/);
    if (matchQuery) {
      actual.queries.push(matchQuery[1].trim());
    }
  }

  if (actual) buckets.push(actual);
  return buckets;
}

describe("Aislamiento financiero (PowerSync sync_rules — BLOQUEANTE)", () => {
  const rutaConfig = resolve(__dirname, "../../../infra/powersync/config.yaml");
  const contenido = readFileSync(rutaConfig, "utf8");
  const buckets = parsearBucketsPowerSync(contenido);

  const TABLAS_EXCLUSIVAS_ADMIN = [
    "config_costos",
    "insumo_unidad_conversion",
    "compra_insumo",
    "insumo",
    "cierre_facturacion",
    "justificacion_descuadre",
    "auditoria_config_costos",
    "receta_version",
    "receta_item",
    "declaracion_sin_compras"
  ];

  it("parsea correctamente los buckets de infra/powersync/config.yaml y no quedan buckets del rol retirado", () => {
    expect(buckets.length).toBeGreaterThanOrEqual(5);
    expect(buckets.some((b) => b.nombre === "operacion")).toBe(true);
    expect(buckets.some((b) => b.nombre === "costos_insumos")).toBe(true);
    expect(buckets.some((b) => /encargada/i.test(b.nombre) || /'encargada'/i.test(b.parameters))).toBe(false);
  });

  it("el bucket operativo 'operacion' y los buckets sin filtro de rol NO replican ninguna tabla de costos ni umbrales", () => {
    const bucketsSinFiltroAdmin = buckets.filter(
      (b) => !/usuario\.rol\s*=\s*'administradora'/i.test(b.parameters)
    );

    expect(bucketsSinFiltroAdmin.length).toBeGreaterThan(0);

    for (const bucket of bucketsSinFiltroAdmin) {
      const sqlCombinado = bucket.queries.join("\n").toLowerCase();
      for (const tabla of TABLAS_EXCLUSIVAS_ADMIN) {
        const regexTabla = new RegExp(`\\bfrom\\s+${tabla}\\b`, "i");
        expect(
          regexTabla.test(sqlCombinado),
          `BLOQUEANTE: la tabla "${tabla}" apareció en el bucket "${bucket.nombre}" sin filtro de rol administradora`
        ).toBe(false);
      }

      // Tampoco debe replicar tarifa_convenida ni columnas de costo
      expect(sqlCombinado).not.toMatch(/\btarifa_convenida\b/i);
      expect(sqlCombinado).not.toMatch(/\bcosto_promedio\b/i);
      expect(sqlCombinado).not.toMatch(/\bmargen_objetivo_pct\b/i);
    }
  });

  it("las tablas de costos, config_costos y recetas viven SOLO en buckets filtrados por rol = 'administradora' y cuenta activa", () => {
    const tablasReplicadasAdmin = [
      "config_costos",
      "insumo_unidad_conversion",
      "compra_insumo",
      "insumo",
      "receta_version",
      "receta_item"
    ];

    for (const tabla of tablasReplicadasAdmin) {
      const bucketsConTabla = buckets.filter((b) =>
        b.queries.some((q) => new RegExp(`\\bfrom\\s+${tabla}\\b`, "i").test(q))
      );
      expect(bucketsConTabla.length).toBe(1);
      expect(bucketsConTabla[0].parameters).toMatch(/usuario\.rol\s*=\s*'administradora'/i);
      expect(bucketsConTabla[0].parameters).toMatch(/usuario\.activa\s*=\s*true/i);
    }
  });
});
