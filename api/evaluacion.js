// /api/evaluacion?accion=...  Evaluaciones con horario, lado del estudiante.
//   GET  lista                                   -> evaluaciones de sus grupos y cómo va en cada una
//   POST empezar   { reto_id }                   -> empieza (o retoma) su único intento y devuelve la pregunta en curso
//   POST responder { intento_id, n, respuesta, salidas }  -> corrige, avanza y devuelve la siguiente pregunta
//
// Reglas (ver herramientas/practica/DISENO_CUENTAS.md):
//  - Todo se decide con el reloj del servidor (now() de la base), nunca con el del aparato.
//  - Antes de abrir: no se puede empezar. Después del cierre: se puede, pero el intento queda «fuera de tiempo» y no cuenta
//    hasta que el maestro lo apruebe. Lo que decide es la hora en que EMPIEZA el intento.
//  - Un solo intento. Si se corta la conexión, lo retoma: la pregunta en curso conserva su reloj; si ya venció, cuenta como fallada.
//  - Cada pregunta tiene su límite en segundos (+ un margen por la conexión). Pasado el límite, la respuesta no vale.
//  - La nota (0 a 100) se calcula en el servidor. El estudiante la ve solo cuando la evaluación cierra.
const { ErrorHttp, sql, sesion, responder, cuerpo, manejar } = require("./_lib/comun");
const { sortear, publica, corregir, tema, MARGEN, POR_TIPO, TIPOS } = require("./_lib/preguntas");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOTAL = POR_TIPO * TIPOS.length;

function uuid(v) {
  if (!UUID.test(String(v || ""))) throw new ErrorHttp(400, "Datos no válidos.");
  return String(v);
}
async function estudiante(req) {
  const { id } = sesion(req, "est");
  const e = (await sql()`select id, centro_id, estado from estudiantes where id = ${id}`)[0];
  if (!e || e.estado !== "activo") throw new ErrorHttp(401, "Tu sesión no es válida. Vuelve a entrar.");
  return e;
}
const nota = (aciertos, total) => Math.round((100 * aciertos) / total);

// ---------------------------------------------------------------- lista
async function lista(req, res) {
  const e = await estudiante(req);
  const filas = await sql()`
    select r.id, r.tema, r.idioma, r.abre, r.cierra, g.curso, now() as ahora,
           i.terminado, i.cuenta, i.fuera_de_tiempo, i.aciertos, i.total, i.nota
    from matriculas m
    join grupos g on g.id = m.grupo_id and g.activo
    join retos r on r.grupo_id = g.id
    left join reto_intentos i on i.reto_id = r.id and i.estudiante_id = m.estudiante_id and not i.anulado
    where m.estudiante_id = ${e.id} and r.cierra > now() - interval '30 days'
    order by r.abre desc`;
  const retos = filas.map((f) => {
    const ahora = new Date(f.ahora), cerrada = ahora >= new Date(f.cierra), abierta = ahora >= new Date(f.abre) && !cerrada;
    const t = tema(f.tema);
    const mio = { estado: f.cuenta === null ? "sin_empezar" : f.terminado ? "hecho" : "en_curso" };   // sin intento: la unión da null
    if (mio.estado === "hecho") {
      mio.fuera_de_tiempo = f.fuera_de_tiempo;
      // la nota se ve solo al cierre
      if (cerrada) { mio.nota = f.nota; mio.aciertos = f.aciertos; mio.total = f.total; mio.cuenta = f.cuenta; }
    }
    return {
      id: f.id, tema: f.tema, idioma: f.idioma, titulo: t ? t.titulo : { es: f.tema, en: f.tema, fr: f.tema }, curso: f.curso,
      abre: f.abre, cierra: f.cierra, ahora: f.ahora, estado: cerrada ? "cerrada" : abierta ? "abierta" : "proxima", mio,
    };
  });
  responder(res, 200, { retos, preguntas: TOTAL });
}

// ---------------------------------------------------------------- un intento
// Cierra la pregunta en curso con (ok, dada) y pasa a la siguiente (o termina). Es una escritura «si todavía sigue en la pregunta n»:
// si dos envíos llegan a la vez, solo uno gana y el otro recibe el estado actual.
async function cerrarPregunta(i, ok, dada, seg, salidas) {
  const entrada = { ok, seg: Math.round(seg * 10) / 10, dada: dada == null ? null : dada };
  const previos = (i.respuestas || []).filter((x) => x.ok).length + (ok ? 1 : 0);
  const fin = i.actual + 1 >= i.total;
  const r = await sql()`
    update reto_intentos set
      respuestas = respuestas || ${JSON.stringify([entrada])}::jsonb,
      actual = actual + 1,
      pregunta_desde = now(),
      salidas = greatest(salidas, ${salidas}::int),
      terminado = case when ${fin}::boolean then now() else null end,
      aciertos = case when ${fin}::boolean then ${previos}::int else null end,
      nota = case when ${fin}::boolean then ${nota(previos, i.total)}::int else null end
    where id = ${i.id} and actual = ${i.actual} and terminado is null
    returning id`;
  return r.length === 1;
}

async function leerIntento(id) {
  return (await sql()`
    select i.id, i.estudiante_id, i.preguntas, i.respuestas, i.actual, i.total, i.terminado, i.cuenta, i.fuera_de_tiempo, i.salidas,
           i.aciertos, i.nota, extract(epoch from (now() - i.pregunta_desde))::float8 as seg,
           r.cierra, r.tema, r.idioma, now() as ahora
    from reto_intentos i join retos r on r.id = i.reto_id where i.id = ${id}`)[0];
}

