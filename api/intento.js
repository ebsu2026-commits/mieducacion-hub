// POST /api/intento  { idioma, tema, modo, estrellas, segundos, salidas, hace }  ->  { contado }
// Guarda que el estudiante terminó un paso de un tema. En esta fase el aparato informa las estrellas (0 a 3);
// el tiempo medido por el servidor y la evaluación con horario llegan en la fase 2.
// El intento se ata al grupo del estudiante que corresponde al idioma (Inglés o Francés). Si no está matriculado
// en ese idioma, no se guarda (contado: false) y la práctica sigue funcionando igual.
const { ErrorHttp, sql, sesion, responder, cuerpo, soloMetodo, manejar, MATERIA_DE } = require("./_lib/comun");

const MODOS = ["descubre", "une", "escucha", "arma", "escribe", "frases"];
const entero = (v, min, max) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};

module.exports = manejar(async (req, res) => {
  soloMetodo(req, "POST");
  const { id } = sesion(req, "est");
  const b = cuerpo(req);

  const idioma = b.idioma;
  const tema = String(b.tema || "");
  const modo = String(b.modo || "");
  if (!MATERIA_DE[idioma] || !/^[a-z]{2,20}$/.test(tema) || !MODOS.includes(modo)) throw new ErrorHttp(400, "Datos no válidos.");
  const estrellas = entero(b.estrellas, 0, 3);
  const segundos = entero(b.segundos, 0, 3600);
  const salidas = entero(b.salidas, 0, 200);
  const hace = entero(b.hace, 0, 7 * 24 * 3600);   // si el intento esperó sin internet, cuántos segundos pasaron desde que terminó

  const e = (await sql()`select centro_id, estado from estudiantes where id = ${id}`)[0];
  if (!e || e.estado !== "activo") throw new ErrorHttp(401, "Tu sesión no es válida. Vuelve a entrar.");

  const recientes = (await sql()`select count(*)::int as n from intentos where estudiante_id = ${id} and terminado > now() - interval '1 hour'`)[0].n;
  if (recientes >= 400) throw new ErrorHttp(429, "Demasiados registros seguidos. Espera un rato.");

  const g = (await sql()`
    select g.id from matriculas m join grupos g on g.id = m.grupo_id
    where m.estudiante_id = ${id} and g.activo and g.materia = ${MATERIA_DE[idioma]}
    order by g.anio_escolar desc limit 1`)[0];
  if (!g) return responder(res, 200, { contado: false, motivo: "sin_grupo" });

  await sql()`
    insert into intentos (centro_id, estudiante_id, grupo_id, tema, idioma, modo, aciertos, total, puntos, segundos, salidas, iniciado, terminado)
    values (${e.centro_id}, ${id}, ${g.id}, ${tema}, ${idioma}, ${modo}, ${estrellas}, 3, ${estrellas}, ${segundos}, ${salidas},
            now() - make_interval(secs => ${hace + segundos}), now() - make_interval(secs => ${hace}))`;
  responder(res, 200, { contado: true });
});
