(() => {
  "use strict";
  const C = window.PANEL;
  const ESTADOS = ["Pendiente", "En curso", "Esperando", "Propuesta", "Por definir", "Hecho"];
  // Semáforo: verde = hecho, verde claro = avanza, naranja = pendiente, rojo = vencida sin hacer,
  // gris = no arranca porque espera a otro o una decisión.
  const VERDE = "#16a34a", AVANZA = "#6cc58a", NARANJA = "#f08c1a", ROJO = "#e31926", GRIS = "#c5cbd5";
  const COLOR = {
    "Pendiente": NARANJA, "En curso": AVANZA, "Esperando": "#7b8494",
    "Propuesta": "#7b8494", "Por definir": "#7b8494", "Hecho": VERDE, "Vencida": ROJO
  };
  const FONDO = {
    "Pendiente": "#fdeedd", "En curso": "#e6f6ea", "Esperando": "#eef0f3",
    "Propuesta": "#eef0f3", "Por definir": "#eef0f3", "Hecho": "#ddf3e4", "Vencida": "#fde3e5"
  };
  const SEMAFORO = [
    ["Hecho", VERDE], ["Avanza", AVANZA], ["Pendiente", NARANJA], ["Vencida o atrasada", ROJO], ["Espera o por decidir", GRIS]
  ];
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let datos = null;
  let filtroEstado = "";
  let sesion = JSON.parse(localStorage.getItem("panel-sesion") || "null");

  // ---------- fechas ----------
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const fecha = (iso) => {
    if (!iso) return "";
    const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
    return `${d}-${MES[m - 1]}`;
  };
  const hoyISO = () => {
    const f = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Bogota" }));
    return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
  };
  const dias = (iso) => Math.round((Date.parse(iso) - Date.parse(hoyISO())) / 864e5);
  const ATRASO = 14; // días desde que se pidió para que una tarea pendiente cuente como atrasada
  const vencida = (t) => t.estado !== "Hecho" && !!t.limite && dias(t.limite) < 0;
  const atrasada = (t) => t.estado === "Pendiente" && !!t.pedido && dias(t.pedido) < -ATRASO;
  const enRojo = (t) => vencida(t) || atrasada(t);
  const semaforo = (t) => t.estado === "Hecho" ? "Hecho" : enRojo(t) ? "Vencida o atrasada"
    : t.estado === "En curso" ? "Avanza" : t.estado === "Pendiente" ? "Pendiente" : "Espera o por decidir";

  // ---------- datos ----------
  async function cargar() {
    const fuentes = [
      [`https://api.github.com/repos/${C.repo}/contents/${C.archivo}?ref=${C.rama}`, { headers: { Accept: "application/vnd.github.raw+json" } }],
      [`https://raw.githubusercontent.com/${C.repo}/${C.rama}/${C.archivo}?t=${Date.now()}`, {}],
      [`${C.archivo}?t=${Date.now()}`, {}]
    ];
    for (const [url, opt] of fuentes) {
      try {
        const r = await fetch(url, { ...opt, cache: "no-store" });
        if (r.ok) return await r.json();
      } catch (e) { /* siguiente fuente */ }
    }
    throw new Error("No se pudo leer tareas.json");
  }

  async function cargarCambios() {
    const ul = $("#cambios");
    try {
      const r = await fetch(`https://api.github.com/repos/${C.repo}/commits?path=${C.archivo}&per_page=12`, { cache: "no-store" });
      if (!r.ok) throw 0;
      const lista = await r.json();
      ul.innerHTML = lista.map((c) => {
        const f = new Date(c.commit.author.date).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
        return `<li>${esc(c.commit.message.split("\n")[0])}<br><small>${esc(f)}</small></li>`;
      }).join("") || "<li><small>Sin cambios todavía.</small></li>";
    } catch (e) {
      ul.innerHTML = `<li><small>No se pudo leer el historial. Está en <a href="https://github.com/${C.repo}/commits/${C.rama}/${C.archivo}" target="_blank" rel="noopener">GitHub</a>.</small></li>`;
    }
  }

  // ---------- pintar ----------
  const vista = () => {
    const q = $("#q").value.trim().toLowerCase();
    const r = $("#f-resp").value, fr = $("#f-frente").value, ti = $("#f-tipo").value;
    const ocultar = $("#f-ocultar").checked;
    return datos.tareas.filter((t) =>
      (!filtroEstado || (filtroEstado === "Vencida" ? enRojo(t) : t.estado === filtroEstado)) &&
      (!r || t.responsable === r) && (!fr || t.frente === fr) && (!ti || t.tipo === ti) &&
      (!ocultar || t.estado !== "Hecho") &&
      (!q || `${t.id} ${t.tarea} ${t.nota} ${t.responsable} ${t.frente}`.toLowerCase().includes(q)));
  };

  function barraEstados(lista) {
    const n = lista.length || 1;
    return SEMAFORO.map(([s, c]) => {
      const k = lista.filter((t) => semaforo(t) === s).length;
      return k ? `<i title="${s}: ${k}" style="width:${(k / n) * 100}%;background:${c}"></i>` : "";
    }).join("");
  }
  const leyenda = () => `<div class="leyenda">${SEMAFORO.map(([s, c]) =>
    `<span><span class="dot" style="background:${c}"></span>${s}</span>`).join("")}</div>`;

  function avancePor(campo, cont, sel) {
    const grupos = [...new Set(datos.tareas.map((t) => t[campo]))];
    grupos.sort((a, b) => datos.tareas.filter((t) => t[campo] === b).length - datos.tareas.filter((t) => t[campo] === a).length);
    $(cont).innerHTML = leyenda() + grupos.map((g) => {
      const l = datos.tareas.filter((t) => t[campo] === g);
      const h = l.filter((t) => t.estado === "Hecho").length;
      return `<div class="fila-av" data-sel="${sel}" data-val="${esc(g)}" title="Filtrar por ${esc(g)}">
        <span>${esc(g)}</span><div class="mini">${barraEstados(l)}</div><small>${h} de ${l.length}</small></div>`;
    }).join("");
  }

  function opciones(sel, campo, rotulo) {
    const actual = $(sel).value;
    const vals = [...new Set(datos.tareas.map((t) => t[campo]))].sort((a, b) => a.localeCompare(b, "es"));
    $(sel).innerHTML = `<option value="">${rotulo}</option>` + vals.map((v) => `<option${v === actual ? " selected" : ""}>${esc(v)}</option>`).join("");
  }

  function venceHTML(t) {
    if (!t.limite || t.estado === "Hecho") return "";
    const d = dias(t.limite);
    const cls = d < 0 ? "tarde" : d <= 3 ? "pronto" : "";
    const txt = d < 0 ? `Vencida el ${fecha(t.limite)}` : d === 0 ? "Vence hoy" : `Vence el ${fecha(t.limite)}`;
    return `<span class="vence ${cls}">${txt}</span>`;
  }

  function comentariosHTML(t) {
    const lista = Array.isArray(t.comentarios) ? t.comentarios : [];
    const puede = !!sesion && C.comentarios === true;
    if (!lista.length && !puede) return "";
    const items = lista.map((c) =>
      `<li><b>${esc(c.quien)}</b> <span class="cf">${fecha(c.fecha)}</span><br>${esc(c.texto)}</li>`).join("");
    return `<div class="coms">
      ${lista.length ? `<ul>${items}</ul>` : ""}
      ${puede ? `<form class="com-frm" data-id="${t.id}">
        <input type="text" maxlength="500" placeholder="Dejar un comentario…" aria-label="Comentario en ${t.id}">
        <button type="submit">Comentar</button>
      </form>` : ""}
    </div>`;
  }

  function tareaHTML(t) {
    const hecha = t.estado === "Hecho";
    const puede = !!sesion;
    const estado = puede
      ? `<select class="estado-sel" data-id="${t.id}" style="color:${COLOR[t.estado]};background:${FONDO[t.estado]}" aria-label="Estado de ${t.id}">
           ${ESTADOS.map((e) => `<option${e === t.estado ? " selected" : ""}>${e}</option>`).join("")}</select>`
      : `<span class="chip" style="color:${COLOR[t.estado]};background:${FONDO[t.estado]}"><span class="dot" style="background:${COLOR[t.estado]}"></span>${esc(t.estado)}</span>`;
    const venc = vencida(t) ? `<span class="chip" style="color:#fff;background:${ROJO}">Vencida</span>`
      : atrasada(t) ? `<span class="chip" style="color:#fff;background:${ROJO}">Atrasada: ${-dias(t.pedido)} días</span>` : "";
    const por = t.marcado_por ? ` · por ${esc(t.marcado_por)}` : "";
    return `<div class="tarea${hecha ? " hecha" : ""}" style="border-left:4px solid ${COLOR[{ "Avanza": "En curso", "Espera o por decidir": "Esperando", "Vencida o atrasada": "Vencida" }[semaforo(t)] || semaforo(t)]}">
      <input type="checkbox" data-id="${t.id}" ${hecha ? "checked" : ""} ${puede ? "" : "disabled"}
        title="${puede ? "Marcar como hecha" : "Entra con la clave del equipo para marcar"}" aria-label="Hecha: ${esc(t.tarea)}">
      <div>
        <div class="txt">${esc(t.tarea)}</div>
        <div class="meta"><span class="id">${t.id}</span><span>${esc(t.tipo)}</span><span>Fuente: ${esc(t.fuente)}</span>${t.pedido ? `<span>Pedida el ${fecha(t.pedido)}</span>` : ""}<span>Estado al ${fecha(t.fecha_estado)}${por}</span></div>
        ${t.nota ? `<div class="nota">${esc(t.nota)}</div>` : ""}
        ${comentariosHTML(t)}
      </div>
      <div class="der"><span class="chip resp">${esc(t.responsable)}</span>${venc}${estado}${venceHTML(t)}</div>
    </div>`;
  }

  function pintar() {
    const T = datos.tareas;
    const hechas = T.filter((t) => t.estado === "Hecho").length;
    const pct = Math.round((hechas / T.length) * 100);
    $("#pct").textContent = `${pct} %`;
    $("#barra").style.width = `${pct}%`;
    $("#conteo").textContent = `${hechas} de ${T.length} tareas hechas`;
    $("#sub").textContent = `Última actualización: ${fecha(datos.actualizado)} · reuniones del 23-nov y del 1-dic`;

    $("#resumen").innerHTML = [...ESTADOS, "Vencida"].map((e) => {
      const k = e === "Vencida" ? T.filter(enRojo).length : T.filter((t) => t.estado === e).length;
      return `<button class="kpi${filtroEstado === e ? " on" : ""}" data-estado="${e}">
        <div class="n" style="color:${e === "Vencida" && k ? ROJO : "inherit"}">${k}</div><div class="l"><span class="dot" style="background:${COLOR[e]}"></span>${e === "Vencida" ? "Vencida o atrasada" : e}</div></button>`;
    }).join("");

    const urg = T.filter((t) => t.limite && t.estado !== "Hecho" && dias(t.limite) <= 7).sort((a, b) => a.limite.localeCompare(b.limite));
    $("#urgente").hidden = !urg.length;
    $("#urg-lista").innerHTML = urg.map((t) => `<li>${venceHTML(t)}<span><b>${esc(t.responsable)}</b> · ${esc(t.tarea)}</span></li>`).join("");

    avancePor("frente", "#por-frente", "#f-frente");
    avancePor("responsable", "#por-resp", "#f-resp");
    opciones("#f-resp", "responsable", "Todos los responsables");
    opciones("#f-frente", "frente", "Todos los frentes");
    opciones("#f-tipo", "tipo", "Todos los tipos");

    const v = vista();
    const frentes = [...new Set(T.map((t) => t.frente))];
    $("#lista").innerHTML = frentes.map((f) => {
      const l = v.filter((t) => t.frente === f);
      if (!l.length) return "";
      const todas = T.filter((t) => t.frente === f);
      const h = todas.filter((t) => t.estado === "Hecho").length;
      l.sort((a, b) => (a.estado === "Hecho") - (b.estado === "Hecho") || (a.limite || "9").localeCompare(b.limite || "9"));
      return `<details class="grupo" open><summary><h3>${esc(f)} <small>${h} de ${todas.length} hechas · ${l.length} en vista</small></h3></summary>${l.map(tareaHTML).join("")}</details>`;
    }).join("") || `<div class="vacio">Ninguna tarea con esos filtros.</div>`;

    $("#descartados").innerHTML = (datos.descartados || []).map((a) => `<li>${esc(a.texto)} <small>(${esc(a.fuente)})</small></li>`).join("");
    $("#acuerdos").innerHTML = (datos.acuerdos || []).map((a) => `<li>${esc(a.texto)} <small>(${esc(a.fuente)})</small></li>`).join("");
    pintarSesion();
  }

  function pintarSesion() {
    $("#sesion").innerHTML = sesion
      ? `<span style="color:#b9c3dd;font-size:13px;margin-right:8px">Marcando como <b style="color:#fff">${esc(sesion.quien)}</b></span><button class="btn" id="salir">Salir</button>`
      : `<button class="btn" id="abrir">Entrar para marcar</button>`;
  }

  // ---------- guardar ----------
  function aviso(txt, error) {
    const a = $("#aviso");
    a.textContent = txt;
    a.className = "aviso ver" + (error ? " error" : "");
    clearTimeout(a._t);
    a._t = setTimeout(() => (a.className = "aviso"), error ? 5000 : 2600);
  }

  async function guardar(id, estado) {
    const t = datos.tareas.find((x) => x.id === id);
    const antes = { ...t };
    t.estado = estado;
    t.fecha_estado = hoyISO();
    t.marcado_por = sesion.quien;
    pintar();
    try {
      const r = await fetch(`${C.api}/marcar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: sesion.token, quien: sesion.quien, id, estado })
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) { salir(); throw new Error("La clave ya no es válida. Entra de nuevo."); }
      if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
      datos = j.datos;
      pintar();
      aviso(`Guardado: ${id} → ${estado}`);
      cargarCambios();
    } catch (e) {
      Object.assign(t, antes);
      pintar();
      aviso(`No se guardó. ${e.message}`, true);
    }
  }

  async function comentar(id, texto, frm) {
    const btn = frm.querySelector("button");
    btn.disabled = true;
    try {
      const r = await fetch(`${C.api}/comentar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: sesion.token, quien: sesion.quien, id, texto })
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) { salir(); throw new Error("La clave ya no es válida. Entra de nuevo."); }
      if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
      datos = j.datos;
      pintar();
      aviso(`Comentario guardado en ${id}`);
      cargarCambios();
    } catch (e) {
      btn.disabled = false;
      aviso(`No se guardó el comentario. ${e.message}`, true);
    }
  }

  function salir() {
    sesion = null;
    localStorage.removeItem("panel-sesion");
    pintar();
  }

  // ---------- eventos ----------
  document.addEventListener("change", (e) => {
    const el = e.target;
    if (el.matches(".tarea input[type=checkbox]") && sesion) {
      const t = datos.tareas.find((x) => x.id === el.dataset.id);
      guardar(t.id, el.checked ? "Hecho" : (t.estado_previo || "Pendiente"));
    } else if (el.matches(".estado-sel")) {
      guardar(el.dataset.id, el.value);
    } else if (el.closest(".filtros")) {
      pintar();
    }
  });
  $("#q").addEventListener("input", pintar);
  document.addEventListener("click", (e) => {
    const k = e.target.closest(".kpi");
    if (k) { filtroEstado = filtroEstado === k.dataset.estado ? "" : k.dataset.estado; pintar(); return; }
    const f = e.target.closest(".fila-av");
    if (f) { const s = $(f.dataset.sel); s.value = s.value === f.dataset.val ? "" : f.dataset.val; pintar(); $("#lista").scrollIntoView({ behavior: "smooth" }); return; }
    if (e.target.id === "abrir") { $("#err").textContent = ""; $("#dlg").showModal(); }
    if (e.target.id === "salir") salir();
    if (e.target.id === "cancelar") $("#dlg").close();
  });
  document.addEventListener("submit", (e) => {
    const f = e.target.closest(".com-frm");
    if (!f || !sesion) return;
    e.preventDefault();
    const inp = f.querySelector("input");
    const txt = inp.value.trim();
    if (!txt) return;
    inp.value = "";
    comentar(f.dataset.id, txt, f);
  });

  $("#frm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const quien = $("#quien").value, clave = $("#clave").value;
    if (!quien || !clave) { $("#err").textContent = "Falta el nombre o la clave."; return; }
    $("#entrar").disabled = true;
    try {
      const r = await fetch(`${C.api}/entrar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clave }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Clave incorrecta.");
      sesion = { quien, token: j.token };
      localStorage.setItem("panel-sesion", JSON.stringify(sesion));
      $("#clave").value = "";
      $("#dlg").close();
      pintar();
      aviso(`Listo, ${quien}. Ya puedes marcar.`);
    } catch (err) {
      $("#err").textContent = err.message === "Failed to fetch" ? "No hay conexión con el servidor de guardado." : err.message;
    } finally {
      $("#entrar").disabled = false;
    }
  });

  $("#repo-link").href = `https://github.com/${C.repo}/commits/${C.rama}/${C.archivo}`;
  cargar().then((d) => { datos = d; pintar(); cargarCambios(); })
    .catch((e) => { $("#sub").textContent = e.message; $("#lista").innerHTML = `<div class="vacio">${esc(e.message)}</div>`; });
})();
