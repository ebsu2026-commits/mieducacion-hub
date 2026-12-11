// GET /api/yo  (con la sesión del estudiante)  ->  { nombre, grupos, estrellas: { en, fr } }
// Sirve para comprobar que la sesión guardada en el aparato sigue siendo válida (por ejemplo, que no lo hayan dado de baja).
const { ErrorHttp, sql, sesion, responder, soloMetodo, manejar, nombrePila } = require("./_lib/comun");

module.exports = manejar(async (req, res) => {
  soloMetodo(req, "GET");
  const { id } = sesion(req, "est");
  const e = (await sql()`select nombre, estado from estudiantes where id = ${id}`)[0];
  if (!e || e.estado !== "activo") throw new ErrorHttp(401, "Tu sesión no es válida. Vuelve a entrar.");

  const grupos = await sql()`
    select g.curso, g.materia from matriculas m join grupos g on g.id = m.grupo_id
    where m.estudiante_id = ${id} and g.activo order by g.materia`;
  // las estrellas que cuentan: la mejor de cada paso de cada tema
  const filas = await sql()`
    select idioma, sum(mejor)::int as estrellas
    from (select idioma, tema, modo, max(puntos) as mejor from intentos where estudiante_id = ${id} group by idioma, tema, modo) x
    group by idioma`;
  const estrellas = { en: 0, fr: 0 };
  filas.forEach((f) => { estrellas[f.idioma] = f.estrellas; });
  responder(res, 200, { nombre: nombrePila(e.nombre), grupos, estrellas });
});
