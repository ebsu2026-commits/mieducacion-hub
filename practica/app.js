/* Practica — vocabulario de inglés y francés paso a paso: descubrir, unir, escuchar, armar y escribir.
   Direcciones:  #/en  ·  #/en/familia  ·  #/en/familia/une      El avance se guarda en localStorage. */
(function () {
  "use strict";
  var TEMAS = window.TEMAS || [];
  var app = document.getElementById("app");
  var CLAVE = "mie-practica-v1";
  var IDIOMAS = { en: "Inglés", fr: "Francés" };
  var PASOS = [
    { id: "descubre", ico: "👂", nombre: "Descubre", desc: "Toca cada dibujo y escucha cómo se dice." },
    { id: "une", ico: "🧲", nombre: "Une", desc: "Arrastra cada palabra a su dibujo y comprueba." },
    { id: "escucha", ico: "🎧", nombre: "Escucha", desc: "Oye la palabra y toca el dibujo correcto." },
    { id: "arma", ico: "🔤", nombre: "Arma la palabra", desc: "Ordena las letras para escribirla." },
    { id: "escribe", ico: "✍️", nombre: "Escribe", desc: "El reto: escríbela tú solo." },
    { id: "frases", ico: "💬", nombre: "Frases", desc: "Arma expresiones comunes del tema." },
  ];
  var turno = 0; // cambia al salir de una pantalla: anula los temporizadores pendientes

  // ---------------------------------------------------------------- utilidades
  function el(tag, cls, texto) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto != null) e.textContent = texto;
    return e;
  }
  function boton(texto, cls, fn) {
    var b = el("button", cls || "btn", texto);
    b.type = "button";
    if (fn) b.addEventListener("click", fn);
    return b;
  }
  function enlace(texto, href, cls) {
    var a = el("a", cls, texto);
    a.href = href;
    return a;
  }
  function mezclar(lista) {
    var a = lista.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i];
      a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function luego(ms, fn) {
    var mio = turno;
    setTimeout(function () { if (mio === turno) fn(); }, ms);
  }
  function dibujo(p) {
    var d = el("span", "dibujo");
    if (p.d.charAt(0) === "#") { d.className += " color"; d.style.setProperty("--c", p.d); }
    else if (/^\d+$/.test(p.d)) { d.className += " numero"; d.textContent = p.d; }
    else d.textContent = p.d;
    d.setAttribute("aria-hidden", "true");
    return d;
  }
  // Velocidad de la voz. No se regrabó nada: el navegador reproduce el mismo MP3 más despacio (playbackRate)
  // y, con preservesPitch, sin que la voz se vuelva grave. Se recuerda en localStorage junto al avance.
  var VELOCIDADES = [
    { v: 0.6, ico: "🐢", nombre: "Lento" },
    { v: 0.8, ico: "🚶", nombre: "Medio" },
    { v: 1, ico: "🐇", nombre: "Normal" },
  ];
  function velocidad() {
    var v = avance.velocidad;
    return VELOCIDADES.some(function (x) { return x.v === v; }) ? v : 1; // ignora valores raros guardados
  }
  var voz = null;
  function decir(p, lang, despues) {
    try {
      if (voz) { voz.onended = null; voz.pause(); }
      voz = new Audio("/practica/audio/" + p.a[lang]);
      voz.playbackRate = velocidad();
      voz.preservesPitch = voz.webkitPreservesPitch = true; // true ya es el valor por defecto; Safari antiguo usa el prefijo
      if (despues) voz.onended = despues;
      voz.play().catch(function () { /* el navegador puede exigir un toque antes */ });
    } catch (e) { /* el audio es opcional */ }
  }
  // Como esperar un tiempo fijo cortaría una voz lenta, espera `ms` y, si el audio aún suena, a que termine.
  function luegoDeOir(ms, fn) {
    luego(ms, function () {
      var a = voz, mio = turno, hecho = false;
      function seguir() { if (hecho) return; hecho = true; if (mio === turno) fn(); }
      if (!a || a.paused || a.ended) { seguir(); return; }
      a.addEventListener("ended", seguir, { once: true });
      a.addEventListener("pause", seguir, { once: true }); // si otro audio lo interrumpe, no se queda esperando
    });
  }
  // tres botones (🐢 🚶 🐇) para elegir la velocidad; se dibujan en la barra superior de cada pantalla
  function controlVelocidad() {
    var caja = el("div", "velocidad");
    caja.setAttribute("role", "group");
    caja.setAttribute("aria-label", "Velocidad de la voz");
    VELOCIDADES.forEach(function (o) {
      var b = boton("", "", function () {
        avance.velocidad = o.v; guardar();
        if (voz) voz.playbackRate = o.v; // también al audio que esté sonando
        Array.prototype.forEach.call(caja.children, function (x) { x.setAttribute("aria-pressed", x === b); });
        if (window.mieTrack) window.mieTrack("practica_velocidad", { velocidad: o.v });
      });
      b.appendChild(document.createTextNode(o.ico));
      b.appendChild(el("span", "nombre", " " + o.nombre)); // en pantallas angostas solo se ve el icono (ver estilo.css)
      b.setAttribute("aria-label", "Voz " + o.nombre.toLowerCase());
      b.setAttribute("aria-pressed", o.v === velocidad());
      caja.appendChild(b);
    });
    return caja;
  }
  // el francés a veces se construye distinto que el inglés y trae su propia traducción (esFr)
  function traduccion(p, lang) { return (lang === "fr" && p.o.esFr) || p.o.es; }
  // una expresión (p.o) con su traducción y botón para oírla
  function expresion(p, lang) {
    var fila = el("div", "expresion");
    var b = boton("🔊", "oir-frase", function () { decir(p.o, lang); });
    b.setAttribute("aria-label", "Escuchar la frase");
    var t = el("div"), f = el("b", "", p.o[lang]);
    f.lang = lang;
    t.appendChild(f);
    t.appendChild(el("small", "", traduccion(p, lang)));
    fila.appendChild(b);
    fila.appendChild(t);
    return fila;
  }
  var ac = null;
  function sonido(bien) {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
      o.frequency.setValueAtTime(bien ? 660 : 200, t);
      if (bien) o.frequency.setValueAtTime(990, t + 0.1);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.3);
    } catch (e) { /* opcional */ }
  }
  // en francés el artículo se muestra ya escrito: el estudiante arma o escribe solo la palabra
  function partes(texto, lang) {
    var m = lang === "fr" && texto.match(/^(l'|le |la |les )/);
    return m ? [m[0], texto.slice(m[0].length)] : ["", texto];
  }

  // ---------------------------------------------------------------- avance
  var avance = {};
  try { avance = JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch (e) { avance = {}; }
  function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(avance)); } catch (e) { /* sin almacenamiento */ } }
  function estrellasDe(lang, tema, paso) { return ((avance[lang] || {})[tema] || {})[paso] || 0; }
  function totalTema(lang, tema) { return PASOS.reduce(function (n, p) { return n + estrellasDe(lang, tema, p.id); }, 0); }
  function anotar(lang, tema, paso, n) {
    avance[lang] = avance[lang] || {};
    avance[lang][tema] = avance[lang][tema] || {};
    avance[lang][tema][paso] = Math.max(n, avance[lang][tema][paso] || 0);
    avance.idioma = lang;
    guardar();
    if (window.mieTrack) window.mieTrack("practica_paso", { tema: tema, paso: paso, lang: lang, estrellas: n });
  }
  function estrellas(n) {
    var s = el("span", "estrellas");
    s.setAttribute("aria-label", n + " de 3 estrellas");
    s.appendChild(document.createTextNode("★★★".slice(0, n)));
    s.appendChild(el("i", "", "★★★".slice(n)));
    return s;
  }
  function barra(valor, maximo) {
    var b = el("div", "avance"), i = el("i");
    i.style.width = Math.round((100 * valor) / maximo) + "%";
    b.appendChild(i);
    return b;
  }

  // ---------------------------------------------------------------- cuenta del estudiante (opcional)
  // Con la sesión iniciada, cada paso terminado también se envía al servidor y el maestro ve las estrellas.
  // Sin sesión o sin internet, Practica funciona igual: el avance siempre se guarda en este aparato.
  var CLAVE_SESION = "mie-practica-sesion", CLAVE_COLA = "mie-practica-pendientes";
  var sesion = null;
  var medida = null; // paso en curso: cuándo empezó y cuántas veces salió de la pantalla
  var vaciando = false;
  try { sesion = JSON.parse(localStorage.getItem(CLAVE_SESION)); } catch (e) { sesion = null; }
  if (!sesion || !sesion.token) sesion = null;

  function leerCola() { try { return JSON.parse(localStorage.getItem(CLAVE_COLA)) || []; } catch (e) { return []; } }
  function guardarCola(c) { try { localStorage.setItem(CLAVE_COLA, JSON.stringify(c.slice(-30))); } catch (e) { /* sin almacenamiento */ } }
  // Al cambiar de sesión se vacía la cola: lo pendiente de un estudiante nunca se envía con la sesión de otro.
  function guardarSesion(s) {
    sesion = s;
    guardarCola([]);
    try { if (s) localStorage.setItem(CLAVE_SESION, JSON.stringify(s)); else localStorage.removeItem(CLAVE_SESION); } catch (e) { /* sin almacenamiento */ }
  }

  // Llama al servidor y siempre responde a fn({ estado, datos }); estado 0 = no hubo conexión.
  function api(metodo, ruta, cuerpo, fn) {
    if (!window.fetch) { fn({ estado: 0, datos: {} }); return; }
    var opciones = { method: metodo, headers: { "Content-Type": "application/json" } };
    if (sesion) opciones.headers.Authorization = "Bearer " + sesion.token;
    if (cuerpo) opciones.body = JSON.stringify(cuerpo);
    fetch(ruta, opciones).then(function (r) {
      return r.json().then(function (d) { return d; }, function () { return {}; }).then(function (d) { fn({ estado: r.status, datos: d }); });
    }, function () { fn({ estado: 0, datos: {} }); });
  }

  function enviarIntento(it, fn) {
    api("POST", "/api/intento", {
      idioma: it.idioma, tema: it.tema, modo: it.modo, estrellas: it.estrellas, segundos: it.segundos, salidas: it.salidas,
      hace: Math.round((Date.now() - it.fin) / 1000), // si esperó sin internet, el servidor lo fecha cuando realmente terminó
    }, fn);
  }

  // Reenvía, de uno en uno, los pasos que se terminaron sin conexión.
  function vaciarCola() {
    var cola = leerCola();
    if (!sesion || !cola.length || vaciando) return;
    vaciando = true;
    enviarIntento(cola[0], function (r) {
      vaciando = false;
      if (r.estado === 0 || r.estado === 429 || r.estado >= 500) return; // sigue sin poder: queda para después
      guardarCola(leerCola().slice(1)); // 200 o 400: ya se envió o ya no sirve
      if (r.estado === 401) { guardarSesion(null); return; }
      vaciarCola();
    });
  }

  // Avisa a fn cómo quedó: "ok", "sin_grupo", "sin_conexion", "sesion" (hay que volver a entrar) o "error".
  function registrar(lang, tema, paso, n, fn) {
    if (!sesion) return;
    var it = {
      idioma: lang, tema: tema, modo: paso, estrellas: n, fin: Date.now(),
      segundos: medida ? Math.round((Date.now() - medida.inicio) / 1000) : 0, salidas: medida ? medida.salidas : 0,
    };
    enviarIntento(it, function (r) {
      if (r.estado === 200) { fn(r.datos.contado ? "ok" : "sin_grupo"); vaciarCola(); }
      else if (r.estado === 401) { guardarSesion(null); fn("sesion"); }
      else if (r.estado === 400) fn("error");
      else { guardarCola(leerCola().concat([it])); fn("sin_conexion"); }
    });
  }
  document.addEventListener("visibilitychange", function () { if (document.hidden && medida) medida.salidas++; });

  function barraCuenta() {
    var c = el("div", "cuenta");
    if (sesion) {
      var curso = sesion.grupos && sesion.grupos[0] ? sesion.grupos[0].curso : "";
      c.appendChild(el("span", "", "👤 " + sesion.nombre + (curso ? " · " + curso : "")));
      c.appendChild(boton("Salir", "", function () { guardarSesion(null); mostrar(); }));
    } else {
      c.appendChild(enlace("👤 Entrar con mi PIN", "#/entrar", "entrar"));
    }
    return c;
  }

  function entrada() {
    var lang = avance.idioma || "en";
    cabecera("👤 Entrar con mi PIN", "Tu maestro te dio una tarjeta con tu código, tu número y tu PIN.", "#/" + lang, "Temas");
    var f = el("form", "formulario"), aviso = el("p", "mensaje"), campos = {};
    function campo(id, rotulo, atributos) {
      var l = el("label", "", rotulo), i = el("input");
      i.id = id;
      Object.keys(atributos).forEach(function (k) { i.setAttribute(k, atributos[k]); });
      l.appendChild(i);
      f.appendChild(l);
      campos[id] = i;
    }
    campo("codigo", "Código de tu grupo", { maxlength: "6", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "ABC123" });
    campo("numero", "Tu número de lista", { maxlength: "3", inputmode: "numeric", pattern: "[0-9]*", autocomplete: "off" });
    campo("pin", "Tu PIN de 4 números", { type: "password", maxlength: "4", inputmode: "numeric", pattern: "[0-9]*", autocomplete: "off" });
    var enviar = el("button", "btn primario", "Entrar");
    enviar.type = "submit";
    f.appendChild(enviar);
    f.appendChild(aviso);
    f.appendChild(el("p", "nota", "Tu maestro podrá ver tus estrellas y cuánto practicas. No escribas datos personales."));
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      enviar.disabled = true;
      aviso.className = "mensaje";
      aviso.textContent = "Entrando…";
      api("POST", "/api/entrar", { codigo: campos.codigo.value, numero: campos.numero.value, pin: campos.pin.value }, function (r) {
        enviar.disabled = false;
        if (r.estado === 200) {
          guardarSesion({ token: r.datos.token, nombre: r.datos.nombre, grupos: r.datos.grupos });
          location.hash = "#/" + lang;
        } else {
          aviso.className = "mensaje mal";
          aviso.textContent = r.datos.error || (r.estado === 0 ? "No hay conexión a internet." : "No se pudo entrar. Intenta de nuevo.");
          campos.pin.value = "";
        }
      });
    });
    app.appendChild(f);
  }

  // ---------------------------------------------------------------- pantallas de menú
  function cabecera(titulo, sub, atras, textoAtras) {
    var nodos = [], c = el("div", "crumb");
    if (atras) c.appendChild(enlace("← " + textoAtras, atras));
    c.appendChild(controlVelocidad());
    nodos.push(c);
    nodos.push(el("h1", "", titulo));
    if (sub) nodos.push(el("p", "sub", sub));
    nodos.forEach(function (n) { app.appendChild(n); });
  }

  function inicio(lang) {
    cabecera("Practica " + IDIOMAS[lang].toLowerCase(), "Escoge un tema. Gana estrellas en cada paso.");
    app.appendChild(barraCuenta());
    var evals = el("div", "evaluaciones");
    app.appendChild(evals);
    cargarEvaluaciones(evals);
    var sel = el("div", "idiomas");
    ["en", "fr"].forEach(function (l) {
      sel.appendChild(boton(l === "en" ? "English" : "Français", l === lang ? "on" : "", function () { avance.idioma = l; guardar(); location.hash = "#/" + l; }));
    });
    app.appendChild(sel);
    var total = TEMAS.reduce(function (n, t) { return n + totalTema(lang, t.id); }, 0), maximo = TEMAS.length * PASOS.length * 3;
    app.appendChild(el("p", "sub", "⭐ Llevas " + total + " de " + maximo + " estrellas"));
    app.appendChild(barra(total, maximo));
    var rejilla = el("div", "temas");
    TEMAS.forEach(function (t) {
      var n = totalTema(lang, t.id), a = enlace("", "#/" + lang + "/" + t.id, "tema" + (n === PASOS.length * 3 ? " completo" : ""));
      a.appendChild(el("span", "ico", t.icono));
      var b = el("b", "", t.titulo[lang]); b.lang = lang; a.appendChild(b);
      a.appendChild(el("small", "", t.titulo.es));
      a.appendChild(barra(n, PASOS.length * 3));
      rejilla.appendChild(a);
    });
    app.appendChild(rejilla);
  }

  function menuTema(lang, tema) {
    cabecera(tema.icono + " " + tema.titulo[lang], tema.titulo.es + " · " + tema.palabras.length + " palabras", "#/" + lang, "Temas");
    var lista = el("div", "pasos"), sugerido = false;
    PASOS.forEach(function (p) {
      var n = estrellasDe(lang, tema.id, p.id);
      var a = enlace("", "#/" + lang + "/" + tema.id + "/" + p.id, "paso" + (!n && !sugerido ? " siguiente" : ""));
      if (!n) sugerido = true;
      a.appendChild(el("span", "n", p.ico));
      var d = el("div");
      d.appendChild(el("b", "", p.nombre));
      d.appendChild(el("small", "", p.desc));
      a.appendChild(d);
      a.appendChild(estrellas(n));
      lista.appendChild(a);
    });
    app.appendChild(lista);
    if (tema.mision) {
      var cumplida = misionCumplida(lang, tema.id);
      var m = enlace("", "#/" + lang + "/" + tema.id + "/mision", "paso mision");
      m.appendChild(el("span", "n", "🎯"));
      var md = el("div");
      md.appendChild(el("b", "", "Misión: " + tema.mision.titulo));
      md.appendChild(el("small", "", "Demuéstraselo a tu maestro."));
      m.appendChild(md);
      m.appendChild(el("span", "hecha", cumplida ? "✅" : "➜"));
      app.appendChild(m);
    }
    var det = el("details", "expresiones");
    det.appendChild(el("summary", "", "💬 Expresiones comunes de este tema"));
    tema.palabras.forEach(function (p) { det.appendChild(expresion(p, lang)); });
    app.appendChild(det);
  }

  function terminar(lang, tema, paso, n) {
    anotar(lang, tema.id, paso.id, n);
    turno++;
    app.innerHTML = "";
    cabecera(tema.icono + " " + tema.titulo[lang], paso.nombre, "#/" + lang + "/" + tema.id, "Pasos");
    var caja = el("div", "final");
    caja.appendChild(el("div", "fiesta", n === 3 ? "🎉🏆🎉" : "👏"));
    caja.appendChild(estrellas(n));
    caja.appendChild(el("p", "mensaje bien", n === 3 ? "¡Perfecto!" : n === 2 ? "¡Muy bien! Puedes llegar a 3 estrellas." : "¡Lo lograste! Practica otra vez para mejorar."));
    if (sesion) {
      var guardado = el("p", "guardado", "Guardando para tu maestro…");
      caja.appendChild(guardado);
      registrar(lang, tema.id, paso.id, n, function (estado) {
        guardado.textContent = {
          ok: "✅ Guardado para tu maestro",
          sin_grupo: "ℹ️ No estás en un grupo de " + IDIOMAS[lang] + ": se guardó solo en este aparato.",
          sin_conexion: "📴 Sin internet: se enviará cuando te conectes.",
          sesion: "Tu sesión terminó. Entra otra vez para que cuente.",
          error: "No se pudo guardar para tu maestro.",
        }[estado];
      });
    }
    var acciones = el("div", "acciones"), i = PASOS.indexOf(paso), sig = PASOS[i + 1];
    acciones.appendChild(sig ? enlace("Siguiente: " + sig.nombre + " →", "#/" + lang + "/" + tema.id + "/" + sig.id, "btn primario") : enlace("Elegir otro tema →", "#/" + lang, "btn primario"));
    acciones.appendChild(boton("↺ Repetir", "btn", mostrar));
    caja.appendChild(acciones);
    app.appendChild(caja);
    sonido(true);
  }

  // ---------------------------------------------------------------- 1. descubre
  function descubre(lang, tema, paso) {
    var oidas = {}, rejilla = el("div", "tarjetas"), msg = el("p", "mensaje"), panel = el("div", "panel-frase");
    panel.appendChild(el("p", "sub", "Toca un dibujo para ver cómo se usa en una frase."));
    var seguir = boton("Ya las escuché ✓", "btn primario", function () { terminar(lang, tema, paso, 3); });
    seguir.disabled = true;
    function contar() {
      var f = tema.palabras.length - Object.keys(oidas).length;
      msg.textContent = f ? "Te faltan " + f + " por escuchar" : "¡Las escuchaste todas!";
      seguir.disabled = !!f;
    }
    tema.palabras.forEach(function (p, i) {
      var t = boton("", "tarjeta", function () {
        panel.innerHTML = "";
        panel.appendChild(expresion(p, lang));
        decir(p, lang, function () { decir(p.o, lang); });
        t.classList.remove("sonando"); void t.offsetWidth; t.classList.add("sonando", "oida");
        oidas[i] = true; contar();
      });
      t.appendChild(dibujo(p));
      var w = el("span", "palabra", p[lang]); w.lang = lang; t.appendChild(w);
      t.appendChild(el("small", "", p.es));
      rejilla.appendChild(t);
    });
    app.appendChild(rejilla);
    app.appendChild(msg);
    var a = el("div", "acciones"); a.appendChild(seguir); app.appendChild(a);
    app.appendChild(panel);
    contar();
  }

  // ---------------------------------------------------------------- 2. une (arrastrar o tocar)
  function une(lang, tema, paso) {
    var destinos = el("div", "destinos"), banco = el("div", "banco"), msg = el("p", "mensaje"), elegida = null, intentos = 0;
    var comprobar = boton("Comprobar ✓", "btn primario", revisar);

    function actualizar() {
      comprobar.disabled = !!banco.querySelector(".ficha");
      banco.hidden = !banco.querySelector(".ficha");
    }
    function elegir(f) {
      if (elegida) elegida.classList.remove("elegida");
      elegida = f;
      if (f) f.classList.add("elegida");
    }
    function colocar(ficha, destino) {
      if (!destino || destino.classList.contains("bien")) return;
      var hueco = destino.querySelector(".hueco"), previa = hueco.querySelector(".ficha");
      if (previa && previa !== ficha) banco.appendChild(previa);
      destino.classList.remove("mal");
      hueco.appendChild(ficha);
      elegir(null);
      msg.textContent = "";
      actualizar();
    }
    function devolver(ficha) {
      banco.hidden = false;
      banco.appendChild(ficha);
      actualizar();
    }
    function arrastrable(ficha) {
      ficha.addEventListener("pointerdown", function (e) {
        if (ficha.dataset.fija) { decir(tema.palabras[+ficha.dataset.i], lang); return; }
        e.preventDefault(); e.stopPropagation();
        var x = e.clientX, y = e.clientY, copia = null, sobre = null;
        decir(tema.palabras[+ficha.dataset.i], lang);
        function mover(ev) {
          if (!copia && Math.hypot(ev.clientX - x, ev.clientY - y) < 8) return;
          if (!copia) { copia = ficha.cloneNode(true); copia.className = "ficha fantasma"; document.body.appendChild(copia); }
          copia.style.left = ev.clientX + "px"; copia.style.top = ev.clientY + "px";
          var bajo = document.elementFromPoint(ev.clientX, ev.clientY);
          var d = bajo && bajo.closest(".destino");
          if (sobre && sobre !== d) sobre.classList.remove("sobre");
          sobre = d; if (d) d.classList.add("sobre");
        }
        function soltar(ev) {
          window.removeEventListener("pointermove", mover);
          window.removeEventListener("pointerup", soltar);
          window.removeEventListener("pointercancel", soltar);
          if (sobre) sobre.classList.remove("sobre");
          if (copia) {
            copia.remove();
            if (ev.type === "pointerup" && sobre) colocar(ficha, sobre);
            else if (ev.type === "pointerup") devolver(ficha);
          } else if (ficha.parentNode === banco) {
            elegir(elegida === ficha ? null : ficha);
          } else if (elegida && elegida !== ficha) {
            colocar(elegida, ficha.closest(".destino"));
          } else {
            devolver(ficha); // tocar una palabra ya puesta la quita
          }
        }
        window.addEventListener("pointermove", mover);
        window.addEventListener("pointerup", soltar);
        window.addEventListener("pointercancel", soltar);
      });
      // teclado: Enter elige la ficha
      ficha.addEventListener("click", function (e) { if (e.detail === 0 && !ficha.dataset.fija) { elegir(ficha); decir(tema.palabras[+ficha.dataset.i], lang); } });
    }
    function revisar() {
      intentos++;
      var mal = 0;
      Array.prototype.forEach.call(destinos.children, function (d) {
        var f = d.querySelector(".ficha");
        if (!f || d.classList.contains("bien")) return;
        if (f.dataset.i === d.dataset.i) { d.classList.add("bien"); f.dataset.fija = "1"; }
        else { d.classList.add("mal"); mal++; }
      });
      if (!mal) {
        sonido(true);
        msg.className = "mensaje bien"; msg.textContent = "¡Todo correcto!";
        comprobar.disabled = true;
        luego(1100, function () { terminar(lang, tema, paso, intentos === 1 ? 3 : intentos === 2 ? 2 : 1); });
        return;
      }
      sonido(false);
      msg.className = "mensaje mal"; msg.textContent = "Hay " + mal + " en otro lugar. Inténtalo de nuevo.";
      comprobar.disabled = true;
      luego(1200, function () {
        Array.prototype.forEach.call(destinos.querySelectorAll(".destino.mal"), function (d) {
          var f = d.querySelector(".ficha"); d.classList.remove("mal"); if (f) devolver(f);
        });
      });
    }

    mezclar(tema.palabras.map(function (p, i) { return i; })).forEach(function (i) {
      var p = tema.palabras[i], d = el("div", "destino");
      d.dataset.i = i;
      d.appendChild(dibujo(p));
      d.appendChild(el("div", "hueco"));
      d.setAttribute("tabindex", "0");
      d.addEventListener("click", function () { if (elegida) colocar(elegida, d); });
      d.addEventListener("keydown", function (e) { if (e.key === "Enter" && elegida) colocar(elegida, d); });
      destinos.appendChild(d);
    });
    mezclar(tema.palabras.map(function (p, i) { return i; })).forEach(function (i) {
      var f = boton(tema.palabras[i][lang], "ficha");
      f.dataset.i = i; f.lang = lang;
      arrastrable(f);
      banco.appendChild(f);
    });
    app.appendChild(el("p", "sub", "Arrastra cada palabra a su dibujo (o toca la palabra y luego el dibujo)."));
    app.appendChild(destinos);
    app.appendChild(msg);
    var a = el("div", "acciones"); a.appendChild(comprobar); app.appendChild(a);
    app.appendChild(banco);
    actualizar();
  }

  // ---------------------------------------------------------------- 3. escucha
  function escucha(lang, tema, paso) {
    var orden = mezclar(tema.palabras), k = 0, errores = 0, bloqueado = false;
    var cuenta = el("p", "sub"), msg = el("p", "mensaje"), rejilla = el("div", "tarjetas");
    var oir = boton("🔊 Escuchar", "btn oir", function () { decir(orden[k], lang); });
    function preguntar() {
      bloqueado = false;
      cuenta.textContent = "Palabra " + (k + 1) + " de " + orden.length;
      msg.textContent = "";
      Array.prototype.forEach.call(rejilla.children, function (t) { t.classList.remove("bien", "mal"); });
      decir(orden[k], lang);
    }
    mezclar(tema.palabras).forEach(function (p) {
      var t = boton("", "tarjeta", function () {
        if (bloqueado) return;
        if (p === orden[k]) {
          bloqueado = true;
          t.classList.add("bien"); sonido(true);
          msg.className = "mensaje bien"; msg.textContent = "✓ " + p[lang] + " = " + p.es;
          luego(1300, function () {
            k++;
            if (k < orden.length) preguntar();
            else terminar(lang, tema, paso, !errores ? 3 : errores <= 2 ? 2 : 1);
          });
        } else {
          errores++;
          t.classList.remove("mal"); void t.offsetWidth; t.classList.add("mal"); sonido(false);
          msg.className = "mensaje mal"; msg.textContent = "No es esa. Escucha otra vez.";
          luego(500, function () { decir(orden[k], lang); });
        }
      });
      t.setAttribute("aria-label", p.es);
      t.appendChild(dibujo(p));
      rejilla.appendChild(t);
    });
    app.appendChild(cuenta);
    var a = el("div", "acciones"); a.appendChild(oir); app.appendChild(a);
    app.appendChild(msg);
    app.appendChild(rejilla);
    preguntar();
  }

  // ---------------------------------------------------------------- 4 y 5. armar / escribir
  function ronda(lang, tema, paso, preparar, deFrases) {
    var orden = mezclar(tema.palabras).slice(0, 6), k = 0, errores = 0;
    var zona = el("div", "pregunta");
    app.appendChild(zona);
    function siguiente() {
      k++;
      if (k < orden.length) pintar();
      else terminar(lang, tema, paso, !errores ? 3 : errores <= 3 ? 2 : 1);
    }
    function pintar() {
      var p = orden[k];
      zona.innerHTML = "";
      zona.appendChild(el("p", "sub", (deFrases ? "Frase " : "Palabra ") + (k + 1) + " de " + orden.length));
      zona.appendChild(dibujo(p));
      zona.appendChild(el("p", deFrases ? "traduccion" : "sub", deFrases ? traduccion(p, lang) : p.es));
      var sonar = function () { decir(deFrases ? p.o : p, lang); };
      zona.appendChild(boton("🔊 Escuchar", "btn oir", sonar));
      preparar(p, zona, function () { errores++; }, siguiente);
      sonar();
    }
    pintar();
  }

  function acierto(p, lang, msg, siguiente) {
    sonido(true);
    msg.className = "mensaje bien"; msg.textContent = "✓ ¡Correcto! " + p[lang];
    decir(p, lang);
    luegoDeOir(1500, siguiente);
  }

  function arma(lang, tema, paso) {
    ronda(lang, tema, paso, function (p, zona, fallo, siguiente) {
      var pr = partes(p[lang], lang), texto = pr[1], fila = el("div", "letras"), banco = el("div", "letras"), msg = el("p", "mensaje");
      var casillas = [], hecho = false;
      if (pr[0]) fila.appendChild(el("span", "fijo", pr[0]));
      texto.split("").forEach(function (c) {
        if (c === " " || c === "-" || c === "'") { fila.appendChild(el("span", "fijo", c === " " ? "  " : c)); return; }
        var s = boton("", "casilla", function () { quitar(s); });
        s.dataset.ok = c;
        casillas.push(s); fila.appendChild(s);
      });
      function quitar(s) {
        if (hecho || !s.ficha || s.fija) return;
        s.ficha.disabled = false; s.ficha = null; s.textContent = ""; s.classList.remove("llena", "mal");
      }
      function poner(f) {
        var libre = casillas.filter(function (s) { return !s.ficha; })[0];
        if (hecho || !libre || f.disabled) return;
        libre.ficha = f; libre.textContent = f.textContent; libre.classList.add("llena"); f.disabled = true;
        msg.textContent = "";
        if (casillas.every(function (s) { return s.ficha; })) revisar();
      }
      function revisar() {
        var mal = casillas.filter(function (s) { return s.textContent.toLowerCase() !== s.dataset.ok.toLowerCase(); });
        if (!mal.length) { hecho = true; acierto(p, lang, msg, siguiente); return; }
        fallo(); sonido(false);
        mal.forEach(function (s) { s.classList.add("mal"); });
        msg.className = "mensaje mal"; msg.textContent = "Casi. Las letras en rojo van en otro lugar.";
        luego(1100, function () { mal.forEach(quitar); });
      }
      mezclar(casillas.map(function (s) { return s.dataset.ok; })).forEach(function (c) {
        var f = boton(c, "letra", function () { poner(f); });
        banco.appendChild(f);
      });
      var pista = boton("💡 Pista", "btn", function () {
        if (hecho) return;
        var i = 0;
        while (i < casillas.length && casillas[i].textContent === casillas[i].dataset.ok) i++;
        var s = casillas[i];
        if (!s) return;
        quitar(s);
        var f = Array.prototype.filter.call(banco.children, function (b) { return !b.disabled && b.textContent === s.dataset.ok; })[0];
        if (!f) { // la letra está puesta más adelante: la libera
          var otra = casillas.slice(i + 1).filter(function (x) { return x.textContent === s.dataset.ok; })[0];
          if (otra) { f = otra.ficha; quitar(otra); }
        }
        if (!f) return;
        fallo();
        s.ficha = f; s.textContent = f.textContent; s.classList.add("llena"); f.disabled = true; s.fija = true;
        if (casillas.every(function (x) { return x.ficha; })) revisar();
      });
      [fila, msg, banco, pista].forEach(function (n) { zona.appendChild(n); });
    });
  }

  function normal(s) { return s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().replace(/œ/g, "oe"); }
  function sinAcentos(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, ""); }

  function escribe(lang, tema, paso) {
    ronda(lang, tema, paso, function (p, zona, fallo, siguiente) {
      var pr = partes(p[lang], lang), fila = el("div", "escribir"), campo = el("input"), msg = el("p", "mensaje"), veces = 0, hecho = false;
      if (pr[0]) fila.appendChild(el("span", "fijo", pr[0]));
      campo.type = "text"; campo.autocomplete = "off"; campo.setAttribute("autocapitalize", "none"); campo.spellcheck = false;
      campo.setAttribute("aria-label", "Escribe la palabra"); campo.placeholder = "escribe aquí";
      fila.appendChild(campo);
      function revisar() {
        if (hecho || !campo.value.trim()) return;
        var escrito = normal(campo.value), correcto = normal(pr[1]);
        if (pr[0] && escrito.indexOf(normal(pr[0])) === 0) escrito = escrito.slice(normal(pr[0]).length).trim(); // escribió también el artículo
        if (escrito === correcto) { hecho = true; acierto(p, lang, msg, siguiente); return; }
        veces++; fallo(); sonido(false);
        msg.className = "mensaje mal";
        if (sinAcentos(escrito) === sinAcentos(correcto)) msg.textContent = "¡Casi! Revisa los acentos.";
        else if (veces >= 2) msg.textContent = "Se escribe: " + pr[1] + ". Ahora escríbela tú.";
        else msg.textContent = "No es así. Escúchala otra vez.";
        decir(p, lang);
        campo.select();
      }
      campo.addEventListener("keydown", function (e) { if (e.key === "Enter") revisar(); });
      var a = el("div", "acciones");
      a.appendChild(boton("Comprobar ✓", "btn primario", revisar));
      if (lang === "fr") ["é", "è", "ê", "à", "ç", "ô"].forEach(function (c) {
        a.appendChild(boton(c, "btn", function () { campo.value += c; campo.focus(); }));
      });
      [fila, msg, a].forEach(function (n) { zona.appendChild(n); });
      campo.focus({ preventScroll: true });
    });
  }

  // ---------------------------------------------------------------- 6. frases: ordenar las palabras
  function frases(lang, tema, paso) {
    ronda(lang, tema, paso, function (p, zona, fallo, siguiente) {
      var texto = p.o[lang], fin = (texto.match(/\s?[.?!]$/) || [""])[0];
      var correctas = texto.slice(0, texto.length - fin.length).split(" ");
      var linea = el("div", "linea"), banco = el("div", "letras"), msg = el("p", "mensaje"), hecho = false;
      var comprobar = boton("Comprobar ✓", "btn primario", revisar);
      linea.setAttribute("aria-label", "Tu frase");
      function actualizar() { comprobar.disabled = hecho || linea.querySelectorAll(".ficha").length !== correctas.length; }
      mezclar(correctas).forEach(function (palabra) {
        var f = boton(palabra, "ficha", function () {
          if (hecho) return;
          (f.parentNode === banco ? linea.insertBefore(f, punto) : banco.appendChild(f));
          msg.textContent = "";
          Array.prototype.forEach.call(linea.querySelectorAll(".ficha"), function (x) { x.classList.remove("mal"); });
          f.classList.remove("mal");
          actualizar();
        });
        f.lang = lang;
        banco.appendChild(f);
      });
      var punto = el("span", "fijo", fin.trim());
      linea.appendChild(punto);
      function revisar() {
        var puestas = Array.prototype.slice.call(linea.querySelectorAll(".ficha"));
        var mal = puestas.filter(function (f, i) { return f.textContent !== correctas[i]; });
        if (!mal.length) {
          hecho = true; actualizar(); sonido(true);
          msg.className = "mensaje bien"; msg.textContent = "✓ " + texto;
          decir(p.o, lang);
          luegoDeOir(2600, siguiente);
          return;
        }
        fallo(); sonido(false);
        mal.forEach(function (f) { f.classList.add("mal"); });
        msg.className = "mensaje mal"; msg.textContent = "Casi. Las palabras en rojo van en otro orden.";
      }
      [el("p", "sub", "Toca las palabras en orden."), linea, msg, banco].forEach(function (n) { zona.appendChild(n); });
      var a = el("div", "acciones"); a.appendChild(comprobar); zona.appendChild(a);
      actualizar();
    }, true);
  }

  // ---------------------------------------------------------------- misión: demostrarlo ante el maestro
  // Cuatro momentos en la misma pantalla: elegir → ensayar → presentar (solo dibujos) → revisión del maestro.
  // No da estrellas: los puntos los pone el maestro en su Registro. Aquí solo se recuerda que se cumplió.
  function misionCumplida(lang, tema) { return !!((avance[lang] || {})[tema] || {}).mision; }
  var CRITERIOS = ["Dice las frases completas", "Se le entiende la pronunciación", "Las dice sin ayuda"];

  function mision(lang, tema) {
    var zona = el("div", "zona-mision"), elegidas = tema.mision.grupos.map(function () { return []; }); // índices de palabra por grupo
    app.appendChild(zona);
    function poner(nodos) {
      if (voz) voz.pause();
      zona.innerHTML = "";
      nodos.forEach(function (n) { zona.appendChild(n); });
      window.scrollTo(0, 0);
    }
    function acciones(botones) {
      var a = el("div", "acciones");
      botones.forEach(function (b) { a.appendChild(b); });
      return a;
    }
    // lo elegido, en orden: { p: palabra (para el dibujo), f: frase, marca }
    function seleccion() {
      var salida = [];
      tema.mision.grupos.forEach(function (g, k) {
        elegidas[k].forEach(function (i) { salida.push({ p: tema.palabras[i], f: g.frases[i], marca: g.marca }); });
      });
      return salida;
    }
    function figura(x) {
      var d = el("div", "figura");
      d.appendChild(dibujo(x.p));
      if (x.marca) d.appendChild(el("span", "marca", x.marca));
      return d;
    }
    function fila(x) { // dibujo + frase + traducción + audio
      var f = expresion({ o: x.f }, lang);
      f.insertBefore(figura(x), f.firstChild);
      return f;
    }

    function elegir() {
      var seguir = boton("Preparar mis frases →", "btn primario", ensayar), nodos = [], pintores = [];
      function pintar() {
        pintores.forEach(function (fn) { fn(); });
        seguir.disabled = !tema.mision.grupos.every(function (g, k) { return elegidas[k].length === g.n; });
      }
      tema.mision.grupos.forEach(function (g, k) {
        var titulo = el("p", "traduccion"), rejilla = el("div", "tarjetas");
        var tarjetas = tema.palabras.map(function (p, i) {
          var t = boton("", "tarjeta", function () {
            var pos = elegidas[k].indexOf(i);
            if (pos >= 0) elegidas[k].splice(pos, 1);
            else {
              if (elegidas[k].length === g.n) elegidas[k].shift(); // ya estaba completo: sale la más antigua
              elegidas[k].push(i);
              decir(p, lang);
            }
            pintar();
          });
          t.appendChild(dibujo(p));
          var w = el("span", "palabra", p[lang]); w.lang = lang; t.appendChild(w);
          rejilla.appendChild(t);
          return t;
        });
        pintores.push(function () {
          titulo.textContent = (g.marca ? g.marca + " " : "") + g.pide + " (" + elegidas[k].length + " de " + g.n + ")";
          tarjetas.forEach(function (t, i) {
            t.setAttribute("aria-pressed", elegidas[k].indexOf(i) >= 0);
            // lo elegido en otro grupo no se puede repetir (no puede gustar y no gustar)
            t.disabled = elegidas.some(function (otras, j) { return j !== k && otras.indexOf(i) >= 0; });
          });
        });
        nodos.push(titulo, rejilla);
      });
      nodos.push(acciones([seguir]));
      poner(nodos);
      pintar();
    }

    function ensayar() {
      var nodos = [el("p", "sub", "Escucha y repite en voz alta hasta decirlas sin mirar.")];
      seleccion().forEach(function (x) { nodos.push(fila(x)); });
      nodos.push(acciones([boton("← Cambiar", "btn", elegir), boton("Estoy listo ✓", "btn primario", presentar)]));
      poner(nodos);
    }

    function presentar() {
      var dibujos = el("div", "presentacion");
      seleccion().forEach(function (x) { dibujos.appendChild(figura(x)); });
      poner([
        el("p", "traduccion", "Di tus frases a tu maestro, en orden."),
        dibujos,
        acciones([boton("← Ensayar más", "btn", ensayar), boton("👨‍🏫 Revisión del maestro", "btn primario", revisar)]),
      ]);
    }

    function revisar() {
      var marcados = {}, msg = el("p", "mensaje"), nodos = [el("p", "sub", "Para el maestro: esto es lo que debía decir.")];
      var listo = boton("Misión cumplida ✓", "btn primario", function () {
        avance[lang] = avance[lang] || {};
        avance[lang][tema.id] = avance[lang][tema.id] || {};
        avance[lang][tema.id].mision = true;
        guardar();
        if (window.mieTrack) window.mieTrack("practica_mision", { tema: tema.id, lang: lang });
        sonido(true);
        poner([
          el("div", "fiesta", "🎯🏆"),
          el("p", "mensaje bien", "¡Misión cumplida!"),
          acciones([enlace("Volver al tema →", "#/" + lang + "/" + tema.id, "btn primario")]),
        ]);
      });
      listo.disabled = true;
      seleccion().forEach(function (x) { nodos.push(fila(x)); });
      CRITERIOS.forEach(function (texto, i) {
        var c = boton("⬜ " + texto, "btn criterio", function () {
          marcados[i] = !marcados[i];
          c.textContent = (marcados[i] ? "✅ " : "⬜ ") + texto;
          c.setAttribute("aria-pressed", !!marcados[i]);
          var todos = CRITERIOS.every(function (t, k) { return marcados[k]; });
          listo.disabled = !todos;
          msg.className = "mensaje bien";
          msg.textContent = todos ? "En Participación: «Usa el idioma trabajado» = Sí" : "";
        });
        c.setAttribute("aria-pressed", false);
        nodos.push(c);
      });
      nodos.push(msg, acciones([boton("Que practique más", "btn", ensayar), listo]));
      poner(nodos);
    }

    elegir();
  }

  // ---------------------------------------------------------------- evaluaciones con horario
  // El maestro abre una evaluación de un tema con hora de apertura y cierre. Aquí el servidor manda cada pregunta con su
  // cuenta regresiva, corrige y calcula la nota; el aparato solo muestra y reenvía. No se dice si una respuesta fue buena:
  // la nota se ve al cierre. Salir de la pantalla no detiene el tiempo (solo se cuenta cuántas veces se salió).
  var formatoCuando = window.Intl ? new Intl.DateTimeFormat("es-DO", { timeZone: "America/Santo_Domingo", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null;
  function cuando(iso) { return formatoCuando ? formatoCuando.format(new Date(iso)) : iso; }
  var reloj = 0, evalActiva = false, salidasEval = 0;
  function pararReloj() { if (reloj) { clearInterval(reloj); reloj = 0; } }
  document.addEventListener("visibilitychange", function () { if (document.hidden && evalActiva) salidasEval++; });

  function textoEval(r) {
    var m = r.mio;
    if (r.estado === "proxima") return { texto: "Abre: " + cuando(r.abre), boton: null };
    if (m.estado === "hecho") {
      if (r.estado === "abierta") return { texto: "✅ Hecha. Tu nota se verá al cierre (" + cuando(r.cierra) + ").", boton: "Ver resumen →" };
      return { texto: "Nota: " + m.nota + " / 100 (" + m.aciertos + " de " + m.total + ")" + (m.cuenta ? "" : " · fuera de tiempo: todavía no cuenta"), boton: "Ver resumen →", nota: true };
    }
    if (m.estado === "en_curso") return { texto: "Quedó a medias. Cierra: " + cuando(r.cierra), boton: "Continuar →" };
    if (r.estado === "abierta") return { texto: "Abierta hasta: " + cuando(r.cierra), boton: "Empezar →" };
    return { texto: "Ya cerró. Puedes hacerla, pero no cuenta (tu maestro puede aprobarla).", boton: "Hacerla igual →" };
  }

  function cargarEvaluaciones(caja) {
    if (!sesion) return;
    var mio = turno;
    api("GET", "/api/evaluacion?accion=lista", null, function (r) {
      if (mio !== turno || r.estado !== 200 || !r.datos.retos || !r.datos.retos.length) return;
      caja.appendChild(el("h2", "", "📝 Evaluaciones"));
      r.datos.retos.forEach(function (x) {
        var t = textoEval(x), c = el("div", "evaluacion" + (x.estado === "abierta" && x.mio.estado !== "hecho" ? " abierta" : ""));
        var d = el("div");
        var b = el("b", "", x.titulo.es + " · " + IDIOMAS[x.idioma]);
        d.appendChild(b);
        d.appendChild(el("small", t.nota ? "nota" : "", t.texto));
        c.appendChild(d);
        if (t.boton) c.appendChild(enlace(t.boton, "#/eval/" + x.id, "btn primario"));
        caja.appendChild(c);
      });
    });
  }

  function sonarArchivo(archivo, lang) {
    var o = { a: {} };
    o.a[lang] = archivo;
    decir(o, lang);
  }

  // cada vista devuelve sus nodos y una función "actual" con lo que lleva contestado (se envía si se acaba el tiempo)
  function vistaUne(q, lang, enviar) {
    var cuadro = el("div", "opciones");
    q.op.forEach(function (palabra, i) {
      var b = boton(palabra, "btn opcion", function () { enviar(i); });
      b.lang = lang;
      cuadro.appendChild(b);
    });
    return { nodos: [dibujo({ d: q.d }), el("p", "sub", "Elige cómo se dice."), cuadro], actual: function () { return null; } };
  }

  function vistaEscucha(q, lang, enviar) {
    var cuadro = el("div", "tarjetas");
    q.op.forEach(function (d, i) {
      var t = boton("", "tarjeta", function () { enviar(i); });
      t.appendChild(dibujo({ d: d }));
      cuadro.appendChild(t);
    });
    var oir = boton("🔊 Escuchar", "btn oir", function () { sonarArchivo(q.a, lang); });
    sonarArchivo(q.a, lang);
    return { nodos: [el("p", "sub", "Escucha y toca el dibujo."), oir, cuadro], actual: function () { return null; } };
  }

  function cabezaPalabra(q, lang) {
    var oir = boton("🔊 Escuchar", "btn oir", function () { sonarArchivo(q.a, lang); });
    sonarArchivo(q.a, lang);
    return [dibujo({ d: q.d }), el("p", "sub", q.es), oir];
  }

  function vistaArma(q, lang, enviar) {
    var fila = el("div", "letras"), banco = el("div", "letras"), casillas = [];
    var ir = boton("Responder ✓", "btn primario", function () { enviar(actual()); });
    ir.disabled = true;
    if (q.pre) fila.appendChild(el("span", "fijo", q.pre));
    q.forma.forEach(function (c) {
      if (c) { fila.appendChild(el("span", "fijo", c === " " ? "  " : c)); return; }
      var s = boton("", "casilla", function () { quitar(s); });
      casillas.push(s);
      fila.appendChild(s);
    });
    function actual() { return casillas.map(function (s) { return s.textContent; }).join(""); }
    function refrescar() { ir.disabled = !casillas.every(function (s) { return s.ficha; }); }
    function quitar(s) {
      if (!s.ficha) return;
      s.ficha.disabled = false; s.ficha = null; s.textContent = ""; s.classList.remove("llena");
      refrescar();
    }
    function poner(f) {
      var libre = casillas.filter(function (s) { return !s.ficha; })[0];
      if (!libre || f.disabled) return;
      libre.ficha = f; libre.textContent = f.textContent; libre.classList.add("llena"); f.disabled = true;
      refrescar();
    }
    q.letras.forEach(function (c) {
      var f = boton(c, "letra", function () { poner(f); });
      banco.appendChild(f);
    });
    var acc = el("div", "acciones");
    acc.appendChild(ir);
    return { nodos: cabezaPalabra(q, lang).concat([el("p", "sub", "Ordena las letras."), fila, banco, acc]), actual: actual };
  }

  function vistaEscribe(q, lang, enviar) {
    var fila = el("div", "escribir"), campo = el("input"), acc = el("div", "acciones");
    if (q.pre) fila.appendChild(el("span", "fijo", q.pre));
    campo.type = "text"; campo.autocomplete = "off"; campo.setAttribute("autocapitalize", "none"); campo.spellcheck = false;
    campo.setAttribute("aria-label", "Escribe la palabra"); campo.placeholder = "escribe aquí";
    fila.appendChild(campo);
    function actual() { return campo.value; }
    campo.addEventListener("keydown", function (e) { if (e.key === "Enter" && campo.value.trim()) enviar(actual()); });
    var ir = boton("Responder ✓", "btn primario", function () { if (campo.value.trim()) enviar(actual()); });
    acc.appendChild(ir);
    if (lang === "fr") ["é", "è", "ê", "à", "ç", "ô"].forEach(function (c) {
      acc.appendChild(boton(c, "btn", function () { campo.value += c; campo.focus(); }));
    });
    return { nodos: cabezaPalabra(q, lang).concat([el("p", "sub", "Escríbela."), fila, acc]), actual: actual, enfocar: campo };
  }

  function vistaFrases(q, lang, enviar) {
    var linea = el("div", "linea"), banco = el("div", "letras"), punto = el("span", "fijo", q.fin);
    var ir = boton("Responder ✓", "btn primario", function () { enviar(actual()); });
    ir.disabled = true;
    function fichas() { return Array.prototype.slice.call(linea.querySelectorAll(".ficha")); }
    function actual() { return fichas().map(function (f) { return f.textContent; }); }
    q.banco.forEach(function (palabra) {
      var f = boton(palabra, "ficha", function () {
        if (f.parentNode === banco) linea.insertBefore(f, punto); else banco.appendChild(f);
        ir.disabled = fichas().length !== q.banco.length;
      });
      f.lang = lang;
      banco.appendChild(f);
    });
    linea.appendChild(punto);
    var oir = boton("🔊 Escuchar", "btn oir", function () { sonarArchivo(q.a, lang); });
    sonarArchivo(q.a, lang);
    var acc = el("div", "acciones");
    acc.appendChild(ir);
    return { nodos: [dibujo({ d: q.d }), el("p", "traduccion", q.es), oir, el("p", "sub", "Toca las palabras en orden."), linea, banco, acc], actual: actual };
  }

  var VISTAS = { une: vistaUne, escucha: vistaEscucha, arma: vistaArma, escribe: vistaEscribe, frases: vistaFrases };

  function evaluacion(id) {
    var zona = el("div", "zona-eval"), mio = turno;
    app.appendChild(zona);
    function aviso(texto, cls) { zona.innerHTML = ""; zona.appendChild(el("p", "mensaje " + (cls || ""), texto)); }
    if (!sesion) {
      aviso("Para hacer una evaluación primero entra con tu PIN.");
      zona.appendChild(enlace("👤 Entrar con mi PIN", "#/entrar", "btn primario"));
      return;
    }
    aviso("Cargando…");
    api("GET", "/api/evaluacion?accion=lista", null, function (r) {
      if (mio !== turno) return;
      if (r.estado === 401) { guardarSesion(null); aviso("Tu sesión terminó. Entra otra vez."); zona.appendChild(enlace("👤 Entrar con mi PIN", "#/entrar", "btn primario")); return; }
      var x = r.estado === 200 && (r.datos.retos || []).filter(function (y) { return y.id === id; })[0];
      if (!x) { aviso(r.estado === 200 ? "No encuentro esa evaluación en tus grupos." : "No se pudo cargar. Revisa tu internet.", "mal"); return; }
      if (x.mio.estado === "hecho") empezar(x);   // ya la hizo: el servidor devuelve el intento terminado y se muestra el resumen
      else intro(x, r.datos.preguntas);
    });

    function intro(x, total) {
      var t = textoEval(x), caja = el("div", "final");
      zona.innerHTML = "";
      caja.appendChild(el("div", "fiesta", "📝"));
      var h = el("b", "", x.titulo[x.idioma] + " · " + x.titulo.es);
      h.lang = x.idioma;
      caja.appendChild(h);
      caja.appendChild(el("p", "sub", t.texto));
      var reglas = el("ul", "reglas");
      [total + " preguntas. Tienes 15 segundos en las de escuchar y unir, y 30 en las de escribir.",
        "Solo hay un intento. Si se corta el internet, vuelve a entrar y sigues donde ibas.",
        "El tiempo corre aunque salgas de la pantalla, y se anota cada vez que sales.",
        "No te dice si acertaste: tu nota se ve cuando cierra la evaluación."].forEach(function (l) { reglas.appendChild(el("li", "", l)); });
      caja.appendChild(reglas);
      if (t.boton) {
        var go = boton(t.boton.replace(" →", ""), "btn primario", function () { go.disabled = true; empezar(x); });
        caja.appendChild(go);
      } else caja.appendChild(enlace("← Volver", "#/" + (avance.idioma || "en"), "btn"));
      zona.appendChild(caja);
    }

    function empezar(x) {
      aviso("Preparando tus preguntas…");
      api("POST", "/api/evaluacion?accion=empezar", { reto_id: x.id }, function (r) {
        if (mio !== turno) return;
        if (r.estado === 200) { salidasEval = 0; evalActiva = true; r.datos.terminado ? fin(r.datos) : preguntar(r.datos); }
        else { aviso(r.datos.error || (r.estado === 0 ? "No hay conexión a internet." : "No se pudo empezar."), "mal"); zona.appendChild(enlace("← Volver", "#/" + (avance.idioma || "en"), "btn")); }
      });
    }

    function preguntar(e) {
      pararReloj();
      zona.innerHTML = "";
      var q = e.pregunta, lang = e.idioma, hecho = false, total = q.lim * 1000, vence = Date.now() + e.restante_ms;
      var marca = el("p", "sub", "Pregunta " + (e.n + 1) + " de " + e.total);
      var barraR = el("div", "reloj"), tira = el("i"), seg = el("span", "reloj-n");
      barraR.appendChild(tira);
      var vista = VISTAS[q.t](q, lang, enviar);
      var pregunta = el("div", "pregunta");
      vista.nodos.forEach(function (n) { pregunta.appendChild(n); });
      [marca, barraR, seg, pregunta].forEach(function (n) { zona.appendChild(n); });
      function pintar() {
        var resta = Math.max(0, vence - Date.now());
        tira.style.width = Math.min(100, (100 * resta) / total) + "%";
        seg.textContent = Math.ceil(resta / 1000) + " s";
        barraR.className = "reloj" + (resta < 5000 ? " poco" : "");
        return resta;
      }
      function enviar(resp) {
        if (hecho) return;
        hecho = true;
        pararReloj();
        mandar(e, resp);
      }
      pintar();
      reloj = setInterval(function () {
        if (mio !== turno) { pararReloj(); return; }
        if (pintar() <= 0) enviar(vista.actual());
      }, 200);
      if (vista.enfocar) vista.enfocar.focus({ preventScroll: true });
    }

    function mandar(e, resp) {
      aviso("Guardando…");
      (function intentar() {
        api("POST", "/api/evaluacion?accion=responder", { intento_id: e.intento_id, n: e.n, respuesta: resp, salidas: salidasEval }, function (r) {
          if (mio !== turno) return;
          if (r.estado === 200) { r.datos.terminado ? fin(r.datos) : preguntar(r.datos); }
          else if (r.estado === 401) { guardarSesion(null); aviso("Tu sesión terminó. Entra otra vez y sigue tu evaluación.", "mal"); zona.appendChild(enlace("👤 Entrar con mi PIN", "#/entrar", "btn primario")); }
          else if (r.estado === 0 || r.estado === 429 || r.estado >= 500) { aviso("Sin conexión. Reintentando…", "mal"); setTimeout(function () { if (mio === turno) intentar(); }, 2000); }
          else aviso(r.datos.error || "No se pudo guardar.", "mal");
        });
      })();
    }

    function fin(d) {
      pararReloj();
      evalActiva = false;
      zona.innerHTML = "";
      var caja = el("div", "final"), r = d.resumen;
      caja.appendChild(el("div", "fiesta", "📝✅"));
      caja.appendChild(el("p", "mensaje bien", "¡Terminaste la evaluación!"));
      if (d.visible) {
        caja.appendChild(el("p", "nota-grande", d.nota + " / 100"));
        caja.appendChild(el("p", "sub", d.aciertos + " de " + d.total + " bien"));
        if (!d.cuenta) caja.appendChild(el("p", "nota", "Fuera de tiempo: todavía no cuenta. Tu maestro decide si la aprueba."));
      } else caja.appendChild(el("p", "sub", "Tu nota se verá cuando cierre la evaluación (" + cuando(d.cierra) + ")."));
      if (r) caja.appendChild(resumenEval(r, d.visible));
      caja.appendChild(enlace("Volver →", "#/" + (avance.idioma || "en"), "btn primario"));
      zona.appendChild(caja);
    }
  }

  var NOMBRE_TIPO = { une: ["🧲", "Unir"], escucha: ["🎧", "Escuchar"], arma: ["🔤", "Armar"], escribe: ["✍️", "Escribir"], frases: ["💬", "Frases"] };
  function minseg(seg) { return Math.floor(seg / 60) + ":" + ("0" + (seg % 60)).slice(-2); }
  // Resumen del intento. Con la evaluación abierta solo dice si contestó cada pregunta; al cierre, si acertó.
  function resumenEval(r, visible) {
    var caja = el("div", "resumen-eval"), datos = el("div", "datos");
    [["Contestadas", r.respondidas + " de " + r.total], ["Tiempo", minseg(r.segundos)], ["Saliste", r.salidas + (r.salidas === 1 ? " vez" : " veces")]].forEach(function (x) {
      var d = el("div", "dato");
      d.appendChild(el("b", "", x[1]));
      d.appendChild(el("small", "", x[0]));
      datos.appendChild(d);
    });
    caja.appendChild(datos);
    var tipos = el("div", "tipos");
    Object.keys(NOMBRE_TIPO).forEach(function (t) {
      var delTipo = r.preguntas.filter(function (p) { return p.t === t; });
      if (!delTipo.length) return;
      var fila = el("div", "tipo-fila");
      fila.appendChild(el("span", "tipo-nombre", NOMBRE_TIPO[t][0] + " " + NOMBRE_TIPO[t][1]));
      var puntos = el("span", "puntos");
      delTipo.forEach(function (p) {
        var clase = visible ? (p.ok ? "bien" : "mal") : (p.respondida ? "hecha" : "vacia");
        var punto = el("i", "punto " + clase, visible ? (p.ok ? "✓" : "✗") : (p.respondida ? "●" : "○"));
        punto.title = p.seg + " s";
        punto.setAttribute("aria-label", (visible ? (p.ok ? "bien" : "mal") : (p.respondida ? "contestada" : "sin contestar")) + ", " + p.seg + " segundos");
        puntos.appendChild(punto);
      });
      fila.appendChild(puntos);
      tipos.appendChild(fila);
    });
    caja.appendChild(tipos);
    if (!visible) caja.appendChild(el("p", "nota", "Aún no se dice qué estuvo bien. Lo verás aquí cuando cierre la evaluación."));
    else if (r.salidas) caja.appendChild(el("p", "nota", "Tu maestro ve cuántas veces saliste de la pantalla."));
    return caja;
  }

  var JUEGOS = { descubre: descubre, une: une, escucha: escucha, arma: arma, escribe: escribe, frases: frases };

  // ---------------------------------------------------------------- direcciones
  function mostrar() {
    turno++;
    pararReloj();
    evalActiva = false;
    if (voz) voz.pause();
    Array.prototype.forEach.call(document.querySelectorAll(".fantasma"), function (f) { f.remove(); });
    app.innerHTML = "";
    document.body.classList.toggle("jugando", location.hash.split("/").length > 3);
    var ruta = location.hash.replace(/^#\/?/, "").split("/");
    var lang = IDIOMAS[ruta[0]] ? ruta[0] : avance.idioma || "en";
    var tema = TEMAS.filter(function (t) { return t.id === ruta[1]; })[0];
    var paso = PASOS.filter(function (p) { return p.id === ruta[2]; })[0];
    medida = tema && paso ? { inicio: Date.now(), salidas: 0 } : null; // el reloj corre mientras se juega un paso
    if (ruta[0] === "entrar") entrada();
    else if (ruta[0] === "eval" && ruta[1]) {
      cabecera("📝 Evaluación", "Un solo intento. El tiempo lo mide el servidor.", "#/" + (avance.idioma || "en"), "Temas");
      evaluacion(ruta[1]);
    }
    else if (!tema) inicio(lang);
    else if (ruta[2] === "mision" && tema.mision) {
      cabecera("🎯 " + tema.mision.titulo, tema.titulo[lang] + " · " + tema.titulo.es, "#/" + lang + "/" + tema.id, "Pasos");
      mision(lang, tema);
    } else if (!paso) menuTema(lang, tema);
    else {
      cabecera(paso.ico + " " + paso.nombre, tema.titulo[lang] + " · " + tema.titulo.es, "#/" + lang + "/" + tema.id, "Pasos");
      JUEGOS[paso.id](lang, tema, paso);
    }
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", mostrar);
  mostrar();

  // Si hay sesión guardada, se comprueba que siga siendo válida (por ejemplo, que no lo hayan dado de baja) y se reenvía lo pendiente.
  if (sesion) {
    api("GET", "/api/yo", null, function (r) {
      if (r.estado === 401) { guardarSesion(null); if (location.hash.split("/").length < 4) mostrar(); }
      else if (r.estado === 200) vaciarCola();
    });
  }
})();
