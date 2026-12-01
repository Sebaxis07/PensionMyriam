// CP-14: Prueba de carga con 30 usuarios virtuales concurrentes contra la API.
// Referencia: auditoria/CONTRADICCIONES.txt (C-08) y auditoria/HALLAZGOS.txt.
// Uso:
//   k6 run -e BASE_URL=http://localhost:8080 -e ANON_KEY=... -e EMAIL=... -e PASSWORD=... pruebas-carga/cp14-carga-30-vus.js
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 30,
  duration: "30s",
  thresholds: {
    http_req_failed: ["rate==0"],
    http_req_duration: ["p(95)<500"]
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

  const r1 = http.get(`${BASE_URL}/rest/v1/habitacion?select=id,numero,estado,capacidad&activa=eq.true`, { headers });
  check(r1, { "habitaciones 200": (r) => r.status === 200 });

  const r2 = http.get(`${BASE_URL}/rest/v1/reserva?select=id,estado,fecha_inicio,fecha_fin&limit=50`, { headers });
  check(r2, { "reservas 200": (r) => r.status === 200 });

  const r3 = http.get(`${BASE_URL}/rest/v1/conciliacion_diaria?select=id,fecha,tipo,estado&limit=50`, { headers });
  check(r3, { "conciliacion 200": (r) => r.status === 200 });

  sleep(0.2);
}
