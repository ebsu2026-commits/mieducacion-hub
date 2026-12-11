// /api/profe?accion=...  Todo lo que usa el panel del maestro (/profe).
//   POST entrar          { clave }              -> { token }              (la clave es la variable PANEL_CLAVE)
//   GET  grupos                                  -> lista de grupos con códigos y conteos
//   GET  grupo&id=<uuid>                         -> estudiantes del grupo con estrellas por tema
//   POST reiniciar_pin   { estudiante_id }      -> { pin }  (el PIN nuevo se muestra una sola vez)
//   POST desbloquear     { estudiante_id }
//   POST baja | alta     { estudiante_id }
// Evaluaciones con horario (fase 2):
//   GET  retos                                   -> todas, con cuántos la hicieron y el promedio
//   POST reto_crear      { grupos:[uuid], tema, abre, cierra }   (fechas "AAAA-MM-DDTHH:mm", hora de Santo Domingo)
//   GET  reto&id=<uuid>                          -> notas de cada estudiante
//   POST reto_horario    { id, abre, cierra }    | reto_cerrar { id } | reto_abrir { id } | reto_borrar { id }
//   POST intento_aprobar { intento_id }          -> un intento fuera de tiempo pasa a contar
//   POST intento_extra   { intento_id }          -> anula ese intento (queda en el historial) para que lo haga otra vez
// Fase 1: un solo maestro (el dueño). Todo lo demás exige su sesión.
const crypto = require("crypto");
const { tema: buscarTema } = require("./_lib/preguntas");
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

// ---------------------------------------------------------------- evaluaciones
// "2026-12-12T19:00" (hora de Santo Domingo, UTC-4 todo el año) -> instante
function momento(valor) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(valor || ""))) throw new ErrorHttp(400, "La fecha no es válida.");
  const d = new Date(valor + ":00-04:00");
  if (Number.isNaN(d.getTime())) throw new ErrorHttp(400, "La fecha no es válida.");
  return d.toISOString();
}

async function retos(req, res) {
  const filas = await sql()`
    select r.id, r.tema, r.idioma, r.abre, r.cierra, g.curso, g.materia, g.anio_escolar, now() as ahora,
      (select count(*)::int from matriculas m join estudiantes e on e.id = m.estudiante_id where m.grupo_id = g.id and e.estado = 'activo') as estudiantes,
      (select count(*)::int from reto_intentos i where i.reto_id = r.id and not i.anulado and i.terminado is not null) as hechos,
      (select round(avg(i.nota))::int from reto_intentos i where i.reto_id = r.id and not i.anulado and i.terminado is not null and i.cuenta) as promedio
    from retos r join grupos g on g.id = r.grupo_id
    order by r.abre desc limit 200`;
  responder(res, 200, { retos: filas });
}

async function retoCrear(req, res) {
  const b = cuerpo(req);
  const t = buscarTema(String(b.tema || ""));
  if (!t) throw new ErrorHttp(400, "Ese tema no existe.");
  const ids = Array.isArray(b.grupos) ? b.grupos.slice(0, 20).map(uuid) : [];
  if (!ids.length) throw new ErrorHttp(400, "Elige al menos un grupo.");
  const abre = momento(b.abre), cierra = momento(b.cierra);
  if (new Date(cierra) <= new Date(abre)) throw new ErrorHttp(400, "El cierre debe ser después de la apertura.");
  if (new Date(cierra) <= new Date()) throw new ErrorHttp(400, "El cierre ya pasó.");
  const creados = [];
  for (const gid of ids) {
    const g = (await sql()`select id, centro_id, materia from grupos where id = ${gid} and activo`)[0];
    if (!g) throw new ErrorHttp(404, "No encuentro uno de los grupos.");
    const idioma = g.materia === "ingles" ? "en" : "fr";
    const r = await sql()`insert into retos (centro_id, grupo_id, tema, idioma, abre, cierra) values (${g.centro_id}, ${g.id}, ${t.id}, ${idioma}, ${abre}, ${cierra}) returning id`;
    creados.push(r[0].id);
  }
  responder(res, 200, { creados });
}