// Si la pregunta en curso ya venció (se fue de la pantalla, se cayó la conexión...), se da por fallada y se sigue.
async function alDia(i) {
  if (!i.terminado && i.seg > i.preguntas[i.actual].lim + MARGEN) {
    await cerrarPregunta(i, false, null, i.preguntas[i.actual].lim, i.salidas);
    return leerIntento(i.id);
  }
  return i;
}

// Resumen de un intento terminado. Mientras la evaluación sigue abierta NO dice qué respuestas fueron buenas (para que no
// se pasen respuestas por WhatsApp): solo cuántas contestó, cuánto tardó y cuántas veces salió de la pantalla.
// Al cierre se añade, pregunta por pregunta, si acertó.
function sinContestar(dada) { return dada === null || dada === undefined || dada === "" || (Array.isArray(dada) && !dada.length); }
function resumen(i, visible) {
  const resp = i.respuestas || [];
  const preguntas = resp.map((x, k) => {
    const f = { t: i.preguntas[k].t, respondida: !sinContestar(x.dada), seg: x.seg };
    if (visible) f.ok = !!x.ok;
    return f;
  });
  return {
    total: i.total, respondidas: preguntas.filter((f) => f.respondida).length, segundos: Math.round(resp.reduce((n, x) => n + (x.seg || 0), 0)),
    salidas: i.salidas, preguntas,
  };
}

function estadoDe(i) {
  if (i.terminado) {
    const cerrada = new Date(i.ahora) >= new Date(i.cierra);
    const salida = { terminado: true, fuera_de_tiempo: i.fuera_de_tiempo, cierra: i.cierra, total: i.total, visible: cerrada, resumen: resumen(i, cerrada) };
    if (cerrada) { salida.nota = i.nota; salida.aciertos = i.aciertos; salida.cuenta = i.cuenta; }
    return salida;
  }
  const q = i.preguntas[i.actual];
  return {
    terminado: false, intento_id: i.id, n: i.actual, total: i.total, idioma: i.idioma, tema: i.tema,
    pregunta: publica(q), restante_ms: Math.max(0, Math.round((q.lim - i.seg) * 1000)), fuera_de_tiempo: i.fuera_de_tiempo,
  };
}

async function empezar(req, res) {
  const e = await estudiante(req);
  const retoId = uuid(cuerpo(req).reto_id);
  const r = (await sql()`
    select r.id, r.centro_id, r.tema, r.idioma, r.abre, r.cierra, now() as ahora
    from retos r join grupos g on g.id = r.grupo_id and g.activo
    join matriculas m on m.grupo_id = g.id and m.estudiante_id = ${e.id}
    where r.id = ${retoId}`)[0];
  if (!r) throw new ErrorHttp(404, "No encuentro esa evaluación en tus grupos.");

  let i = (await sql()`select id from reto_intentos where reto_id = ${r.id} and estudiante_id = ${e.id} and not anulado`)[0];
  if (!i) {
    if (new Date(r.ahora) < new Date(r.abre)) throw new ErrorHttp(403, "Esta evaluación todavía no abre.");
    const fuera = new Date(r.ahora) >= new Date(r.cierra);
    const preguntas = sortear(r.tema, r.idioma);
    await sql()`
      insert into reto_intentos (centro_id, reto_id, estudiante_id, preguntas, total, cuenta, fuera_de_tiempo)
      values (${r.centro_id}, ${r.id}, ${e.id}, ${JSON.stringify(preguntas)}::jsonb, ${preguntas.length}, ${!fuera}, ${fuera})
      on conflict (reto_id, estudiante_id) where not anulado do nothing`;
    i = (await sql()`select id from reto_intentos where reto_id = ${r.id} and estudiante_id = ${e.id} and not anulado`)[0];
  }
  const intento = await alDia(await leerIntento(i.id));
  responder(res, 200, estadoDe(intento));
}

async function responderPregunta(req, res) {
  const e = await estudiante(req);
  const b = cuerpo(req);
  const id = uuid(b.intento_id);
  const n = Math.floor(Number(b.n));
  const salidas = Math.min(200, Math.max(0, Math.floor(Number(b.salidas)) || 0));
  let i = await leerIntento(id);
  if (!i || i.estudiante_id !== e.id) throw new ErrorHttp(404, "No encuentro ese intento.");
  i = await alDia(i);
  // ¿la respuesta es para la pregunta que sigue en curso? Si no (envío repetido o tardío), solo se devuelve dónde va
  if (i.terminado || n !== i.actual) return responder(res, 200, { ...estadoDe(i), repetida: true });

  const q = i.preguntas[i.actual];
  const ok = i.seg <= q.lim + MARGEN && corregir(q, b.respuesta);
  const dada = typeof b.respuesta === "string" ? b.respuesta.slice(0, 80) : Array.isArray(b.respuesta) ? b.respuesta.slice(0, 20).map((x) => String(x).slice(0, 30)) : b.respuesta;
  await cerrarPregunta(i, ok, dada, Math.min(i.seg, q.lim + MARGEN), salidas);
  responder(res, 200, estadoDe(await leerIntento(id)));   // no se dice si acertó: la nota se ve al cierre
}

const ACCIONES = {
  lista:     { metodo: "GET", fn: lista },
  empezar:   { metodo: "POST", fn: empezar },
  responder: { metodo: "POST", fn: responderPregunta },
};

module.exports = manejar(async (req, res) => {
  const a = ACCIONES[new URL(req.url, "http://x").searchParams.get("accion")];
  if (!a) throw new ErrorHttp(404, "Acción desconocida.");
  if (req.method !== a.metodo) throw new ErrorHttp(405, "Método no permitido.");
  await a.fn(req, res);
});
