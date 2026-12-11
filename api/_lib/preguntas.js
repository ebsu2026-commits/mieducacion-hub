// Preguntas de las evaluaciones. Las arma y las corrige el SERVIDOR con los mismos datos de Practica (temas.json,
// que genera herramientas/practica/build.js). Cada pregunta guardada lleva su respuesta correcta (campo r);
// lo que se manda al navegador sale de publica(), que la deja fuera.
//
// Tipos (las actividades de Practica, menos «descubre», que no tiene preguntas):
//   une      dibujo -> elegir la palabra entre 4                  15 s
//   escucha  voz -> elegir el dibujo entre 4                      15 s
//   arma     dibujo + voz -> ordenar las letras                   30 s
//   escribe  dibujo + voz -> escribir la palabra                  30 s
//   frases   voz -> ordenar las palabras de la frase              30 s
const crypto = require("crypto");
const TEMAS = require("./temas.json");

const POR_TIPO = 3;                                   // 5 tipos x 3 = 15 preguntas
const TIPOS = ["une", "escucha", "arma", "escribe", "frases"];
const LIMITE = { une: 15, escucha: 15, arma: 30, escribe: 30, frases: 30 };   // segundos por pregunta
const MARGEN = 2;                                     // segundos extra por la demora de la conexión

function mezclar(lista) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// "le père" -> ["le ", "père"]; en francés el artículo ya viene escrito y solo se arma/escribe la palabra
function partes(texto, idioma) {
  const m = idioma === "fr" && texto.match(/^(l'|le |la |les )/);
  return m ? [m[0], texto.slice(m[0].length)] : ["", texto];
}
const normal = (s) => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().replace(/œ/g, "oe");
const traduccion = (p, idioma) => (idioma === "fr" && p.o.esFr) || p.o.es;
const esLetra = (c) => c !== " " && c !== "-" && c !== "'";

function tema(id) { return TEMAS.find((t) => t.id === id); }

// 4 opciones: la correcta y 3 distintas, con la correcta en un lugar al azar
function opciones(palabras, correcta, valor) {
  const otras = mezclar(palabras.filter((p) => p !== correcta && valor(p) !== valor(correcta))).slice(0, 3);
  const lista = mezclar([correcta, ...otras]);
  return { op: lista.map(valor), r: lista.indexOf(correcta) };
}

function armar(tipo, p, idioma, palabras) {
  if (tipo === "une") return { t: tipo, d: p.d, ...opciones(palabras, p, (x) => x[idioma]) };
  if (tipo === "escucha") return { t: tipo, a: p.a[idioma], ...opciones(palabras, p, (x) => x.d) };
  if (tipo === "arma" || tipo === "escribe") {
    const [pre, texto] = partes(p[idioma], idioma);
    const base = { t: tipo, d: p.d, es: p.es, a: p.a[idioma], pre };
    if (tipo === "escribe") return { ...base, r: normal(texto) };
    const letras = texto.split("").filter(esLetra);
    return { ...base, forma: texto.split("").map((c) => (esLetra(c) ? "" : c)), letras: mezclar(letras), r: letras.join("").toLowerCase() };
  }
  // frases
  const texto = p.o[idioma], fin = (texto.match(/\s?[.?!]$/) || [""])[0];
  const palabrasFrase = texto.slice(0, texto.length - fin.length).split(" ");
  return { t: tipo, d: p.d, es: traduccion(p, idioma), a: p.o.a[idioma], fin: fin.trim(), banco: mezclar(palabrasFrase), r: palabrasFrase.join(" ") };
}

// Las 15 preguntas de un intento: 3 palabras distintas por tipo, orden de tipos fijo y palabras al azar
function sortear(idTema, idioma) {
  const t = tema(idTema);
  if (!t) throw new Error("Tema desconocido: " + idTema);
  const preguntas = [];
  for (const tipo of TIPOS) {
    mezclar(t.palabras).slice(0, POR_TIPO).forEach((p) => {
      const q = armar(tipo, p, idioma, t.palabras);
      q.lim = LIMITE[tipo];
      preguntas.push(q);
    });
  }
  return preguntas;
}

// Lo que ve el estudiante: la pregunta sin la respuesta correcta
function publica(q) {
  const { r, ...resto } = q;
  return resto;
}

// ¿Es correcta la respuesta? Cualquier cosa rara cuenta como incorrecta, nunca como error del servidor.
function corregir(q, dada) {
  try {
    if (q.t === "une" || q.t === "escucha") return Number.isInteger(dada) && dada === q.r;
    if (q.t === "arma") return typeof dada === "string" && dada.toLowerCase() === q.r;
    if (q.t === "escribe") {
      let escrito = normal(dada);
      const pre = q.pre || "";
      if (pre && escrito.indexOf(normal(pre)) === 0) escrito = escrito.slice(normal(pre).length).trim();   // escribió también el artículo
      return escrito === q.r;
    }
    if (q.t === "frases") return Array.isArray(dada) && dada.length < 40 && dada.every((x) => typeof x === "string") && dada.join(" ") === q.r;
  } catch (e) { /* respuesta con forma inesperada */ }
  return false;
}

module.exports = { sortear, publica, corregir, tema, TEMAS, LIMITE, MARGEN, POR_TIPO, TIPOS };
