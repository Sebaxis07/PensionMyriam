// Genera un JWT HS256 firmado con el JWT_SECRET del .env, con el mismo
// formato que ya usa app/.env.example para VITE_SUPABASE_ANON_KEY (y
// db/seed-demo.sh para el token de service_role): claim "role", emisor
// "pension-myriam-instalador", vigencia larga (100 años) porque es un
// JWT de servicio/anónimo, no de sesión de usuaria (esas las emite
// GoTrue con su propia vigencia de 7 días).
//
// Uso: node generar-jwt.cjs <secreto> <role>
const crypto = require("crypto");

function base64url(buffer) {
  return Buffer.from(buffer)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

const secreto = process.argv[2];
const rol = process.argv[3];
if (!secreto || !rol) {
  console.error("Uso: node generar-jwt.cjs <secreto> <role>");
  process.exit(1);
}

const ahora = Math.floor(Date.now() / 1000);
const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
const payload = base64url(
  JSON.stringify({
    role: rol,
    iss: "pension-myriam-instalador",
    iat: ahora,
    exp: ahora + 100 * 365 * 24 * 3600,
  })
);
const firma = base64url(
  crypto.createHmac("sha256", secreto).update(`${header}.${payload}`).digest()
);

console.log(`${header}.${payload}.${firma}`);
