// ARCHIVO: public/emilia/app.js — el panel de Emilia v1 (pestañas, salones, actividad, cerebro, ajustes, chat)
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  // Nada se queda en «Abriendo…» para siempre: a los 25 s se corta y se avisa.
  async function api(url, op = {}) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), op.timeout || 25000);
    let r;
    try { r = await fetch(url, { signal: ctl.signal, ...(op.body !== undefined ? { method: "POST", headers: { "Content-Type": "application/json" }, ...op, body: JSON.stringify(op.body) } : op) }); }
    catch (e) { throw new Error(e.name === "AbortError" ? "Emilia tarda demasiado en responder (¿está ocupada o el PC sin memoria?). Intenta de nuevo." : "No hay conexión con Emilia (¿está prendida?)."); }
    finally { clearTimeout(t); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
    return j;
  }
  const toast = (t) => { const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3500); };
  const hace = (t) => { if (!t) return ""; const s = (Date.now() - new Date(t)) / 1000; return s < 60 ? "hace un momento" : s < 3600 ? `hace ${Math.round(s / 60)} min` : s < 86400 ? `hace ${Math.round(s / 3600)} h` : new Date(t).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
  const dur = (ms) => ms == null ? "" : ms < 1000 ? `${ms} ms` : ms < 60000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 60000)} min`;
  const ESTADO = { completada: "✓ bien", fallida: "✕ falló", en_curso: "● trabajando", esperando_aprobacion: "✋ espera tu OK" };
  const LUZ_TXT = { ok: "bien", falta: "falta algo", error: "con fallas", sin_probar: "sin probar" };
  let V = null, salones = [], emiliaId = null;
  const colorSalon = (id) => salones.find((s) => s.id === id)?.color || "#a78bfa";
  const nombreSalon = (id) => salones.find((s) => s.id === id)?.nombre || id;
  const chipSalon = (id) => `<span class="chip" style="--c:${colorSalon(id)}">${esc(nombreSalon(id).split(" · ")[0])}</span>`;

  // ═══ Pestañas ═══
  const pagina = (p) => {
    $$("#pestanas button").forEach((b) => b.classList.toggle("on", b.dataset.p === p));
    $$(".pagina").forEach((x) => x.classList.toggle("on", x.id === `p-${p}`));
    window.oficinaVisible?.(p === "oficina");
    try { localStorage.setItem("v1-pestana", p); } catch {}
    ({ emilia: cargarChat, actividad: () => subAct(subActual), cerebro: cargarCerebro, ajustes: cargarAjustes })[p]?.();
  };
  $$("#pestanas button").forEach((b) => b.onclick = () => pagina(b.dataset.p));
  let subActual = "ahora";
  const subAct = (s) => {
    subActual = s;
    $$("#subAct button").forEach((b) => b.classList.toggle("on", b.dataset.s === s));
    $$("#p-actividad .sub-pagina").forEach((x) => x.classList.toggle("on", x.id === `s-${s}`));
    ({ ahora: cargarAhora, hecho: cargarHecho, flujos: cargarFlujos, logs: cargarLogs, lecciones: cargarLecciones, examen: cargarExamen })[s]?.();
  };
  $$("#subAct button").forEach((b) => b.onclick = () => subAct(b.dataset.s));

  // ═══ Cajón lateral ═══
  const abrirCajon = (html) => { $("#cajonCuerpo").innerHTML = html; $("#cajon").hidden = false; $("#velo").hidden = false; $("#cajon").scrollTop = 0; };
  const cerrarCajon = () => { $("#cajon").hidden = true; $("#velo").hidden = true; };
  $("#cerrarCajon").onclick = cerrarCajon; $("#velo").onclick = cerrarCajon;
  addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarCajon(); });

  // ═══ Estado general (cada 2.5 s) ═══
  async function refrescar() {
    try {
      V = await api("/api/v1/estado"); window.V1 = V; salones = V.salones; emiliaId = V.emilia.id;
      $("#animo").textContent = V.emilia.estado === "libre" ? (V.emilia.animo ? `libre · ${V.emilia.animo}` : "libre") : V.emilia.estado === "esperando" ? "espera tu OK" : `trabajando · ${V.emilia.actividad || ""}`;
      pintarSalones();
      if (!$("#salonHecho").options.length || $("#salonHecho").options.length < 2) $("#salonHecho").innerHTML = `<option value="">Todos los salones</option>` + salones.map((s) => `<option value="${s.id}">${esc(s.nombre)}</option>`).join("");
    } catch (e) { $("#animo").textContent = `sin conexión (${e.message})`; }
  }
  async function refrescarSistema() {
    try {
      const s = await api("/api/sistema/estado");
      const p = $("#pillEstado"); p.className = `pill ${s.caidas24h ? "medio" : ""}`;
      p.querySelector("span").textContent = s.no_molestar_hasta ? `no molestar hasta ${new Date(s.no_molestar_hasta).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}` : `prendida${s.caidas24h ? ` · ${s.caidas24h} caída(s) hoy` : ""}`;
      window.__sistema = s;
    } catch { const p = $("#pillEstado"); p.className = "pill mal"; p.querySelector("span").textContent = "apagada"; }
  }
  function pintarSalones() {
    $("#listaSalones").innerHTML = salones.map((s) => `<div class="salon" style="--c:${s.color}" data-id="${s.id}"><h3><span class="luz ${s.salud}" title="conexiones: ${LUZ_TXT[s.salud] || s.salud}"></span>${esc(s.nombre)}</h3><p>${esc(s.descripcion)}</p>${s.trabajando ? `<div class="ahora">⚡ trabajando aquí</div>` : ""}</div>`).join("");
    $$("#listaSalones .salon").forEach((d) => d.onclick = () => abrirSalon(d.dataset.id));
  }

  // ═══ Salón ═══
  async function abrirSalon(id) {
    abrirCajon(`<div class="vacio">Abriendo…</div>`);
    let s; try { s = await api(`/api/v1/salones/${id}`); } catch (e) { abrirCajon(`<div class="vacio">${esc(e.message)}<br><button class="btn" id="reintentar">Reintentar</button></div>`); $("#reintentar").onclick = () => abrirSalon(id); return; }
    const herr = (t) => `<div class="herr"><code>${esc(t.nombre)}</code> <span class="chip">${t.tipo}</span>${t.pideOk ? ` <span class="chip" style="--c:#fbbf24">pide OK si no lo ordenas tú</span>` : ""}<div class="d">${esc(t.descripcion)}</div></div>`;
    const grupos = { herramienta: s.herramientas.filter((t) => t.tipo === "herramienta"), otros: s.herramientas.filter((t) => t.tipo !== "herramienta") };
    abrirCajon(`
      <h2><span class="luz ${V?.salones.find((x) => x.id === id)?.salud || ""}"></span><span style="color:${s.color}">${esc(s.nombre)}</span></h2>
      <p class="sub">${esc(s.descripcion)}</p>
      <p class="sub">${s.stats.semana} tarea(s) esta semana · ${s.stats.fallas} con falla en 30 días · ${s.herramientas.length} herramientas</p>
      <section class="charla-salon"><h3>Hablar con Emilia de esto</h3>
        <form id="fSalon" class="filtros"><input id="tSalon" placeholder="Ej.: revisa cómo está ${esc(s.nombre.split(" · ")[0])}" /><button class="btn primario">Enviar</button></form><div id="rSalon"></div></section>
      <section><h3>Conexiones</h3>${s.conexiones.map((c) => `<div class="conex"><span class="luz ${c.estado}"></span><div><b>${esc(c.nombre)}</b> <span class="sub">${esc(LUZ_TXT[c.estado] || c.estado)}${c.ms != null ? ` · ${c.ms} ms` : ""}</span><div class="d">${esc(c.detalle || "")}</div>${c.variables.map((v) => `<div class="llave" data-var="${v.nombre}"><span>${v.puesta ? "✓" : "✕"}</span><code>${v.nombre}</code><button class="btn chico" data-cambiar="${v.nombre}">${v.puesta ? "Cambiar" : "Poner"}</button></div>`).join("")}${c.pasos?.length && c.estado !== "ok" ? `<ol class="pasos-a">${c.pasos.map((p) => `<li>${esc(p)}</li>`).join("")}</ol>` : ""}</div><span></span></div>`).join("") || `<div class="sub">Sin conexiones externas.</div>`}</section>
      <section><h3>Lo que hizo aquí</h3>${s.tareas.length ? s.tareas.map((t) => `<div class="item" data-tarea="${t.id}"><div class="fila"><span class="est ${t.estado}">${ESTADO[t.estado] || t.estado}</span><span class="pedido">${esc(t.pedido || "(sin pedido)")}</span><span class="der">${hace(t.inicio)}</span></div><div class="resp">${esc(t.respuesta || "")}</div></div>`).join("") : `<div class="sub">Todavía nada.</div>`}</section>
      <section><h3>Lecciones de este salón</h3>${s.lecciones.length ? s.lecciones.map((l) => `<div class="nodo"><div class="t">${esc(l.titulo)}${l.activa ? "" : " <span class='chip'>apagada</span>"}</div><div class="x">${esc(l.leccion)}</div></div>`).join("") : `<div class="sub">Sin correcciones todavía. Comenta una tarea en Actividad y aparecerán aquí.</div>`}</section>
      <section><h3>Conocimiento</h3>${s.carpetas.length ? s.carpetas.map((c) => `<span class="chip" style="cursor:pointer" data-carpeta="${esc(c.slug)}">📁 ${esc(c.nombre)} (${c.nodos})</span> `).join("") : `<div class="sub">Sin carpetas propias. Créalas en Cerebro.</div>`}</section>
      <section><h3>Herramientas</h3>${grupos.herramienta.map(herr).join("")}${grupos.otros.length ? `<h3 style="margin-top:10px">Skills y flujos</h3>${grupos.otros.map(herr).join("")}` : ""}</section>`);
    $("#fSalon").onsubmit = async (e) => {
      e.preventDefault(); const t = $("#tSalon").value.trim(); if (!t) return;
      $("#rSalon").innerHTML = `<div class="respuesta pensando">Emilia está en eso…</div>`;
      try { const r = await api(`/api/agentes/${emiliaId}/chat`, { body: { mensaje: `(Sobre el salón ${s.nombre}) ${t}` } }); $("#rSalon").innerHTML = `<div class="respuesta">${esc(r.respuesta)}</div>${r.ejecucionId ? `<p class="sub"><a href="#" data-tarea-link="${r.ejecucionId}">ver lo que hizo / corregirla</a></p>` : ""}`; $("#tSalon").value = ""; enlazarTareas($("#rSalon")); }
      catch (err) { $("#rSalon").innerHTML = `<div class="respuesta">${esc(err.message)}</div>`; }
    };
    enlazarTareas($("#cajonCuerpo")); enlazarLlaves($("#cajonCuerpo"), () => abrirSalon(id));
    $$("[data-carpeta]").forEach((c) => c.onclick = () => abrirCarpeta(c.dataset.carpeta));
  }
  window.abrirSalon = abrirSalon;
  window.abrirEmilia = () => pagina("emilia");
  window.abrirNuevo = () => abrirCajon(`<h2>Próximo proyecto</h2><p>Cada trabajo nuevo será un salón propio aquí: con sus conexiones, sus herramientas, sus flujos, su conocimiento y su estado.</p><p class="sub">Por ahora los salones se agregan en <code>src/motor/salones.ts</code> (una entrada más). Cuando quieras uno nuevo, pídeselo a Emilia o dímelo y lo armamos.</p>`);
  function enlazarTareas(raiz) {
    $$("[data-tarea]", raiz).forEach((d) => d.onclick = () => abrirTarea(d.dataset.tarea));
    $$("[data-tarea-link]", raiz).forEach((a) => a.onclick = (e) => { e.preventDefault(); abrirTarea(a.dataset.tareaLink); });
  }
  function enlazarLlaves(raiz, despues) {
    $$("[data-cambiar]", raiz).forEach((b) => b.onclick = () => {
      const n = b.dataset.cambiar, fila = b.closest(".llave"); if (fila.nextElementSibling?.classList.contains("form-llave")) return;
      const f = document.createElement("form"); f.className = "form-llave";
      f.innerHTML = `<input type="password" placeholder="Pega el valor de ${esc(n)}" autocomplete="off" /><button class="btn primario">Guardar y probar</button>`;
      fila.after(f); f.querySelector("input").focus();
      f.onsubmit = async (e) => {
        e.preventDefault(); const v = f.querySelector("input").value.trim(); if (!v) return;
        f.querySelector("button").disabled = true;
        try { const r = await api("/api/v1/conexiones/clave", { body: { nombre: n, valor: v } }); toast(`${n} guardada${r.chequeo ? ` · ${r.chequeo.estado === "ok" ? "funciona ✓" : r.chequeo.detalle}` : ""}${r.reiniciar ? " · reinicia para que la tome" : ""}`); despues?.(); }
        catch (err) { toast(err.message); f.querySelector("button").disabled = false; }
      };
    });
  }

  // ═══ Tarea: detalle + comentar → lección ═══
  async function abrirTarea(id) {
    abrirCajon(`<div class="vacio">Abriendo…</div>`);
    let t; try { t = await api(`/api/v1/tarea/${id}`); } catch (e) { abrirCajon(`<div class="vacio">${esc(e.message)}</div>`); return; }
    abrirCajon(`
      <h2><span class="est ${t.estado}">${ESTADO[t.estado] || t.estado}</span> ${chipSalon(t.salon)}</h2>
      <p class="sub">${new Date(t.inicio).toLocaleString("es-CO")} · ${t.origen}${t.fin ? ` · ${dur(new Date(t.fin) - new Date(t.inicio))}` : ""}${t.contaminada ? ` · leyó contenido externo (${esc(t.contaminada)})` : ""}</p>
      <section><h3>Le pediste</h3><div class="nodo"><div class="x">${esc(t.pedido || "(no se guardó)")}</div></div></section>
      <section><h3>Respondió</h3><div class="nodo"><div class="x">${esc(t.respuesta || "(nada)")}</div></div></section>
      <section><h3>¿Estuvo mal? Corrígela</h3>
        <form id="fCom"><textarea id="tCom" rows="3" placeholder="Qué estuvo mal y cómo lo querías. Ej.: «el temporizador tenía que ser de 25 min y avisarme por WhatsApp, no en pantalla»"></textarea><div class="fila-botones"><button class="btn primario">Guardar corrección</button></div></form>
        <div id="rCom">${t.comentarios.map((c) => `<div class="leccion-nueva"><div class="sub">${hace(c.creado_en)} · tú: «${esc(c.texto)}»</div>${c.leccion ? `<div><b>Lección (${esc(c.salon || "")}):</b> ${esc(c.leccion)}</div>` : ""}</div>`).join("")}</div></section>
      <section><h3>Lo que hizo, paso a paso (${t.pasos.length})</h3><div class="pasos">${t.pasos.map((p) => `<div class="paso ${esc(p.tipo)}"><b>${esc(p.tipo)}</b> ${esc(p.detalle)}</div>`).join("") || `<div class="sub">Sin pasos.</div>`}</div></section>`);
    $("#fCom").onsubmit = async (e) => {
      e.preventDefault(); const texto = $("#tCom").value.trim(); if (!texto) return;
      const b = e.target.querySelector("button"); b.disabled = true; b.textContent = "Analizando lo que pasó…";
      try { const r = await api(`/api/v1/tarea/${id}/comentar`, { body: { texto } }); $("#rCom").insertAdjacentHTML("afterbegin", `<div class="leccion-nueva"><div><b>Aprendido (${esc(r.leccion.salon)}): ${esc(r.leccion.titulo)}</b></div><div>${esc(r.leccion.leccion)}</div>${r.leccion.que_fallo ? `<div class="sub">Qué pasó: ${esc(r.leccion.que_fallo)}</div>` : ""}<div class="sub">Quedó también como caso del examen.</div></div>`); $("#tCom").value = ""; }
      catch (err) { toast(err.message); }
      b.disabled = false; b.textContent = "Guardar corrección";
    };
  }

  // ═══ Actividad ═══
  let timerAhora = null;
  async function cargarAhora() {
    clearTimeout(timerAhora);
    if (!$("#p-actividad").classList.contains("on") || subActual !== "ahora") return;
    try {
      const [a, aps] = await Promise.all([api("/api/v1/ahora"), api("/api/aprobaciones").catch(() => [])]);
      const caja = $("#s-ahora");
      if (!a.tareas.length && !a.flujos.length && !aps.length) caja.innerHTML = `<div class="vacio">Emilia no está haciendo nada ahora. Lo que haga aparece aquí en vivo.</div>`;
      else caja.innerHTML = aps.map((p) => `<div class="item" style="border-color:#fbbf24"><div class="fila"><span class="est esperando_aprobacion">✋ espera tu OK</span><span class="pedido">${esc(p.detalle || p.tool || "")}</span><span class="der"><button class="btn chico primario" data-ap="${p.id}" data-si="1">Sí, hazlo</button> <button class="btn chico peligro" data-ap="${p.id}" data-si="0">No</button></span></div></div>`).join("")
        + a.tareas.map((t) => `<div class="item" data-tarea="${t.id}"><div class="fila"><span class="est ${t.estado}">${ESTADO[t.estado]}</span>${t.salones.map(chipSalon).join(" ")}<span class="pedido">${esc(t.pedido)}</span><span class="der">${hace(t.inicio)}</span></div><div class="pasos">${t.pasos.map((p) => `<div class="paso ${esc(p.tipo)}">${esc(p.detalle)}</div>`).join("")}</div></div>`).join("")
        + a.flujos.map((f) => `<div class="item"><div class="fila"><span class="est en_curso">⟳ flujo</span><span class="pedido">${esc(f.nombre_flujo)}</span><span class="sub">${esc(f.nodo_actual || "")}</span><span class="der">${hace(f.inicio)}</span></div></div>`).join("");
      enlazarTareas(caja);
      $$("[data-ap]", caja).forEach((b) => b.onclick = async (e) => { e.stopPropagation(); try { await api(`/api/aprobaciones/${b.dataset.ap}/resolver`, { body: { aprobada: b.dataset.si === "1" } }); toast(b.dataset.si === "1" ? "Aprobado" : "Rechazado"); cargarAhora(); } catch (err) { toast(err.message); } });
    } catch (e) { $("#s-ahora").innerHTML = `<div class="vacio">${esc(e.message)}</div>`; }
    timerAhora = setTimeout(cargarAhora, 2000);
  }
  async function cargarHecho() {
    const q = $("#buscarHecho").value.trim(), salon = $("#salonHecho").value;
    $("#listaHecho").innerHTML = `<div class="vacio">Cargando…</div>`;
    try {
      const xs = await api(`/api/v1/hecho?limit=80${q ? `&q=${encodeURIComponent(q)}` : ""}${salon ? `&salon=${salon}` : ""}`);
      $("#listaHecho").innerHTML = xs.length ? xs.map((t) => `<div class="item" data-tarea="${t.id}"><div class="fila"><span class="est ${t.estado}">${ESTADO[t.estado] || t.estado}</span>${t.salones.map(chipSalon).join(" ")}<span class="pedido">${esc(t.pedido || "(sin pedido)")}</span><span class="der">${t.comentarios ? `💬 ${t.comentarios} · ` : ""}${t.herramientas.length} herr. · ${dur(t.ms)} · ${hace(t.inicio)}</span></div><div class="resp">${esc(t.respuesta)}</div></div>`).join("") : `<div class="vacio">Nada todavía.</div>`;
      enlazarTareas($("#listaHecho"));
    } catch (e) { $("#listaHecho").innerHTML = `<div class="vacio">${esc(e.message)}</div>`; }
  }
  let tBuscar; $("#buscarHecho").oninput = () => { clearTimeout(tBuscar); tBuscar = setTimeout(cargarHecho, 350); };
  $("#salonHecho").onchange = cargarHecho; $("#recargarHecho").onclick = cargarHecho;

  async function cargarFlujos() {
    try {
      const xs = await api("/api/v1/flujos");
      $("#listaFlujos").innerHTML = xs.length ? xs.map((f) => `<div class="item" data-flujo="${f.id}"><div class="fila"><span class="est ${f.estado === "completado" ? "completada" : f.estado === "fallido" ? "fallida" : "en_curso"}">${esc(f.estado)}</span><span class="pedido">${esc(f.nombre_flujo)}</span><span class="der">${f.comentarios ? `💬 ${f.comentarios} · ` : ""}${f.pasos || 0} pasos · ${hace(f.inicio)}</span></div>${f.error ? `<div class="resp">${esc(f.error)}</div>` : ""}</div>`).join("") : `<div class="vacio">Sin flujos todavía.</div>`;
      $$("[data-flujo]").forEach((d) => d.onclick = () => abrirFlujo(d.dataset.flujo));
    } catch (e) { $("#listaFlujos").innerHTML = `<div class="vacio">${esc(e.message)}</div>`; }
  }
  async function abrirFlujo(id) {
    const f = await api(`/api/v1/flujo/${id}`).catch((e) => ({ error: e.message }));
    if (f.error) return abrirCajon(`<div class="vacio">${esc(f.error)}</div>`);
    abrirCajon(`<h2>Flujo ${esc(f.nombre_flujo)}</h2><p class="sub">${esc(f.estado)} · ${new Date(f.inicio).toLocaleString("es-CO")}</p>${f.error ? `<div class="nodo"><div class="x">${esc(f.error)}</div></div>` : ""}
      <section><h3>Corrígelo</h3><form id="fComF"><textarea id="tComF" rows="3" placeholder="Qué hizo mal este flujo y cómo debería ser"></textarea><div class="fila-botones"><button class="btn primario">Guardar corrección</button></div></form><div id="rComF">${(f.comentarios || []).map((c) => `<div class="leccion-nueva"><div class="sub">tú: «${esc(c.texto)}»</div>${c.leccion ? `<div>${esc(c.leccion)}</div>` : ""}</div>`).join("")}</div></section>
      <section><h3>Pasos</h3><div class="pasos">${(f.log || []).map((l) => `<div class="paso">${esc(typeof l === "string" ? l : JSON.stringify(l))}</div>`).join("")}</div></section>`);
    $("#fComF").onsubmit = async (e) => { e.preventDefault(); const texto = $("#tComF").value.trim(); if (!texto) return; try { const r = await api(`/api/v1/flujo/${id}/comentar`, { body: { texto } }); $("#rComF").insertAdjacentHTML("afterbegin", `<div class="leccion-nueva"><b>Aprendido:</b> ${esc(r.leccion.leccion)}</div>`); $("#tComF").value = ""; } catch (err) { toast(err.message); } };
  }

  // Logs
  let logActual = null, importadoActual = null;
  async function cargarLogs() {
    try {
      const imps = await api("/api/v1/logs/importados");
      $("#importados").innerHTML = imps.map((i) => `<span class="imp ${importadoActual === i.id ? "on" : ""}" data-imp="${i.id}">📄 ${esc(i.nombre)} · ${i.lineas} líneas · ${i.resumen?.errores || 0} errores</span>`).join("") + (importadoActual ? `<span class="imp" data-imp="">← volver a los logs de hoy</span>` : "");
      $$("[data-imp]").forEach((d) => d.onclick = () => { importadoActual = d.dataset.imp || null; cargarLogs(); });
      if (importadoActual) {
        const x = await api(`/api/v1/logs/importados/${importadoActual}${$("#nivelLog").value ? `?nivel=${$("#nivelLog").value}` : ""}`);
        const r = x.resumen || {};
        logActual = x.lineas;
        $("#vistaLog").insertAdjacentHTML("beforebegin", "");
        $("#importados").insertAdjacentHTML("beforeend", `<div class="resumen-log" style="flex-basis:100%"><b>${esc(x.nombre)}</b> · ${r.lineas} líneas · <span style="color:#fca5a5">${r.errores} errores</span> · ${r.avisos} avisos${r.desde ? ` · ${esc(r.desde)} → ${esc(r.hasta)}` : ""}${r.erroresTop?.length ? `<div class="sub" style="margin-top:6px">Los errores que más se repiten:</div>${r.erroresTop.map((e) => `<div class="sub">${e.n}× ${esc(e.texto)}</div>`).join("")}` : ""}${r.origenes?.length ? `<div class="sub" style="margin-top:6px">De dónde: ${r.origenes.map((o) => `${esc(o.origen)} (${o.n})`).join(", ")}</div>` : ""}</div>`);
      } else {
        const sel = $("#archivoLog").value;
        const x = await api(`/api/v1/logs?lineas=800${sel ? `&archivo=${encodeURIComponent(sel)}` : ""}`);
        $("#archivoLog").innerHTML = (x.archivos || []).map((a) => `<option ${a === x.archivo ? "selected" : ""}>${esc(a)}</option>`).join("") || `<option value="">(sin logs)</option>`;
        logActual = x.lineas;
      }
      pintarLog();
    } catch (e) { $("#vistaLog").innerHTML = `<div class="vacio">${esc(e.message)}</div>`; }
  }
  function pintarLog() {
    const f = $("#filtroLog").value.toLowerCase(), n = $("#nivelLog").value;
    const xs = (logActual || []).filter((l) => (!n || l.nivel === n) && (!f || `${l.origen} ${l.texto}`.toLowerCase().includes(f)));
    $("#vistaLog").innerHTML = xs.length ? xs.slice(-1500).map((l) => `<div class="l ${l.nivel}"><span class="h">${esc((l.hora || "").replace("T", " ").slice(0, 19))}</span><span class="o">${esc(l.origen)}</span><span>${esc(l.texto)}</span></div>`).join("") : `<div class="vacio">Sin líneas.</div>`;
    $("#vistaLog").scrollTop = $("#vistaLog").scrollHeight;
  }
  $("#archivoLog").onchange = () => { importadoActual = null; cargarLogs(); };
  $("#nivelLog").onchange = () => (importadoActual ? cargarLogs() : pintarLog());
  $("#filtroLog").oninput = pintarLog;
  // Exportar: lo que estás viendo (con filtros) o el archivo completo del día.
  $("#exportarLog").onclick = () => {
    const f = $("#filtroLog").value.toLowerCase(), n = $("#nivelLog").value;
    const xs = (logActual || []).filter((l) => (!n || l.nivel === n) && (!f || `${l.origen} ${l.texto}`.toLowerCase().includes(f)));
    const txt = xs.map((l) => `${l.hora || ""}\t${l.nivel}\t${l.origen}\t${l.texto}`).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain" }));
    a.download = `emilia-logs-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}${n ? `-${n}` : ""}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast(`${xs.length} líneas exportadas`);
  };
  $("#exportarCompleto").onclick = () => { const a = $("#archivoLog").value; if (!a || importadoActual) return toast("Elige un log del día (no uno importado)."); location.href = `/api/v1/logs/descargar?archivo=${encodeURIComponent(a)}`; };
  $("#importarLog").onchange = async (e) => {
    for (const f of e.target.files) {
      try { const texto = await f.text(); const r = await api("/api/v1/logs/importar", { body: { nombre: f.name, texto } }); importadoActual = r.id; toast(`${f.name}: ${r.resumen.lineas} líneas, ${r.resumen.errores} errores`); }
      catch (err) { toast(`${f.name}: ${err.message}`); }
    }
    e.target.value = ""; cargarLogs();
  };

  async function cargarLecciones() {
    try {
      const xs = await api("/api/v1/lecciones");
      $("#listaLecciones").innerHTML = xs.length ? xs.map((l) => `<div class="item" style="cursor:default"><div class="fila">${chipSalon(l.salon)}<b>${esc(l.titulo)}</b><span class="der">usada ${l.usos} vez/veces · ${hace(l.creada_en)} <label class="switch" title="activa"><input type="checkbox" data-lec="${l.id}" ${l.activa ? "checked" : ""}><span></span></label></span></div><div class="resp" contenteditable="true" data-edit="${l.id}" title="Clic para editar">${esc(l.leccion)}</div><div class="sub">Tu corrección: «${esc(l.comentario)}»${l.ejecucion_id ? ` · <a href="#" data-tarea-link="${l.ejecucion_id}">ver la tarea</a>` : ""}</div></div>`).join("") : `<div class="vacio">Todavía no hay lecciones. Abre una tarea en «Lo que hizo» y corrígela: así aprende.</div>`;
      $$("[data-lec]").forEach((c) => c.onchange = () => api(`/api/v1/lecciones/${c.dataset.lec}`, { body: { activa: c.checked } }).then(() => toast(c.checked ? "Lección activa" : "Lección apagada")).catch((e) => toast(e.message)));
      $$("[data-edit]").forEach((d) => d.onblur = () => api(`/api/v1/lecciones/${d.dataset.edit}`, { body: { leccion: d.textContent.trim() } }).then(() => toast("Lección guardada")).catch((e) => toast(e.message)));
      enlazarTareas($("#listaLecciones"));
    } catch (e) { $("#listaLecciones").innerHTML = `<div class="vacio">${esc(e.message)}</div>`; }
  }

  // Examen
  let timerExamen = null;
  async function cargarExamen() {
    clearTimeout(timerExamen);
    try {
      const x = await api("/api/v1/examen");
      $("#progExamen").textContent = x.corriendo ? `Corriendo: ${x.corriendo.hechos}/${x.corriendo.total} (${x.corriendo.bien} bien) — ${x.corriendo.actual}` : `${x.casos.filter((c) => c.activo).length} casos activos · ${x.casos.filter((c) => !c.confirmado).length} por confirmar`;
      $("#bCorrer").disabled = !!x.corriendo;
      $("#corridas").innerHTML = x.corridas.map((c, i) => `<div class="corrida" data-corrida="${c.id}"><b style="color:${c.nota >= 85 ? "#34d399" : c.nota >= 60 ? "#fbbf24" : "#f87171"}">${Number(c.nota)}%</b><span class="sub">${c.bien}/${c.total} · ${hace(c.creado_en)}</span>${i === 0 && x.corridas[1] ? `<div class="sub">${Number(c.nota) >= Number(x.corridas[1].nota) ? "▲" : "▼"} vs anterior</div>` : ""}</div>`).join("");
      $$("[data-corrida]").forEach((d) => d.onclick = () => abrirCorrida(d.dataset.corrida));
      $("#listaCasos").innerHTML = x.casos.length ? x.casos.map((c) => `<div class="item caso ${c.confirmado ? "" : "no-conf"}" data-caso="${c.id}"><div class="fila">${c.salon ? chipSalon(c.salon) : ""}<span class="chip">${esc(c.origen)}</span><span class="pedido">${esc(c.pedido)}</span><span class="der">${c.confirmado ? "" : `<button class="btn chico" data-conf="${c.id}">Confirmar</button> `}<label class="switch" title="activo"><input type="checkbox" data-act="${c.id}" ${c.activo ? "checked" : ""}><span></span></label></span></div><div class="tools">usa: ${esc(c.espera_tools.join(", ") || "—")}${c.no_tools.length ? ` · nunca: ${esc(c.no_tools.join(", "))}` : ""}</div><div class="resp">✓ ${esc(c.criterio || "")}</div></div>`).join("") : `<div class="vacio">Sin casos. «Sacar casos de mis mensajes» toma tus pedidos reales; también cada corrección deja uno.</div>`;
      $$("[data-conf]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); api(`/api/v1/examen/casos/${b.dataset.conf}`, { body: { confirmado: true } }).then(cargarExamen); });
      $$("[data-act]").forEach((c) => { c.onclick = (e) => e.stopPropagation(); c.onchange = () => api(`/api/v1/examen/casos/${c.dataset.act}`, { body: { activo: c.checked } }).then(cargarExamen); });
      $$("[data-caso]").forEach((d) => d.onclick = () => editarCaso(x.casos.find((c) => c.id === d.dataset.caso)));
      if (x.corriendo) timerExamen = setTimeout(cargarExamen, 2500);
    } catch (e) { $("#listaCasos").innerHTML = `<div class="vacio">${esc(e.message)}</div>`; }
  }
  function editarCaso(c = {}) {
    abrirCajon(`<h2>${c.id ? "Caso del examen" : "Caso nuevo"}</h2>
      <form id="fCaso"><p class="sub">El pedido, tal como se lo dirías.</p><textarea name="pedido" rows="2">${esc(c.pedido || "")}</textarea>
      <p class="sub">Herramientas que DEBE usar (al menos una; separadas por coma; «correo_» = cualquiera que empiece así)</p><input name="espera_tools" value="${esc((c.espera_tools || []).join(", "))}" style="width:100%" />
      <p class="sub">Herramientas que NO debe usar</p><input name="no_tools" value="${esc((c.no_tools || []).join(", "))}" style="width:100%" />
      <p class="sub">Qué tiene que cumplir el resultado</p><textarea name="criterio" rows="3">${esc(c.criterio || "")}</textarea>
      <p class="sub">Salón</p><select name="salon"><option value="">—</option>${salones.map((s) => `<option value="${s.id}" ${c.salon === s.id ? "selected" : ""}>${esc(s.nombre)}</option>`).join("")}</select>
      <div class="fila-botones"><button class="btn primario">Guardar${c.id && !c.confirmado ? " y confirmar" : ""}</button></div></form>`);
    $("#fCaso").onsubmit = async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
      try { await api(c.id ? `/api/v1/examen/casos/${c.id}` : "/api/v1/examen/casos", { body: { ...f, confirmado: true } }); cerrarCajon(); cargarExamen(); } catch (err) { toast(err.message); }
    };
  }
  async function abrirCorrida(id) {
    const x = await api(`/api/v1/examen/corridas/${id}`);
    abrirCajon(`<h2>Examen: ${Number(x.nota)}%</h2><p class="sub">${x.bien}/${x.total} bien · ${new Date(x.creado_en).toLocaleString("es-CO")}</p>${(x.detalle || []).map((r) => `<div class="item" style="cursor:default"><div class="fila"><span class="est ${r.ok ? "completada" : "fallida"}">${r.ok ? "✓" : "✕"}</span><span class="pedido">${esc(r.pedido)}</span><span class="der">${dur(r.ms)}</span></div>${r.fallas.length ? `<div class="resp" style="color:#fca5a5">${esc(r.fallas.join(" · "))}</div>` : ""}<div class="tools sub">${esc(r.tools.join(", ") || "sin herramientas")}</div><div class="resp">${esc(String(r.respuesta).slice(0, 400))}</div></div>`).join("")}`);
  }
  $("#bSembrar").onclick = async (e) => { e.target.disabled = true; e.target.textContent = "Leyendo tus mensajes…"; try { const r = await api("/api/v1/examen/sembrar", { body: {} }); toast(`${r.nuevos} caso(s) nuevo(s). Revísalos y confírmalos.`); } catch (err) { toast(err.message); } e.target.disabled = false; e.target.textContent = "🌱 Sacar casos de mis mensajes"; cargarExamen(); };
  $("#bCorrer").onclick = async () => { try { await api("/api/v1/examen/correr", { body: {} }); toast("Examen corriendo (con el modelo de verdad; lo que escribe queda simulado)."); setTimeout(cargarExamen, 800); } catch (err) { toast(err.message); } };
  $("#bNuevoCaso").onclick = () => editarCaso();

  // ═══ Chat ═══
  async function cargarChat() {
    if (!emiliaId) return;
    try {
      const xs = await api(`/api/agentes/${emiliaId}/mensajes`);
      const hilo = $("#hilo");
      hilo.innerHTML = xs.filter((m) => ["usuario", "agente"].includes(m.rol) && m.canal !== "evaluacion" && m.canal !== "delegacion").reverse().slice(-80).map((m) => burbuja(m.rol === "usuario" ? "yo" : "ella", m.contenido, m.creado_en, m.canal)).join("");
      hilo.scrollTop = hilo.scrollHeight;
    } catch (e) { $("#hilo").innerHTML = `<div class="vacio">${esc(e.message)}</div>`; }
  }
  const burbuja = (quien, texto, t, canal, ejecucionId) => `<div class="msg ${quien}">${esc(texto)}<div class="meta">${canal && canal !== "panel" ? `<span>${esc(canal)}</span>` : ""}<span>${hace(t)}</span>${ejecucionId ? `<a data-tarea-link="${ejecucionId}">ver lo que hizo · corregir</a>` : ""}</div></div>`;
  $("#formChat").onsubmit = async (e) => {
    e.preventDefault(); const t = $("#txtChat").value.trim(); if (!t || !emiliaId) return;
    $("#txtChat").value = "";
    if ($("#conVoz").checked) { window.Voz.escribir(t); return; }
    const hilo = $("#hilo"); hilo.insertAdjacentHTML("beforeend", burbuja("yo", t, new Date()) + `<div class="msg ella pensando" id="pensando">Emilia está en eso…</div>`); hilo.scrollTop = hilo.scrollHeight;
    try { const r = await api(`/api/agentes/${emiliaId}/chat`, { body: { mensaje: t } }); $("#pensando")?.remove(); hilo.insertAdjacentHTML("beforeend", burbuja("ella", r.respuesta, new Date(), null, r.ejecucionId)); }
    catch (err) { $("#pensando")?.remove(); hilo.insertAdjacentHTML("beforeend", burbuja("ella", `Error: ${err.message}`, new Date())); }
    hilo.scrollTop = hilo.scrollHeight; enlazarTareas(hilo);
  };
  $("#txtChat").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#formChat").requestSubmit(); } };

  // ═══ Voz ═══
  const TXT_VOZ = { apagado: "Voz apagada", esperando: "Esperando que digas «Emilia»", atenta: "Te escucho…", grabando: "Escuchando…", pensando: "Pensando…", hablando: "Emilia habla (háblale para interrumpir)" };
  let siempre = false;
  addEventListener("voz", (e) => {
    const d = e.detail;
    if (d.tipo === "estado") {
      $("#estadoVoz").textContent = TXT_VOZ[d.estado] || d.estado;
      $("#orbe").className = `orbe ${d.estado}`;
      const m = $("#orbeMini"); m.classList.toggle("on", d.estado !== "apagado"); m.classList.toggle("hablando", d.estado === "hablando"); m.querySelector("span").textContent = siempre ? (d.estado === "esperando" ? "Di «Emilia»" : TXT_VOZ[d.estado]) : "Voz apagada";
    }
    if (d.tipo === "nivel") $("#nivelVoz").style.width = `${Math.min(100, d.nivel * 900)}%`;
    if (d.tipo === "aviso") $("#avisoVoz").textContent = d.texto;
    if (d.tipo === "oido") $("#avisoVoz").textContent = d.texto ? `oí: «${d.texto}»` : "";
    if (d.tipo === "yo") $("#transVoz").insertAdjacentHTML("beforeend", `<div class="yo">Tú: ${esc(d.texto)}</div>`);
    if (d.tipo === "ella") { const ult = $("#transVoz .ella:last-child"); if (ult && ult.dataset.vivo) ult.textContent = `Emilia: ${d.texto}`; else $("#transVoz").insertAdjacentHTML("beforeend", `<div class="ella" data-vivo="1">Emilia: ${esc(d.texto)}</div>`); }
    if (d.tipo === "estado" && d.estado !== "hablando" && d.estado !== "pensando") $$("#transVoz .ella[data-vivo]").forEach((x) => delete x.dataset.vivo);
    if (d.tipo === "parar") $("#avisoVoz").textContent = "Me callo.";
    $("#transVoz").scrollTop = $("#transVoz").scrollHeight;
  });
  async function alternarSiempre() { siempre = await window.Voz.escuchaSiempre(!siempre); $("#bSiempre").classList.toggle("on", siempre); $("#bSiempre").textContent = siempre ? "🎙 Escuchando siempre (clic para parar)" : "🎙 Escucha siempre"; try { localStorage.setItem("v1-escucha", siempre ? "1" : "0"); } catch {} }
  $("#bSiempre").onclick = alternarSiempre; $("#orbeMini").onclick = alternarSiempre;
  $("#bCallar").onclick = () => window.Voz.callar();
  const orbe = $("#orbe");
  orbe.addEventListener("pointerdown", (e) => { e.preventDefault(); window.Voz.pulsar(); });
  for (const ev of ["pointerup", "pointerleave", "pointercancel"]) orbe.addEventListener(ev, () => window.Voz.soltar());
  addEventListener("keydown", (e) => { if (e.code === "Space" && !e.repeat && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !document.activeElement?.isContentEditable) { e.preventDefault(); window.Voz.pulsar(); } });
  addEventListener("keyup", (e) => { if (e.code === "Space" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !document.activeElement?.isContentEditable) window.Voz.soltar(); });

  // ═══ Cerebro: lienzo de carpetas ═══
  let pos = {}; try { pos = JSON.parse(localStorage.getItem("v1-carpetas") || "{}"); } catch {}
  const guardarPos = () => { try { localStorage.setItem("v1-carpetas", JSON.stringify(pos)); } catch {} };
  let vista = { x: 30, y: 30 };
  async function cargarCerebro() {
    let xs; try { xs = await api("/api/v1/cerebro"); } catch (e) { $("#mundo").innerHTML = `<div class="vacio">${esc(e.message)}</div>`; return; }
    const mundo = $("#mundo");
    mundo.innerHTML = xs.map((c, i) => { const p = pos[c.slug] || (pos[c.slug] = { x: 20 + (i % 5) * 210, y: 30 + Math.floor(i / 5) * 150 }); return `<div class="carpeta ${esc(c.tipo)}" data-slug="${esc(c.slug)}" style="left:${p.x}px;top:${p.y}px"><canvas width="24" height="30"></canvas><h3>${esc(c.nombre)}</h3><div class="n">${c.nodos} ${c.tipo === "lecciones" ? "lecciones" : "recuerdos"}</div><div class="n">${c.ultimo ? hace(c.ultimo) : ""}</div></div>`; }).join("");
    $$(".carpeta canvas", mundo).forEach((cv, i) => window.pintarEmilia?.(cv, 2, i % 4 === 1 ? 2 : 0));
    mundo.style.transform = `translate(${vista.x}px, ${vista.y}px)`;
    $$(".carpeta", mundo).forEach(arrastrable);
  }
  function arrastrable(el) {
    let ini = null, movio = false;
    el.addEventListener("pointerdown", (e) => { e.stopPropagation(); ini = { x: e.clientX, y: e.clientY, l: el.offsetLeft, t: el.offsetTop }; movio = false; el.setPointerCapture(e.pointerId); });
    el.addEventListener("pointermove", (e) => { if (!ini) return; const dx = e.clientX - ini.x, dy = e.clientY - ini.y; if (Math.abs(dx) + Math.abs(dy) > 4) movio = true; el.style.left = `${ini.l + dx}px`; el.style.top = `${ini.t + dy}px`; });
    el.addEventListener("pointerup", () => { if (!ini) return; ini = null; if (movio) { pos[el.dataset.slug] = { x: el.offsetLeft, y: el.offsetTop }; guardarPos(); } else abrirCarpeta(el.dataset.slug); });
  }
  (() => {   // mover el lienzo
    const l = $("#lienzo"); let ini = null;
    l.addEventListener("pointerdown", (e) => { ini = { x: e.clientX - vista.x, y: e.clientY - vista.y }; l.classList.add("moviendo"); });
    addEventListener("pointermove", (e) => { if (!ini) return; vista = { x: e.clientX - ini.x, y: e.clientY - ini.y }; $("#mundo").style.transform = `translate(${vista.x}px, ${vista.y}px)`; });
    addEventListener("pointerup", () => { ini = null; l.classList.remove("moviendo"); });
  })();
  $("#bOrdenar").onclick = () => { pos = {}; vista = { x: 30, y: 30 }; guardarPos(); cargarCerebro(); };
  $("#bNuevaCarpeta").onclick = () => {
    abrirCajon(`<h2>Carpeta nueva</h2><form id="fCarp"><p class="sub">Nombre</p><input name="nombre" style="width:100%" placeholder="Ej.: Hospital San Gil" /><p class="sub">De qué es (opcional)</p><textarea name="descripcion" rows="2"></textarea><div class="fila-botones"><button class="btn primario">Crear</button></div></form>`);
    $("#fCarp").onsubmit = async (e) => { e.preventDefault(); try { const r = await api("/api/v1/cerebro", { body: Object.fromEntries(new FormData(e.target)) }); cerrarCajon(); await cargerYAbrir(r.slug); } catch (err) { toast(err.message); } };
  };
  async function cargerYAbrir(slug) { await cargarCerebro(); abrirCarpeta(slug); }
  async function abrirCarpeta(slug) {
    abrirCajon(`<div class="vacio">Abriendo…</div>`);
    let x; try { x = await api(`/api/v1/cerebro/${encodeURIComponent(slug)}`); } catch (e) { abrirCajon(`<div class="vacio">${esc(e.message)}</div>`); return; }
    const esLec = slug === "lecciones";
    abrirCajon(`<h2>📁 ${esc(x.carpeta.nombre)}</h2>${x.carpeta.descripcion ? `<p class="sub">${esc(x.carpeta.descripcion)}</p>` : ""}<p class="sub">${x.items.length} ${esLec ? "lecciones" : "recuerdos"}</p>
      ${esLec ? "" : `<section><h3>Agregar</h3><form id="fAgregar"><input name="titulo" placeholder="Título" style="width:100%;margin-bottom:6px" /><textarea name="texto" rows="4" placeholder="Lo que quieres que sepa (un dato, un procedimiento, un documento entero…)"></textarea><div class="fila-botones"><button class="btn primario">Guardar en la carpeta</button></div></form></section>`}
      <section><h3>${esLec ? "Lo que aprendió" : "Lo que sabe"}</h3><input id="filtroNodos" placeholder="Filtrar…" style="width:100%;margin-bottom:8px" /><div id="nodos">${x.items.map((n) => `<div class="nodo" data-busca="${esc(`${n.titulo} ${n.texto}`.toLowerCase())}"><div class="fila" style="display:flex;gap:8px"><span class="t">${esc(n.titulo)}</span><span class="clase">${esc(n.clase || "")}</span>${esLec ? "" : `<a href="#" class="sub" style="margin-left:auto" data-borrar="${n.id}">olvidar</a>`}</div><div class="x">${esc(String(n.texto || "").slice(0, 1200))}</div>${n.extra ? `<div class="sub" style="white-space:pre-wrap">${esc(n.extra)}</div>` : ""}</div>`).join("") || `<div class="sub">Vacía.</div>`}</div></section>`);
    $("#filtroNodos").oninput = (e) => { const f = e.target.value.toLowerCase(); $$("#nodos .nodo").forEach((d) => d.hidden = f && !d.dataset.busca.includes(f)); };
    $$("[data-borrar]").forEach((a) => a.onclick = async (e) => { e.preventDefault(); if (!confirmar("¿Que olvide esto?")) return; await api(`/api/v1/cerebro/nodo/${a.dataset.borrar}/borrar`, { body: {} }); abrirCarpeta(slug); cargarCerebro(); });
    if ($("#fAgregar")) $("#fAgregar").onsubmit = async (e) => { e.preventDefault(); const b = e.target.querySelector("button"); b.disabled = true; try { await api(`/api/v1/cerebro/${encodeURIComponent(slug)}/agregar`, { body: Object.fromEntries(new FormData(e.target)) }); toast("Guardado"); abrirCarpeta(slug); cargarCerebro(); } catch (err) { toast(err.message); b.disabled = false; } };
  }
  // Confirmación sin diálogo del navegador: doble clic en 3 s.
  let pendienteConf = 0; const confirmar = (t) => { if (Date.now() - pendienteConf < 3000) { pendienteConf = 0; return true; } pendienteConf = Date.now(); toast(`${t} — vuelve a tocar para confirmar`); return false; };

  // ═══ Ajustes ═══
  async function cargarAjustes(probar = false) {
    try {
      const x = await api(`/api/v1/conexiones${probar ? "?probar=1" : ""}`, { timeout: probar ? 60000 : 25000 });
      $("#probadoEn").textContent = x.probado_en ? `probado ${hace(x.probado_en)}` : "sin probar todavía";
      const fila = (c) => `<div class="conex"><span class="luz ${c.estado}"></span><div><b>${esc(c.nombre)}</b> <span class="sub">${esc(LUZ_TXT[c.estado] || c.estado)}${c.ms != null ? ` · ${c.ms} ms` : ""}</span><div class="d">${esc(c.detalle || "")}</div>${(c.variables || []).map((v) => `<div class="llave"><span>${v.puesta ? "✓" : "✕"}</span><code>${v.nombre}</code><button class="btn chico" data-cambiar="${v.nombre}">${v.puesta ? "Cambiar" : "Poner"}</button></div>`).join("")}${c.pasos?.length && c.estado !== "ok" ? `<ol class="pasos-a">${c.pasos.map((p) => `<li>${esc(p)}</li>`).join("")}</ol>` : ""}</div><span></span></div>`;
      $("#listaConex").innerHTML = x.salones.map((s) => `<div class="conex-salon" style="--c:${s.color}"><h3>${esc(s.nombre)}</h3>${s.conexiones.map(fila).join("")}</div>`).join("") + (x.otras.length ? `<div class="conex-salon" style="--c:#a99cc6"><h3>Del sistema</h3>${x.otras.map(fila).join("")}</div>` : "");
      $("#listaLlaves").innerHTML = x.variables.map((v) => `<div class="llave"><span>${v.puesta ? "✓" : "✕"}</span><div><code>${v.nombre}</code> <span class="p">${esc(v.pregunta)}${!v.secreto && v.valor ? ` · ${esc(v.valor)}` : ""}</span></div><button class="btn chico" data-cambiar="${v.nombre}">${v.puesta ? "Cambiar" : "Poner"}</button></div>`).join("");
      enlazarLlaves($("#p-ajustes"), () => cargarAjustes());
    } catch (e) { $("#listaConex").innerHTML = `<div class="vacio">${esc(e.message)}</div>`; }
    const s = window.__sistema; if (s) $("#sistema").innerHTML = `<div class="sub">Prendida hace ${Math.round(s.arriba_seg / 60)} min · ${s.vigia ? "con vigía" : "sin vigía"} · ${s.caidas24h} caída(s) en 24 h${s.no_molestar_hasta ? ` · no molestar hasta ${new Date(s.no_molestar_hasta).toLocaleTimeString("es-CO")}` : ""}</div>`;
    try {
      const cs = (await api("/api/componentes")).filter((c) => c.tipo === "fondo");
      $("#listaFondo").innerHTML = cs.map((c) => `<div class="fondo"><label class="switch"><input type="checkbox" data-comp="${c.id}" ${c.activo ? "checked" : ""}><span></span></label><div><div>${esc(c.nombre)}</div><div class="q">${esc(c.que)}</div></div></div>`).join("");
      $$("[data-comp]").forEach((i) => i.onchange = () => api(`/api/componentes/${encodeURIComponent(i.dataset.comp)}`, { body: { activo: i.checked } }).then(() => toast(i.checked ? "Prendido" : "Apagado")).catch((e) => toast(e.message)));
    } catch { /* sin componentes */ }
  }
  $("#bProbar").onclick = async (e) => { e.target.disabled = true; e.target.textContent = "Probando (hasta 30 s)…"; await cargarAjustes(true); e.target.disabled = false; e.target.textContent = "Probar todo"; refrescar(); };
  $$("[data-nm]").forEach((b) => b.onclick = async () => { try { await api("/api/sistema/no-molestar", { body: { horas: Number(b.dataset.nm) } }); toast(Number(b.dataset.nm) ? `No molestar ${b.dataset.nm} h` : "Ya puede escribirte"); refrescarSistema(); } catch (e) { toast(e.message); } });
  $("#bReiniciar").onclick = async () => { if (!confirmar("¿Reiniciar a Emilia?")) return; try { const r = await api("/api/sistema/reiniciar", { body: {} }); toast(r.mensaje); } catch (e) { toast(e.message); } };
  $("#bApagar").onclick = async () => { if (!confirmar("¿Apagar a Emilia?")) return; try { const r = await api("/api/sistema/apagar", { body: {} }); toast(r.mensaje); } catch (e) { toast(e.message); } };

  // ═══ Arranque ═══
  const avatar = () => { window.pintarEmilia?.($("#avatar"), 3); window.pintarEmilia?.($("#orbeCara"), 4); };
  (async () => {
    await refrescar(); refrescarSistema(); avatar();
    // Solo pregunta con la pestaña visible (no carga a Emilia si no estás mirando).
    setInterval(() => { if (!document.hidden) refrescar(); }, 4000); setInterval(() => { if (!document.hidden) refrescarSistema(); }, 20000);
    let p = "oficina"; try { p = localStorage.getItem("v1-pestana") || "oficina"; } catch {}
    const q = new URLSearchParams(location.search).get("p"); if (q) p = q;
    pagina(p);
    try { if (localStorage.getItem("v1-escucha") === "1") $("#avisoVoz").textContent = "La última vez tenías «Escucha siempre» prendido: tócalo para volver a prenderlo (el navegador pide un clic)."; } catch {}
    // Si no hay prueba de conexiones reciente, se pide una en segundo plano (las luces de los salones).
    api("/api/v1/conexiones").then((x) => { if (!x.probado_en) api("/api/v1/conexiones?probar=1").then(refrescar).catch(() => {}); }).catch(() => {});
  })();
})();
