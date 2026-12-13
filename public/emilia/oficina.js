// ARCHIVO: public/emilia/oficina.js
// ─────────────────────────────────────────────────────────────────────────────
//  LA OFICINA DE EMILIA V1 — vista desde arriba (canvas 2D, pixel art a mano).
//  Cada SALÓN de Emilia es un cuarto con su color (Mensajería, Jelcom Envíos,
//  Any, Código e IA, PC, Web) y ella tiene su despacho. Solo está ella: va al
//  cuarto del salón en el que está trabajando de verdad (/api/v1/estado), espera
//  tu OK ahí mismo, y libre se queda en su despacho o pasea.
//  La luz de cada placa es la salud de sus conexiones. Pasar el ratón muestra el
//  salón; clic lo abre (window.abrirSalon). Clic en ella: window.abrirEmilia.
//  Un cuarto queda libre para el próximo proyecto.
// ─────────────────────────────────────────────────────────────────────────────
(() => {
  const T = 16, W = 44, H = 26, PW = W * T, PH = H * T;
  const S = 1.5;
  const cv = document.getElementById("mapa"); if (!cv) return;
  const ctx = cv.getContext("2d");
  const D = () => window.V1 || null;
  let k = 1, visible = true, fondo = null, firmaFondo = "", hover = null;

  const hex = (c) => { const m = String(c).match(/rgb\((\d+),(\d+),(\d+)\)/); if (m) return [+m[1], +m[2], +m[3]]; c = String(c || "#a78bfa").replace("#", ""); if (c.length === 3) c = c.split("").map((x) => x + x).join(""); const n = parseInt(c, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const rgb = (a) => `rgb(${a.map((x) => Math.round(Math.max(0, Math.min(255, x)))).join(",")})`;
  const mez = (a, b, t) => rgb(hex(a).map((x, i) => x + (hex(b)[i] - x) * t));
  const osc = (c, t) => mez(c, "#000000", t), cla = (c, t) => mez(c, "#ffffff", t);

  // ── El plano: 8 cuartos (7 salones + el próximo proyecto), pasillo con sala y pizarra ──
  const CUARTOS = [
    { id: "mensajeria", titulo: "Mensajería", x0: 1, x1: 9, y0: 1, y1: 8, cx: 5, tipo: "mensajes" },
    { id: "jelcom", titulo: "Jelcom Envíos", x0: 11, x1: 19, y0: 1, y1: 8, cx: 15, tipo: "servidores" },
    { id: "emilia", titulo: "Despacho de Emilia", x0: 21, x1: 31, y0: 1, y1: 8, cx: 26, tipo: "despacho" },
    { id: "any", titulo: "Any · C. comercial", x0: 33, x1: 42, y0: 1, y1: 8, cx: 37, tipo: "recepcion" },
    { id: "codigo", titulo: "Código e IA", x0: 1, x1: 9, y0: 17, y1: 24, cx: 5, tipo: "codigo" },
    { id: "pc", titulo: "PC", x0: 11, x1: 19, y0: 17, y1: 24, cx: 15, tipo: "taller" },
    { id: "web", titulo: "Web", x0: 21, x1: 30, y0: 17, y1: 24, cx: 25, tipo: "biblioteca" },
    { id: "nuevo", titulo: "Próximo proyecto", x0: 32, x1: 42, y0: 17, y1: 24, cx: 37, tipo: "vacio" },
  ];
  for (const c of CUARTOS) { c.seat = { x: c.cx, y: c.y0 + 2 }; c.puerta = { x: c.cx + 2, y: c.y0 === 1 ? 9 : 16 }; }
  const SALA = { x0: 1, x1: 13, y0: 10, y1: 15 }, PIZARRA = { x0: 31, x1: 42, y0: 10, y1: 15 };
  const SOFA = [{ x: 3, y: 13 }, { x: 5, y: 13 }, { x: 9, y: 11 }, { x: 11, y: 13 }, { x: 7, y: 14 }];

  const G = Array.from({ length: H }, () => Array(W).fill(1));
  const Z = Array.from({ length: H }, () => Array(W).fill(null));
  const piso = (x0, y0, x1, y1, z) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { G[y][x] = 0; Z[y][x] = z; } };
  const mueble = (x0, y0, x1 = x0, y1 = y0) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (G[y][x] === 0) G[y][x] = 2; };
  for (const c of CUARTOS) { piso(c.x0, c.y0, c.x1, c.y1, c.id); G[c.puerta.y][c.puerta.x] = 0; Z[c.puerta.y][c.puerta.x] = c.id; }
  piso(1, 10, 42, 15, "pasillo"); piso(SALA.x0, SALA.y0, SALA.x1, SALA.y1, "sala"); piso(PIZARRA.x0, PIZARRA.y0, PIZARRA.x1, PIZARRA.y1, "pizarra");
  const DECOR = [];
  const pon = (tipo, x, y, w = 1, h = 1, cuarto = null, bloquea = true) => { DECOR.push({ tipo, x, y, w, h, cuarto }); if (bloquea) mueble(x, y, x + w - 1, y + h - 1); };
  for (const c of CUARTOS) {
    const y0 = c.y0, L = c.x0, R = c.x1, abajo = c.y1;
    if (c.tipo !== "vacio") pon("escritorio", c.cx - 1, c.seat.y + 1, 3, 1, c);
    if (c.tipo === "recepcion") { pon("calendario", L, y0, 2, 1, c); pon("casillero", R - 2, y0, 3, 1, c); pon("planta", L, abajo); pon("reloj", L + 3, y0, 1, 1, c); pon("sillon", R - 1, abajo - 1, 2, 1, c); }
    if (c.tipo === "mensajes") { pon("cartelera", L, y0, 3, 1, c); pon("sobres", R - 1, y0, 2, 1, c); pon("telefono", L, abajo - 1, 1, 1, c); pon("planta", R, abajo); pon("puf", L + 2, abajo, 1, 1, c); }
    if (c.tipo === "despacho") { pon("libreria", L, y0, 3, 1, c); pon("ventana", L + 4, y0, 3, 1, c); pon("libreria", R - 2, y0, 3, 1, c); pon("alfombra", c.cx - 2, c.seat.y + 3, 5, 3, c, false); pon("te", R - 1, abajo - 1, 1, 1, c); pon("sillon", R - 1, abajo, 2, 1, c); pon("planta", L, abajo); pon("planta", L, abajo - 1); }
    if (c.tipo === "biblioteca") { for (let x = L; x <= R - 1; x += 3) pon("libreria", x, y0, Math.min(3, R - x), 1, c); pon("globo", L, abajo - 1, 1, 1, c); pon("mesa_lectura", R - 2, abajo - 1, 3, 1, c); }
    if (c.tipo === "codigo") { pon("pizarra", L, y0, 4, 1, c); pon("rack", R, y0, 1, 2, c); pon("cafe_taza", R, abajo, 1, 1, c); pon("planta", L, abajo); pon("monitores", L + 1, abajo - 1, 2, 1, c); }
    if (c.tipo === "taller") { pon("banco", L, y0, 3, 1, c); pon("herramientas", R - 2, y0, 3, 1, c); pon("cajas", L, abajo - 1, 2, 2, c); pon("monitores", R - 2, abajo - 1, 2, 1, c); }
    if (c.tipo === "servidores") { for (let x = L; x <= R; x += 3) pon("rack", x, y0, 2, 1, c); pon("rack", L, abajo - 1, 2, 2, c); pon("consola", R - 2, abajo, 3, 1, c); }
    if (c.tipo === "vacio") { pon("mas", c.cx - 2, c.y0 + 2, 5, 4, c, false); pon("cajas", L, abajo - 1, 2, 2, c); pon("planta", R, abajo); }
  }
  pon("sofa", 2, 14, 4, 1); pon("mesita", 3, 12, 2, 1); pon("sofa", 9, 14, 3, 1); pon("cafetera", 1, 10); pon("planta", 13, 10); pon("planta", 1, 15); pon("dispensador", 6, 10);
  pon("marcador", 17, 10, 10, 1); pon("planta", 16, 10); pon("planta", 27, 10);
  pon("pizarra", 33, 10, 8, 1); pon("planta", 42, 10); pon("planta", 31, 15); pon("puf", 35, 13); pon("puf", 38, 13);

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


  const COLOR = { emilia: "#a78bfa", mensajeria: "#38bdf8", jelcom: "#f59e0b", any: "#f472b6", codigo: "#34d399", pc: "#94a3b8", web: "#60a5fa", nuevo: "#4b5563" };
  const colorDe = (id) => (D()?.salones || []).find((s) => s.id === id)?.color || COLOR[id] || "#a78bfa";

  function pintarFondo() {
    const f = document.createElement("canvas"); f.width = PW; f.height = PH; const g = f.getContext("2d");
    const BASE = "#17121f";
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const X = x * T, Y = y * T;
      if (G[y][x] === 1) {
        g.fillStyle = "#0b0810"; g.fillRect(X, Y, T, T);
        const debajo = Z[y + 1]?.[x]; const c = CUARTOS.find((q) => q.id === debajo);
        if (y < H - 1 && G[y + 1]?.[x] !== 1) { g.fillStyle = "#241c33"; g.fillRect(X, Y + 8, T, 8); g.fillStyle = c ? colorDe(c.id) : "#3b2f52"; g.fillRect(X, Y + 13, T, 2); }
        continue;
      }
      const z = Z[y][x]; const c = CUARTOS.find((q) => q.id === z);
      let col = c ? mez(BASE, colorDe(c.id), c.id === "nuevo" ? 0.08 : 0.22) : z === "sala" ? mez(BASE, "#f59e0b", 0.12) : z === "pizarra" ? mez(BASE, "#a78bfa", 0.14) : "#1f1a2b";
      if ((x + y) % 2) col = cla(col, 0.03);
      g.fillStyle = col; g.fillRect(X, Y, T, T);
      g.fillStyle = "rgba(0,0,0,.10)"; g.fillRect(X, Y + T - 1, T, 1); g.fillRect(X + T - 1, Y, 1, T);
    }
    for (const c of CUARTOS) { const col = colorDe(c.id), y = (c.y0 === 1 ? 0 : 16) * T; g.fillStyle = osc(col, 0.55); g.fillRect(c.x0 * T + 4, y + 1, Math.min((c.x1 - c.x0 + 1) * T - 8, 150), 7); }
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
      case "mas": r(2, 0, w - 4, h, "rgba(167,139,250,.10)"); r(w / 2 - 1, 3, 2, h - 6, "#a78bfa"); r(4, h / 2 - 1, w - 8, 2, "#a78bfa"); break;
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


  // ── Emilia (la única) ──
  const centro = (t) => ({ x: t.x * T + T / 2, y: t.y * T + T - 2 });
  const tileDe = (p) => ({ x: Math.floor(p.x / T), y: Math.floor((p.y - 1) / T) });
  const DESPACHO = CUARTOS.find((c) => c.id === "emilia");
  const E = { a: { id: "emilia", nombre: "Emilia", color: "#a78bfa" }, cuarto: DESPACHO, ruta: [], dir: 0, paso: 0, prox: Date.now() + 3000, prev: null, ...centro(DESPACHO.seat) };
  function irA(p, ...destinos) {
    p.ruta = []; let desde = tileDe(p);
    for (const d of destinos) { const c = camino(desde, d); if (!c.length && (desde.x !== d.x || desde.y !== d.y)) continue; p.ruta.push(...c); desde = d; }
    p.destino = destinos.at(-1);
  }
  function sincronizar() {
    const em = D()?.emilia; if (!em) return;
    const est = em.estado || "libre", sal = em.salon || "emilia";
    const firma = `${est}|${sal}`;
    if (firma !== E.prev) {
      const c = CUARTOS.find((q) => q.id === sal) || DESPACHO;
      if (est === "trabajando" || est === "esperando") { E.cuarto = c; irA(E, c.seat); }
      else { E.cuarto = DESPACHO; irA(E, DESPACHO.seat); E.prox = Date.now() + 8000; }
      E.prev = firma; E.desde = Date.now();
    }
    E.estado = est; E.actividad = em.actividad;
  }
  function pasear(ahora) {
    if (E.estado !== "libre" || E.ruta.length || ahora < E.prox) return;
    const r = Math.random();
    const d = r < 0.5 ? DESPACHO.seat : r < 0.75 ? azar(libres("emilia")) : r < 0.9 ? azar(SOFA) : azar(libres("pizarra"));
    if (d && G[d.y][d.x] === 0) irA(E, d);
    E.prox = ahora + 9000 + Math.random() * 14000;
  }
  function mover(p, dt) {
    if (!p.ruta.length) { p.paso = 0; return; }
    const sig = centro(p.ruta[0]), dx = sig.x - p.x, dy = sig.y - p.y, dist = Math.hypot(dx, dy), v = 56 * dt;
    p.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 3 : 2) : dy > 0 ? 0 : 1;
    if (dist <= v) { p.x = sig.x; p.y = sig.y; p.ruta.shift(); } else { p.x += dx / dist * v; p.y += dy / dist * v; }
    p.paso = Math.floor(Date.now() / 160) % 2 + 1;
  }

  function globo(g, x, y, texto, borde, fondoC = "rgba(10,14,22,.92)") {
    g.font = "6px monospace"; const w = Math.min(g.measureText(texto).width + 8, 150);
    const bx = Math.round(Math.max(2, Math.min(PW - w - 2, x - w / 2))), by = Math.round(y - 12);
    g.fillStyle = fondoC; g.fillRect(bx, by, w, 10); g.fillStyle = borde; g.fillRect(bx, by, w, 1); g.fillRect(bx, by + 9, w, 1); g.fillRect(bx, by, 1, 10); g.fillRect(bx + w - 1, by, 1, 10);
    g.fillRect(Math.round(x) - 1, by + 10, 2, 2);
    g.fillStyle = "#e6f1ff"; g.textBaseline = "top"; let t = texto; while (g.measureText(t).width > w - 8 && t.length > 3) t = t.slice(0, -2) + "…"; g.fillText(t, bx + 4, by + 2);
  }

  const LUZ = { ok: "#22c55e", falta: "#f59e0b", error: "#ef4444", sin_probar: "#64748b" };
  function cuadro() {
    const ahora = Date.now(), V = D();
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.imageSmoothingEnabled = false;
    ctx.drawImage(fondo, 0, 0);
    for (const d of DECOR) if (d.tipo === "rack") for (let y = -4; y < d.h * T - 2; y += 4) for (let x = 4; x < d.w * T - 4; x += 3) { const on = ((x * 7 + y * 13 + (ahora / 400 | 0) + d.x) % 5) > 1; ctx.fillStyle = on ? ((x + y) % 2 ? "#22c55e" : "#fbbf24") : "#0f172a"; ctx.fillRect(d.x * T + x, d.y * T + y, 1, 1); }
    // Placas: nombre del salón + luz de sus conexiones; brillo si está trabajando ahí
    ctx.textBaseline = "top";
    for (const c of CUARTOS) {
      const s = (V?.salones || []).find((x) => x.id === c.id), y = (c.y0 === 1 ? 0 : 16) * T;
      ctx.font = "bold 5.5px monospace"; ctx.fillStyle = cla(colorDe(c.id), 0.6); ctx.fillText(c.titulo.toUpperCase(), c.x0 * T + 7, y + 1.8);
      if (s) { const tx = c.x0 * T + 9 + ctx.measureText(c.titulo.toUpperCase()).width; ctx.fillStyle = LUZ[s.salud] || LUZ.sin_probar; ctx.fillRect(tx, y + 2.5, 3, 3); if (s.salud === "error" && Math.floor(ahora / 500) % 2) { ctx.fillStyle = "rgba(239,68,68,.35)"; ctx.fillRect(tx - 1, y + 1.5, 5, 5); } }
      if (s?.trabajando) { ctx.strokeStyle = cla(colorDe(c.id), 0.2 + 0.2 * Math.sin(ahora / 300)); ctx.lineWidth = 1; ctx.strokeRect(c.x0 * T + 0.5, c.y0 * T + 0.5, (c.x1 - c.x0 + 1) * T - 1, (c.y1 - c.y0 + 1) * T - 1); }
      if (c.id === "nuevo") { ctx.font = "5px monospace"; ctx.fillStyle = "#6b7280"; ctx.fillText("un salón por proyecto nuevo", c.x0 * T + 14, (c.y0 + 7) * T); }
    }
    // Marcador del día
    const R = V?.resumen;
    if (R) {
      const X = 17 * T, Y = 10 * T - 11;
      ctx.fillStyle = "#a99cc6"; ctx.font = "bold 5px monospace"; ctx.fillText("MARCADOR DE HOY", X, Y + 1);
      const pct = R.exitoHoy == null ? "—" : `${R.exitoHoy}%`;
      ctx.font = "bold 13px monospace"; ctx.fillStyle = R.exitoHoy == null ? "#64748b" : R.exitoHoy >= 85 ? "#fbbf24" : R.exitoHoy >= 60 ? "#fb923c" : "#f87171"; ctx.fillText(pct, X, Y + 8);
      ctx.font = "6px monospace"; ctx.fillStyle = "#ece7f5"; ctx.fillText(`${R.tareasHoy} tareas`, X + 62, Y + 3); ctx.fillText(`$${Number(R.gastoHoy || 0).toFixed(2)} hoy`, X + 62, Y + 11);
      ctx.fillStyle = V.emilia?.estado === "libre" ? "#64748b" : "#c4b5fd"; ctx.fillText(V.emilia?.estado === "trabajando" ? "trabajando" : V.emilia?.estado === "esperando" ? "espera tu OK" : "libre", X + 118, Y + 3);
    }
    // Pizarra de lecciones
    ctx.font = "bold 5px monospace"; ctx.fillStyle = "#4c1d95"; ctx.fillText(`LECCIONES APRENDIDAS: ${V?.lecciones ?? "—"}`, 33 * T + 6, 10 * T - 5);
    // Monitor del puesto donde trabaja
    for (const c of CUARTOS) { if (c.tipo === "vacio") continue; const s = c.seat, on = E.cuarto === c && E.estado !== "libre"; ctx.fillStyle = on ? (Math.floor(ahora / 500) % 2 ? cla(colorDe(c.id), 0.2) : colorDe(c.id)) : "#1f1a2b"; ctx.fillRect(s.x * T + T / 2 - 5, (s.y + 1) * T - 1, 10, 5); }
    // Emilia
    const quieto = !E.ruta.length, sentado = quieto && E.estado !== "libre" && E.destino && tileDe(E).x === E.destino.x && tileDe(E).y === E.destino.y;
    sprite(ctx, E.x, E.y, { ...E.a, cuarto: { id: "emilia" } }, sentado ? 0 : E.dir, E.paso, sentado, false);
    ctx.font = "bold 5px monospace"; const nw = ctx.measureText("Emilia").width;
    ctx.fillStyle = "rgba(5,3,9,.7)"; ctx.fillRect(Math.round(E.x - nw / 2 - 2), Math.round(E.y + 1), nw + 4, 6);
    ctx.fillStyle = "#ddd6fe"; ctx.fillText("Emilia", Math.round(E.x - nw / 2), Math.round(E.y + 1.5));
    const top = E.y - 19 * S + (sentado ? 2 * S : 0), bote = Math.sin(ahora / 250) * 1.2;
    if (E.estado === "esperando") globo(ctx, E.x, top + bote, "✋ espera tu OK", "#fbbf24");
    else if (E.estado === "trabajando" && quieto) globo(ctx, E.x, top, E.actividad || "trabajando…", colorDe(E.cuarto.id));
    else if (E.estado === "libre" && quieto && ahora - (E.desde || 0) > 90_000) { ctx.fillStyle = "#a99cc6"; ctx.font = "bold 6px monospace"; const z = Math.floor(ahora / 600) % 3; ctx.fillText("z".repeat(z + 1), E.x + 4, top - 2 - z); }
    if (window.vozEstado && window.vozEstado() === "hablando") { ctx.fillStyle = "#c4b5fd"; for (let i = 0; i < 3; i++) { const h = 2 + Math.abs(Math.sin(ahora / 120 + i)) * 4; ctx.fillRect(E.x + 9 + i * 3, top + 8 - h, 2, h); } }
    // Hover
    if (hover) {
      if (hover === "emilia-p") { ctx.strokeStyle = "#ddd6fe"; ctx.strokeRect(Math.round(E.x - 11) + 0.5, Math.round(E.y - 28) + 0.5, 22, 30); }
      else { const c = CUARTOS.find((q) => q.id === hover); if (c) { ctx.strokeStyle = cla(colorDe(c.id), 0.35); ctx.lineWidth = 1; ctx.strokeRect(c.x0 * T + 1.5, c.y0 * T + 1.5, (c.x1 - c.x0 + 1) * T - 3, (c.y1 - c.y0 + 1) * T - 3); } }
    }
  }

  let ultimo = performance.now(), ultSync = 0;
  function bucle(t) {
    requestAnimationFrame(bucle);
    if (!visible || document.hidden || !D()) return;
    if (t - ultimo < 33) return;
    const dt = Math.min(0.1, (t - ultimo) / 1000); ultimo = t;
    const firma = (D().salones || []).map((s) => s.id + s.color).join("|");
    if (!fondo || firma !== firmaFondo) { firmaFondo = firma; fondo = pintarFondo(); }
    if (t - ultSync > 800) { ultSync = t; sincronizar(); }
    pasear(Date.now()); mover(E, dt);
    cuadro();
  }
  function medir() {
    const dpr = window.devicePixelRatio || 1, ancho = Math.max(320, cv.parentElement.clientWidth);
    k = Math.max(2, Math.ceil(ancho * dpr / PW)) || 2;
    cv.width = PW * k; cv.height = PH * k;
  }
  addEventListener("resize", medir); medir();
  requestAnimationFrame(bucle);
  window.oficinaVisible = (v) => { visible = v; if (v) medir(); };

  const aMundo = (ev) => { const b = cv.getBoundingClientRect(); return { x: (ev.clientX - b.left) / b.width * PW, y: (ev.clientY - b.top) / b.height * PH }; };
  function que(m) {
    if (Math.hypot(m.x - E.x, m.y - (E.y - 12)) < 14) return "emilia-p";
    const t = { x: Math.floor(m.x / T), y: Math.floor(m.y / T) }, z = Z[t.y]?.[t.x] || (t.y === 0 || t.y === 16 ? Z[t.y + 1]?.[t.x] : null);
    return CUARTOS.some((q) => q.id === z) ? z : null;
  }
  const tip = document.getElementById("mapa-tip");
  cv.addEventListener("mousemove", (ev) => {
    hover = que(aMundo(ev)); cv.style.cursor = hover ? "pointer" : "default";
    if (!tip) return;
    if (!hover) { tip.hidden = true; return; }
    const V = D(), s = (V?.salones || []).find((x) => x.id === hover);
    const txt = hover === "emilia-p" ? `<b>Emilia</b><br>${V?.emilia?.estado === "libre" ? "libre" : V?.emilia?.actividad || V?.emilia?.estado || ""}${V?.emilia?.animo ? `<br><i>${V.emilia.animo}</i>` : ""}`
      : hover === "nuevo" ? "<b>Próximo proyecto</b><br>Cada trabajo nuevo será un salón aquí." : s ? `<b>${s.nombre}</b><br>${s.descripcion}<br><span class="luz ${s.salud}"></span> conexiones: ${({ ok: "bien", falta: "falta algo", error: "con fallas", sin_probar: "sin probar" })[s.salud] || s.salud}${s.trabajando ? "<br>⚡ trabajando aquí ahora" : ""}<br><small>clic para abrir</small>` : "";
    tip.innerHTML = txt; tip.hidden = !txt;
    const b = cv.getBoundingClientRect(); tip.style.left = `${Math.min(b.width - 260, ev.clientX - b.left + 14)}px`; tip.style.top = `${ev.clientY - b.top + 14}px`;
  });
  cv.addEventListener("mouseleave", () => { hover = null; if (tip) tip.hidden = true; });
  cv.addEventListener("click", (ev) => { const q = que(aMundo(ev)); if (q === "emilia-p") window.abrirEmilia?.(); else if (q && q !== "nuevo") window.abrirSalon?.(q); else if (q === "nuevo") window.abrirNuevo?.(); });

  // Retrato de Emilia en otros lienzos (carpetas del cerebro, chat): window.pintarEmilia(canvas, escala)
  window.pintarEmilia = (lienzo, esc = 4, dir = 0) => {
    const g = lienzo.getContext("2d"); g.imageSmoothingEnabled = false; g.clearRect(0, 0, lienzo.width, lienzo.height);
    g.save(); g.scale(esc / S, esc / S);
    sprite(g, lienzo.width / (esc / S) / 2, lienzo.height / (esc / S) - 2, { id: "emilia", nombre: "Emilia", color: "#a78bfa", cuarto: { id: "emilia" } }, dir, 0, false, false);
    g.restore();
  };
})();
