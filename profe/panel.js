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
