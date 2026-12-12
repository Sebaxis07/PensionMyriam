/**
 * Script de regresión e integración (Paquete A — A2):
 * Prueba el reenvío exacto (mismo id y mismo uuid_idempotente) contra PostgREST
 * y PostgreSQL LOCAL de desarrollo (`http://localhost:8080`, NUNCA producción).
 *
 * Aislamiento de datos:
 *   - Crea su propia empresa, contrato, plato y fechas futuras/pasadas aisladas
 *     para no interferir con los datos de demostración de la pensión.
 *   - Cómo limpiar/recrear la base de pruebas local después de correr pruebas:
 *       bash db/seed-demo.sh        (en Git Bash / WSL)
 *       o db\reset-datos-dev.bat    (en Windows)
 *
 * Cobertura:
 *   1. Todas las tablas de solo inserción + reserva con `Prefer: resolution=ignore-duplicates`:
 *      consumo, aseo, checkin, checkout, movimiento_stock, declaracion_sin_compras,
 *      compra_insumo (verificando PMP sin doble conteo), cierre_facturacion,
 *      receta_version, receta_item, menu_dia, contrato_empresa, reserva.
 *   2. Reenvío con ESTADO CAMBIADO:
 *      - reserva cancelada por otra sesión -> reenvío del alta original
 *      - checkin tras checkout (pieza en_aseo / reserva finalizada) -> BEFORE INSERT 23514 + pre-check por id
 *      - checkout tras nuevo ciclo de la pieza -> reenvío del checkout original
 *      - aseo tras cambio de estado de la pieza -> reenvío del aseo original
 *      - consumo dentro de mes ya cerrado -> reenvío del consumo
 *   3. Reenvío exacto de las RPC de cupos:
 *      - reservar_cupos_empresa (lote con mismo id + uuid_idempotente)
 *      - identificar_cupo_empresa (misma reserva + trabajador + uuid_identificacion)
 *   4. Verificación de que conflictos REALES NO se absorben:
 *      - doble reserva real (id distinto, misma cama/fecha) -> 23P01
 *      - mismo uuid_idempotente con id distinto -> 23505 (uuid_idempotente)
 *
 * Uso: node scripts/verificar-reenvio-idempotente.mjs
 */
import fs from "node:fs";
import crypto from "node:crypto";

const BASE = process.env.API_BASE_URL || "http://localhost:8080";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(BASE)) {
  throw new Error(`Por seguridad este script solo corre contra localhost (recibido: ${BASE}).`);
}

const envApp = fs.readFileSync("app/.env", "utf8");
const ANON_KEY = envApp.match(/^VITE_SUPABASE_ANON_KEY=(.+)$/m)[1].trim();

async function login(email, password) {
  const res = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Login falló (${email}): ${JSON.stringify(json)}`);
  return json.access_token;
}

async function restPost(token, tabla, body, { onConflict, resolution } = {}) {
  const url = onConflict
    ? `${BASE}/rest/v1/${tabla}?on_conflict=${encodeURIComponent(onConflict)}`
    : `${BASE}/rest/v1/${tabla}`;
  const headers = {
    apikey: ANON_KEY,
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    Prefer: resolution ? `resolution=${resolution},return=minimal` : "return=minimal"
  };
  const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
  return { status: res.status, ok: res.ok, body: parsed };
}

async function restRpc(token, fnName, params) {
  const res = await fetch(`${BASE}/rest/v1/rpc/${fnName}`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(params)
  });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
  return { status: res.status, ok: res.ok, body: parsed };
}

async function restPatch(token, tabla, filter, body) {
  const res = await fetch(`${BASE}/rest/v1/${tabla}?${filter}`, {
    method: "PATCH",
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(body)
  });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
  return { status: res.status, ok: res.ok, body: parsed };
}

async function restGet(token, tabla, filter) {
  const res = await fetch(`${BASE}/rest/v1/${tabla}?${filter}`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${token}` }
  });
  return res.json();
}

const token1 = await login("admin@pension-myriam.local", "Paposo2026!");
const token2 = await login("encargada@pension-myriam.local", "Paposo2026!");

const usuarios = await restGet(token1, "usuario", "select=id,email");
const u1 = usuarios.find((u) => u.email === "admin@pension-myriam.local").id;
const u2 = usuarios.find((u) => u.email === "encargada@pension-myriam.local").id;

