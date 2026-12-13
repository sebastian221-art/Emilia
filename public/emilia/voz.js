// ARCHIVO: public/emilia/voz.js
// ─────────────────────────────────────────────────────────────────────────────
//  LA VOZ DE EMILIA EN EL PC
//  • «Escucha siempre»: el micrófono queda abierto; un oído LOCAL (Whisper tiny
//    corriendo en este navegador, sin mandar audio a ningún lado) espera que
//    digas «Emilia». Si en la misma frase viene la orden, va directo; si no,
//    suena un tono y la siguiente frase es la orden.
//  • Después de que ella responde quedas «en conversación» unos segundos: sigues
//    hablando sin repetir su nombre.
//  • «Mantener para hablar»: el botón (o la barra espaciadora) mientras hablas.
//  • Interrumpir: si le hablas mientras habla, se calla y te escucha.
//  • «Emilia, silencio» / «cállate» / «para»: se calla y vuelve a esperar.
//  Si el oído local no carga, usa el de Groq solo para detectar su nombre (avisa).
//  API: window.Voz.{escuchaSiempre(on), pulsar(), soltar(), escribir(texto), callar(), estado()}
//  Eventos: window.dispatchEvent("voz", {detail:{tipo, ...}}).
// ─────────────────────────────────────────────────────────────────────────────
(() => {
  const RE_NOMBRE = /\b(emilia|emili|emilie|amelia|emilio|emilía|imelia)\b/i;
  const RE_PARAR = /^\s*(emilia[\s,.!¡]*)?(silencio|c[aá]llate|c[aá]llese|para(le)?|detente|basta|shh+|ya,? para)[\s.!]*$/i;
  const VENTANA_CONVERSACION = 9000;   // ms en los que sigues hablando sin decir «Emilia»

  let estado = "apagado";   // apagado | esperando (su nombre) | atenta | grabando | pensando | hablando
  let siempre = false, pulsando = false, atentaHasta = 0, oidoLocal = null, oidoCargando = null, oidoFallo = false;
  let ctx = null, stream = null, fuente = null, nodo = null, analizador = null;
  let tasa = 48000, buf = [], previo = [], enVoz = false, vozDesde = 0, silencioDesde = 0, ruido = 0.008, calib = 0;
  let abortar = null, cola = [], reproduciendo = null, alTerminar = null;
  const emitir = (tipo, extra = {}) => window.dispatchEvent(new CustomEvent("voz", { detail: { tipo, estado, ...extra } }));
  const fijar = (e, extra) => { estado = e; emitir("estado", extra); };

  // ── Oído local: Whisper tiny en el navegador (se descarga una vez y queda en caché) ──
  async function cargarOido() {
    if (oidoLocal || oidoFallo) return oidoLocal;
    if (oidoCargando) return oidoCargando;
    oidoCargando = (async () => {
      emitir("aviso", { texto: "Cargando el oído local (la primera vez tarda un poco)…" });
      try {
        let T;
        try { T = await import("/vendor/transformers/transformers.min.js"); } catch { T = await import("https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2"); }
        T.env.allowLocalModels = false;
        try { T.env.backends.onnx.wasm.wasmPaths = "/vendor/transformers/"; } catch { /* usa los del CDN */ }
        oidoLocal = await T.pipeline("automatic-speech-recognition", "Xenova/whisper-tiny");
        emitir("aviso", { texto: "Oído local listo: di «Emilia» cuando quieras." });
      } catch (e) {
        oidoFallo = true; console.warn("oído local:", e);
        emitir("aviso", { texto: "No cargó el oído local; uso el de Groq para oír su nombre (el audio sale del PC)." });
      }
      return oidoLocal;
    })();
    return oidoCargando;
  }
  async function oirLocal(pcm16) {
    const o = await cargarOido(); if (!o) return null;
    try { const r = await o(pcm16, { language: "spanish", task: "transcribe", chunk_length_s: 10 }); return String(r?.text || "").trim(); }
    catch (e) { console.warn(e); return null; }
  }

  // ── Micrófono y detector de voz ──
  async function abrirMicro() {
    if (stream) return true;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { emitir("aviso", { texto: "No me diste permiso del micrófono." }); return false; }
    ctx = new (window.AudioContext || window.webkitAudioContext)(); tasa = ctx.sampleRate;
    fuente = ctx.createMediaStreamSource(stream);
    analizador = ctx.createAnalyser(); analizador.fftSize = 1024; fuente.connect(analizador);
    nodo = ctx.createScriptProcessor(4096, 1, 1);
    nodo.onaudioprocess = (ev) => procesar(ev.inputBuffer.getChannelData(0));
    fuente.connect(nodo); nodo.connect(ctx.destination);   // (sale en silencio: el nodo no escribe salida)
    calib = 20; return true;
  }
  function cerrarMicro() {
    try { nodo?.disconnect(); fuente?.disconnect(); } catch {}
    stream?.getTracks().forEach((t) => t.stop()); ctx?.close().catch(() => {});
    stream = ctx = nodo = fuente = analizador = null; buf = []; previo = []; enVoz = false;
  }
  function nivel(x) { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / x.length); }

  function procesar(x) {
    const trozo = new Float32Array(x);
    const n = nivel(trozo), ahora = performance.now();
    if (calib > 0) { ruido = ruido * 0.8 + n * 0.2; calib--; return; }
    emitir("nivel", { nivel: n });
    const umbral = Math.max(0.012, ruido * 2.6) * (estado === "hablando" ? 2.2 : 1);   // hablando ella: más exigente (eco)
    const hayVoz = n > umbral;
    if (!hayVoz && !enVoz) ruido = ruido * 0.995 + n * 0.005;

    if (pulsando) { buf.push(trozo); return; }   // mantener para hablar: graba todo
    if (!siempre) return;

    if (!enVoz) {
      previo.push(trozo); if (previo.length > 4) previo.shift();   // ~0.3 s antes de que empieces
      if (hayVoz) { if (!vozDesde) vozDesde = ahora; if (ahora - vozDesde > (estado === "hablando" ? 350 : 120)) { enVoz = true; buf = [...previo]; silencioDesde = 0; if (estado === "hablando") interrumpir(); else if (estado !== "pensando") fijar("grabando"); } }
      else vozDesde = 0;
      return;
    }
    buf.push(trozo);
    if (hayVoz) silencioDesde = 0; else if (!silencioDesde) silencioDesde = ahora;
    const dur = buf.length * 4096 / tasa;
    if ((silencioDesde && ahora - silencioDesde > 750) || dur > 14) { enVoz = false; vozDesde = 0; const seg = unir(buf); buf = []; terminarSegmento(seg); }
  }
  const unir = (xs) => { const n = xs.reduce((a, b) => a + b.length, 0), out = new Float32Array(n); let o = 0; for (const b of xs) { out.set(b, o); o += b.length; } return out; };
  function a16k(x) {
    if (tasa === 16000) return x;
    const r = tasa / 16000, n = Math.floor(x.length / r), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = Math.floor(i * r), b = Math.min(x.length, Math.floor((i + 1) * r)); let s = 0; for (let j = a; j < b; j++) s += x[j]; out[i] = s / Math.max(1, b - a); }
    return out;
  }
  function wav(pcm) {
    const b = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
    return new Blob([b], { type: "audio/wav" });
  }

  async function terminarSegmento(seg) {
    const pcm = a16k(seg);
    if (pcm.length < 16000 * 0.35) { volverAEsperar(); return; }   // un ruido corto
    const enConversacion = Date.now() < atentaHasta;
    if (enConversacion || estado === "atenta") { enviar(wav(pcm)); return; }
    // Esperando su nombre: lo oye el oído local (nada sale del PC)
    fijar("esperando", { escuchando: true });
    const t = await oirLocal(pcm.length > 16000 * 8 ? pcm.slice(0, 16000 * 8) : pcm);
    if (t === null) { enviar(wav(pcm), { despertar: true }); return; }   // sin oído local: el servidor revisa el nombre
    emitir("oido", { texto: t });
    if (!RE_NOMBRE.test(t)) { volverAEsperar(); return; }
    if (RE_PARAR.test(t)) { callar(); volverAEsperar(); return; }
    const resto = t.split(RE_NOMBRE).slice(2).join(" ").replace(/^[\s,.!¡¿?]+/, "").trim();
    if (resto.split(/\s+/).filter(Boolean).length >= 2) { enviar(wav(pcm)); return; }   // «Emilia, ¿qué correos tengo?»
    tono(); atentaHasta = Date.now() + VENTANA_CONVERSACION; fijar("atenta");   // «Emilia…» → la siguiente frase es la orden
  }
  function volverAEsperar() { if (estado === "hablando" || estado === "pensando") return; fijar(siempre ? (Date.now() < atentaHasta ? "atenta" : "esperando") : "apagado"); }
  function tono() { try { const c = ctx || new AudioContext(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(0.15, c.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.18); o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.2); } catch {} }

  // ── Mandar y oír la respuesta (SSE: texto, frase, audio por frase, herramienta, fin) ──
  async function enviar(blob, op = {}) {
    callar(); fijar("pensando");
    abortar = new AbortController();
    try {
      const r = await fetch(`/api/voz/charla${op.despertar ? "?despertar=1" : ""}`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: blob, signal: abortar.signal });
      await consumir(r);
    } catch (e) { if (e.name !== "AbortError") emitir("aviso", { texto: `Error: ${e.message}` }); volverAEsperar(); }
  }
  async function escribir(texto) {
    callar(); fijar("pensando"); abortar = new AbortController();
    try { const r = await fetch("/api/voz/texto", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto }), signal: abortar.signal }); await consumir(r); }
    catch (e) { if (e.name !== "AbortError") emitir("aviso", { texto: `Error: ${e.message}` }); volverAEsperar(); }
  }
  async function consumir(r) {
    if (!r.headers.get("content-type")?.includes("text/event-stream")) {
      const j = await r.json().catch(() => ({}));
      if (j.parar) { callar(); emitir("parar", { texto: j.texto }); atentaHasta = 0; }
      else if (j.sinNombre) emitir("oido", { texto: j.texto });
      else if (!j.silencio && j.error) emitir("aviso", { texto: j.error });
      volverAEsperar(); return;
    }
    const lector = r.body.getReader(), dec = new TextDecoder(); let b = "", textoAcum = "";
    while (true) {
      const { value, done } = await lector.read(); if (done) break;
      b += dec.decode(value, { stream: true });
      let i; while ((i = b.indexOf("\n\n")) >= 0) {
        const l = b.slice(0, i).trim(); b = b.slice(i + 2); if (!l.startsWith("data: ")) continue;
        const ev = JSON.parse(l.slice(6));
        if (ev.tipo === "texto") emitir("yo", { texto: ev.texto });
        else if (ev.tipo === "frase") { textoAcum += (textoAcum ? " " : "") + ev.texto; emitir("ella", { texto: textoAcum }); }
        else if (ev.tipo === "herramienta") emitir("aviso", { texto: ev.texto || "Lo miro…" });
        else if (ev.tipo === "audio") { cola.push(ev); reproducir(); }
        else if (ev.tipo === "error" && ev.indice == null) emitir("aviso", { texto: ev.texto });
        else if (ev.tipo === "fin") { const fin = () => { atentaHasta = Date.now() + VENTANA_CONVERSACION; volverAEsperar(); }; if (!reproduciendo && !cola.length) fin(); else alTerminar = fin; }
      }
    }
  }
  function reproducir() {
    if (reproduciendo || !cola.length) return;
    const ev = cola.shift(); fijar("hablando");
    const a = new Audio(`data:${ev.mime || "audio/mpeg"};base64,${ev.audio}`); reproduciendo = a;
    a.onended = a.onerror = () => { reproduciendo = null; if (cola.length) reproducir(); else if (alTerminar) { const f = alTerminar; alTerminar = null; f(); } else volverAEsperar(); };
    a.play().catch(() => { reproduciendo = null; reproducir(); });
  }
  function callar() { cola = []; alTerminar = null; if (reproduciendo) { try { reproduciendo.pause(); } catch {} reproduciendo = null; } abortar?.abort(); abortar = null; if (estado === "hablando" || estado === "pensando") fijar(siempre ? "atenta" : "apagado"); }
  function interrumpir() { callar(); atentaHasta = Date.now() + VENTANA_CONVERSACION; fijar("grabando"); emitir("aviso", { texto: "Te escucho." }); }

  window.Voz = {
    async escuchaSiempre(on) {
      siempre = !!on;
      if (siempre) { if (!(await abrirMicro())) { siempre = false; return false; } cargarOido(); fijar("esperando"); }
      else { atentaHasta = 0; if (!pulsando) cerrarMicro(); fijar("apagado"); }
      return siempre;
    },
    async pulsar() { if (pulsando) return; if (!(await abrirMicro())) return; callar(); pulsando = true; buf = []; fijar("grabando"); },
    soltar() { if (!pulsando) return; pulsando = false; const seg = unir(buf); buf = []; const pcm = a16k(seg); if (pcm.length < 16000 * 0.3) { volverAEsperar(); if (!siempre) cerrarMicro(); return; } enviar(wav(pcm)).finally(() => { if (!siempre) cerrarMicro(); }); },
    escribir, callar: () => { callar(); volverAEsperar(); }, estado: () => estado,
  };
  window.vozEstado = () => estado;
})();