async function reto(req, res) {
  const id = uuid(new URL(req.url, "http://x").searchParams.get("id"));
  const r = (await sql()`
    select r.id, r.tema, r.idioma, r.abre, r.cierra, g.id as grupo_id, g.curso, g.materia, g.anio_escolar, now() as ahora
    from retos r join grupos g on g.id = r.grupo_id where r.id = ${id}`)[0];
  if (!r) throw new ErrorHttp(404, "No encuentro esa evaluación.");
  const filas = await sql()`
    select m.numero, e.id, e.nombre, e.estado,
           i.id as intento_id, i.terminado, i.cuenta, i.fuera_de_tiempo, i.aciertos, i.total, i.nota, i.salidas, i.actual, i.respuestas, i.preguntas,
           (select count(*)::int from reto_intentos a where a.reto_id = ${id} and a.estudiante_id = e.id and a.anulado) as anulados
    from matriculas m join estudiantes e on e.id = m.estudiante_id
    left join reto_intentos i on i.reto_id = ${id} and i.estudiante_id = e.id and not i.anulado
    where m.grupo_id = ${r.grupo_id} order by m.numero`;
  const estudiantes = filas.map((f) => {
    const resp = f.respuestas || [];
    return {
      numero: f.numero, id: f.id, nombre: f.nombre, estado: f.estado, anulados: f.anulados,
      intento_id: f.intento_id || null,
      situacion: !f.intento_id ? "sin_hacer" : f.terminado ? "hecho" : "en_curso",
      cuenta: f.cuenta, fuera_de_tiempo: f.fuera_de_tiempo, aciertos: f.aciertos, total: f.total, nota: f.nota, salidas: f.salidas || 0,
      avance: f.intento_id ? resp.length : 0,
      segundos: Math.round(resp.reduce((n, x) => n + (x.seg || 0), 0)),
      // para ver dónde falló: tipo de cada pregunta, si acertó y cuánto tardó
      detalle: resp.map((x, k) => ({ t: f.preguntas[k].t, ok: x.ok, seg: x.seg })),
    };
  });
  responder(res, 200, { reto: r, estudiantes });
}

async function retoHorario(req, res) {
  const b = cuerpo(req), id = uuid(b.id);
  const abre = momento(b.abre), cierra = momento(b.cierra);
  if (new Date(cierra) <= new Date(abre)) throw new ErrorHttp(400, "El cierre debe ser después de la apertura.");
  const r = await sql()`update retos set abre = ${abre}, cierra = ${cierra} where id = ${id} returning id`;
  if (!r.length) throw new ErrorHttp(404, "No encuentro esa evaluación.");
  responder(res, 200, { ok: true });
}

async function retoCerrar(req, res) {
  const id = uuid(cuerpo(req).id);
  const r = await sql()`update retos set cierra = now(), abre = least(abre, now() - interval '1 minute') where id = ${id} returning id`;
  if (!r.length) throw new ErrorHttp(404, "No encuentro esa evaluación.");
  responder(res, 200, { ok: true });
}

async function retoAbrir(req, res) {
  const id = uuid(cuerpo(req).id);
  const r = await sql()`update retos set abre = now() where id = ${id} and abre > now() and cierra > now() returning id`;
  if (!r.length) throw new ErrorHttp(400, "Solo se puede abrir ahora una evaluación que todavía no abrió y no ha cerrado. Para otra cosa, cambia el horario.");
  responder(res, 200, { ok: true });
}

async function retoBorrar(req, res) {
  const id = uuid(cuerpo(req).id);
  const n = (await sql()`select count(*)::int as n from reto_intentos where reto_id = ${id}`)[0].n;
  if (n) throw new ErrorHttp(400, "Ya tiene intentos de estudiantes. Para no perder las notas, ciérrala en lugar de borrarla.");
  const r = await sql()`delete from retos where id = ${id} returning id`;
  if (!r.length) throw new ErrorHttp(404, "No encuentro esa evaluación.");
  responder(res, 200, { ok: true });
}

async function intentoAprobar(req, res) {
  const id = uuid(cuerpo(req).intento_id);
  const r = await sql()`update reto_intentos set cuenta = true where id = ${id} and terminado is not null returning id`;
  if (!r.length) throw new ErrorHttp(404, "No encuentro ese intento terminado.");
  responder(res, 200, { ok: true });
}

async function intentoExtra(req, res) {
  const id = uuid(cuerpo(req).intento_id);
  const r = await sql()`update reto_intentos set anulado = true where id = ${id} and not anulado returning id`;
  if (!r.length) throw new ErrorHttp(404, "No encuentro ese intento.");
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
  retos:          { metodo: "GET", fn: retos },
  reto_crear:     { metodo: "POST", fn: retoCrear },
  reto:           { metodo: "GET", fn: reto },
  reto_horario:   { metodo: "POST", fn: retoHorario },
  reto_cerrar:    { metodo: "POST", fn: retoCerrar },
  reto_abrir:     { metodo: "POST", fn: retoAbrir },
  reto_borrar:    { metodo: "POST", fn: retoBorrar },
  intento_aprobar: { metodo: "POST", fn: intentoAprobar },
  intento_extra:  { metodo: "POST", fn: intentoExtra },
};

module.exports = manejar(async (req, res) => {
  const a = ACCIONES[new URL(req.url, "http://x").searchParams.get("accion")];
  if (!a) throw new ErrorHttp(404, "Acción desconocida.");
  if (req.method !== a.metodo) throw new ErrorHttp(405, "Método no permitido.");
  if (!a.publica) sesion(req, "profe");
  await a.fn(req, res);
});