const habitaciones = await restGet(token1, "habitacion", "select=id,numero,estado&order=numero.asc");
const hab = habitaciones.find((h) => h.estado === "disponible");
if (!hab) throw new Error("No hay habitación disponible para ejecutar las pruebas.");

const camas = await restGet(token1, "cama", `habitacion_id=eq.${hab.id}&select=id,habitacion_id,numero&order=numero.asc`);
const cama = camas[0];
const insumos = await restGet(token1, "insumo", "select=id,nombre,cantidad_total,costo_promedio&limit=2");
const insumo = insumos[0];

// Crear empresa, contrato y trabajador AISLADOS para esta corrida
const sufijo = crypto.randomUUID().slice(0, 8);
const empresaTestId = crypto.randomUUID();
const rutNum = 70000000 + (Math.floor(Math.random() * 9000000));
await restPost(token1, "empresa", {
  id: empresaTestId,
  razon_social: `Empresa Test Idempotencia ${sufijo}`,
  rut: `${rutNum}-K`
}, { onConflict: "id", resolution: "ignore-duplicates" });

const contratoTestId = crypto.randomUUID();
const rContrato1 = await restPost(token1, "contrato_empresa", {
  id: contratoTestId,
  empresa_id: empresaTestId,
  vigencia_desde: "2024-01-01",
  vigencia_hasta: "2035-12-31",
  headcount: 5,
  tarifa_convenida: 25000,
  creado_por: u1
}, { onConflict: "id", resolution: "ignore-duplicates" });

const rContrato2 = await restPost(token1, "contrato_empresa", {
  id: contratoTestId,
  empresa_id: empresaTestId,
  vigencia_desde: "2024-01-01",
  vigencia_hasta: "2035-12-31",
  headcount: 5,
  tarifa_convenida: 25000,
  creado_por: u1
}, { onConflict: "id", resolution: "ignore-duplicates" });

const trabTestId = crypto.randomUUID();
await restPost(token1, "trabajador", {
  id: trabTestId,
  contrato_empresa_id: contratoTestId,
  nombre: `Trabajador Test ${sufijo}`
}, { onConflict: "id", resolution: "ignore-duplicates" });

const platoTestId = crypto.randomUUID();
await restPost(token1, "plato", {
  id: platoTestId,
  nombre: `Plato Test ${sufijo}`,
  tipo_comida: "almuerzo",
  es_estandar: false,
  activo: true,
  creado_por: u1,
  uuid_idempotente: crypto.randomUUID()
}, { onConflict: "id", resolution: "ignore-duplicates" });

const anioBase = 2032 + (Math.floor(Date.now() / 1000) % 50);
let dia = 1;
function fechaUnica(anio, mes) {
  const d = String(((dia++) % 26) + 1).padStart(2, "0");
  return `${anio}-${String(mes).padStart(2, "0")}-${d}`;
}

async function liberarHab(checkinId = null) {
  if (checkinId) {
    await restPost(token1, "checkout", {
      checkin_id: checkinId,
      realizado_por: u1,
      fecha_hora: new Date().toISOString(),
      uuid_idempotente: crypto.randomUUID()
    }, { onConflict: "checkin_id", resolution: "ignore-duplicates" });
  }
  const st = await restGet(token1, "habitacion", `id=eq.${hab.id}&select=estado`);
  if (st[0]?.estado === "en_aseo") {
    await restPost(token1, "aseo", {
      id: crypto.randomUUID(),
      habitacion_id: hab.id,
      tipo: "post_checkout",
      responsable: u1,
      fecha_hora: new Date().toISOString(),
      uuid_idempotente: crypto.randomUUID()
    }, { onConflict: "id", resolution: "ignore-duplicates" });
    await restPatch(token1, "habitacion", `id=eq.${hab.id}`, { estado: "disponible" });
  }
}

const reporte = [];
function registrar(nombre, ok, detalle) {
  reporte.push({ caso: nombre, ok, detalle });
}

registrar("contrato_empresa reenvío ignore-duplicates", rContrato1.ok && rContrato2.ok, {
  r1: rContrato1.status, r2: rContrato2.status
});

