// POST /api/entrar  { codigo, numero, pin }  ->  { token, nombre, grupos }
// El estudiante entra con el código de su grupo (el de Inglés o el de Francés), su número de lista y su PIN.
// Seguridad: el PIN solo se compara con hash; 5 fallos bloquean al estudiante 15 minutos; además hay un tope de fallos por IP.
const { ErrorHttp, sql, crearSesion, pinCorrecto, ipDe, revisarLimite, anotarFallo, responder, cuerpo, soloMetodo, manejar, nombrePila } = require("./_lib/comun");

const SESION_DIAS = 60;
const MAL = "El código, tu número o tu PIN no son correctos.";
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = manejar(async (req, res) => {
  soloMetodo(req, "POST");
  const clave = "est:" + ipDe(req);
  // varios estudiantes pueden compartir la misma IP (el wifi del centro), por eso el tope por IP es alto;
  // el freno real contra adivinar un PIN es el bloqueo de cada estudiante
  await revisarLimite(clave, 120);

  const b = cuerpo(req);
  const codigo = String(b.codigo || "").trim().toUpperCase();
  const numero = parseInt(b.numero, 10);
  const pin = String(b.pin || "").trim();
  if (!/^[A-Z0-9]{6}$/.test(codigo) || !(numero > 0 && numero < 200) || !/^\d{4}$/.test(pin)) {
    throw new ErrorHttp(400, "Revisa el código (6 letras o números), tu número de lista y tu PIN de 4 números.");
  }

  const e = (await sql()`
    select e.id, e.nombre, e.pin_hash, e.fallos, e.bloqueado_hasta, e.estado
    from grupos g
    join matriculas m on m.grupo_id = g.id
    join estudiantes e on e.id = m.estudiante_id
    where g.codigo = ${codigo} and g.activo and m.numero = ${numero}`)[0];

  if (!e || e.estado !== "activo") {
    await anotarFallo(clave);
    await pausa(400);
    throw new ErrorHttp(401, MAL);
  }
  if (e.bloqueado_hasta && new Date(e.bloqueado_hasta) > new Date()) {
    throw new ErrorHttp(429, "Tu acceso está bloqueado unos minutos por demasiados intentos. Prueba más tarde o pídele a tu maestro que reinicie tu PIN.");
  }
  if (!pinCorrecto(pin, e.pin_hash)) {
    await sql()`update estudiantes set
        fallos = case when fallos + 1 >= 5 then 0 else fallos + 1 end,
        bloqueado_hasta = case when fallos + 1 >= 5 then now() + interval '15 minutes' else bloqueado_hasta end
      where id = ${e.id}`;
    await anotarFallo(clave);
    throw new ErrorHttp(401, MAL);
  }

  await sql()`update estudiantes set fallos = 0, bloqueado_hasta = null where id = ${e.id}`;
  const grupos = await sql()`
    select g.curso, g.materia from matriculas m join grupos g on g.id = m.grupo_id
    where m.estudiante_id = ${e.id} and g.activo order by g.materia`;
  responder(res, 200, {
    token: crearSesion({ tipo: "est", id: e.id }, SESION_DIAS * 24 * 3600),
    nombre: nombrePila(e.nombre),
    grupos,
  });
});
