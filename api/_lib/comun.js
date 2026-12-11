// Utilidades compartidas por las funciones de /api.
// La carpeta empieza con guion bajo para que Vercel NO la publique como una función más.
const crypto = require("crypto");
const { neon } = require("@neondatabase/serverless");

class ErrorHttp extends Error {
  constructor(estado, mensaje) { super(mensaje); this.estado = estado; }
}

// ---------------------------------------------------------------- configuración
// Variables de entorno (Vercel → Settings → Environment Variables):
//   DATABASE_URL    la pone la integración de Neon
//   SESSION_SECRET  texto largo y secreto para firmar las sesiones (mínimo 32 caracteres)
//   PANEL_CLAVE     la clave con la que el maestro abre /profe (mínimo 10 caracteres)
function requerida(nombre, minimo) {
  const v = process.env[nombre];
  if (!v || v.length < (minimo || 1)) throw new ErrorHttp(500, "Falta configurar " + nombre + " en el servidor.");
  return v;
}

let _sql;
function sql() {
  if (!_sql) _sql = neon(requerida("DATABASE_URL"));
  return _sql;
}

// ---------------------------------------------------------------- sesiones firmadas
// Una sesión es "datos.firma": los datos van en base64url y la firma es HMAC-SHA256 con SESSION_SECRET.
// Viaja en el encabezado Authorization (no en cookies), así otra página no puede usarla por su cuenta.
const b64 = (x) => Buffer.from(x).toString("base64url");
const firma = (cuerpo) => crypto.createHmac("sha256", requerida("SESSION_SECRET", 32)).update(cuerpo).digest("base64url");

function crearSesion(datos, segundos) {
  const cuerpo = b64(JSON.stringify({ ...datos, exp: Math.floor(Date.now() / 1000) + segundos }));
  return cuerpo + "." + firma(cuerpo);
}

function sesion(req, tipo) {
  const m = /^Bearer (\S+)$/.exec(req.headers.authorization || "");
  const mal = new ErrorHttp(401, "Tu sesión no es válida. Vuelve a entrar.");
  if (!m) throw mal;
  const [cuerpo, f] = m[1].split(".");
  if (!cuerpo || !f) throw mal;
  const esperada = Buffer.from(firma(cuerpo)), recibida = Buffer.from(f);
  if (esperada.length !== recibida.length || !crypto.timingSafeEqual(esperada, recibida)) throw mal;
  let datos;
  try { datos = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8")); } catch (e) { throw mal; }
  if (datos.tipo !== tipo || !(datos.exp > Date.now() / 1000)) throw mal;
  return datos;
}

// ---------------------------------------------------------------- PIN
// Formato guardado: scrypt$<sal en hex>$<hash en hex>. Igual que el de herramientas/practica/cuentas/sembrar_grupo.js
function hashPin(pin) {
  const sal = crypto.randomBytes(16);
  return "scrypt$" + sal.toString("hex") + "$" + crypto.scryptSync(pin, sal, 32).toString("hex");
}

function pinCorrecto(pin, guardado) {
  const [alg, sal, h] = String(guardado).split("$");
  if (alg !== "scrypt" || !sal || !h) return false;
  const calculado = crypto.scryptSync(pin, Buffer.from(sal, "hex"), 32), esperado = Buffer.from(h, "hex");
  return esperado.length === calculado.length && crypto.timingSafeEqual(calculado, esperado);
}

// 4 dígitos sin los fáciles de adivinar (0000, 1111, 1234, 4321...)
function nuevoPin() {
  for (;;) {
    const pin = String(crypto.randomInt(0, 10000)).padStart(4, "0"), d = pin.split("").map(Number);
    const igual = d.every((x) => x === d[0]);
    const sube = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
    const baja = d.every((x, i) => i === 0 || x === d[i - 1] - 1);
    if (!igual && !sube && !baja) return pin;
  }
}

// ---------------------------------------------------------------- límite de intentos fallidos por dirección IP
const VENTANA = "15 minutes";
function ipDe(req) {
  return String(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || (req.socket && req.socket.remoteAddress) || "?").split(",")[0].trim();
}
async function revisarLimite(clave, maximo) {
  const f = (await sql()`select n from fallos_ip where clave = ${clave} and desde > now() - interval '15 minutes'`)[0];
  if (f && f.n >= maximo) throw new ErrorHttp(429, "Demasiados intentos. Espera unos minutos y prueba de nuevo.");
}
async function anotarFallo(clave) {
  await sql()`insert into fallos_ip (clave, n, desde) values (${clave}, 1, now())
    on conflict (clave) do update set
      n = case when fallos_ip.desde < now() - interval '15 minutes' then 1 else fallos_ip.n + 1 end,
      desde = case when fallos_ip.desde < now() - interval '15 minutes' then now() else fallos_ip.desde end`;
}

// ---------------------------------------------------------------- respuestas
function responder(res, estado, objeto) {
  res.statusCode = estado;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(objeto));
}

function cuerpo(req) {
  const b = req.body;
  if (b && typeof b === "object") return b;
  try { return JSON.parse(b || "{}"); } catch (e) { throw new ErrorHttp(400, "Datos no válidos."); }
}

function soloMetodo(req, metodo) {
  if (req.method !== metodo) throw new ErrorHttp(405, "Método no permitido.");
}

// Envuelve una función: los ErrorHttp salen con su mensaje; cualquier otro error sale como 500 sin detalles
function manejar(fn) {
  return async (req, res) => {
    try { await fn(req, res); }
    catch (e) {
      if (e instanceof ErrorHttp) return responder(res, e.estado, { error: e.message });
      console.error(e);
      responder(res, 500, { error: "Error del servidor. Intenta de nuevo en un momento." });
    }
  };
}

// "BAEZ ENCARNACION, YURIEL ENMANUEL" -> primer nombre "Yuriel"
const titulo = (s) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, p, l) => p + l.toUpperCase());
function nombrePila(completo) {
  const resto = String(completo).includes(",") ? String(completo).split(",")[1] : String(completo);
  return titulo(resto.trim().split(/\s+/)[0] || String(completo));
}

const MATERIA_DE = { en: "ingles", fr: "frances" };

module.exports = {
  ErrorHttp, sql, crearSesion, sesion, hashPin, pinCorrecto, nuevoPin, ipDe, revisarLimite, anotarFallo,
  responder, cuerpo, soloMetodo, manejar, nombrePila, requerida, MATERIA_DE,
};
