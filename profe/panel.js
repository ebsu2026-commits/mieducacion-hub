/* Panel del maestro: entra con una clave, mira los grupos y las estrellas de cada estudiante, reinicia PIN, da de baja y baja el Excel.
   Habla con /api/profe. La sesión dura 12 horas y se guarda solo en esta pestaña (sessionStorage). */
(function () {
  "use strict";
  var panel = document.getElementById("panel");
  var botonSalir = document.getElementById("salir");
  var TEMAS = window.TEMAS || [];
  var PASOS_POR_TEMA = 6, POR_TEMA = PASOS_POR_TEMA * 3;          // 6 pasos de 3 estrellas
  var token = null;
  try { token = sessionStorage.getItem("mie-profe-token"); } catch (e) { token = null; }
  var grupoActual = null;   // id del grupo que se está viendo

  function el(tag, cls, texto) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto != null) e.textContent = texto;
    return e;
  }
  function boton(texto, cls, fn) {
    var b = el("button", cls, texto);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }
  function limpiar() { panel.innerHTML = ""; }
  var MATERIA = { ingles: "Inglés", frances: "Francés" };

  // "BAEZ ENCARNACION, YURIEL ENMANUEL" -> "Yuriel Enmanuel Baez Encarnacion"
  function bonito(n) {
    var partes = n.indexOf(",") >= 0 ? n.split(",") : ["", n];
    return (partes[1].trim() + " " + partes[0].trim()).trim().toLowerCase().replace(/(^|[\s'-])(\S)/g, function (m, a, b) { return a + b.toUpperCase(); });
  }
  var formato = window.Intl ? new Intl.DateTimeFormat("es-DO", { timeZone: "America/Santo_Domingo", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null;
  function fecha(iso) { return !iso ? "—" : formato ? formato.format(new Date(iso)) : iso; }

  function api(metodo, accion, cuerpo, fn, extra) {
    var o = { method: metodo, headers: { "Content-Type": "application/json" } };
    if (token) o.headers.Authorization = "Bearer " + token;
    if (cuerpo) o.body = JSON.stringify(cuerpo);
    fetch("/api/profe?accion=" + accion + (extra || ""), o).then(function (r) {
      return r.json().then(function (d) { return d; }, function () { return {}; }).then(function (d) {
        if (r.status === 401 && accion !== "entrar") { cerrar("Tu sesión terminó. Entra otra vez."); return; }
        fn(r.status, d);
      });
    }, function () { fn(0, { error: "No hay conexión con el servidor." }); });
  }

  function cerrar(mensaje) {
    token = null;
    try { sessionStorage.removeItem("mie-profe-token"); } catch (e) { /* nada */ }
    botonSalir.hidden = true;
    entrada(mensaje);
  }
  botonSalir.addEventListener("click", function () { cerrar(""); });

  // ---------------------------------------------------------------- entrada
  function entrada(mensaje) {
    limpiar();
    var caja = el("div", "tarjeta entrada"), f = el("form"), error = el("p", "error", mensaje || "");
    caja.appendChild(el("h2", "", "Entrar"));
    var clave = el("input");
    clave.type = "password"; clave.placeholder = "Clave del panel"; clave.autocomplete = "current-password";
    var ir = el("button", "principal", "Entrar"); ir.type = "submit";
    f.appendChild(clave); f.appendChild(ir); f.appendChild(error);
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      ir.disabled = true; error.textContent = "";
      api("POST", "entrar", { clave: clave.value }, function (estado, d) {
        ir.disabled = false;
        if (estado === 200) {
          token = d.token;
          try { sessionStorage.setItem("mie-profe-token", token); } catch (e) { /* nada */ }
          botonSalir.hidden = false;
          listaGrupos();
        } else { error.textContent = d.error || "No se pudo entrar."; clave.value = ""; }
      });
    });
    caja.appendChild(f);
    panel.appendChild(caja);
    clave.focus();
  }

  // ---------------------------------------------------------------- grupos
  function listaGrupos() {
    grupoActual = null;
    limpiar();
    panel.appendChild(el("p", "sub", "Cargando…"));
    api("GET", "grupos", null, function (estado, d) {
      if (estado !== 200) { limpiar(); panel.appendChild(el("p", "error", d.error || "No se pudo cargar.")); return; }
      limpiar();
      var caja = el("div", "tarjeta");
      caja.appendChild(pestanas("grupos"));
      caja.appendChild(el("h2", "", "Tus grupos"));
      var cab = el("div", "barra");
      cab.appendChild(el("span", "sub", "Toca un grupo para ver a sus estudiantes."));
      cab.appendChild(boton("Actualizar", "", listaGrupos));
      caja.appendChild(cab);
      var t = el("table"), th = el("tr");
      ["Año", "Curso", "Materia", "Código", "Estudiantes", "Intentos (7 días)"].forEach(function (x) { th.appendChild(el("th", "", x)); });
      t.appendChild(th);
      d.grupos.forEach(function (g) {
        var tr = el("tr", "clic");
        tr.appendChild(el("td", "", g.anio_escolar));
        tr.appendChild(el("td", "", g.curso));
        tr.appendChild(el("td", "", MATERIA[g.materia] || g.materia));
        tr.appendChild(el("td", "codigo", g.codigo));
        tr.appendChild(el("td", "num", String(g.estudiantes)));
        tr.appendChild(el("td", "num", String(g.intentos_7d)));
        tr.addEventListener("click", function () { verGrupo(g.id); });
        t.appendChild(tr);
      });
      var envoltura = el("div", "tabla-caja");
      envoltura.appendChild(t);
      caja.appendChild(envoltura);
      panel.appendChild(caja);
    });
  }

  // ---------------------------------------------------------------- un grupo
  function verGrupo(id, aviso) {
    grupoActual = id;
    limpiar();
    panel.appendChild(el("p", "sub", "Cargando…"));
    api("GET", "grupo", null, function (estado, d) {
      if (estado !== 200) { limpiar(); panel.appendChild(el("p", "error", d.error || "No se pudo cargar.")); return; }
      limpiar();
      var g = d.grupo;
      if (aviso) panel.appendChild(aviso);
      var caja = el("div", "tarjeta");
      caja.appendChild(el("h2", "", g.curso + " · " + (MATERIA[g.materia] || g.materia) + " · " + g.anio_escolar));
      var barra = el("div", "barra");
      barra.appendChild(boton("← Grupos", "", listaGrupos));
      barra.appendChild(el("span", "", "Código de entrada: "));
      barra.lastChild.appendChild(el("b", "codigo", g.codigo));
      barra.appendChild(el("span", "espacio"));
      barra.appendChild(boton("Actualizar", "", function () { verGrupo(id); }));
      barra.appendChild(boton("Descargar para Excel", "principal", function () { descargar(d); }));
      caja.appendChild(barra);
      caja.appendChild(tabla(d));
      caja.appendChild(el("p", "leyenda", "Estrellas = la mejor de cada paso de cada tema (máximo " + POR_TEMA + " por tema). Los temas se muestran con su dibujo; el número es lo que lleva en ese tema. “Salidas” = veces que salió de la pantalla mientras practicaba."));
      panel.appendChild(caja);
    }, "&id=" + encodeURIComponent(id));
  }

  function tabla(d) {
    var maximo = TEMAS.length * POR_TEMA, t = el("table"), cab = el("tr");
    ["No.", "Estudiante", "Estrellas", "Intentos", "Último", "Salidas", "Estado"].forEach(function (x) {
      var th = el("th", /^(No\.|Estrellas|Intentos|Salidas)$/.test(x) ? "num" : "", x);
      cab.appendChild(th);
    });
    TEMAS.forEach(function (tm) { var th = el("th", "num", tm.icono); th.title = tm.titulo.es; cab.appendChild(th); });
    cab.appendChild(el("th", "", "Acciones"));
    t.appendChild(cab);
    d.estudiantes.forEach(function (e) {
      var tr = el("tr", e.estado === "baja" ? "baja" : "");
      tr.appendChild(el("td", "num", String(e.numero)));
      tr.appendChild(el("td", "", bonito(e.nombre)));
      tr.appendChild(el("td", "num", e.estrellas + " / " + maximo));
      tr.appendChild(el("td", "num", String(e.intentos)));
      tr.appendChild(el("td", "", fecha(e.ultimo)));
      tr.appendChild(el("td", "num", String(e.salidas)));
      var est = el("td");
      est.appendChild(el("span", "tag " + (e.estado === "baja" ? "baja" : e.bloqueado ? "bloq" : "ok"), e.estado === "baja" ? "De baja" : e.bloqueado ? "Bloqueado" : "Activo"));
      tr.appendChild(est);
      TEMAS.forEach(function (tm) {
        var n = e.temas[tm.id] || 0;
        tr.appendChild(el("td", "tema-col" + (n ? "" : " cero"), n ? String(n) : "·"));
      });
      var ac = el("td", "acciones");
      if (e.estado === "baja") ac.appendChild(boton("Reactivar", "chico", function () { accion("alta", e); }));
      else {
        ac.appendChild(boton("Nuevo PIN", "chico", function () { nuevoPin(e); }));
        if (e.bloqueado) ac.appendChild(boton("Desbloquear", "chico", function () { accion("desbloquear", e); }));
        ac.appendChild(boton("Baja", "chico peligro", function () {
          if (window.confirm("¿Dar de baja a " + bonito(e.nombre) + "? Ya no podrá entrar. Se puede reactivar después.")) accion("baja", e);
        }));
      }
      tr.appendChild(ac);
      t.appendChild(tr);
    });
    var caja = el("div", "tabla-caja");
    caja.appendChild(t);
    return caja;
  }

  function accion(nombre, e) {
    api("POST", nombre, { estudiante_id: e.id }, function (estado, d) {
      if (estado !== 200) { window.alert(d.error || "No se pudo."); return; }
      verGrupo(grupoActual);
    });
  }

  function nuevoPin(e) {
    if (!window.confirm("¿Crear un PIN nuevo para " + bonito(e.nombre) + "? El anterior dejará de servir.")) return;
    api("POST", "reiniciar_pin", { estudiante_id: e.id }, function (estado, d) {
      if (estado !== 200) { window.alert(d.error || "No se pudo."); return; }
      var aviso = el("div", "aviso");
      aviso.appendChild(document.createTextNode("Nuevo PIN de " + bonito(e.nombre) + ": "));
      aviso.appendChild(el("b", "pin", d.pin));
      aviso.appendChild(el("div", "", "Anótalo ahora: no se vuelve a mostrar. Desaparece al salir de esta pantalla."));
      verGrupo(grupoActual, aviso);
    });
  }

  // ---------------------------------------------------------------- evaluaciones con horario
  function pestanas(activa) {
    var t = el("div", "pestanas");
    [["grupos", "Grupos", listaGrupos], ["retos", "Evaluaciones", listaRetos]].forEach(function (x) {
      t.appendChild(boton(x[1], x[0] === activa ? "activa" : "", x[2]));
    });
    return t;
  }
  // "2026-12-12T19:00" en hora de Santo Domingo (UTC-4 todo el año) <-> instante
  function aLocal(iso) { return new Date(new Date(iso).getTime() - 4 * 3600 * 1000).toISOString().slice(0, 16); }
  function estadoReto(r) {
    var ahora = new Date(r.ahora);
    return ahora >= new Date(r.cierra) ? "cerrada" : ahora >= new Date(r.abre) ? "abierta" : "proxima";
  }
  var ETIQUETA = { cerrada: "Cerrada", abierta: "Abierta", proxima: "Próxima" };
  function nombreTema(id) {
    var t = TEMAS.filter(function (x) { return x.id === id; })[0];
    return t ? t.icono + " " + t.titulo.es : id;
  }
  function mmss(seg) { return Math.floor(seg / 60) + ":" + ("0" + (seg % 60)).slice(-2); }

  function listaRetos(aviso) {
    grupoActual = null;
    limpiar();
    panel.appendChild(el("p", "sub", "Cargando…"));
    api("GET", "retos", null, function (estado, d) {
      limpiar();
      if (estado !== 200) { panel.appendChild(el("p", "error", d.error || "No se pudo cargar.")); return; }
      if (aviso && aviso.nodeType) panel.appendChild(aviso);
      var caja = el("div", "tarjeta");
      caja.appendChild(pestanas("retos"));
      caja.appendChild(el("h2", "", "Evaluaciones con horario"));
      var cab = el("div", "barra");
      cab.appendChild(el("span", "sub", "Cada evaluación es de un tema y un grupo, con hora de apertura y cierre."));
      cab.appendChild(boton("Actualizar", "", listaRetos));
      cab.appendChild(boton("+ Nueva evaluación", "principal", formularioReto));
      caja.appendChild(cab);
      if (!d.retos.length) caja.appendChild(el("p", "sub", "Todavía no has creado ninguna."));
      else {
        var t = el("table"), th = el("tr");
        ["Curso", "Materia", "Tema", "Abre", "Cierra", "Estado", "Hechas", "Promedio"].forEach(function (x) { th.appendChild(el("th", /^(Hechas|Promedio)$/.test(x) ? "num" : "", x)); });
        t.appendChild(th);
        d.retos.forEach(function (r) {
          var tr = el("tr", "clic"), est = estadoReto(r);
          tr.appendChild(el("td", "", r.curso));
          tr.appendChild(el("td", "", MATERIA[r.materia] || r.materia));
          tr.appendChild(el("td", "", nombreTema(r.tema)));
          tr.appendChild(el("td", "", fecha(r.abre)));
          tr.appendChild(el("td", "", fecha(r.cierra)));
          var e = el("td"); e.appendChild(el("span", "tag " + (est === "abierta" ? "ok" : est === "proxima" ? "prox" : "baja"), ETIQUETA[est])); tr.appendChild(e);
          tr.appendChild(el("td", "num", r.hechos + " / " + r.estudiantes));
          tr.appendChild(el("td", "num", r.promedio == null ? "—" : String(r.promedio)));
          tr.addEventListener("click", function () { verReto(r.id); });
          t.appendChild(tr);
        });
        var envoltura = el("div", "tabla-caja");
        envoltura.appendChild(t);
        caja.appendChild(envoltura);
      }
      panel.appendChild(caja);
    });
  }

  function formularioReto() {
    limpiar();
    panel.appendChild(el("p", "sub", "Cargando…"));
    api("GET", "grupos", null, function (estado, d) {
      limpiar();
      if (estado !== 200) { panel.appendChild(el("p", "error", d.error || "No se pudo cargar.")); return; }
      var caja = el("div", "tarjeta"), f = el("form", "formulario"), error = el("p", "error");
      caja.appendChild(el("h2", "", "Nueva evaluación"));
      var tema = el("select");
      TEMAS.forEach(function (t) { var o = el("option", "", t.icono + " " + t.titulo.es + " (" + t.titulo.en + ")"); o.value = t.id; tema.appendChild(o); });
      var hoy = aLocal(new Date().toISOString()).slice(0, 10), manana = aLocal(new Date(Date.now() + 24 * 3600 * 1000).toISOString()).slice(0, 10);
      var abre = el("input"), cierra = el("input");
      abre.type = cierra.type = "datetime-local";
      abre.value = hoy + "T19:00"; cierra.value = manana + "T00:00";
      function campo(rotulo, nodo, ayuda) {
        var l = el("label"); l.appendChild(el("span", "", rotulo)); l.appendChild(nodo);
        if (ayuda) l.appendChild(el("small", "", ayuda));
        f.appendChild(l);
      }
      campo("Tema", tema, "Las preguntas salen de las 5 actividades de ese tema (3 de cada una = 15 preguntas).");
      campo("Abre", abre, "Hora de Santo Domingo. Antes de esa hora, los estudiantes no pueden empezar.");
      campo("Cierra", cierra, "Ejemplo: de 7:00 p. m. a 12:00 a. m. = cierra mañana a las 00:00. Después del cierre pueden hacerla, pero no cuenta hasta que la apruebes.");
      var gr = el("div", "grupos-elegir"), cajas = [];
      gr.appendChild(el("span", "", "Grupos"));
      d.grupos.filter(function (g) { return g.activo; }).forEach(function (g) {
        var l = el("label", "marcar"), c = el("input");
        c.type = "checkbox"; c.value = g.id; cajas.push(c);
        l.appendChild(c);
        l.appendChild(document.createTextNode(" " + g.curso + " · " + (MATERIA[g.materia] || g.materia)));
        gr.appendChild(l);
      });
      f.appendChild(gr);
      var acc = el("div", "barra"), ir = el("button", "principal", "Crear evaluación");
      ir.type = "submit";
      acc.appendChild(ir);
      acc.appendChild(boton("Cancelar", "", listaRetos));
      f.appendChild(acc);
      f.appendChild(error);
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var ids = cajas.filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
        if (!ids.length) { error.textContent = "Marca al menos un grupo."; return; }
        ir.disabled = true; error.textContent = "";
        api("POST", "reto_crear", { grupos: ids, tema: tema.value, abre: abre.value, cierra: cierra.value }, function (st, r) {
          ir.disabled = false;
          if (st === 200) { var av = el("div", "aviso", "Evaluación creada para " + r.creados.length + " grupo(s)."); listaRetos(av); }
          else error.textContent = r.error || "No se pudo crear.";
        });
      });
      caja.appendChild(f);
      panel.appendChild(caja);
    });
  }

  function verReto(id, aviso) {
    limpiar();
    panel.appendChild(el("p", "sub", "Cargando…"));
    api("GET", "reto", null, function (estado, d) {
      limpiar();
      if (estado !== 200) { panel.appendChild(el("p", "error", d.error || "No se pudo cargar.")); return; }
      if (aviso) panel.appendChild(aviso);
      var r = d.reto, est = estadoReto(r), caja = el("div", "tarjeta");
      caja.appendChild(el("h2", "", nombreTema(r.tema) + " · " + r.curso + " · " + (MATERIA[r.materia] || r.materia)));
      var info = el("p", "sub");
      info.textContent = ETIQUETA[est] + " · abre " + fecha(r.abre) + " · cierra " + fecha(r.cierra);
      caja.appendChild(info);
      var barra = el("div", "barra");
      barra.appendChild(boton("← Evaluaciones", "", listaRetos));
      barra.appendChild(el("span", "espacio"));
      barra.appendChild(boton("Actualizar", "", function () { verReto(id); }));
      if (est === "proxima") barra.appendChild(boton("Abrir ahora", "", function () { orden("reto_abrir", { id: id }, null, id); }));
      if (est !== "cerrada") barra.appendChild(boton("Cerrar ahora", "", function () {
        if (window.confirm("¿Cerrar ahora? Quien no haya empezado podrá hacerla, pero fuera de tiempo, y los estudiantes verán su nota.")) orden("reto_cerrar", { id: id }, null, id);
      }));
      barra.appendChild(boton("Cambiar horario", "", function () { formularioHorario(r, id); }));
      barra.appendChild(boton("Borrar", "peligro", function () {
        if (window.confirm("¿Borrar esta evaluación? Solo se puede si nadie la ha empezado.")) api("POST", "reto_borrar", { id: id }, function (st, x) {
          if (st === 200) listaRetos(); else window.alert(x.error || "No se pudo borrar.");
        });
      }));
      barra.appendChild(boton("Descargar para Excel", "principal", function () { descargarReto(d); }));
      caja.appendChild(barra);

      var hechos = d.estudiantes.filter(function (e) { return e.situacion === "hecho"; });
      var cuentan = hechos.filter(function (e) { return e.cuenta; });
      var prom = cuentan.length ? Math.round(cuentan.reduce(function (n, e) { return n + e.nota; }, 0) / cuentan.length) : null;
      caja.appendChild(el("p", "resumen", "Hechas: " + hechos.length + " de " + d.estudiantes.length +
        " · En curso: " + d.estudiantes.filter(function (e) { return e.situacion === "en_curso"; }).length +
        " · Promedio (las que cuentan): " + (prom == null ? "—" : prom)));

      var t = el("table"), th = el("tr");
      ["No.", "Estudiante", "Estado", "Nota", "Aciertos", "Tiempo", "Salidas", "Cuenta", "Acciones"].forEach(function (x) {
        th.appendChild(el("th", /^(No\.|Nota|Aciertos|Tiempo|Salidas)$/.test(x) ? "num" : "", x));
      });
      t.appendChild(th);
      d.estudiantes.forEach(function (e) {
        var tr = el("tr", e.estado === "baja" ? "baja" : "");
        tr.appendChild(el("td", "num", String(e.numero)));
        tr.appendChild(el("td", "", bonito(e.nombre)));
        var s = el("td"), texto = e.situacion === "hecho" ? "Hecha" : e.situacion === "en_curso" ? "En curso (" + e.avance + "/15)" : "Sin hacer";
        s.appendChild(el("span", "tag " + (e.situacion === "hecho" ? "ok" : e.situacion === "en_curso" ? "prox" : "baja"), texto));
        tr.appendChild(s);
        var n = el("td", "num nota", e.situacion === "hecho" ? String(e.nota) : "·");
        if (e.detalle.length) n.title = e.detalle.map(function (x, k) { return (k + 1) + ". " + x.t + (x.ok ? " ✓ " : " ✗ ") + x.seg + " s"; }).join("\n");
        tr.appendChild(n);
        tr.appendChild(el("td", "num", e.situacion === "hecho" ? e.aciertos + " / " + e.total : "·"));
        tr.appendChild(el("td", "num", e.intento_id ? mmss(e.segundos) : "·"));
        tr.appendChild(el("td", "num", e.intento_id ? String(e.salidas) : "·"));
        var c = el("td");
        if (e.situacion === "hecho") c.appendChild(el("span", "tag " + (e.cuenta ? "ok" : "bloq"), e.cuenta ? "Sí" : "Fuera de tiempo"));
        tr.appendChild(c);
        var ac = el("td", "acciones");
        if (e.situacion === "hecho" && !e.cuenta) ac.appendChild(boton("Aprobar", "chico", function () { orden("intento_aprobar", { intento_id: e.intento_id }, null, id); }));
        if (e.intento_id) ac.appendChild(boton("Intento extra", "chico", function () {
          if (window.confirm("¿Dar un intento extra a " + bonito(e.nombre) + "? El intento actual se anula (queda en el historial) y podrá hacerla otra vez." +
            (est === "cerrada" ? "\n\nComo ya cerró, el nuevo intento saldrá «fuera de tiempo»: tendrás que aprobarlo o cambiar el horario." : ""))) orden("intento_extra", { intento_id: e.intento_id }, null, id);
        }));
        tr.appendChild(ac);
        t.appendChild(tr);
      });
      var envoltura = el("div", "tabla-caja");
      envoltura.appendChild(t);
      caja.appendChild(envoltura);
      caja.appendChild(el("p", "leyenda", "Nota = respuestas correctas sobre 15, en escala de 0 a 100. Pasa el cursor sobre la nota para ver cada pregunta (tipo, si acertó y cuántos segundos tardó). “Cuenta: Fuera de tiempo” = empezó después del cierre: no cuenta hasta que la apruebes."));
      panel.appendChild(caja);
    }, "&id=" + encodeURIComponent(id));
  }

  function orden(accionNombre, cuerpoPedido, aviso, id) {
    api("POST", accionNombre, cuerpoPedido, function (estado, d) {
      if (estado !== 200) { window.alert(d.error || "No se pudo."); return; }
      verReto(id, aviso);
    });
  }

  function formularioHorario(r, id) {
    var f = el("form", "formulario aviso"), abre = el("input"), cierra = el("input"), error = el("p", "error");
    abre.type = cierra.type = "datetime-local";
    abre.value = aLocal(r.abre); cierra.value = aLocal(r.cierra);
    [["Abre", abre], ["Cierra", cierra]].forEach(function (x) { var l = el("label"); l.appendChild(el("span", "", x[0])); l.appendChild(x[1]); f.appendChild(l); });
    var ir = el("button", "principal", "Guardar horario"); ir.type = "submit";
    var barra = el("div", "barra");
    barra.appendChild(ir);
    barra.appendChild(boton("Cancelar", "", function () { verReto(id); }));
    f.appendChild(barra);
    f.appendChild(error);
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      api("POST", "reto_horario", { id: id, abre: abre.value, cierra: cierra.value }, function (st, d) {
        if (st === 200) verReto(id); else error.textContent = d.error || "No se pudo guardar.";
      });
    });
    verRetoAviso(f);
  }
  function verRetoAviso(f) {
    var caja = panel.querySelector(".tarjeta");
    if (caja) caja.insertBefore(f, caja.children[2]);
  }

  function descargarReto(d) {
    function c(v) { v = String(v == null ? "" : v); return /[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    var cab = ["No.", "Estudiante", "Estado", "Nota (0-100)", "Aciertos", "Total", "Cuenta", "Segundos", "Salidas de pantalla"];
    var filas = [cab].concat(d.estudiantes.map(function (e) {
      var hecha = e.situacion === "hecho";
      return [e.numero, bonito(e.nombre), hecha ? "Hecha" : e.situacion === "en_curso" ? "En curso" : "Sin hacer", hecha ? e.nota : "", hecha ? e.aciertos : "",
        hecha ? e.total : "", hecha ? (e.cuenta ? "Sí" : "Fuera de tiempo") : "", e.intento_id ? e.segundos : "", e.intento_id ? e.salidas : ""];
    }));
    var texto = String.fromCharCode(0xFEFF) + filas.map(function (f) { return f.map(c).join(";"); }).join("\r\n");
    var url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
    var a = el("a");
    a.href = url;
    a.download = ("Evaluación " + d.reto.tema + " - " + d.reto.curso + " " + (MATERIA[d.reto.materia] || "") + ".csv").replace(/[\\/:*?"<>|]/g, "");
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  // ---------------------------------------------------------------- Excel (CSV con ; y BOM, como lo abre el Excel en español)
  function descargar(d) {
    function c(v) { v = String(v == null ? "" : v); return /[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    var cab = ["No.", "Estudiante", "Estrellas", "Intentos", "Último intento", "Salidas de pantalla", "Estado"].concat(TEMAS.map(function (t) { return t.titulo.es; }));
    var filas = [cab].concat(d.estudiantes.map(function (e) {
      return [e.numero, bonito(e.nombre), e.estrellas, e.intentos, e.ultimo ? fecha(e.ultimo) : "", e.salidas, e.estado === "baja" ? "De baja" : "Activo"]
        .concat(TEMAS.map(function (t) { return e.temas[t.id] || 0; }));
    }));
    var texto = String.fromCharCode(0xFEFF) + filas.map(function (f) { return f.map(c).join(";"); }).join("\r\n");
    var url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
    var a = el("a");
    a.href = url;
    a.download = (d.grupo.curso + " " + (MATERIA[d.grupo.materia] || "") + " - estrellas.csv").replace(/[\\/:*?"<>|]/g, "");
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  if (token) { botonSalir.hidden = false; listaGrupos(); } else entrada("");
})();