// 1. compra_insumo: verificar PMP sin doble conteo
{
  const antes = (await restGet(token1, "insumo", `id=eq.${insumo.id}&select=cantidad_total,costo_promedio`))[0];
  const row = {
    id: crypto.randomUUID(),
    insumo_id: insumo.id,
    categoria: "verduras",
    cantidad: 2,
    monto_total: 10000,
    fecha: "2025-04-10",
    registrado_por: u1,
    uuid_idempotente: crypto.randomUUID()
  };
  const r1 = await restPost(token1, "compra_insumo", row, { onConflict: "id", resolution: "ignore-duplicates" });
  const despues1 = (await restGet(token1, "insumo", `id=eq.${insumo.id}&select=cantidad_total,costo_promedio`))[0];
  const r2 = await restPost(token1, "compra_insumo", row, { onConflict: "id", resolution: "ignore-duplicates" });
  const despues2 = (await restGet(token1, "insumo", `id=eq.${insumo.id}&select=cantidad_total,costo_promedio`))[0];
  registrar("compra_insumo reenvío ignore-duplicates (PMP sin doble conteo)",
    r1.ok && r2.ok && despues1.cantidad_total === despues2.cantidad_total && despues1.costo_promedio === despues2.costo_promedio,
    { r1: r1.status, r2: r2.status, antes, despues1, despues2 }
  );
}

// 2. cierre_facturacion + consumo en mes ya cerrado (sobre contrato aislado)
{
  const row = {
    id: crypto.randomUUID(),
    contrato_empresa_id: contratoTestId,
    periodo_anio: 2025,
    periodo_mes: 3,
    total_facturado: 500000,
    cerrado_por: u1,
    uuid_idempotente: crypto.randomUUID()
  };
  const r1 = await restPost(token1, "cierre_facturacion", row, { onConflict: "id", resolution: "ignore-duplicates" });
  const r2 = await restPost(token1, "cierre_facturacion", row, { onConflict: "id", resolution: "ignore-duplicates" });
  registrar("cierre_facturacion reenvío ignore-duplicates", r1.ok && r2.ok, { r1: r1.status, r2: r2.status });

  const consumoRow = {
    id: crypto.randomUUID(),
    trabajador_id: trabTestId,
    tipo_consumo: "desayuno",
    recargo: 0,
    registrado_por: u1,
    fecha_hora: "2025-03-15T08:00:00.000Z",
    uuid_idempotente: crypto.randomUUID()
  };
  const rc1 = await restPost(token1, "consumo", consumoRow, { onConflict: "id", resolution: "ignore-duplicates" });
  const rc2 = await restPost(token1, "consumo", consumoRow, { onConflict: "id", resolution: "ignore-duplicates" });
  registrar("ESTADO CAMBIADO: consumo en mes ya cerrado + reenvío ignore-duplicates", rc1.ok && rc2.ok, {
    rc1: rc1.status, rc2: rc2.status
  });
}

// 3. movimiento_stock, declaracion_sin_compras, receta_version, receta_item, menu_dia
{
  const movRow = {
    id: crypto.randomUUID(),
    insumo_id: insumo.id,
    tipo: "conteo",
    cantidad: 5,
    unidad: "kg",
    fecha: "2025-02-01",
    momento: "cierre_de_dia",
    registrado_por: u1,
    uuid_idempotente: crypto.randomUUID()
  };
  const rm1 = await restPost(token1, "movimiento_stock", movRow, { onConflict: "id", resolution: "ignore-duplicates" });
  const rm2 = await restPost(token1, "movimiento_stock", movRow, { onConflict: "id", resolution: "ignore-duplicates" });
  registrar("movimiento_stock reenvío ignore-duplicates", rm1.ok && rm2.ok, { r1: rm1.status, r2: rm2.status });

  const decRow = {
    id: crypto.randomUUID(),
    fecha_desde: "2025-02-10",
    fecha_hasta: "2025-02-16",
    registrado_por: u1,
    uuid_idempotente: crypto.randomUUID()
  };
  const rd1 = await restPost(token1, "declaracion_sin_compras", decRow, { onConflict: "id", resolution: "ignore-duplicates" });
  const rd2 = await restPost(token1, "declaracion_sin_compras", decRow, { onConflict: "id", resolution: "ignore-duplicates" });
  registrar("declaracion_sin_compras reenvío ignore-duplicates", rd1.ok && rd2.ok, { r1: rd1.status, r2: rd2.status });

  const rvRow = {
    id: crypto.randomUUID(),
    plato_id: platoTestId,
    vigente_desde: "2025-01-01",
    creado_por: u1,
    uuid_idempotente: crypto.randomUUID()
  };
  const rrv1 = await restPost(token1, "receta_version", rvRow, { onConflict: "id", resolution: "ignore-duplicates" });
  const rrv2 = await restPost(token1, "receta_version", rvRow, { onConflict: "id", resolution: "ignore-duplicates" });
  registrar("receta_version reenvío ignore-duplicates", rrv1.ok && rrv2.ok, { r1: rrv1.status, r2: rrv2.status });

  const riRow = {
    id: crypto.randomUUID(),
    version_id: rvRow.id,
    insumo_id: insumo.id,
    cantidad_neta: 100,
    merma_pct: 5,
    uuid_idempotente: crypto.randomUUID()
  };
  const rri1 = await restPost(token1, "receta_item", riRow, { onConflict: "id", resolution: "ignore-duplicates" });
  const rri2 = await restPost(token1, "receta_item", riRow, { onConflict: "id", resolution: "ignore-duplicates" });
  registrar("receta_item reenvío ignore-duplicates", rri1.ok && rri2.ok, { r1: rri1.status, r2: rri2.status });

  const mdRow = {
    id: crypto.randomUUID(),
    fecha: "2025-03-15",
    tipo_comida: "almuerzo",
    plato_id: platoTestId,
    registrado_por: u1,
    uuid_idempotente: crypto.randomUUID(),
    created_at: new Date().toISOString()
  };
  const rmd1 = await restPost(token1, "menu_dia", mdRow, { onConflict: "id", resolution: "ignore-duplicates" });
  const rmd2 = await restPost(token1, "menu_dia", mdRow, { onConflict: "id", resolution: "ignore-duplicates" });
  registrar("menu_dia reenvío ignore-duplicates", rmd1.ok && rmd2.ok, { r1: rmd1.status, r2: rmd2.status, r1_body: rmd1.body });
}

