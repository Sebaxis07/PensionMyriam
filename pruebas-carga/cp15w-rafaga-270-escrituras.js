// CP 15w: Rafaga de 270 escrituras de consumo en 9 lotes de 30 sin pausa entre lotes,
// seguida de una segunda fase que reenvia exactamente los mismos 9 lotes para verificar idempotencia.
// Aislamiento: usa empresa, contrato y 30 trabajadores dedicados a carga k6, sin UPDATE ni DELETE en consumo.
// Uso:
//   k6 run -e BASE_URL=http://localhost:8080 pruebas-carga/cp15w-rafaga-270-escrituras.js
import http from "k6/http";
import { check } from "k6";

export const options = {
  scenarios: {
    rafaga_y_reenvio: {
      executor: "per-vu-iterations",
      vus: 1,
      iterations: 1,
      maxDuration: "60s"
    }
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<2000"]
  }
};

const BASE_URL = __ENV.BASE_URL || "http://localhost:8080";
const ANON_KEY = __ENV.ANON_KEY || "";
const EMAIL = __ENV.EMAIL || "admin.demo@pension-local.test";
const PASSWORD = __ENV.PASSWORD || "DemoPension2026!";

const RUT_EMPRESA_CARGA = "99.999.991-K";
const RAZON_EMPRESA_CARGA = "Empresa Carga Prueba k6";
const TIPOS_COMIDA = ["desayuno", "almuerzo", "cena"];
const HORAS_COMIDA = ["08:00:00", "13:00:00", "20:00:00"];

function generarUuidV4() {
  const hex = "0123456789abcdef";
  let uuid = "";
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      uuid += "-";
    } else if (i === 14) {
      uuid += "4";
    } else if (i === 19) {
      uuid += hex[(Math.floor(Math.random() * 16) & 0x3) | 0x8];
    } else {
      uuid += hex[Math.floor(Math.random() * 16)];
    }
  }
  return uuid;
}

