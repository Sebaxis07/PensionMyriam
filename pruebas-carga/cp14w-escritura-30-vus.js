// CP 14w: Prueba de escritura concurrente con 30 usuarios virtuales (3 iteraciones cada uno, 90 inserciones reales en consumo).
// Aislamiento: usa empresa, contrato y 30 trabajadores dedicados exclusivamente a carga k6, sin UPDATE ni DELETE en consumo.
// Uso:
//   k6 run -e BASE_URL=http://localhost:8080 pruebas-carga/cp14w-escritura-30-vus.js
import http from "k6/http";
import { check } from "k6";
import exec from "k6/execution";

export const options = {
  scenarios: {
    escritura_90: {
      executor: "per-vu-iterations",
      vus: 30,
      iterations: 3,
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

  // Buscar o crear empresa aislada de carga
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

  // Buscar o crear contrato aislado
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

  // Buscar o crear 30 trabajadores aislados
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

  // Elegir una fecha libre para no chocar con consumo_unico_por_tipo_dia en corridas repetidas
  let fechaLibre = __ENV.FECHA_BASE || "2026-01-05";
  if (!__ENV.FECHA_BASE) {
    const resMax = http.get(
      `${BASE_URL}/rest/v1/consumo?select=fecha_hora&trabajador_id=eq.${trabajadores[0].id}&order=fecha_hora.desc&limit=1`,
      { headers }
    );
    const ult = resMax.json() || [];
    if (ult.length > 0 && ult[0].fecha_hora) {
      const fechaUlt = String(ult[0].fecha_hora).slice(0, 10);
      fechaLibre = sumarDiasIso(fechaUlt, 1);
    }
  }

  return {
    usuarioId,
    empresaId,
    contratoId,
    trabajadorIds: trabajadores.slice(0, 30).map((t) => t.id),
    fechaBase: fechaLibre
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
  const vuIndex = exec.vu.idInTest - 1;
  const iterIndex = exec.vu.iterationInScenario;
  const trabajadorId = data.trabajadorIds[vuIndex];
  const tipoConsumo = TIPOS_COMIDA[iterIndex];
  const horas = ["08:00:00", "13:00:00", "20:00:00"];
  const fechaHora = `${data.fechaBase}T${horas[iterIndex]}-03:00`;

  const payload = {
    trabajador_id: trabajadorId,
    tipo_consumo: tipoConsumo,
    fecha_hora: fechaHora,
    registrado_por: data.usuarioId,
    uuid_idempotente: generarUuidV4()
  };

  const res = http.post(
    `${BASE_URL}/rest/v1/consumo`,
    JSON.stringify(payload),
    {
      headers: {
        "Content-Type": "application/json",
        apikey: ANON_KEY,
        Authorization: `Bearer ${data.token}`,
        Prefer: "return=minimal"
      }
    }
  );

  check(res, {
    "insercion consumo 201": (r) => r.status === 201
  });
}

export function teardown(data) {
  const headers = {
    apikey: ANON_KEY,
    Authorization: `Bearer ${data.token}`,
    Prefer: "count=exact"
  };
  const ids = data.trabajadorIds.join(",");
  const inicio = `${data.fechaBase}T00:00:00-03:00`;
  const fin = `${sumarDiasIso(data.fechaBase, 1)}T00:00:00-03:00`;
  const url = `${BASE_URL}/rest/v1/consumo?select=id&trabajador_id=in.(${ids})&fecha_hora=gte.${encodeURIComponent(inicio)}&fecha_hora=lt.${encodeURIComponent(fin)}`;
  const res = http.get(url, { headers });
  const contentRange = res.headers["Content-Range"] || res.headers["content-range"] || "";
  const total = Number(String(contentRange).split("/")[1] || 0);
  check(res, {
    "verificacion BD 90 filas insertadas": () => total === 90
  });
  console.log(`CP14W_VERIFICACION: fecha=${data.fechaBase} contrato=${data.contratoId} filas_en_bd=${total} esperadas=90`);
}