// 4. ESTADO CAMBIADO: reserva cancelada por otra sesión -> reenvío ignore-duplicates
{
  const f = fechaUnica(anioBase, 1);
  const row = {
    id: crypto.randomUUID(),
    tipo_cliente: "turista",
    cama_id: cama.id,
    huesped_nombre: "Prueba Estado Cambiado Cancelada",
    fecha_inicio: f,
    fecha_fin: f,
    estado: "confirmada",
    creado_por: u1,
    uuid_idempotente: crypto.randomUUID()
  };
  const r1 = await restPost(token1, "reserva", row, { onConflict: "id", resolution: "ignore-duplicates" });
  const rCancel = await restPatch(token2, "reserva", `id=eq.${row.id}`, {
    estado: "cancelada",
    motivo_cancelacion: "Cancelada antes de reenvío ignore-duplicates",
    cancelada_por: u2,
    cancelada_en: new Date().toISOString(),
    uuid_cancelacion: crypto.randomUUID()
  });
  const r2 = await restPost(token1, "reserva", row, { onConflict: "id", resolution: "ignore-duplicates" });
  const final = (await restGet(token1, "reserva", `id=eq.${row.id}&select=estado`))[0];
  registrar("ESTADO CAMBIADO: reserva cancelada + reenvío ignore-duplicates", r1.ok && rCancel.ok && r2.ok && final?.estado === "cancelada", {
    r1: r1.status, rCancel: rCancel.status, r2: r2.status, estado_final: final?.estado
  });
}

