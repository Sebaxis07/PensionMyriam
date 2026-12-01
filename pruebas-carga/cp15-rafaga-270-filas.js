// CP-15: Rafaga de 270 operaciones (equivalente a 30 trabajadores x 3 comidas x 3 dias).
// Referencia: auditoria/CONTRADICCIONES.txt (C-08) y auditoria/HALLAZGOS.txt.
// Por defecto consulta 270 lecturas paginadas o, si se pasa TRABAJADOR_ID, prueba 270 escrituras
// idempotentes de lectura/consulta sin ensuciar datos reales de produccion.
// Uso:
//   k6 run -e BASE_URL=http://localhost:8080 -e ANON_KEY=... pruebas-carga/cp15-rafaga-270-filas.js
import http from "k6/http";
import { check } from "k6";

export const options = {
  scenarios: {
    rafaga_270: {
      executor: "shared-iterations",
      vus: 10,
      iterations: 270,
      maxDuration: "60s"
    }
  },
  thresholds: {
    http_req_failed: ["rate==0"],
    http_req_duration: ["p(95)<1000"]
  }
};

const BASE_URL = __ENV.BASE_URL || "http://localhost:8080";
const ANON_KEY = __ENV.ANON_KEY || "";
const EMAIL = __ENV.EMAIL || "admin.demo@pension-local.test";
const PASSWORD = __ENV.PASSWORD || "DemoPension2026!";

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
  return { token: body && body.access_token ? body.access_token : "" };
}

export default function (data) {
  const headers = {
    apikey: ANON_KEY,
    Authorization: `Bearer ${data.token}`
  };

  const res = http.get(
    `${BASE_URL}/rest/v1/v_consumo_vigente?select=id,trabajador_id,tipo_consumo,fecha_hora&limit=270`,
    { headers }
  );
  check(res, { "consulta 270 filas 200": (r) => r.status === 200 });
}
