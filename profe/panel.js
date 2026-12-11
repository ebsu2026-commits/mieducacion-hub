/* Panel del maestro: grupos y estudiantes, estrellas de práctica, evaluaciones con horario, PIN, bajas y descarga a Excel.
   Habla con /api/profe. La sesión dura 12 horas y se guarda solo en esta pestaña (sessionStorage).
   Cada pantalla tiene su dirección (#/grupos, #/grupo/<id>, #/evaluaciones, #/evaluacion/<id>), así el botón «atrás» y el refresco
   te dejan donde estabas. Estilo ES5, como el resto del sitio. */
(function () {
  "use strict";
  var panel = document.getElementById("panel");
  var barraSuperior = document.getElementById("barra-superior");
  var botonSalir = document.getElementById("salir");
  var TEMAS = window.TEMAS || [];
  var POR_TEMA = 18, TOTAL_TEMAS = TEMAS.length * POR_TEMA;          // 6 pasos x 3 estrellas
  var MATERIA = { ingles: "Inglés", frances: "Francés" };
  var token = null;
  try { token = sessionStorage.getItem("mie-profe-token"); } catch (e) { token = null; }
  var temporizador = 0;     // refresco automático de una evaluación abierta
  var vista = 0;            // sube cada vez que se cambia de pantalla: invalida respuestas y temporizadores viejos

  // ---------------------------------------------------------------- utilidades
  function el(tag, cls, texto) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto != null) e.textContent = texto;
    return e;
  }
  function boton(texto, cls, fn) {
    var b = el("button", cls, texto);
    b.type = "button";
    if (fn) b.addEventListener("click", fn);
    return b;
  }
  function enlace(texto, href, cls) { var a = el("a", cls, texto); a.href = href; return a; }
  function limpiar() { panel.innerHTML = ""; }
  function hijos(padre, lista) { lista.forEach(function (n) { if (n) padre.appendChild(n); }); return padre; }

  // "BAEZ ENCARNACION, YURIEL ENMANUEL" -> "Yuriel Enmanuel Baez Encarnacion"
  function bonito(n) {
    var partes = n.indexOf(",") >= 0 ? n.split(",") : ["", n];
    return (partes[1].trim() + " " + partes[0].trim()).trim().toLowerCase().replace(/(^|[\s'-])(\S)/g, function (m, a, b) { return a + b.toUpperCase(); });
  }
  var formato = window.Intl ? new Intl.DateTimeFormat("es-DO", { timeZone: "America/Santo_Domingo", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null;
  function fecha(iso) { return !iso ? "—" : formato ? formato.format(new Date(iso)) : iso; }
  function relativo(iso) {
    if (!iso) return "Nunca";
    var s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 90) return "hace un momento";
    if (s < 3600) return "hace " + Math.round(s / 60) + " min";
    if (s < 86400) return "hace " + Math.round(s / 3600) + " h";
    if (s < 30 * 86400) return "hace " + Math.round(s / 86400) + " d";
    return fecha(iso);
  }
  function faltante(iso) {   // "en 3 h 20 min"
    var m = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
    if (m <= 0) return "ya";
    if (m < 60) return "en " + m + " min";
    if (m < 1440) return "en " + Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "");
    return "en " + Math.floor(m / 1440) + " d";
  }
  function mmss(seg) { return Math.floor(seg / 60) + ":" + ("0" + (seg % 60)).slice(-2); }
  // "2026-12-12T19:00" en hora de Santo Domingo (UTC-4 todo el año) <-> instante
  function aLocal(iso) { return new Date(new Date(iso).getTime() - 4 * 3600 * 1000).toISOString().slice(0, 16); }
  function nombreTema(id) {
    var t = TEMAS.filter(function (x) { return x.id === id; })[0];
    return t ? t.icono + " " + t.titulo.es : id;
  }
  function estadoReto(r) {
    var ahora = new Date(r.ahora);
    return ahora >= new Date(r.cierra) ? "cerrada" : ahora >= new Date(r.abre) ? "abierta" : "proxima";
  }
  var ETIQUETA = { cerrada: "Cerrada", abierta: "Abierta", proxima: "Próxima" };
  function etiqueta(texto, tipo) { return el("span", "tag " + tipo, texto); }

  // ---------------------------------------------------------------- avisos y ventanas
  var avisos = document.getElementById("avisos");
  function aviso(texto, tipo) {
    var a = el("div", "aviso-flotante " + (tipo || ""), texto);
    a.setAttribute("role", "status");
    avisos.appendChild(a);
    setTimeout(function () { a.classList.add("sale"); setTimeout(function () { a.remove(); }, 400); }, 3200);
  }
  var abierta = null;   // ventana abierta
  function cerrarVentana() { if (abierta) { abierta.remove(); abierta = null; document.removeEventListener("keydown", tecla); } }
  function tecla(e) { if (e.key === "Escape") cerrarVentana(); }
  function ventana(titulo, cuerpo, botones) {
    cerrarVentana();
    var fondo = el("div", "fondo"), caja = el("div", "ventana");
    caja.setAttribute("role", "dialog");
    caja.setAttribute("aria-modal", "true");
    caja.appendChild(el("h3", "", titulo));
    if (typeof cuerpo === "string") caja.appendChild(el("p", "", cuerpo)); else if (cuerpo) caja.appendChild(cuerpo);
    var pie = el("div", "pie");
    botones.forEach(function (b) { pie.appendChild(b); });
    caja.appendChild(pie);
    fondo.appendChild(caja);
    fondo.addEventListener("mousedown", function (e) { if (e.target === fondo) cerrarVentana(); });
    document.body.appendChild(fondo);
    document.addEventListener("keydown", tecla);
    abierta = fondo;
    var primero = caja.querySelector("input,select,button.principal,button.peligro-solido");
    if (primero) primero.focus();
  }
  function confirmar(titulo, texto, textoOk, peligro, fn) {
    ventana(titulo, texto, [
      boton("Cancelar", "", cerrarVentana),
      boton(textoOk, peligro ? "peligro-solido" : "principal", function () { cerrarVentana(); fn(); }),
    ]);
  }
  function copiar(texto, mensaje) {
    function listo() { aviso(mensaje || "Copiado", "ok"); }
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(texto).then(listo, function () { respaldoCopiar(texto, listo); }); }
    else respaldoCopiar(texto, listo);
  }
  function respaldoCopiar(texto, listo) {
    var t = el("textarea");
    t.value = texto; t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    try { document.execCommand("copy"); listo(); } catch (e) { aviso("No se pudo copiar", "mal"); }
    t.remove();
  }

  // ---------------------------------------------------------------- servidor
  function api(metodo, accion, cuerpo, fn, extra) {
    var o = { method: metodo, headers: { "Content-Type": "application/json" } };
    if (token) o.headers.Authorization = "Bearer " + token;
    if (cuerpo) o.body = JSON.stringify(cuerpo);
    var mia = vista;
    fetch("/api/profe?accion=" + accion + (extra || ""), o).then(function (r) {
      return r.json().then(function (d) { return d; }, function () { return {}; }).then(function (d) {
        if (r.status === 401 && accion !== "entrar") { salir("Tu sesión terminó. Entra otra vez."); return; }
        if (mia !== vista && metodo === "GET") return;   // ya cambió de pantalla: esta respuesta no sirve
        fn(r.status, d);
      });
    }, function () { if (mia === vista || metodo !== "GET") fn(0, { error: "No hay conexión con el servidor." }); });
  }
  function cargando(texto) {
    limpiar();
    var c = el("div", "cargando");
    c.appendChild(el("span", "rueda"));
    c.appendChild(document.createTextNode(texto || "Cargando…"));
    panel.appendChild(c);
  }
  function falla(d, reintentar) {
    limpiar();
    var c = el("div", "tarjeta vacio");
    c.appendChild(el("p", "error", (d && d.error) || "No se pudo cargar."));
    if (reintentar) c.appendChild(boton("Reintentar", "principal", reintentar));
    panel.appendChild(c);
  }

  // ---------------------------------------------------------------- navegación
  function ir(hash) { if (location.hash === hash) mostrar(); else location.hash = hash; }
  window.addEventListener("hashchange", mostrar);

  function pestanas(activa) {
    var t = el("nav", "pestanas");
    [["grupos", "Grupos", "#/grupos"], ["evaluaciones", "Evaluaciones", "#/evaluaciones"]].forEach(function (x) {
      var a = enlace(x[1], x[2], x[0] === activa ? "activa" : "");
      if (x[0] === activa) a.setAttribute("aria-current", "page");
      t.appendChild(a);
    });
    barraSuperior.innerHTML = "";
    barraSuperior.appendChild(t);
  }
  function migas(items) {
    var m = el("nav", "migas");
    items.forEach(function (x, i) {
      if (i) m.appendChild(el("span", "sep", "›"));
      m.appendChild(x[1] ? enlace(x[0], x[1]) : el("span", "", x[0]));
    });
    return m;
  }

  function mostrar() {
    vista++;
    clearInterval(temporizador);
    cerrarVentana();
    if (!token) { barraSuperior.innerHTML = ""; botonSalir.hidden = true; entrada(""); return; }
    botonSalir.hidden = false;
    var r = location.hash.replace(/^#\/?/, "").split("/");
    window.scrollTo(0, 0);
    if (r[0] === "grupo" && r[1]) { pestanas("grupos"); vistaGrupo(decodeURIComponent(r[1])); }
    else if (r[0] === "evaluaciones" && r[1] === "nueva") { pestanas("evaluaciones"); formularioReto(r[2] ? decodeURIComponent(r[2]) : null); }
    else if (r[0] === "evaluacion" && r[1]) { pestanas("evaluaciones"); vistaReto(decodeURIComponent(r[1])); }
    else if (r[0] === "evaluaciones") { pestanas("evaluaciones"); vistaRetos(); }
    else { pestanas("grupos"); vistaGrupos(); }
  }

  function salir(mensaje) {
    token = null;
    try { sessionStorage.removeItem("mie-profe-token"); } catch (e) { /* nada */ }
    botonSalir.hidden = true;
    barraSuperior.innerHTML = "";
    vista++;
    clearInterval(temporizador);
    entrada(mensaje || "");
  }
  botonSalir.addEventListener("click", function () { salir(""); });

  // ---------------------------------------------------------------- entrada
  function entrada(mensaje) {
    limpiar();
    var caja = el("div", "tarjeta entrada"), f = el("form"), error = el("p", "error", mensaje || "");
    caja.appendChild(el("h2", "", "Entrar"));
    caja.appendChild(el("p", "sub", "Escribe la clave del panel."));
    var clave = el("input");
    clave.type = "password"; clave.placeholder = "Clave del panel"; clave.autocomplete = "current-password";
    clave.setAttribute("aria-label", "Clave del panel");
    var enviar = el("button", "principal", "Entrar"); enviar.type = "submit";
    hijos(f, [clave, enviar, error]);
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      enviar.disabled = true; error.textContent = "";
      api("POST", "entrar", { clave: clave.value }, function (estado, d) {
        enviar.disabled = false;
        if (estado === 200) {
          token = d.token;
          try { sessionStorage.setItem("mie-profe-token", token); } catch (e) { /* nada */ }
          if (!location.hash || location.hash === "#/") location.hash = "#/grupos"; else mostrar();
        } else { error.textContent = d.error || "No se pudo entrar."; clave.value = ""; clave.focus(); }
      });
    });
    caja.appendChild(f);
    panel.appendChild(caja);
    clave.focus();
  }

  // ---------------------------------------------------------------- grupos
  function dato(valor, rotulo, cls) {
    var d = el("div", "dato " + (cls || ""));
    d.appendChild(el("b", "", String(valor)));
    d.appendChild(el("small", "", rotulo));
    return d;
  }

  function vistaGrupos() {
    cargando("Cargando tus grupos…");
    api("GET", "grupos", null, function (estado, d) {
      if (estado !== 200) { falla(d, vistaGrupos); return; }
      limpiar();
      var activos = d.grupos.filter(function (g) { return g.activo; });
      var cab = el("div", "encabezado");
      cab.appendChild(el("h2", "", "Tus grupos"));
      cab.appendChild(boton("Actualizar", "", vistaGrupos));
      panel.appendChild(cab);
      var porCurso = {}, ordenCursos = [];
      activos.forEach(function (g) {
        var k = g.anio_escolar + "|" + g.curso;
        if (!porCurso[k]) { porCurso[k] = { curso: g.curso, anio: g.anio_escolar, grupos: [] }; ordenCursos.push(k); }
        porCurso[k].grupos.push(g);
      });
      var resumen = el("div", "datos");
      hijos(resumen, [
        dato(ordenCursos.length, "cursos"),
        dato(activos.reduce(function (n, g) { return n + g.estudiantes; }, 0), "matrículas"),
        dato(activos.reduce(function (n, g) { return n + g.intentos_7d; }, 0), "prácticas esta semana"),
      ]);
      panel.appendChild(resumen);
      if (!activos.length) panel.appendChild(el("p", "vacio", "Todavía no hay grupos."));
      ordenCursos.forEach(function (k) {
        var c = porCurso[k], bloque = el("section", "curso"), rejilla = el("div", "rejilla");
        bloque.appendChild(el("h3", "", c.curso));
        c.grupos.sort(function (a, b) { return a.materia < b.materia ? 1 : -1; }).forEach(function (g) {
          var t = el("a", "grupo-tarjeta " + g.materia);
          t.href = "#/grupo/" + encodeURIComponent(g.id);
          var cabeza = el("div", "fila");
          cabeza.appendChild(el("b", "materia", MATERIA[g.materia] || g.materia));
          var cod = boton(g.codigo, "codigo-boton", function (ev) { ev.preventDefault(); ev.stopPropagation(); copiar(g.codigo, "Código " + g.codigo + " copiado"); });
          cod.title = "Código de entrada de los estudiantes (toca para copiar)";
          cabeza.appendChild(cod);
          t.appendChild(cabeza);
          var cifras = el("div", "fila cifras");
          cifras.appendChild(el("span", "", g.estudiantes + " estudiantes"));
          cifras.appendChild(el("span", g.intentos_7d ? "viva" : "", g.intentos_7d + " prácticas / 7 días"));
          t.appendChild(cifras);
          rejilla.appendChild(t);
        });
        bloque.appendChild(rejilla);
        panel.appendChild(bloque);
      });
    });
  }

  // ---------------------------------------------------------------- un grupo
  function vistaGrupo(id) {
    cargando("Cargando el grupo…");
    api("GET", "grupo", null, function (estado, d) {
      if (estado !== 200) { falla(d, function () { vistaGrupo(id); }); return; }
      limpiar();
      var g = d.grupo, lista = d.estudiantes;
      var filtros = { buscar: "", filtro: "todos", orden: "numero", asc: true };
      panel.appendChild(migas([["Grupos", "#/grupos"], [g.curso + " · " + (MATERIA[g.materia] || g.materia)]]));
      var cab = el("div", "encabezado");
      var tit = el("div");
      tit.appendChild(el("h2", "", g.curso + " · " + (MATERIA[g.materia] || g.materia)));
      var sub = el("p", "sub");
      sub.appendChild(document.createTextNode(g.anio_escolar + " · código de entrada "));
      sub.appendChild(boton(g.codigo, "codigo-boton", function () { copiar(g.codigo, "Código " + g.codigo + " copiado"); }));
      tit.appendChild(sub);
      cab.appendChild(tit);
      var acciones = el("div", "acciones-cab");
      hijos(acciones, [
        boton("Actualizar", "", function () { vistaGrupo(id); }),
        enlace("Nueva evaluación", "#/evaluaciones/nueva/" + encodeURIComponent(id), "boton"),
        boton("Descargar para Excel", "principal", function () { descargar(d); }),
      ]);
      cab.appendChild(acciones);
      panel.appendChild(cab);

      // cifras del grupo
      var activos = lista.filter(function (e) { return e.estado !== "baja"; });
      var semana = activos.filter(function (e) { return e.ultimo && Date.now() - new Date(e.ultimo).getTime() < 7 * 86400000; }).length;
      var sinPracticar = activos.filter(function (e) { return !e.intentos; }).length;
      var prom = activos.length ? Math.round(activos.reduce(function (n, e) { return n + e.estrellas; }, 0) / activos.length) : 0;
      var cifras = el("div", "datos");
      hijos(cifras, [
        dato(activos.length, "estudiantes"),
        dato(semana, "practicaron esta semana", semana ? "bien" : ""),
        dato(sinPracticar, "nunca han practicado", sinPracticar ? "aviso" : ""),
        dato(prom + " / " + TOTAL_TEMAS, "estrellas, en promedio"),
      ]);
      panel.appendChild(cifras);

      // herramientas de la tabla
      var herr = el("div", "herramientas"), buscar = el("input"), filtro = el("select");
      buscar.type = "search"; buscar.placeholder = "Buscar estudiante o número…"; buscar.setAttribute("aria-label", "Buscar estudiante");
      [["todos", "Todos"], ["sin", "Nunca han practicado"], ["semana", "Practicaron esta semana"], ["inactivos", "Sin practicar hace 7+ días"], ["bloq", "Bloqueados"], ["baja", "De baja"]].forEach(function (x) {
        var o = el("option", "", x[1]); o.value = x[0]; filtro.appendChild(o);
      });
      filtro.setAttribute("aria-label", "Filtrar");
      var cuenta = el("span", "cuenta-filas");
      hijos(herr, [buscar, filtro, cuenta]);
      panel.appendChild(herr);

      var caja = el("div", "tarjeta tabla-tarjeta"), envoltura = el("div", "tabla-caja");
      caja.appendChild(envoltura);
      panel.appendChild(caja);

      var columnas = [
        ["numero", "No.", "num"], ["nombre", "Estudiante", ""], ["estrellas", "Estrellas", "num"], ["intentos", "Prácticas", "num"],
        ["ultimo", "Última", ""], ["salidas", "Salidas", "num"], ["estado", "Estado", ""],
      ];
      function pasa(e) {
        var q = filtros.buscar.trim().toLowerCase();
        if (q && bonito(e.nombre).toLowerCase().indexOf(q) < 0 && String(e.numero) !== q) return false;
        var f = filtros.filtro, hace = e.ultimo ? Date.now() - new Date(e.ultimo).getTime() : Infinity;
        if (f === "sin") return e.estado !== "baja" && !e.intentos;
        if (f === "semana") return hace < 7 * 86400000;
        if (f === "inactivos") return e.estado !== "baja" && hace >= 7 * 86400000;
        if (f === "bloq") return e.bloqueado;
        if (f === "baja") return e.estado === "baja";
        return true;
      }
      function valor(e, k) {
        if (k === "nombre") return bonito(e.nombre);
        if (k === "ultimo") return e.ultimo ? new Date(e.ultimo).getTime() : 0;
        if (k === "estado") return e.estado === "baja" ? 2 : e.bloqueado ? 1 : 0;
        return e[k];
      }
      function dibujar() {
        var filas = lista.filter(pasa).sort(function (a, b) {
          var x = valor(a, filtros.orden), y = valor(b, filtros.orden), r = x < y ? -1 : x > y ? 1 : 0;
          return filtros.asc ? r : -r;
        });
        cuenta.textContent = filas.length + " de " + lista.length;
        envoltura.innerHTML = "";
        if (!filas.length) { envoltura.appendChild(el("p", "vacio", "Nadie coincide con ese filtro.")); return; }
        var t = el("table"), cab_ = el("tr");
        columnas.forEach(function (c) {
          var th = el("th", c[2] + " ordenable" + (filtros.orden === c[0] ? " activa" : ""));
          th.appendChild(document.createTextNode(c[1] + (filtros.orden === c[0] ? (filtros.asc ? " ▲" : " ▼") : "")));
          th.setAttribute("aria-sort", filtros.orden === c[0] ? (filtros.asc ? "ascending" : "descending") : "none");
          th.addEventListener("click", function () {
            if (filtros.orden === c[0]) filtros.asc = !filtros.asc; else { filtros.orden = c[0]; filtros.asc = c[0] === "nombre" || c[0] === "numero"; }
            dibujar();
          });
          cab_.appendChild(th);
        });
        TEMAS.forEach(function (tm) { var th = el("th", "num tema-th", tm.icono); th.title = tm.titulo.es; cab_.appendChild(th); });
        cab_.appendChild(el("th", "", "Acciones"));
        t.appendChild(cab_);
        filas.forEach(function (e) {
          var tr = el("tr", e.estado === "baja" ? "baja" : "");
          tr.appendChild(el("td", "num", String(e.numero)));
          tr.appendChild(el("td", "nombre", bonito(e.nombre)));
          var es = el("td", "num estrellas-celda"), barra = el("span", "barrita"), relleno = el("i");
          relleno.style.width = Math.min(100, Math.round(100 * e.estrellas / TOTAL_TEMAS)) + "%";
          barra.appendChild(relleno);
          es.appendChild(el("b", "", String(e.estrellas)));
          es.appendChild(barra);
          es.title = e.estrellas + " de " + TOTAL_TEMAS + " estrellas";
          tr.appendChild(es);
          tr.appendChild(el("td", "num", String(e.intentos)));
          var ul = el("td", e.ultimo ? "" : "cero", relativo(e.ultimo));
          if (e.ultimo) ul.title = fecha(e.ultimo);
          tr.appendChild(ul);
          tr.appendChild(el("td", "num", String(e.salidas)));
          var est = el("td");
          est.appendChild(etiqueta(e.estado === "baja" ? "De baja" : e.bloqueado ? "Bloqueado" : "Activo", e.estado === "baja" ? "baja" : e.bloqueado ? "bloq" : "ok"));
          tr.appendChild(est);
          TEMAS.forEach(function (tm) {
            var n = e.temas[tm.id] || 0, nivel = !n ? 0 : n >= POR_TEMA ? 4 : n >= 13 ? 3 : n >= 7 ? 2 : 1;
            var td = el("td", "tema-col nivel" + nivel, n ? String(n) : "·");
            td.title = tm.titulo.es + ": " + n + " de " + POR_TEMA;
            tr.appendChild(td);
          });
          var ac = el("td", "acciones");
          if (e.estado === "baja") ac.appendChild(boton("Reactivar", "chico", function () { cambiar("alta", e, "Reactivado"); }));
          else {
            ac.appendChild(boton("Nuevo PIN", "chico", function () { nuevoPin(e); }));
            if (e.bloqueado) ac.appendChild(boton("Desbloquear", "chico", function () { cambiar("desbloquear", e, "Desbloqueado"); }));
            ac.appendChild(boton("Baja", "chico peligro", function () {
              confirmar("Dar de baja", bonito(e.nombre) + " ya no podrá entrar. Su historial se conserva y puedes reactivarlo cuando quieras.", "Dar de baja", true, function () { cambiar("baja", e, "Dado de baja"); });
            }));
          }
          tr.appendChild(ac);
          t.appendChild(tr);
        });
        envoltura.appendChild(t);
      }
      function cambiar(nombre, e, mensaje) {
        api("POST", nombre, { estudiante_id: e.id }, function (st, r) {
          if (st !== 200) { aviso(r.error || "No se pudo.", "mal"); return; }
          aviso(mensaje + ": " + bonito(e.nombre), "ok");
          vistaGrupo(id);
        });
      }
      function nuevoPin(e) {
        confirmar("Crear un PIN nuevo", "Se crea un PIN nuevo para " + bonito(e.nombre) + ". El anterior deja de servir y se quita cualquier bloqueo.", "Crear PIN", false, function () {
          api("POST", "reiniciar_pin", { estudiante_id: e.id }, function (st, r) {
            if (st !== 200) { aviso(r.error || "No se pudo.", "mal"); return; }
            var cuerpo = el("div", "pin-caja");
            cuerpo.appendChild(el("p", "", "Nuevo PIN de " + bonito(e.nombre) + " (código de entrada: " + g.codigo + ", número " + e.numero + "):"));
            cuerpo.appendChild(el("b", "pin", r.pin));
            cuerpo.appendChild(el("p", "nota", "Anótalo o cópialo ahora: no se vuelve a mostrar."));
            ventana("PIN nuevo", cuerpo, [
              boton("Copiar", "", function () { copiar(r.pin, "PIN copiado"); }),
              boton("Listo", "principal", function () { cerrarVentana(); vistaGrupo(id); }),
            ]);
          });
        });
      }
      buscar.addEventListener("input", function () { filtros.buscar = buscar.value; dibujar(); });
      filtro.addEventListener("change", function () { filtros.filtro = filtro.value; dibujar(); });
      dibujar();
      var det = el("details", "leyenda");
      det.appendChild(el("summary", "", "¿Cómo se leen las estrellas?"));
      det.appendChild(el("p", "", "Cada tema tiene 6 pasos de 3 estrellas (máximo " + POR_TEMA + " por tema, " + TOTAL_TEMAS + " en total). Cuenta la mejor de cada paso. Las columnas con dibujo son los temas: pasa el cursor para ver su nombre; entre más oscuro el verde, más cerca de completarlo. «Salidas» son las veces que salió de la pantalla mientras practicaba. Las evaluaciones tienen su propia pestaña."));
      panel.appendChild(det);
    }, "&id=" + encodeURIComponent(id));
  }

  // ---------------------------------------------------------------- evaluaciones: lista
  function vistaRetos() {
    cargando("Cargando evaluaciones…");
    api("GET", "retos", null, function (estado, d) {
      if (estado !== 200) { falla(d, vistaRetos); return; }
      limpiar();
      var cab = el("div", "encabezado");
      cab.appendChild(el("h2", "", "Evaluaciones con horario"));
      var ac = el("div", "acciones-cab");
      hijos(ac, [boton("Actualizar", "", vistaRetos), enlace("+ Nueva evaluación", "#/evaluaciones/nueva", "boton principal")]);
      cab.appendChild(ac);
      panel.appendChild(cab);
      panel.appendChild(el("p", "sub", "Cada evaluación es de un tema y un grupo, con hora de apertura y de cierre. Los estudiantes la ven en el inicio de Practica."));
      if (!d.retos.length) {
        var v = el("div", "tarjeta vacio");
        v.appendChild(el("p", "", "Todavía no has creado ninguna evaluación."));
        v.appendChild(enlace("Crear la primera", "#/evaluaciones/nueva", "boton principal"));
        panel.appendChild(v);
        return;
      }
      var filtro = "todas", chips = el("div", "chips"), caja = el("div", "tarjeta tabla-tarjeta"), envoltura = el("div", "tabla-caja");
      var cuentas = { todas: d.retos.length, abierta: 0, proxima: 0, cerrada: 0 };
      d.retos.forEach(function (r) { cuentas[estadoReto(r)]++; });
      [["todas", "Todas"], ["abierta", "Abiertas"], ["proxima", "Próximas"], ["cerrada", "Cerradas"]].forEach(function (x) {
        var b = boton(x[1] + " (" + cuentas[x[0]] + ")", "chip" + (x[0] === filtro ? " activa" : ""), function () {
          filtro = x[0];
          Array.prototype.forEach.call(chips.children, function (c) { c.classList.remove("activa"); });
          b.classList.add("activa");
          dibujar();
        });
        chips.appendChild(b);
      });
      panel.appendChild(chips);
      caja.appendChild(envoltura);
      panel.appendChild(caja);
      function dibujar() {
        envoltura.innerHTML = "";
        var t = el("table"), th = el("tr");
        ["Curso", "Materia", "Tema", "Abre", "Cierra", "Estado", "Hechas", "Promedio"].forEach(function (x) { th.appendChild(el("th", /^(Hechas|Promedio)$/.test(x) ? "num" : "", x)); });
        t.appendChild(th);
        var filas = d.retos.filter(function (r) { return filtro === "todas" || estadoReto(r) === filtro; });
        if (!filas.length) { envoltura.appendChild(el("p", "vacio", "No hay evaluaciones en esta categoría.")); return; }
        filas.forEach(function (r) {
          var est = estadoReto(r), tr = el("tr", "clic");
          tr.tabIndex = 0;
          tr.appendChild(el("td", "", r.curso));
          tr.appendChild(el("td", "", MATERIA[r.materia] || r.materia));
          tr.appendChild(el("td", "", nombreTema(r.tema)));
          tr.appendChild(el("td", "", fecha(r.abre)));
          tr.appendChild(el("td", "", fecha(r.cierra)));
          var e = el("td"); e.appendChild(etiqueta(ETIQUETA[est], est === "abierta" ? "ok" : est === "proxima" ? "prox" : "baja")); tr.appendChild(e);
          var h = el("td", "num estrellas-celda"), barra = el("span", "barrita"), rel = el("i");
          rel.style.width = (r.estudiantes ? Math.round(100 * r.hechos / r.estudiantes) : 0) + "%";
          barra.appendChild(rel);
          h.appendChild(el("b", "", r.hechos + " / " + r.estudiantes));
          h.appendChild(barra);
          tr.appendChild(h);
          tr.appendChild(el("td", "num", r.promedio == null ? "—" : String(r.promedio)));
          function abrir() { ir("#/evaluacion/" + encodeURIComponent(r.id)); }
          tr.addEventListener("click", abrir);
          tr.addEventListener("keydown", function (ev) { if (ev.key === "Enter") abrir(); });
          t.appendChild(tr);
        });
        envoltura.appendChild(t);
      }
      dibujar();
    });
  }

  // ---------------------------------------------------------------- evaluaciones: crear
  function formularioReto(preGrupo) {
    cargando("Preparando el formulario…");
    api("GET", "grupos", null, function (estado, d) {
      if (estado !== 200) { falla(d, function () { formularioReto(preGrupo); }); return; }
      limpiar();
      panel.appendChild(migas([["Evaluaciones", "#/evaluaciones"], ["Nueva evaluación"]]));
      var caja = el("div", "tarjeta"), f = el("form", "formulario"), error = el("p", "error");
      caja.appendChild(el("h2", "", "Nueva evaluación"));

      var tema = el("select");
      TEMAS.forEach(function (t) { var o = el("option", "", t.icono + " " + t.titulo.es + " (" + t.titulo.en + ")"); o.value = t.id; tema.appendChild(o); });
      var abre = el("input"), cierra = el("input");
      abre.type = cierra.type = "datetime-local";
      var lt = el("label");
      lt.appendChild(el("span", "rotulo", "Tema"));
      lt.appendChild(tema);
      lt.appendChild(el("small", "", "Las preguntas salen de las 5 actividades de ese tema: 3 de cada una, 15 en total."));
      f.appendChild(lt);

      // horarios rápidos (hora de Santo Domingo)
      function dia(desplazamiento) { return aLocal(new Date(Date.now() + desplazamiento * 86400000).toISOString()).slice(0, 10); }
      var rapidos = el("div", "chips");
      [["Hoy, 7 p. m. a 12 a. m.", function () { abre.value = dia(0) + "T19:00"; cierra.value = dia(1) + "T00:00"; }],
       ["Mañana, 7 p. m. a 12 a. m.", function () { abre.value = dia(1) + "T19:00"; cierra.value = dia(2) + "T00:00"; }],
       ["Ahora, por 24 horas", function () { abre.value = aLocal(new Date().toISOString()); cierra.value = aLocal(new Date(Date.now() + 86400000).toISOString()); }],
      ].forEach(function (x) { rapidos.appendChild(boton(x[0], "chip", function () { x[1](); resumir(); })); });
      var bloque = el("div", "campo");
      bloque.appendChild(el("span", "rotulo", "Horario"));
      bloque.appendChild(rapidos);
      var par = el("div", "par");
      [["Abre", abre], ["Cierra", cierra]].forEach(function (x) { var l = el("label"); l.appendChild(el("span", "rotulo", x[0])); l.appendChild(x[1]); par.appendChild(l); });
      bloque.appendChild(par);
      bloque.appendChild(el("small", "", "Hora de Santo Domingo. Antes de abrir nadie puede empezar. Después del cierre pueden hacerla, pero no cuenta hasta que la apruebes."));
      f.appendChild(bloque);
      abre.value = dia(0) + "T19:00"; cierra.value = dia(1) + "T00:00";

      // grupos, por curso
      var gr = el("div", "campo"), cajas = [];
      gr.appendChild(el("span", "rotulo", "Grupos"));
      var atajos = el("div", "chips");
      function marcarSegun(fn) { cajas.forEach(function (c) { c.input.checked = fn(c.g); }); resumir(); }
      [["Todos los de Inglés", function (g) { return g.materia === "ingles" && !/PRUEBA/.test(g.curso); }],
       ["Todos los de Francés", function (g) { return g.materia === "frances" && !/PRUEBA/.test(g.curso); }],
       ["Ninguno", function () { return false; }]].forEach(function (x) {
        atajos.appendChild(boton(x[0], "chip", function () { marcarSegun(x[1]); }));
      });
      gr.appendChild(atajos);
      var porCurso = {}, orden = [];
      d.grupos.filter(function (g) { return g.activo; }).forEach(function (g) {
        if (!porCurso[g.curso]) { porCurso[g.curso] = []; orden.push(g.curso); }
        porCurso[g.curso].push(g);
      });
      var lista = el("div", "lista-grupos");
      orden.forEach(function (curso) {
        var fila = el("div", "fila-curso");
        fila.appendChild(el("span", "curso-nombre", curso));
        porCurso[curso].sort(function (a, b) { return a.materia < b.materia ? 1 : -1; }).forEach(function (g) {
          var l = el("label", "marcar"), c = el("input");
          c.type = "checkbox"; c.value = g.id;
          c.checked = g.id === preGrupo;
          c.addEventListener("change", resumir);
          cajas.push({ input: c, g: g });
          l.appendChild(c);
          l.appendChild(document.createTextNode(" " + (MATERIA[g.materia] || g.materia)));
          fila.appendChild(l);
        });
        lista.appendChild(fila);
      });
      gr.appendChild(lista);
      f.appendChild(gr);

      var previa = el("p", "previa");
      f.appendChild(previa);
      function resumir() {
        var n = cajas.filter(function (c) { return c.input.checked; }).length;
        var t = TEMAS.filter(function (x) { return x.id === tema.value; })[0];
        previa.textContent = n
          ? "Se crearán " + n + (n === 1 ? " evaluación" : " evaluaciones") + " de «" + (t ? t.titulo.es : "") + "»: abre " + (abre.value ? fecha(new Date(abre.value + ":00-04:00").toISOString()) : "—") + ", cierra " + (cierra.value ? fecha(new Date(cierra.value + ":00-04:00").toISOString()) : "—")
          : "Marca al menos un grupo.";
      }
      [tema, abre, cierra].forEach(function (x) { x.addEventListener("change", resumir); });

      var acc = el("div", "barra"), crear = el("button", "principal", "Crear evaluación");
      crear.type = "submit";
      hijos(acc, [crear, enlace("Cancelar", "#/evaluaciones", "boton")]);
      f.appendChild(acc);
      f.appendChild(error);
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var ids = cajas.filter(function (c) { return c.input.checked; }).map(function (c) { return c.input.value; });
        if (!ids.length) { error.textContent = "Marca al menos un grupo."; return; }
        crear.disabled = true; error.textContent = "";
        api("POST", "reto_crear", { grupos: ids, tema: tema.value, abre: abre.value, cierra: cierra.value }, function (st, r) {
          crear.disabled = false;
          if (st === 200) { aviso(r.creados.length === 1 ? "Evaluación creada" : r.creados.length + " evaluaciones creadas", "ok"); ir(r.creados.length === 1 ? "#/evaluacion/" + r.creados[0] : "#/evaluaciones"); }
          else error.textContent = r.error || "No se pudo crear.";
        });
      });
      resumir();
      caja.appendChild(f);
      panel.appendChild(caja);
    });
  }

  // ---------------------------------------------------------------- evaluaciones: resultados
  var TIPOS = { une: "Unir", escucha: "Escuchar", arma: "Armar", escribe: "Escribir", frases: "Frases" };
  function nivelNota(n) { return n >= 70 ? "alta" : n >= 50 ? "media" : "baja"; }

  function vistaReto(id, silencioso) {
    if (!silencioso) cargando("Cargando resultados…");
    api("GET", "reto", null, function (estado, d) {
      if (estado !== 200) { if (!silencioso) falla(d, function () { vistaReto(id); }); return; }
      var desplegadas = {};   // filas con el detalle abierto (se conservan al actualizar solo)
      if (silencioso) Array.prototype.forEach.call(panel.querySelectorAll("tr.detalle-abierto"), function (t) { desplegadas[t.getAttribute("data-id")] = true; });
      var desplazamiento = window.pageYOffset;
      limpiar();
      var r = d.reto, est = estadoReto(r);
      panel.appendChild(migas([["Evaluaciones", "#/evaluaciones"], [nombreTema(r.tema) + " · " + r.curso]]));
      var cab = el("div", "encabezado"), tit = el("div");
      tit.appendChild(el("h2", "", nombreTema(r.tema) + " · " + r.curso + " · " + (MATERIA[r.materia] || r.materia)));
      var sub = el("p", "sub");
      sub.appendChild(etiqueta(ETIQUETA[est], est === "abierta" ? "ok" : est === "proxima" ? "prox" : "baja"));
      sub.appendChild(document.createTextNode("  abre " + fecha(r.abre) + " · cierra " + fecha(r.cierra) +
        (est === "abierta" ? " (cierra " + faltante(r.cierra) + ")" : est === "proxima" ? " (abre " + faltante(r.abre) + ")" : "")));
      tit.appendChild(sub);
      cab.appendChild(tit);
      var ac = el("div", "acciones-cab");
      hijos(ac, [
        boton("Actualizar", "", function () { vistaReto(id); }),
        boton("Copiar mensaje para WhatsApp", "", function () { copiar(mensajeWhatsApp(r), "Mensaje copiado. Pégalo en WhatsApp"); }),
        boton("Descargar para Excel", "principal", function () { descargarReto(d); }),
      ]);
      cab.appendChild(ac);
      panel.appendChild(cab);

      var barra = el("div", "barra-acciones");
      if (est === "proxima") barra.appendChild(boton("Abrir ahora", "", function () { ordenReto("reto_abrir", { id: id }, "Evaluación abierta"); }));
      if (est !== "cerrada") barra.appendChild(boton("Cerrar ahora", "", function () {
        confirmar("Cerrar ahora", "Los estudiantes que ya la hicieron verán su nota. Quien no la haya empezado podrá hacerla, pero quedará «fuera de tiempo».", "Cerrar ahora", false, function () { ordenReto("reto_cerrar", { id: id }, "Evaluación cerrada"); });
      }));
      barra.appendChild(boton("Cambiar horario", "", function () { ventanaHorario(r, id); }));
      barra.appendChild(boton("Borrar evaluación", "peligro", function () {
        confirmar("Borrar evaluación", "Solo se puede borrar si nadie la ha empezado. Si ya tiene intentos, ciérrala para conservar las notas.", "Borrar", true, function () {
          api("POST", "reto_borrar", { id: id }, function (st, x) { if (st === 200) { aviso("Evaluación borrada", "ok"); ir("#/evaluaciones"); } else aviso(x.error || "No se pudo borrar.", "mal"); });
        });
      }));
      panel.appendChild(barra);

      // cifras
      var hechos = d.estudiantes.filter(function (e) { return e.situacion === "hecho"; });
      var enCurso = d.estudiantes.filter(function (e) { return e.situacion === "en_curso"; }).length;
      var sinHacer = d.estudiantes.filter(function (e) { return e.situacion === "sin_hacer" && e.estado !== "baja"; }).length;
      var cuentan = hechos.filter(function (e) { return e.cuenta; });
      var notas = cuentan.map(function (e) { return e.nota; }).sort(function (a, b) { return a - b; });
      var prom = notas.length ? Math.round(notas.reduce(function (n, x) { return n + x; }, 0) / notas.length) : null;
      var datos = el("div", "datos");
      hijos(datos, [
        dato(hechos.length + " / " + d.estudiantes.length, "la hicieron"),
        dato(enCurso, "en curso", enCurso ? "aviso" : ""),
        dato(sinHacer, "sin hacer", sinHacer && est === "cerrada" ? "aviso" : ""),
        dato(prom == null ? "—" : prom, "promedio (las que cuentan)", prom == null ? "" : nivelNota(prom)),
        dato(notas.length ? notas[0] + " – " + notas[notas.length - 1] : "—", "menor y mayor nota"),
      ]);
      panel.appendChild(datos);

      // distribución de notas
      if (hechos.length) {
        var rangos = [["90–100", 90, 100, "alta"], ["70–89", 70, 89, "alta2"], ["50–69", 50, 69, "media"], ["0–49", 0, 49, "baja"]], dist = el("div", "tarjeta distribucion");
        dist.appendChild(el("h3", "", "Cómo salieron las notas"));
        var mayor = 1;
        var cuentasR = rangos.map(function (g) { var n = hechos.filter(function (e) { return e.nota >= g[1] && e.nota <= g[2]; }).length; if (n > mayor) mayor = n; return n; });
        rangos.forEach(function (g, i) {
          var fila = el("div", "dist-fila");
          fila.appendChild(el("span", "dist-rotulo", g[0]));
          var b = el("span", "dist-barra"), rel = el("i", g[3]);
          rel.style.width = Math.round(100 * cuentasR[i] / mayor) + "%";
          b.appendChild(rel);
          fila.appendChild(b);
          fila.appendChild(el("span", "dist-n", String(cuentasR[i])));
          dist.appendChild(fila);
        });
        panel.appendChild(dist);
      }

      // tabla
      var caja = el("div", "tarjeta tabla-tarjeta"), envoltura = el("div", "tabla-caja"), t = el("table"), cabT = el("tr");
      ["No.", "Estudiante", "Estado", "Nota", "Aciertos", "Tiempo", "Salidas", "Cuenta", "Acciones"].forEach(function (x) {
        cabT.appendChild(el("th", /^(No\.|Nota|Aciertos|Tiempo|Salidas)$/.test(x) ? "num" : "", x));
      });
      t.appendChild(cabT);
      d.estudiantes.forEach(function (e) {
        var tr = el("tr", e.estado === "baja" ? "baja" : "");
        tr.setAttribute("data-id", e.id);
        tr.appendChild(el("td", "num", String(e.numero)));
        tr.appendChild(el("td", "nombre", bonito(e.nombre)));
        var s = el("td");
        s.appendChild(etiqueta(e.situacion === "hecho" ? "Hecha" : e.situacion === "en_curso" ? "En curso (" + e.avance + "/15)" : "Sin hacer", e.situacion === "hecho" ? "ok" : e.situacion === "en_curso" ? "prox" : "baja"));
        tr.appendChild(s);
        var n = el("td", "num");
        if (e.situacion === "hecho") n.appendChild(el("span", "nota-chip " + nivelNota(e.nota), String(e.nota)));
        else n.appendChild(el("span", "cero", "·"));
        tr.appendChild(n);
        tr.appendChild(el("td", "num", e.situacion === "hecho" ? e.aciertos + " / " + e.total : "·"));
        tr.appendChild(el("td", "num", e.intento_id ? mmss(e.segundos) : "·"));
        tr.appendChild(el("td", "num" + (e.salidas > 2 ? " alerta" : ""), e.intento_id ? String(e.salidas) : "·"));
        var c = el("td");
        if (e.situacion === "hecho") c.appendChild(etiqueta(e.cuenta ? "Sí" : "Fuera de tiempo", e.cuenta ? "ok" : "bloq"));
        tr.appendChild(c);
        var ac_ = el("td", "acciones");
        if (e.detalle.length) ac_.appendChild(boton("Detalle", "chico", function () { alternarDetalle(tr, e); }));
        if (e.situacion === "hecho" && !e.cuenta) ac_.appendChild(boton("Aprobar", "chico", function () { ordenReto("intento_aprobar", { intento_id: e.intento_id }, "Intento aprobado: ahora cuenta"); }));
        if (e.intento_id) ac_.appendChild(boton("Intento extra", "chico", function () {
          confirmar("Dar un intento extra", bonito(e.nombre) + " podrá hacerla otra vez. El intento actual se anula (queda en el historial)." +
            (est === "cerrada" ? " Como ya cerró, el nuevo intento saldrá «fuera de tiempo»: tendrás que aprobarlo o cambiar el horario." : ""), "Dar intento extra", false,
          function () { ordenReto("intento_extra", { intento_id: e.intento_id }, "Intento extra concedido"); });
        }));
        tr.appendChild(ac_);
        t.appendChild(tr);
        if (desplegadas[e.id]) alternarDetalle(tr, e);
      });
      envoltura.appendChild(t);
      caja.appendChild(envoltura);
      panel.appendChild(caja);
      var det = el("details", "leyenda");
      det.appendChild(el("summary", "", "¿Cómo se calcula la nota?"));
      det.appendChild(el("p", "", "Nota = respuestas correctas sobre 15, en escala de 0 a 100. «Detalle» muestra cada pregunta: tipo, si acertó y cuántos segundos tardó. «Cuenta: Fuera de tiempo» significa que empezó después del cierre y no cuenta hasta que la apruebes. Verde 70 o más, ámbar 50 a 69, rojo menos de 50."));
      panel.appendChild(det);

      // mientras está abierta, la pantalla se actualiza sola
      if (est !== "cerrada") {
        panel.appendChild(el("p", "autorefresco", "Esta pantalla se actualiza sola cada 20 segundos."));
        temporizador = setInterval(function () { if (!document.hidden && !abierta) vistaReto(id, true); }, 20000);
      }
      if (silencioso) window.scrollTo(0, desplazamiento);
    }, "&id=" + encodeURIComponent(id));
  }

  function alternarDetalle(tr, e) {
    var siguiente = tr.nextSibling;
    if (siguiente && siguiente.classList && siguiente.classList.contains("fila-detalle")) { siguiente.remove(); tr.classList.remove("detalle-abierto"); return; }
    tr.classList.add("detalle-abierto");
    var fila = el("tr", "fila-detalle"), td = el("td");
    td.colSpan = 9;
    var chips = el("div", "chips-detalle");
    e.detalle.forEach(function (p, k) {
      var c = el("span", "pregunta-chip " + (p.ok ? "bien" : "mal"));
      c.appendChild(el("b", "", (k + 1) + ". " + (TIPOS[p.t] || p.t)));
      c.appendChild(document.createTextNode((p.ok ? " ✓ " : " ✗ ") + p.seg + " s"));
      chips.appendChild(c);
    });
    td.appendChild(chips);
    fila.appendChild(td);
    tr.parentNode.insertBefore(fila, tr.nextSibling);
  }

  function ordenReto(accionNombre, cuerpoPedido, mensaje) {
    api("POST", accionNombre, cuerpoPedido, function (estado, d) {
      if (estado !== 200) { aviso(d.error || "No se pudo.", "mal"); return; }
      aviso(mensaje, "ok");
      mostrar();
    });
  }

  function ventanaHorario(r, id) {
    var abre = el("input"), cierra = el("input"), error = el("p", "error"), cuerpo = el("form", "formulario");
    abre.type = cierra.type = "datetime-local";
    abre.value = aLocal(r.abre); cierra.value = aLocal(r.cierra);
    [["Abre", abre], ["Cierra", cierra]].forEach(function (x) { var l = el("label"); l.appendChild(el("span", "rotulo", x[0])); l.appendChild(x[1]); cuerpo.appendChild(l); });
    cuerpo.appendChild(el("small", "", "Hora de Santo Domingo."));
    cuerpo.appendChild(error);
    function guardar() {
      api("POST", "reto_horario", { id: id, abre: abre.value, cierra: cierra.value }, function (st, d) {
        if (st === 200) { cerrarVentana(); aviso("Horario guardado", "ok"); mostrar(); } else error.textContent = d.error || "No se pudo guardar.";
      });
    }
    cuerpo.addEventListener("submit", function (ev) { ev.preventDefault(); guardar(); });
    ventana("Cambiar horario", cuerpo, [boton("Cancelar", "", cerrarVentana), boton("Guardar horario", "principal", guardar)]);
  }

  function mensajeWhatsApp(r) {
    var t = TEMAS.filter(function (x) { return x.id === r.tema; })[0];
    return "📝 Evaluación de " + (t ? t.titulo.es : r.tema) + " (" + (MATERIA[r.materia] || "") + ")\n" +
      "Abre: " + fecha(r.abre) + "\nCierra: " + fecha(r.cierra) + "\n\n" +
      "Entra a mieducacion.es/practica, toca «Entrar con mi PIN» y la verás en el inicio.\n" +
      "Son 15 preguntas, un solo intento y cada pregunta tiene su tiempo. Tu nota se ve cuando cierra. ¡Éxito!";
  }

  // ---------------------------------------------------------------- Excel (CSV con ; y BOM, como lo abre el Excel en español)
  function descargarCsv(filas, nombre) {
    function c(v) { v = String(v == null ? "" : v); return /[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    var texto = String.fromCharCode(0xFEFF) + filas.map(function (f) { return f.map(c).join(";"); }).join("\r\n");
    var url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
    var a = el("a");
    a.href = url;
    a.download = nombre.replace(/[\\/:*?"<>|]/g, "");
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    aviso("Archivo descargado", "ok");
  }
  function descargar(d) {
    var cab = ["No.", "Estudiante", "Estrellas", "Prácticas", "Última práctica", "Salidas de pantalla", "Estado"].concat(TEMAS.map(function (t) { return t.titulo.es; }));
    descargarCsv([cab].concat(d.estudiantes.map(function (e) {
      return [e.numero, bonito(e.nombre), e.estrellas, e.intentos, e.ultimo ? fecha(e.ultimo) : "", e.salidas, e.estado === "baja" ? "De baja" : "Activo"]
        .concat(TEMAS.map(function (t) { return e.temas[t.id] || 0; }));
    })), d.grupo.curso + " " + (MATERIA[d.grupo.materia] || "") + " - estrellas.csv");
  }
  function descargarReto(d) {
    var cab = ["No.", "Estudiante", "Estado", "Nota (0-100)", "Aciertos", "Total", "Cuenta", "Segundos", "Salidas de pantalla"];
    descargarCsv([cab].concat(d.estudiantes.map(function (e) {
      var hecha = e.situacion === "hecho";
      return [e.numero, bonito(e.nombre), hecha ? "Hecha" : e.situacion === "en_curso" ? "En curso" : "Sin hacer", hecha ? e.nota : "", hecha ? e.aciertos : "",
        hecha ? e.total : "", hecha ? (e.cuenta ? "Sí" : "Fuera de tiempo") : "", e.intento_id ? e.segundos : "", e.intento_id ? e.salidas : ""];
    })), "Evaluación " + d.reto.tema + " - " + d.reto.curso + " " + (MATERIA[d.reto.materia] || "") + ".csv");
  }

  mostrar();
})();