// 5. ESTADO CAMBIADO: checkin tras checkout + checkout tras nuevo ciclo + aseo tras cambio de estado de pieza
{
  await liberarHab();
  const f1 = fechaUnica(2025, 6);
  const res1Id = crypto.randomUUID();
  await restPost(token1, "reserva", {
    id: res1Id, tipo_cliente: "turista", cama_id: cama.id, huesped_nombre: "Ciclo 1",
    fecha_inicio: f1, fecha_fin: f1, estado: "confirmada", creado_por: u1, uuid_idempotente: crypto.randomUUID()
  }, { onConflict: "id", resolution: "ignore-duplicates" });

  const chk1 = {
    id: crypto.randomUUID(), reserva_id: res1Id, realizado_por: u1,
    fecha_hora: new Date().toISOString(), uuid_idempotente: crypto.randomUUID()
  };
  const rChk1 = await restPost(token1, "checkin", chk1, { onConflict: "id", resolution: "ignore-duplicates" });

  const co1 = {
    checkin_id: chk1.id, realizado_por: u1,
    fecha_hora: new Date().toISOString(), uuid_idempotente: crypto.randomUUID()
  };
  const rCo1 = await restPost(token1, "checkout", co1, { onConflict: "checkin_id", resolution: "ignore-duplicates" });

  // Reenviar checkin1 tras checkout -> BEFORE INSERT da 23514, pre-check por id detecta existencia
  const rChk1Re = await restPost(token1, "checkin", chk1, { onConflict: "id", resolution: "ignore-duplicates" });
  const chk1Existe = await restGet(token1, "checkin", `id=eq.${chk1.id}&select=id`);
  registrar("ESTADO CAMBIADO: checkin tras checkout -> BEFORE INSERT 23514 + pre-check por id",
    rChk1.ok && rCo1.ok && !rChk1Re.ok && rChk1Re.body?.code === "23514" && chk1Existe.length === 1,
    { rChk1: rChk1.status, rCo1: rCo1.status, rChk1Re: rChk1Re.status, code: rChk1Re.body?.code, existe: chk1Existe.length === 1 }
  );

  // Hacer aseo post_checkout (pieza vuelve a disponible) y luego nuevo ciclo (pieza pasa a ocupada)
  const aseo1 = {
    id: crypto.randomUUID(), habitacion_id: hab.id, tipo: "post_checkout",
    responsable: u1, fecha_hora: new Date().toISOString(), uuid_idempotente: crypto.randomUUID()
  };
  const rAseo1 = await restPost(token1, "aseo", aseo1, { onConflict: "id", resolution: "ignore-duplicates" });
  await restPatch(token1, "habitacion", `id=eq.${hab.id}`, { estado: "disponible" });

  const f2 = fechaUnica(2025, 7);
  const res2Id = crypto.randomUUID();
  await restPost(token1, "reserva", {
    id: res2Id, tipo_cliente: "turista", cama_id: cama.id, huesped_nombre: "Ciclo 2",
    fecha_inicio: f2, fecha_fin: f2, estado: "confirmada", creado_por: u1, uuid_idempotente: crypto.randomUUID()
  }, { onConflict: "id", resolution: "ignore-duplicates" });
  const chk2Id = crypto.randomUUID();
  await restPost(token1, "checkin", {
    id: chk2Id, reserva_id: res2Id, realizado_por: u1,
    fecha_hora: new Date().toISOString(), uuid_idempotente: crypto.randomUUID()
  }, { onConflict: "id", resolution: "ignore-duplicates" });

  // Ahora pieza está OCUPADA (Ciclo 2): reenviar checkout1 y aseo1 con ignore-duplicates
  const rCo1Re = await restPost(token1, "checkout", co1, { onConflict: "checkin_id", resolution: "ignore-duplicates" });
  const rAseo1Re = await restPost(token1, "aseo", aseo1, { onConflict: "id", resolution: "ignore-duplicates" });
  const estadoHabDuranteCiclo2 = (await restGet(token1, "habitacion", `id=eq.${hab.id}&select=estado`))[0]?.estado;

  registrar("ESTADO CAMBIADO: checkout reenviado tras nuevo ciclo de la pieza", rCo1Re.ok && estadoHabDuranteCiclo2 === "ocupada", {
    rCo1Re: rCo1Re.status, estado_hab: estadoHabDuranteCiclo2
  });
  registrar("ESTADO CAMBIADO: aseo post_checkout reenviado cuando pieza ya pasó a ocupada", rAseo1.ok && rAseo1Re.ok && estadoHabDuranteCiclo2 === "ocupada", {
    rAseo1: rAseo1.status, rAseo1Re: rAseo1Re.status, estado_hab: estadoHabDuranteCiclo2
  });

  await liberarHab(chk2Id);
}

