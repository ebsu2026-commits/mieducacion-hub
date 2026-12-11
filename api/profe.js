// /api/profe?accion=...  Todo lo que usa el panel del maestro (/profe).
//   POST entrar          { clave }              -> { token }              (la clave es la variable PANEL_CLAVE)
//   GET  grupos                                  -> lista de grupos con códigos y conteos
//   GET  grupo&id=<uuid>                         -> estudiantes del grupo con estrellas por tema
//   POST reiniciar_pin   { estudiante_id }      -> { pin }  (el PIN nuevo se muestra una sola vez)
//   POST desbloquear     { estudiante_id }
//   POST baja | alta     { estudiante_id }
// Fase 1: un solo maestro (el dueño). Todo lo demás exige su sesión.
const crypto = require("crypto");
const { ErrorHttp, sql, crearSesion, sesion, hashPin, nuevoPin, ipDe, revisarLimite, anotarFallo, responder, cuerpo, manejar, requerida } = require("./_lib/comun");

const SESION_HORAS = 12;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();

function uuid(valor) {
  if (!UUID.test(String(valor || ""))) throw new ErrorHttp(400, "Datos no válidos.");
  return String(valor);
}

async function entrar(req, res) {
  const clave = "profe:" + ipDe(req);
  await revisarLimite(clave, 8);
  const esperada = requerida("PANEL_CLAVE", 10);
  const dada = String(cuerpo(req).clave || "");
  if (!crypto.timingSafeEqual(sha(dada), sha(esperada))) {
    await anotarFallo(clave);
    await new Promise((r) => setTimeout(r, 700));
    throw new ErrorHttp(401, "Clave incorrecta.");
  }
  responder(res, 200, { token: crearSesion({ tipo: "profe" }, SESION_HORAS * 3600) });
}

async function grupos(req, res) {
  const filas = await sql()`
    select g.id, g.curso, g.materia, g.anio_escolar, g.codigo, g.activo,
      (select count(*)::int from matriculas m join estudiantes e on e.id = m.estudiante_id where m.grupo_id = g.id and e.estado = 'activo') as estudiantes,
      (select count(*)::int from intentos i where i.grupo_id = g.id and i.terminado > now() - interval '7 days') as intentos_7d
    from grupos g order by g.anio_escolar desc, g.curso, g.materia`;
  responder(res, 200, { grupos: filas });
}

async function grupo(req, res) {
  const id = uuid(new URL(req.url, "http://x").searchParams.get("id"));
  const g = (await sql()`select id, curso, materia, anio_escolar, codigo from grupos where id = ${id}`)[0];
  if (!g) throw new ErrorHttp(404, "No encuentro ese grupo.");
  const estudiantes = await sql()`
    select m.numero, e.id, e.nombre, e.estado, e.fallos, e.bloqueado_hasta,
           coalesce(s.intentos, 0) as intentos, s.ultimo, coalesce(s.salidas, 0) as salidas
    from matriculas m
    join estudiantes e on e.id = m.estudiante_id
    left join (select estudiante_id, count(*)::int as intentos, max(terminado) as ultimo, sum(salidas)::int as salidas
               from intentos where grupo_id = ${id} group by estudiante_id) s on s.estudiante_id = e.id
    where m.grupo_id = ${id} order by m.numero`;
  // estrellas = la mejor de cada paso (modo) de cada tema, sumadas por tema
  const temas = await sql()`
    select estudiante_id, tema, sum(mejor)::int as estrellas
    from (select estudiante_id, tema, modo, max(puntos) as mejor from intentos where grupo_id = ${id} group by estudiante_id, tema, modo) x
    group by estudiante_id, tema`;
  const porEst = {};
  temas.forEach((t) => { (porEst[t.estudiante_id] = porEst[t.estudiante_id] || {})[t.tema] = t.estrellas; });
  const salida = estudiantes.map((e) => {
    const t = porEst[e.id] || {};
    return {
      numero: e.numero, id: e.id, nombre: e.nombre, estado: e.estado,
      bloqueado: !!(e.bloqueado_hasta && new Date(e.bloqueado_hasta) > new Date()),
      intentos: e.intentos, ultimo: e.ultimo, salidas: e.salidas, temas: t,
      estrellas: Object.keys(t).reduce((n, k) => n + t[k], 0),
    };
  });
  responder(res, 200, { grupo: g, estudiantes: salida });
}

async function reiniciarPin(req, res) {
  const id = uuid(cuerpo(req).estudiante_id);
  const pin = nuevoPin();
  const r = await sql()`update estudiantes set pin_hash = ${hashPin(pin)}, fallos = 0, bloqueado_hasta = null where id = ${id} returning id`;
  if (!r.length) throw new ErrorHttp(404, "No encuentro a ese estudiante.");
  responder(res, 200, { pin });
}

async function desbloquear(req, res) {
  const id = uuid(cuerpo(req).estudiante_id);
  const r = await sql()`update estudiantes set fallos = 0, bloqueado_hasta = null where id = ${id} returning id`;
  if (!r.length) throw new ErrorHttp(404, "No encuentro a ese estudiante.");
  responder(res, 200, { ok: true });
}

async function baja(req, res) {
  const id = uuid(cuerpo(req).estudiante_id);
  const r = await sql()`update estudiantes set estado = 'baja', baja_en = now() where id = ${id} returning id`;
  if (!r.length) throw new ErrorHttp(404, "No encuentro a ese estudiante.");
  responder(res, 200, { ok: true });
}

async function alta(req, res) {
  const id = uuid(cuerpo(req).estudiante_id);
  const r = await sql()`update estudiantes set estado = 'activo', baja_en = null where id = ${id} returning id`;
  if (!r.length) throw new ErrorHttp(404, "No encuentro a ese estudiante.");
  responder(res, 200, { ok: true });
}

const ACCIONES = {
  entrar:         { metodo: "POST", publica: true, fn: entrar },
  grupos:         { metodo: "GET", fn: grupos },
  grupo:          { metodo: "GET", fn: grupo },
  reiniciar_pin:  { metodo: "POST", fn: reiniciarPin },
  desbloquear:    { metodo: "POST", fn: desbloquear },
  baja:           { metodo: "POST", fn: baja },
  alta:           { metodo: "POST", fn: alta },
};

module.exports = manejar(async (req, res) => {
  const a = ACCIONES[new URL(req.url, "http://x").searchParams.get("accion")];
  if (!a) throw new ErrorHttp(404, "Acción desconocida.");
  if (req.method !== a.metodo) throw new ErrorHttp(405, "Método no permitido.");
  if (!a.publica) sesion(req, "profe");
  await a.fn(req, res);
});
