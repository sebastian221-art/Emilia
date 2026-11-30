// ARCHIVO: public/oficina/pixel.js
// ─────────────────────────────────────────────────────────────────────────────
//  LA OFICINA PIXEL — vista desde arriba, liviana (canvas 2D, sin 3D).
//  Cada agente tiene su cuarto pintado con SU color y se mueve según lo que
//  pasa de verdad (lee E y C de la página: /api/oficina/estado y componentes):
//    trabajando → en su escritorio con un globito de lo que hace
//    recién encargado → pasa por el despacho de Emilia y vuelve a su puesto
//    espera tu OK → ✋ · falló → ❗ · en misión → sala de juntas
//    libre → pasea por la sala común · apagado (pruebas) → escritorio apagado
//  Todo dibujado aquí a mano (sin imágenes externas). Se pausa si no se ve.
// ─────────────────────────────────────────────────────────────────────────────
(() => {
  const T = 16, W = 44, H = 26, PW = W * T, PH = H * T;
  const S = 1.5;   // tamaño de los personajes (1 píxel de personaje = 1.5 del mapa)
  const cv = document.getElementById("mapa"); if (!cv) return;
  const ctx = cv.getContext("2d");
  // E y C son de la página (let globales, no viven en window)
  const D = () => (typeof E !== "undefined" ? E : null), COMP = () => (typeof C !== "undefined" ? C : []);
  let k = 1, visible = true, fondo = null, firmaFondo = "", raton = null, hover = null;

  // ── Utilidades de color ──
  const hex = (c) => { const m = String(c).match(/rgb\((\d+),(\d+),(\d+)\)/); if (m) return [+m[1], +m[2], +m[3]]; c = String(c || "#a78bfa").replace("#", ""); if (c.length === 3) c = c.split("").map((x) => x + x).join(""); const n = parseInt(c, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const rgb = (a) => `rgb(${a.map((x) => Math.round(Math.max(0, Math.min(255, x)))).join(",")})`;
  const mez = (a, b, t) => rgb(hex(a).map((x, i) => x + (hex(b)[i] - x) * t));
  const osc = (c, t) => mez(c, "#000000", t), cla = (c, t) => mez(c, "#ffffff", t);

  // ── El plano ──
  // Cuartos de arriba (piso y 1..8), pasillo (y 10..15), cuartos de abajo (piso y 17..24).
  const CUARTOS = [
    { id: "iris", titulo: "Recepción", x0: 1, x1: 9, y0: 1, y1: 8, cx: 5, tipo: "recepcion" },
    { id: "lyra", titulo: "Mensajería", x0: 11, x1: 19, y0: 1, y1: 8, cx: 15, tipo: "mensajes" },
    { id: "emilia", titulo: "Despacho de Emilia", x0: 21, x1: 31, y0: 1, y1: 8, cx: 26, tipo: "despacho" },
    { id: "soga", titulo: "Biblioteca", x0: 33, x1: 42, y0: 1, y1: 8, cx: 37, tipo: "biblioteca" },
    { id: "sage", titulo: "Taller de código", x0: 1, x1: 9, y0: 17, y1: 24, cx: 5, tipo: "codigo" },
    { id: "lara", titulo: "Archivo", x0: 11, x1: 19, y0: 17, y1: 24, cx: 15, tipo: "archivo" },
    { id: "arca", titulo: "Mantenimiento", x0: 21, x1: 30, y0: 17, y1: 24, cx: 25, tipo: "taller" },
    { id: "system", titulo: "Servidores", x0: 32, x1: 42, y0: 17, y1: 24, cx: 37, tipo: "servidores" },
  ];
  for (const c of CUARTOS) { c.seat = { x: c.cx, y: c.y0 + 2 }; c.puerta = { x: c.cx + 2, y: c.y0 === 1 ? 9 : 16 }; }
  const VISITA = { x: 26, y: 5 };            // frente al escritorio de Emilia: ahí le reciben el encargo
  const SALA = { x0: 1, x1: 13, y0: 10, y1: 15 }, JUNTAS = { x0: 31, x1: 42, y0: 10, y1: 15 };
  const SILLAS_JUNTAS = []; for (let x = 35; x <= 39; x++) SILLAS_JUNTAS.push({ x, y: 11 }, { x, y: 14 });
  const SOFA = [{ x: 3, y: 13 }, { x: 5, y: 13 }, { x: 9, y: 11 }, { x: 11, y: 13 }, { x: 7, y: 14 }, { x: 2, y: 11 }, { x: 12, y: 11 }, { x: 15, y: 13 }, { x: 28, y: 13 }];
  const EXTRA = [{ x: 19, y: 13 }, { x: 23, y: 13 }, { x: 27, y: 13 }, { x: 21, y: 14 }];   // agentes nuevos sin cuarto: esperan en el pasillo

  // Rejilla: 1 pared, 0 piso, 2 mueble (no se camina)
  const G = Array.from({ length: H }, () => Array(W).fill(1));
  const Z = Array.from({ length: H }, () => Array(W).fill(null));   // a qué zona pertenece el piso
  const piso = (x0, y0, x1, y1, z) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { G[y][x] = 0; Z[y][x] = z; } };
  const mueble = (x0, y0, x1 = x0, y1 = y0) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (G[y][x] === 0) G[y][x] = 2; };
  for (const c of CUARTOS) { piso(c.x0, c.y0, c.x1, c.y1, c.id); G[c.puerta.y][c.puerta.x] = 0; Z[c.puerta.y][c.puerta.x] = c.id; }
  piso(1, 10, 42, 15, "pasillo"); piso(SALA.x0, SALA.y0, SALA.x1, SALA.y1, "sala"); piso(JUNTAS.x0, JUNTAS.y0, JUNTAS.x1, JUNTAS.y1, "juntas");
  const DECOR = [];   // { tipo, x, y, w, h, cuarto }
  const pon = (tipo, x, y, w = 1, h = 1, cuarto = null, bloquea = true) => { DECOR.push({ tipo, x, y, w, h, cuarto }); if (bloquea) mueble(x, y, x + w - 1, y + h - 1); };
  for (const c of CUARTOS) {
    pon("escritorio", c.cx - 1, c.seat.y + 1, 3, 1, c);
    const y0 = c.y0, L = c.x0, R = c.x1, abajo = c.y1;
    if (c.tipo === "recepcion") { pon("calendario", L, y0, 2, 1, c); pon("casillero", R - 2, y0, 3, 1, c); pon("planta", L, abajo); pon("reloj", L + 3, y0, 1, 1, c); pon("sillon", R - 1, abajo - 1, 2, 1, c); }
    if (c.tipo === "mensajes") { pon("cartelera", L, y0, 3, 1, c); pon("sobres", R - 1, y0, 2, 1, c); pon("telefono", L, abajo - 1, 1, 1, c); pon("planta", R, abajo); pon("puf", L + 2, abajo, 1, 1, c); }
    if (c.tipo === "despacho") { pon("libreria", L, y0, 3, 1, c); pon("ventana", L + 4, y0, 3, 1, c); pon("libreria", R - 2, y0, 3, 1, c); pon("alfombra", c.cx - 2, c.seat.y + 3, 5, 3, c, false); pon("te", R - 1, abajo - 1, 1, 1, c); pon("sillon", R - 1, abajo, 2, 1, c); pon("planta", L, abajo); pon("planta", L, abajo - 1); }
    if (c.tipo === "biblioteca") { for (let x = L; x <= R - 1; x += 3) pon("libreria", x, y0, Math.min(3, R - x), 1, c); pon("globo", L, abajo - 1, 1, 1, c); pon("mesa_lectura", R - 2, abajo - 1, 3, 1, c); pon("libreria", L, abajo, 3, 1, c); }
    if (c.tipo === "codigo") { pon("pizarra", L, y0, 4, 1, c); pon("rack", R, y0, 1, 2, c); pon("cafe_taza", R, abajo, 1, 1, c); pon("planta", L, abajo); pon("monitores", L + 1, abajo - 1, 2, 1, c); }
    if (c.tipo === "archivo") { pon("archivador", L, y0, 2, 1, c); pon("archivador", L + 2, y0, 2, 1, c); pon("frasco", R - 1, y0, 2, 1, c); pon("cajas", L, abajo - 1, 2, 2, c); pon("archivador", R - 1, abajo, 2, 1, c); }
    if (c.tipo === "taller") { pon("banco", L, y0, 3, 1, c); pon("herramientas", R - 2, y0, 3, 1, c); pon("tubos", R, abajo - 2, 1, 3, c); pon("cajas", L, abajo - 1, 2, 2, c); }
    if (c.tipo === "servidores") { for (let x = L; x <= R; x += 3) pon("rack", x, y0, 2, 1, c); pon("rack", L, abajo - 1, 2, 2, c); pon("rack", R - 1, abajo - 1, 2, 2, c); pon("consola", c.cx - 1, abajo, 3, 1, c); }
  }
  pon("sofa", 2, 14, 4, 1); pon("mesita", 3, 12, 2, 1); pon("sofa", 9, 14, 3, 1); pon("cafetera", 1, 10); pon("planta", 13, 10); pon("planta", 1, 15); pon("dispensador", 6, 10);
  pon("marcador", 17, 10, 10, 1); pon("planta", 16, 10); pon("planta", 27, 10);
  pon("mesa_juntas", 35, 12, 5, 2); pon("planta", 42, 10); pon("planta", 31, 15); pon("pantalla", 41, 12, 1, 2);

  // ── Caminos (BFS en la rejilla) ──
  function camino(a, b) {
    if (!b || G[b.y]?.[b.x] !== 0) return [];
    const k2 = (p) => p.y * W + p.x, prev = new Map([[k2(a), null]]), q = [a];
    while (q.length) {
      const p = q.shift(); if (p.x === b.x && p.y === b.y) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = { x: p.x + dx, y: p.y + dy };
        if (G[n.y]?.[n.x] !== 0 || prev.has(k2(n))) continue;
        prev.set(k2(n), p); q.push(n);
      }
    }
    if (!prev.has(k2(b))) return [];
    const out = []; for (let p = b; p && !(p.x === a.x && p.y === a.y); p = prev.get(k2(p))) out.unshift(p);
    return out;
  }
  const libres = (z) => { const xs = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (G[y][x] === 0 && Z[y][x] === z) xs.push({ x, y }); return xs; };
  const azar = (xs) => xs[Math.floor(Math.random() * xs.length)];

  // ── Colores de cada agente ──
  const POR_DEFECTO = { emilia: "#a78bfa", iris: "#0ea5a4", lyra: "#ec4899", soga: "#38bdf8", sage: "#7c3aed", lara: "#d4a017", arca: "#d97706", system: "#e5e7eb" };
  const colorDe = (id) => { const a = (D()?.agentes || []).find((x) => cuartoDe(x)?.id === id); return a?.color && a.color !== "#a78bfa" ? a.color : POR_DEFECTO[id] || a?.color || "#a78bfa"; };
  function cuartoDe(a) { return a.admin ? CUARTOS.find((c) => c.id === "emilia") : CUARTOS.find((c) => c.id === a.nombre.toLowerCase() && c.id !== "emilia"); }

  // ── Fondo (se dibuja una vez y se reusa) ──
  function pintarFondo() {
    const f = document.createElement("canvas"); f.width = PW; f.height = PH; const g = f.getContext("2d");
    const BASE = "#1a2230";
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const X = x * T, Y = y * T;
      if (G[y][x] === 1) {   // pared: cara superior oscura + franja del color del cuarto de abajo
        g.fillStyle = "#0c1119"; g.fillRect(X, Y, T, T);
        const debajo = Z[y + 1]?.[x]; const c = CUARTOS.find((q) => q.id === debajo);
        if (y < H - 1 && G[y + 1]?.[x] !== 1) { g.fillStyle = "#273246"; g.fillRect(X, Y + 8, T, 8); g.fillStyle = c ? colorDe(c.id) : "#3b4a63"; g.fillRect(X, Y + 13, T, 2); }
        continue;
      }
      const z = Z[y][x]; const c = CUARTOS.find((q) => q.id === z);
      let col = c ? mez(BASE, colorDe(c.id), 0.22) : z === "sala" ? mez(BASE, "#f59e0b", 0.14) : z === "juntas" ? mez(BASE, "#60a5fa", 0.14) : "#222b3a";
      if ((x + y) % 2) col = cla(col, 0.03);
      g.fillStyle = col; g.fillRect(X, Y, T, T);
      g.fillStyle = "rgba(0,0,0,.10)"; g.fillRect(X, Y + T - 1, T, 1); g.fillRect(X + T - 1, Y, 1, T);
    }
    // placas con el nombre del cuarto, sobre la pared
    for (const c of CUARTOS) {
      const col = colorDe(c.id), y = (c.y0 === 1 ? 0 : 16) * T;
      const ancho = Math.min((c.x1 - c.x0 + 1) * T - 8, 140), x = c.x0 * T + 4;
      g.fillStyle = osc(col, 0.55); g.fillRect(x, y + 1, ancho, 7);

    }
    for (const d of DECOR) dibujarMueble(g, d);
    return f;
  }

  function dibujarMueble(g, d) {
    const X = d.x * T, Y = d.y * T, w = d.w * T, h = d.h * T, col = d.cuarto ? colorDe(d.cuarto.id) : "#94a3b8";
    const r = (x, y, ww, hh, c) => { g.fillStyle = c; g.fillRect(X + x, Y + y, ww, hh); };
    switch (d.tipo) {
      case "escritorio": r(1, 3, w - 2, 9, "#6b4a2f"); r(1, 3, w - 2, 2, "#8a6240"); r(2, 12, 2, 4, "#4a3320"); r(w - 4, 12, 2, 4, "#4a3320");
        r(w / 2 - 6, -2, 12, 7, "#11161f"); r(w / 2 - 5, -1, 10, 5, "#1f2937"); r(w / 2 - 1, 5, 2, 2, "#11161f");   // monitor de espaldas
        r(6, 6, 6, 3, "#e5e7eb"); r(w - 10, 5, 3, 4, cla(col, 0.3)); break;   // papeles y taza
      case "libreria": r(0, -6, w, h + 6, "#4a3320"); for (let i = 0; i < 3; i++) { r(1, -5 + i * 7, w - 2, 1, "#2e1f13"); for (let x = 2; x < w - 2; x += 3) r(x, -4 + i * 7, 2, 5, ["#c2410c", "#2563eb", "#16a34a", "#a21caf", "#ca8a04", cla(col, 0.2)][(x + i * 5 + d.x) % 6]); } break;
      case "ventana": r(2, -8, w - 4, 12, "#cbd5e1"); r(3, -7, w - 6, 10, "#7dd3fc"); r(w / 2 - 1, -7, 2, 10, "#cbd5e1"); r(3, -7, w - 6, 3, "#bae6fd"); break;
      case "alfombra": r(0, 0, w, h, osc(col, 0.35)); r(2, 2, w - 4, h - 4, osc(col, 0.15)); r(4, 4, w - 8, h - 8, osc(col, 0.35)); break;
      case "te": r(3, 4, 10, 10, "#6b4a2f"); r(5, 3, 4, 4, "#f8fafc"); r(9, 4, 2, 2, "#f8fafc"); r(6, 2, 2, 1, "#94a3b8"); break;
      case "sillon": r(1, 2, w - 2, 12, osc(col, 0.25)); r(1, 2, w - 2, 4, osc(col, 0.45)); r(0, 4, 3, 10, osc(col, 0.4)); r(w - 3, 4, 3, 10, osc(col, 0.4)); break;
      case "puf": r(3, 5, 10, 9, osc(col, 0.15)); r(3, 5, 10, 3, cla(col, 0.15)); break;
      case "planta": r(4, 9, 8, 6, "#92400e"); r(4, 9, 8, 2, "#b45309"); r(3, 2, 10, 8, "#15803d"); r(5, 0, 6, 4, "#22c55e"); r(2, 5, 3, 3, "#16a34a"); r(11, 4, 3, 3, "#16a34a"); break;
      case "calendario": r(3, -6, w - 6, 13, "#f8fafc"); r(3, -6, w - 6, 3, col); for (let i = 0; i < 12; i++) r(5 + (i % 6) * 4, -1 + Math.floor(i / 6) * 4, 2, 2, i === 7 ? col : "#94a3b8"); break;
      case "reloj": r(3, -6, 10, 10, "#f8fafc"); r(4, -5, 8, 8, "#e2e8f0"); r(7, -4, 2, 4, "#0f172a"); r(8, -1, 3, 1, "#0f172a"); break;
      case "casillero": r(0, -6, w, h + 6, "#475569"); for (let x = 2; x < w - 2; x += 6) for (let y = -4; y < h - 2; y += 6) { r(x, y, 5, 5, "#1e293b"); if ((x + y) % 3 === 0) r(x + 1, y + 2, 3, 2, "#f8fafc"); } break;
      case "cartelera": r(1, -6, w - 2, 12, "#a16207"); r(3, -4, w - 6, 8, "#fde68a"); for (let i = 0; i < 4; i++) r(5 + i * 10, -3, 7, 5, [col, "#60a5fa", "#4ade80", "#f472b6"][i]); break;
      case "sobres": r(0, 4, w, 10, "#64748b"); for (let i = 0; i < 4; i++) { r(2 + i * 7, 2 + (i % 2) * 2, 6, 4, "#f8fafc"); r(2 + i * 7, 2 + (i % 2) * 2, 6, 1, col); } break;
      case "telefono": r(2, 6, 12, 8, "#334155"); r(4, 4, 8, 3, "#0f172a"); r(5, 8, 6, 4, col); break;
      case "globo": r(6, 11, 4, 4, "#78350f"); r(3, 1, 10, 10, "#2563eb"); r(5, 3, 4, 3, "#16a34a"); r(9, 6, 3, 3, "#16a34a"); break;
      case "mesa_lectura": r(1, 4, w - 2, 9, "#7c5a3a"); r(1, 4, w - 2, 2, "#9a734c"); r(8, 5, 8, 5, "#f8fafc"); r(12, 5, 1, 5, "#94a3b8"); r(w - 14, 6, 5, 4, "#b91c1c"); break;
      case "pizarra": r(1, -7, w - 2, 13, "#e2e8f0"); r(2, -6, w - 4, 11, "#f8fafc"); for (let i = 0; i < 5; i++) r(5 + (i % 2) * 5, -4 + i * 2, 12 + ((i * 7) % 20), 1, [col, "#16a34a", "#2563eb"][i % 3]); break;
      case "rack": case "consola":
        if (d.tipo === "consola") { r(1, 4, w - 2, 10, "#1f2937"); r(4, 5, w - 8, 4, osc(col, 0.4)); break; }
        r(1, -6, w - 2, h + 6, "#111827"); for (let y = -4; y < h - 2; y += 4) { r(3, y, w - 6, 2, "#1f2937"); } break;   // los LEDs titilan aparte
      case "cafe_taza": r(5, 6, 6, 6, "#f8fafc"); r(11, 7, 2, 3, "#f8fafc"); r(6, 7, 4, 2, "#78350f"); break;
      case "monitores": r(1, 2, w - 2, 10, "#6b4a2f"); r(3, -3, 12, 8, "#0f172a"); r(17, -3, 12, 8, "#0f172a"); r(4, -2, 10, 6, osc(col, 0.2)); r(18, -2, 10, 6, "#065f46"); break;
      case "archivador": r(1, -6, w - 2, h + 6, "#64748b"); for (let y = -4; y < h; y += 6) { r(3, y, w - 6, 4, "#94a3b8"); r(w / 2 - 2, y + 1, 4, 1, "#334155"); } break;
      case "frasco": r(4, -4, w - 8, 14, "rgba(255,255,255,.25)"); r(6, 2, w - 12, 7, col); r(8, -1, 3, 3, cla(col, 0.6)); r(4, -6, w - 8, 2, "#a16207"); break;
      case "cajas": r(1, 2, w / 2 - 2, h / 2 - 2, "#a16207"); r(w / 2, h / 2 - 2, w / 2 - 1, h / 2, "#92400e"); r(3, h / 2 + 2, w / 2 - 4, h / 2 - 4, "#b45309"); r(w / 2 + 2, 4, w / 2 - 4, h / 2 - 8, "#ca8a04"); break;
      case "banco": r(0, -2, w, 14, "#57534e"); r(0, -2, w, 3, "#78716c"); r(6, -5, 8, 3, "#ef4444"); r(20, -4, 10, 2, "#a8a29e"); break;
      case "herramientas": r(1, -7, w - 2, 12, "#3f3f46"); for (let i = 0; i < 6; i++) r(4 + i * 7, -5, 2, 8, ["#f59e0b", "#a1a1aa", "#ef4444", "#a1a1aa", col, "#a1a1aa"][i]); break;
      case "tubos": r(5, -4, 6, h + 4, "#71717a"); r(4, 6, 8, 3, "#a1a1aa"); r(4, h - 12, 8, 3, "#a1a1aa"); r(9, 18, 6, 3, col); break;
      case "sofa": r(0, 2, w, 13, "#9a3412"); r(0, 2, w, 5, "#c2410c"); r(0, 4, 3, 11, "#7c2d12"); r(w - 3, 4, 3, 11, "#7c2d12"); break;
      case "mesita": r(2, 4, w - 4, 8, "#78350f"); r(2, 4, w - 4, 2, "#92400e"); r(8, 5, 4, 3, "#f8fafc"); break;
      case "cafetera": r(1, -4, 14, 18, "#27272a"); r(3, -2, 10, 5, "#52525b"); r(5, 6, 6, 6, "#0f172a"); r(6, 9, 4, 3, "#f8fafc"); r(11, 0, 2, 2, "#22c55e"); break;
      case "dispensador": r(4, -4, 8, 8, "#93c5fd"); r(3, 4, 10, 11, "#e2e8f0"); r(6, 8, 4, 2, "#3b82f6"); break;
      case "mesa_juntas": r(0, 0, w, h, "#4a3320"); r(1, 1, w - 2, h - 2, "#6b4a2f"); r(1, 1, w - 2, 2, "#8a6240"); for (let x = 8; x < w - 8; x += 16) r(x, 10, 6, 4, "#f8fafc"); break;
      case "pantalla": r(2, -2, 12, h, "#0f172a"); r(3, 0, 10, h - 4, "#1e3a8a"); r(5, 4, 6, 3, "#60a5fa"); break;
      case "marcador": r(-4, -12, w + 8, 26, "#0b0f17"); r(-3, -11, w + 6, 24, "#111827"); r(-3, -11, w + 6, 3, "#1f2937"); break;
    }
  }

  // ── Personajes ──
  const PIEL = { emilia: "#f6dcc8", iris: "#d9a77f", lyra: "#f1c7a8", soga: "#c68c64", sage: "#e3b893", lara: "#f2cfb2", arca: "#a8724f", system: "#cbd5e1" };
  const ESTILO = {
    emilia: { pelo: "#f4f4f8", peloSomb: "#c9c9d6", largo: 3, ropa: "#1b1625", acento: true, lazo: true },
    iris: { pelo: "#1f2d2d", peloSomb: "#132020", mono: true },
    lyra: { pelo: "#5b1838", peloSomb: "#3f0f26", largo: 2, cola: true },
    soga: { pelo: "#5b3a22", peloSomb: "#3d2716", lentes: true },
    sage: { pelo: "#141018", peloSomb: "#0b080e", capucha: true, audifonos: true },
    lara: { pelo: "#8a4b22", peloSomb: "#5e3216", trenza: true },
    arca: { pelo: "#3b2a1e", peloSomb: "#24190f", casco: true, barba: true },
    system: { robot: true },
  };
  function sprite(g, px, py, a, dir, paso, sentado, apagado) {
    const id = a.cuarto?.id || "x", es = ESTILO[id] || { pelo: "#3b2a1e", peloSomb: "#24190f" };
    const ropa = es.ropa || a.color, piel = PIEL[id] || "#e0b08a";
    const ox = px - 6 * S, oy = py - 17 * S + (sentado ? 2 * S : 0);
    const r = (x, y, w, h, c) => { g.fillStyle = apagado ? mez(c, "#5f6b7a", 0.65) : c; g.fillRect(ox + x * S, oy + y * S, w * S, h * S); };
    g.fillStyle = "rgba(0,0,0,.28)"; g.fillRect(ox + 2 * S, oy + (16 - (sentado ? 2 : 0)) * S, 8 * S, 2 * S);
    // piernas
    if (!sentado) { const p = paso % 2; r(3, 12 - (p ? 1 : 0), 2, 4 + (p ? 1 : 0), "#1f2937"); r(7, 12 - (p ? 0 : 1), 2, 4 + (p ? 0 : 1), "#1f2937"); r(3, 15, 2, 1, "#0b0f17"); r(7, 15, 2, 1, "#0b0f17"); }
    // cuerpo
    if (es.robot) { r(2, 7, 8, 6, "#e5e7eb"); r(3, 8, 6, 3, "#cbd5e1"); r(5, 9, 2, 1, a.color === "#f3f4f6" ? "#5ee7ff" : cla(a.color, 0.2)); r(1, 8, 1, 4, "#94a3b8"); r(10, 8, 1, 4, "#94a3b8"); }
    else {
      r(2, 7, 8, 6, ropa); r(2, 7, 8, 1, cla(ropa, 0.15));
      if (es.acento) { r(5, 7, 2, 5, a.color); r(2, 12, 8, 1, a.color); }
      if (es.capucha) { r(2, 6, 8, 2, osc(ropa, 0.2)); }
      if (es.casco || id === "arca") { r(3, 8, 1, 4, osc(ropa, 0.3)); r(8, 8, 1, 4, osc(ropa, 0.3)); }
      r(1, 8, 1, 4, osc(ropa, 0.15)); r(10, 8, 1, 4, osc(ropa, 0.15)); r(1, 12, 1, 1, piel); r(10, 12, 1, 1, piel);
    }
    // cabeza
    if (es.robot) {
      r(2, 1, 8, 6, "#d1d5db"); r(2, 1, 8, 1, "#f3f4f6"); r(5, 0, 2, 1, "#94a3b8");
      if (dir !== 1) { r(3, 3, 6, 2, "#0f172a"); const t = (Date.now() / 300 | 0) % 6; r(3 + t, 3, 1, 2, "#5ee7ff"); }
      return;
    }
    r(3, 2, 6, 5, piel);
    if (dir === 1) { r(2, 1, 8, 6, es.pelo); r(3, 6, 6, 1, es.peloSomb); }
    else {
      r(2, 1, 8, 2, es.pelo); r(2, 3, 1, 3, es.pelo); r(9, 3, 1, 3, es.pelo); r(3, 1, 6, 1, cla(es.pelo, 0.12));
      if (dir === 0) { r(4, 4, 1, 1, "#111827"); r(7, 4, 1, 1, "#111827"); if (id === "emilia" || id === "lyra" || id === "lara") { r(4, 5, 1, 1, "#f9a8d4"); r(7, 5, 1, 1, "#f9a8d4"); } }
      else if (dir === 2) r(4, 4, 1, 1, "#111827"); else r(7, 4, 1, 1, "#111827");
      if (es.lentes && dir !== 1) { r(3, 4, 3, 1, "#0f172a"); r(6, 4, 3, 1, "#0f172a"); }
    }
    if (es.largo) { r(1, 2, 2, 4 + es.largo * 2, es.pelo); r(9, 2, 2, 4 + es.largo * 2, es.pelo); r(1, 5 + es.largo * 2, 2, 1, es.peloSomb); r(9, 5 + es.largo * 2, 2, 1, es.peloSomb); }
    if (es.lazo) { r(8, 0, 3, 2, a.color); r(9, 1, 1, 1, cla(a.color, 0.4)); }   // su broche, en su color
    if (es.mono) { r(4, -1, 4, 2, es.pelo); }
    if (es.cola) { r(dir === 2 ? 9 : 1, 4, 2, 6, es.peloSomb); }
    if (es.trenza) { r(9, 5, 2, 2, es.pelo); r(10, 7, 2, 2, es.peloSomb); r(10, 9, 2, 2, es.pelo); }
    if (es.audifonos) { r(1, 2, 1, 4, "#9ca3af"); r(10, 2, 1, 4, "#9ca3af"); r(2, 0, 8, 1, "#9ca3af"); }
    if (es.casco) { r(1, 0, 10, 3, "#f59e0b"); r(2, 0, 8, 1, "#fbbf24"); r(0, 2, 12, 1, "#d97706"); }
    if (es.barba && dir !== 1) { r(3, 6, 6, 1, es.pelo); }
  }

  // ── Estado de cada personaje ──
  const P = new Map();   // id → { a, x, y (px), ruta[], dir, paso, quieto, prox, prev }
  const centro = (t) => ({ x: t.x * T + T / 2, y: t.y * T + T - 2 });
  const tileDe = (p) => ({ x: Math.floor(p.x / T), y: Math.floor((p.y - 1) / T) });
  let extrasUsados = new Map();

  function apagadoDe(a) { return !a.admin && COMP().some((c) => c.id === `agente:${a.nombre.toLowerCase()}` && !c.activo); }
  function puesto(a, p) {
    if (p.cuarto) return p.cuarto.seat;
    if (!extrasUsados.has(a.id)) extrasUsados.set(a.id, EXTRA[extrasUsados.size % EXTRA.length]);
    return extrasUsados.get(a.id);
  }
  function irA(p, ...destinos) {
    p.ruta = []; let desde = tileDe(p);
    for (const d of destinos) { const c = camino(desde, d); if (!c.length && (desde.x !== d.x || desde.y !== d.y)) continue; p.ruta.push(...c); desde = d; }
    p.destino = destinos.at(-1);
  }
  function sincronizar() {
    const ags = D()?.agentes || []; const vistos = new Set();
    ags.forEach((a, i) => {
      vistos.add(a.id);
      let p = P.get(a.id);
      const cuarto = cuartoDe(a);
      if (!p) {
        p = { a, cuarto, ruta: [], dir: 0, paso: 0, prox: Date.now() + Math.random() * 4000, prev: null };
        const s = puesto(a, p), inicio = a.estado === "inactivo" && !a.admin && !apagadoDe(a) ? azar(libres("sala").filter((t) => G[t.y][t.x] === 0)) || s : s;
        Object.assign(p, centro(inicio)); P.set(a.id, p);
      }
      p.a = a; p.cuarto = cuarto; p.apagado = apagadoDe(a);
      const est = p.apagado || a.estado === "pausado" ? "apagado" : a.estado;
      if (est !== p.prev) {
        const s = puesto(a, p);
        if (est === "apagado" || est === "esperando" || est === "error") irA(p, s);
        else if (est === "trabajando") {
          // Recién encargado: pasa por donde Emilia a recibirlo (si no venía ya de su puesto).
          const lejos = Math.abs(tileDe(p).x - s.x) + Math.abs(tileDe(p).y - s.y) > 2;
          if (!a.admin && lejos && p.prev !== null) irA(p, VISITA, s); else irA(p, s);
          if (!a.admin && lejos && p.prev !== null) p.recibe = true;
        }
        else if (est === "reunion") irA(p, SILLAS_JUNTAS[i % SILLAS_JUNTAS.length]);
        else p.prox = Date.now() + 1500 + Math.random() * 3000;   // libre: pronto sale a pasear
        p.prev = est; p.desde = Date.now();
      }
    });
    for (const id of [...P.keys()]) if (!vistos.has(id)) P.delete(id);
  }
  function pasear(p, ahora) {
    if (p.prev !== "inactivo" || p.ruta.length || ahora < p.prox) return;
    const a = p.a, r = Math.random();
    let d;
    if (a.admin) d = r < 0.7 ? azar(libres("emilia")) : azar(libres("pasillo"));
    else d = r < 0.55 ? azar(SOFA) : r < 0.8 && p.cuarto ? azar(libres(p.cuarto.id)) : azar(libres("pasillo"));
    if (d && G[d.y][d.x] === 0) irA(p, d);
    p.prox = ahora + 7000 + Math.random() * 12000;
  }
  function mover(p, dt) {
    if (!p.ruta.length) { p.paso = 0; return; }
    const sig = centro(p.ruta[0]), dx = sig.x - p.x, dy = sig.y - p.y, dist = Math.hypot(dx, dy), v = 52 * dt;
    p.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 3 : 2) : dy > 0 ? 0 : 1;
    if (dist <= v) { p.x = sig.x; p.y = sig.y; p.ruta.shift(); } else { p.x += dx / dist * v; p.y += dy / dist * v; }
    p.paso = Math.floor(Date.now() / 160) % 2 + 1;
  }

  // ── Dibujo por cuadro ──
  function globo(g, x, y, texto, borde, fondoC = "rgba(10,14,22,.92)") {
    g.font = "6px monospace"; const w = Math.min(g.measureText(texto).width + 8, 150);
    const bx = Math.round(Math.max(2, Math.min(PW - w - 2, x - w / 2))), by = Math.round(y - 12);
    g.fillStyle = fondoC; g.fillRect(bx, by, w, 10); g.fillStyle = borde; g.fillRect(bx, by, w, 1); g.fillRect(bx, by + 9, w, 1); g.fillRect(bx, by, 1, 10); g.fillRect(bx + w - 1, by, 1, 10);
    g.fillRect(Math.round(x) - 1, by + 10, 2, 2);
    g.fillStyle = "#e6f1ff"; g.textBaseline = "top"; let t = texto; while (g.measureText(t).width > w - 8 && t.length > 3) t = t.slice(0, -2) + "…"; g.fillText(t, bx + 4, by + 2);
  }
  function cuadro() {
    const ahora = Date.now();
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.imageSmoothingEnabled = false;
    ctx.drawImage(fondo, 0, 0);
    // LEDs de servidores y pantallas encendidas
    for (const d of DECOR) {
      if (d.tipo === "rack") for (let y = -4; y < d.h * T - 2; y += 4) for (let x = 4; x < d.w * T - 4; x += 3) { const on = ((x * 7 + y * 13 + (ahora / 400 | 0) + d.x) % 5) > 1; ctx.fillStyle = on ? ((x + y) % 2 ? "#22c55e" : "#5ee7ff") : "#0f172a"; ctx.fillRect(d.x * T + x, d.y * T + y, 1, 1); }
    }
    // Placas de los cuartos (el texto va aquí, a la resolución de la pantalla, para que se lea nítido)
    ctx.font = "bold 5.5px monospace"; ctx.textBaseline = "top";
    for (const c of CUARTOS) { ctx.fillStyle = cla(colorDe(c.id), 0.6); ctx.fillText(c.titulo.toUpperCase(), c.x0 * T + 7, (c.y0 === 1 ? 0 : 16) * T + 1.8); }
    // Marcador del día
    const R = D()?.resumen;
    if (R) {
      const X = 17 * T, Y = 10 * T - 11;
      ctx.fillStyle = "#94a3b8"; ctx.font = "bold 5px monospace"; ctx.textBaseline = "top"; ctx.fillText("MARCADOR DE HOY", X, Y + 1);
      const pct = R.exitoHoy == null ? "—" : `${R.exitoHoy}%`;
      ctx.font = "bold 13px monospace"; ctx.fillStyle = R.exitoHoy == null ? "#64748b" : R.exitoHoy >= 85 ? "#fbbf24" : R.exitoHoy >= 60 ? "#fb923c" : "#f87171"; ctx.fillText(pct, X, Y + 8);
      ctx.font = "6px monospace"; ctx.fillStyle = "#e6f1ff";
      ctx.fillText(`${R.tareasHoy} tareas`, X + 62, Y + 3); ctx.fillText(`$${Number(R.gastoHoy).toFixed(2)} hoy`, X + 62, Y + 11);
      ctx.fillStyle = R.trabajando ? "#5ee7ff" : "#64748b"; ctx.fillText(`${R.trabajando} trabajando`, X + 118, Y + 3);
      ctx.fillStyle = (D()?.aprobaciones?.length) ? "#fbbf24" : "#64748b"; ctx.fillText(`${D()?.aprobaciones?.length || 0} esperan OK`, X + 118, Y + 11);
    }
    // Pantallas de los que trabajan (brillo) y escritorios apagados
    for (const p of P.values()) {
      if (!p.cuarto) continue;
      const s = puesto(p.a, p), mx = s.x * T + T / 2 - 5, my = (s.y + 1) * T - 1;
      ctx.fillStyle = p.apagado ? "#05070b" : p.prev === "trabajando" ? (Math.floor(ahora / 500) % 2 ? cla(p.a.color, 0.2) : p.a.color) : "#1f2937";
      ctx.fillRect(mx, my, 10, 5);
      if (p.apagado) { ctx.fillStyle = "#7f1d1d"; ctx.fillRect(s.x * T - 6, (s.y + 1) * T + 6, 12, 6); ctx.fillStyle = "#fecaca"; ctx.font = "bold 4px monospace"; ctx.fillText("OFF", s.x * T - 4, (s.y + 1) * T + 7); }
    }
    // Personajes (de atrás hacia adelante)
    const xs = [...P.values()].sort((a, b) => a.y - b.y);
    for (const p of xs) {
      const quieto = !p.ruta.length, sentado = quieto && p.destino && ["trabajando", "esperando", "error", "apagado", "reunion"].includes(p.prev) && tileDe(p).x === p.destino.x && tileDe(p).y === p.destino.y;
      const dir = sentado ? 0 : p.dir;
      sprite(ctx, p.x, p.y, { ...p.a, cuarto: p.cuarto }, dir, p.paso, sentado && p.prev !== "reunion" ? true : false, p.apagado);
      // nombre
      ctx.font = "bold 5px monospace"; ctx.textBaseline = "top"; const nw = ctx.measureText(p.a.nombre).width;
      ctx.fillStyle = "rgba(5,8,13,.7)"; ctx.fillRect(Math.round(p.x - nw / 2 - 2), Math.round(p.y + 1), nw + 4, 6);
      ctx.fillStyle = p.apagado ? "#64748b" : cla(p.a.color, 0.25); ctx.fillText(p.a.nombre, Math.round(p.x - nw / 2), Math.round(p.y + 1.5));
      // lo que le pasa
      const top = p.y - 19 * S + (sentado ? 2 * S : 0), bote = Math.sin(ahora / 250) * 1.2;
      if (p.apagado) continue;
      if (p.prev === "esperando") globo(ctx, p.x, top + bote, "✋ espera tu OK", "#fbbf24");
      else if (p.prev === "error") globo(ctx, p.x, top + bote, "❗ falló", "#f87171");
      else if (p.prev === "trabajando" && (quieto || p.a.admin)) globo(ctx, p.x, top, p.a.actividad || "trabajando…", p.a.color);
      else if (p.recibe && p.ruta.length && Math.hypot(p.x - centro(VISITA).x, p.y - centro(VISITA).y) < 20) globo(ctx, p.x, top, "¡entendido!", p.a.color);
      else if (p.prev === "reunion" && quieto) globo(ctx, p.x, top, "en misión", "#a78bfa");
      else if (p.prev === "inactivo" && quieto && ahora - (p.desde || 0) > 60_000) { ctx.fillStyle = "#94a3b8"; ctx.font = "bold 6px monospace"; const z = Math.floor(ahora / 600) % 3; ctx.fillText("z".repeat(z + 1), p.x + 4, top - 2 - z); }
      if (!p.ruta.length) p.recibe = false;
    }
    // Lo que tienes encima del ratón
    if (hover) {
      const p = P.get(hover);
      if (p) { ctx.strokeStyle = cla(p.a.color, 0.3); ctx.lineWidth = 1; ctx.strokeRect(Math.round(p.x - 11) + 0.5, Math.round(p.y - 28) + 0.5, 22, 30); }
    }
  }

  // ── Bucle (se pausa si no se ve) ──
  let ultimo = performance.now(), ultSync = 0;
  function bucle(t) {
    requestAnimationFrame(bucle);
    if (!visible || document.hidden || !D()) return;
    if (t - ultimo < 33) return;   // ~30 cuadros por segundo es de sobra
    const dt = Math.min(0.1, (t - ultimo) / 1000); ultimo = t;
    const firma = (D().agentes || []).map((a) => a.nombre + a.color + a.admin).join("|");
    if (!fondo || firma !== firmaFondo) { firmaFondo = firma; fondo = pintarFondo(); }
    if (t - ultSync > 1000) { ultSync = t; sincronizar(); }
    const ahora = Date.now();
    for (const p of P.values()) { pasear(p, ahora); mover(p, dt); }
    cuadro();
  }
  function medir() {
    const dpr = window.devicePixelRatio || 1, ancho = cv.parentElement.clientWidth - 16;
    k = Math.max(2, Math.ceil(ancho * dpr / PW)) || 2;   // un poco más de resolución que la pantalla: nítido
    cv.width = PW * k; cv.height = PH * k;
  }
  addEventListener("resize", medir); medir();
  requestAnimationFrame(bucle);
  window.oficinaVisible = (v) => { visible = v; if (v) { medir(); } };

  // ── Ratón: clic en alguien (o en su cuarto) abre su panel ──
  const aMundo = (ev) => { const b = cv.getBoundingClientRect(); return { x: (ev.clientX - b.left) / b.width * PW, y: (ev.clientY - b.top) / b.height * PH }; };
  function quien(m) {
    let mejor = null, dmin = 14;
    for (const p of P.values()) { const d = Math.hypot(m.x - p.x, m.y - (p.y - 12)); if (d < dmin) { dmin = d; mejor = p.a.id; } }
    if (mejor) return mejor;
    const t = { x: Math.floor(m.x / T), y: Math.floor(m.y / T) }, z = Z[t.y]?.[t.x];
    const c = CUARTOS.find((q) => q.id === z);
    return c ? [...P.values()].find((p) => p.cuarto === c)?.a.id || null : null;
  }
  cv.addEventListener("mousemove", (ev) => { hover = quien(aMundo(ev)); cv.style.cursor = hover ? "pointer" : "default"; cv.title = hover ? (() => { const a = P.get(hover)?.a; return a ? `${a.nombre}: ${a.actividad || a.tarea || "libre"}` : ""; })() : ""; });
  cv.addEventListener("mouseleave", () => { hover = null; });
  cv.addEventListener("click", (ev) => { const id = quien(aMundo(ev)); if (id && typeof abrir === "function") abrir(id); });
})();