// 6. RPCs de cupos de empresa: reenvío exacto de reservar_cupos_empresa e identificar_cupo_empresa
{
  const fCupo = fechaUnica(anioBase, 4);
  const empresaCupoId = crypto.randomUUID();
  const rutCupo = 71000000 + Math.floor(Math.random() * 8000000);
  await restPost(token1, "empresa", {
    id: empresaCupoId,
    razon_social: `Empresa Cupo Test ${sufijo}`,
    rut: `${rutCupo}-K`
  }, { onConflict: "id", resolution: "ignore-duplicates" });
  const contratoCupoId = crypto.randomUUID();
  await restPost(token1, "contrato_empresa", {
    id: contratoCupoId,
    empresa_id: empresaCupoId,
    vigencia_desde: fCupo,
    vigencia_hasta: fCupo,
    headcount: 2,
    tarifa_convenida: 25000,
    creado_por: u1
  }, { onConflict: "id", resolution: "ignore-duplicates" });

  const cupoReservaId = crypto.randomUUID();
  const cupoPayload = {
    p_reservas: [
      {
        id: cupoReservaId,
        cama_id: cama.id,
        contrato_empresa_id: contratoCupoId,
        cupo_numero: 1,
        fecha_inicio: fCupo,
        fecha_fin: fCupo,
        creado_por: u1,
        uuid_idempotente: crypto.randomUUID(),
        created_at: new Date().toISOString()
      }
    ]
  };
  const rpcRes1 = await restRpc(token1, "reservar_cupos_empresa", cupoPayload);
  const rpcRes2 = await restRpc(token1, "reservar_cupos_empresa", cupoPayload);
  registrar("RPC reservar_cupos_empresa: reenvío exacto idempotente", rpcRes1.ok && rpcRes2.ok, {
    r1: rpcRes1.status, r2: rpcRes2.status, r1_body: rpcRes1.body, r2_body: rpcRes2.body
  });

  const identPayload = {
    p_reserva_id: cupoReservaId,
    p_trabajador_id: crypto.randomUUID(),
    p_nombre: `Persona Cupo ${sufijo}`,
    p_uuid_identificacion: crypto.randomUUID(),
    p_creado_en: new Date().toISOString()
  };
  const rpcId1 = await restRpc(token1, "identificar_cupo_empresa", identPayload);
  const rpcId2 = await restRpc(token1, "identificar_cupo_empresa", identPayload);
  registrar("RPC identificar_cupo_empresa: reenvío exacto idempotente", rpcId1.ok && rpcId2.ok, {
    r1: rpcId1.status, r2: rpcId2.status, r1_body: rpcId1.body, r2_body: rpcId2.body
  });
}

// 7. CONFLICTOS REALES que NO deben absorberse
{
  const f = fechaUnica(anioBase, 5);
  const r1 = await restPost(token1, "reserva", {
    id: crypto.randomUUID(), tipo_cliente: "turista", cama_id: cama.id, huesped_nombre: "Turista Primero",
    fecha_inicio: f, fecha_fin: f, estado: "confirmada", creado_por: u1, uuid_idempotente: crypto.randomUUID()
  }, { onConflict: "id", resolution: "ignore-duplicates" });
  const r2 = await restPost(token2, "reserva", {
    id: crypto.randomUUID(), tipo_cliente: "turista", cama_id: cama.id, huesped_nombre: "Turista Segundo Conflicto",
    fecha_inicio: f, fecha_fin: f, estado: "confirmada", creado_por: u2, uuid_idempotente: crypto.randomUUID()
  }, { onConflict: "id", resolution: "ignore-duplicates" });
  registrar("CONFLICTO REAL: doble reserva (id distinto) sigue fallando con 23P01", r1.ok && !r2.ok && r2.body?.code === "23P01", {
    r1: r1.status, r2: r2.status, r2_code: r2.body?.code
  });

  const fC = fechaUnica(anioBase, 6);
  const mismoUuid = crypto.randomUUID();
  const rc1 = await restPost(token1, "consumo", {
    id: crypto.randomUUID(), trabajador_id: trabTestId, tipo_consumo: "almuerzo", recargo: 0,
    registrado_por: u1, fecha_hora: `${fC}T13:00:00.000Z`, uuid_idempotente: mismoUuid
  }, { onConflict: "id", resolution: "ignore-duplicates" });
  const rc2 = await restPost(token1, "consumo", {
    id: crypto.randomUUID(), trabajador_id: trabTestId, tipo_consumo: "cena", recargo: 0,
    registrado_por: u1, fecha_hora: `${fC}T20:00:00.000Z`, uuid_idempotente: mismoUuid
  }, { onConflict: "id", resolution: "ignore-duplicates" });
  registrar("BARRERA uuid_idempotente: id distinto + mismo uuid_idempotente -> 23505 uuid_idempotente",
    rc1.ok && !rc2.ok && rc2.body?.code === "23505" && String(rc2.body?.message || "").includes("uuid_idempotente"),
    { r1: rc1.status, r2: rc2.status, r2_code: rc2.body?.code }
  );
}

console.log(JSON.stringify(reporte, null, 2));
const fallidos = reporte.filter((r) => !r.ok);
if (fallidos.length > 0) {
  console.error(`\n[ATENCIÓN] ${fallidos.length} caso(s) no pasaron.`);
  process.exit(1);
}
console.log(`\n[OK] ${reporte.length}/${reporte.length} casos de integración pasaron.`);