function sumarDiasIso(fechaStr, dias) {
  const partes = fechaStr.split("-").map(Number);
  const d = new Date(Date.UTC(partes[0], partes[1] - 1, partes[2] + dias));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function asegurarEntornoAislado(headers) {
  const resUsr = http.get(
    `${BASE_URL}/rest/v1/usuario?select=id,email,rol&email=eq.${encodeURIComponent(EMAIL)}`,
    { headers }
  );
  check(resUsr, { "setup usuario demo 200": (r) => r.status === 200 });
  const usuarios = resUsr.json();
  if (!usuarios || usuarios.length === 0) {
    throw new Error(`No se encontro usuario ${EMAIL} en public.usuario`);
  }
  const usuarioId = usuarios[0].id;

  let resEmp = http.get(
    `${BASE_URL}/rest/v1/empresa?select=id&rut=eq.${encodeURIComponent(RUT_EMPRESA_CARGA)}`,
    { headers }
  );
  let empresas = resEmp.json() || [];
  let empresaId = empresas.length > 0 ? empresas[0].id : null;

  if (!empresaId) {
    const resCrearEmp = http.post(
      `${BASE_URL}/rest/v1/empresa`,
      JSON.stringify({
        razon_social: RAZON_EMPRESA_CARGA,
        rut: RUT_EMPRESA_CARGA,
        contacto: "aislado-pruebas-carga"
      }),
      { headers: Object.assign({}, headers, { "Content-Type": "application/json", Prefer: "return=representation" }) }
    );
    check(resCrearEmp, { "setup crear empresa aislada 201": (r) => r.status === 201 });
    empresaId = resCrearEmp.json()[0].id;
  }

  let resCon = http.get(
    `${BASE_URL}/rest/v1/contrato_empresa?select=id&empresa_id=eq.${empresaId}&order=vigencia_desde.desc&limit=1`,
    { headers }
  );
  let contratos = resCon.json() || [];
  let contratoId = contratos.length > 0 ? contratos[0].id : null;

  if (!contratoId) {
    contratoId = generarUuidV4();
    const resCrearCon = http.post(
      `${BASE_URL}/rest/v1/contrato_empresa`,
      JSON.stringify({
        id: contratoId,
        empresa_id: empresaId,
        vigencia_desde: "2026-01-01",
        vigencia_hasta: "2027-12-31",
        headcount: 30,
        tarifa_convenida: 0,
        creado_por: usuarioId
      }),
      { headers: Object.assign({}, headers, { "Content-Type": "application/json", Prefer: "return=minimal" }) }
    );
    check(resCrearCon, { "setup crear contrato aislado 201": (r) => r.status === 201 });
  }

  let resTrab = http.get(
    `${BASE_URL}/rest/v1/trabajador?select=id,nombre&contrato_empresa_id=eq.${contratoId}&order=nombre.asc&limit=30`,
    { headers }
  );
  let trabajadores = resTrab.json() || [];
  if (trabajadores.length < 30) {
    const faltantes = [];
    for (let i = trabajadores.length + 1; i <= 30; i++) {
      const num = String(i).padStart(2, "0");
      faltantes.push({
        contrato_empresa_id: contratoId,
        nombre: `Trabajador Carga k6 ${num}`,
        rut: `99.900.0${num}-${i % 10}`
      });
    }
    const resCrearTrab = http.post(
      `${BASE_URL}/rest/v1/trabajador`,
      JSON.stringify(faltantes),
      { headers: Object.assign({}, headers, { "Content-Type": "application/json", Prefer: "return=representation" }) }
    );
    check(resCrearTrab, { "setup crear trabajadores aislados 201": (r) => r.status === 201 });
    resTrab = http.get(
      `${BASE_URL}/rest/v1/trabajador?select=id,nombre&contrato_empresa_id=eq.${contratoId}&order=nombre.asc&limit=30`,
      { headers }
    );
    trabajadores = resTrab.json() || [];
  }

  let fechaInicio = __ENV.FECHA_BASE || "2026-01-10";
  if (!__ENV.FECHA_BASE) {
    const resMax = http.get(
      `${BASE_URL}/rest/v1/consumo?select=fecha_hora&trabajador_id=eq.${trabajadores[0].id}&order=fecha_hora.desc&limit=1`,
      { headers }
    );
    const ult = resMax.json() || [];
    if (ult.length > 0 && ult[0].fecha_hora) {
      const fechaUlt = String(ult[0].fecha_hora).slice(0, 10);
      fechaInicio = sumarDiasIso(fechaUlt, 1);
    }
  }

  // Construir exactamente 9 lotes de 30 filas (3 dias x 3 comidas x 30 trabajadores = 270 filas)
  const lotes = [];
  for (let dia = 0; dia < 3; dia++) {
    const fechaDia = sumarDiasIso(fechaInicio, dia);
    for (let comida = 0; comida < 3; comida++) {
      const lote = [];
      for (let t = 0; t < 30; t++) {
        lote.push({
          trabajador_id: trabajadores[t].id,
          tipo_consumo: TIPOS_COMIDA[comida],
          fecha_hora: `${fechaDia}T${HORAS_COMIDA[comida]}-03:00`,
          registrado_por: usuarioId,
          uuid_idempotente: generarUuidV4()
        });
      }
      lotes.push(lote);
    }
  }

  return {
    usuarioId,
    empresaId,
    contratoId,
    trabajadorIds: trabajadores.slice(0, 30).map((t) => t.id),
    fechaInicio,
    fechaFinExclusiva: sumarDiasIso(fechaInicio, 3),
    lotes
  };
}

export function setup() {
  const res = http.post(
    `${BASE_URL}/auth/v1/token?grant_type=password`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    {
      headers: {
        "Content-Type": "application/json",
        apikey: ANON_KEY
      }
    }
  );
  check(res, { "login correcto en setup": (r) => r.status === 200 });
  const body = res.json();
  const token = body && body.access_token ? body.access_token : "";
  const headers = {
    apikey: ANON_KEY,
    Authorization: `Bearer ${token}`
  };
  const aislado = asegurarEntornoAislado(headers);
  return Object.assign({ token }, aislado);
}

export default function (data) {
  const headersInsert = {
    "Content-Type": "application/json",
    apikey: ANON_KEY,
    Authorization: `Bearer ${data.token}`,
    Prefer: "return=minimal,resolution=ignore-duplicates"
  };

  // Fase 1: 9 lotes de 30 filas (270 inserciones) sin pausa entre lotes
  for (let i = 0; i < data.lotes.length; i++) {
    const res = http.post(
      `${BASE_URL}/rest/v1/consumo?on_conflict=uuid_idempotente`,
      JSON.stringify(data.lotes[i]),
      { headers: headersInsert, tags: { fase: "fase1_insercion" } }
    );
    check(res, {
      "fase 1 lote 30 filas ok (200/201)": (r) => r.status === 201 || r.status === 200
    });
  }

  // Fase 2: reenvio exacto de los mismos 9 lotes para comprobar idempotencia (sin duplicar filas)
  for (let i = 0; i < data.lotes.length; i++) {
    const res = http.post(
      `${BASE_URL}/rest/v1/consumo?on_conflict=uuid_idempotente`,
      JSON.stringify(data.lotes[i]),
      { headers: headersInsert, tags: { fase: "fase2_reenvio_idempotente" } }
    );
    check(res, {
      "fase 2 reenvio idempotente ok (200/201)": (r) => r.status === 201 || r.status === 200
    });
  }
}

export function teardown(data) {
  const headers = {
    apikey: ANON_KEY,
    Authorization: `Bearer ${data.token}`,
    Prefer: "count=exact"
  };
  const ids = data.trabajadorIds.join(",");
  const inicio = `${data.fechaInicio}T00:00:00-03:00`;
  const fin = `${data.fechaFinExclusiva}T00:00:00-03:00`;
  const url = `${BASE_URL}/rest/v1/consumo?select=id&trabajador_id=in.(${ids})&fecha_hora=gte.${encodeURIComponent(inicio)}&fecha_hora=lt.${encodeURIComponent(fin)}`;
  const res = http.get(url, { headers });
  const contentRange = res.headers["Content-Range"] || res.headers["content-range"] || "";
  const total = Number(String(contentRange).split("/")[1] || 0);
  check(res, {
    "verificacion BD 270 filas exactas sin duplicados": () => total === 270
  });
  console.log(`CP15W_VERIFICACION: desde=${data.fechaInicio} hasta_excl=${data.fechaFinExclusiva} contrato=${data.contratoId} filas_en_bd=${total} enviadas_fase1=270 reenviadas_fase2=270 esperadas=270`);
}
