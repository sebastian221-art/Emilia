// ARCHIVO: src/motor/manuales.ts
// ─────────────────────────────────────────────────────────────────────────────
//  MANUALES DE PROYECTO — proyectos/<nombre>/manual.md + proyecto.json
//  Cada proyecto que Emilia maneja tiene su manual (cómo se trabaja, qué hace sola, qué con OK, qué nunca).
//  Los escriben los chats de Claude con Sebastián (mismo formato) y Emilia los sigue al pie de la letra.
//  · Si el pedido nombra un proyecto, las REGLAS del manual entran al prompt (corto, siempre).
//  · El resto (pasos del día a día, fallas típicas…) lo lee con proyecto_manual cuando lo necesita.
// ─────────────────────────────────────────────────────────────────────────────
import fs from "node:fs";
import path from "node:path";

export interface ProyectoCfg {
  nombre: string; alias?: string[]; titulo?: string; ruta_pc?: string; rama?: string; repo?: string;
  cmd_test?: string; fallas_conocidas?: string[]; notas?: string; cada_min?: number;
  railway?: { proyecto?: string; servicios?: string[] };
  salud?: { nombre: string; url: string; esperado?: string; critico?: boolean; latencia_max_ms?: number }[];
}

const RAIZ = path.resolve(process.env.PROYECTOS_DIR || "proyectos");
let cache: { t: number; xs: { cfg: ProyectoCfg; manual: string }[] } = { t: 0, xs: [] };

export function proyectosConManual(): { cfg: ProyectoCfg; manual: string }[] {
  if (Date.now() - cache.t < 60_000) return cache.xs;
  const xs: { cfg: ProyectoCfg; manual: string }[] = [];
  try {
    for (const d of fs.readdirSync(RAIZ, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      try {
        const cfg = JSON.parse(fs.readFileSync(path.join(RAIZ, d.name, "proyecto.json"), "utf8"));
        const manual = fs.existsSync(path.join(RAIZ, d.name, "manual.md")) ? fs.readFileSync(path.join(RAIZ, d.name, "manual.md"), "utf8") : "";
        xs.push({ cfg: { nombre: d.name, ...cfg }, manual });
      } catch { /* proyecto.json roto: se ignora */ }
    }
  } catch { /* no hay carpeta */ }
  cache = { t: Date.now(), xs };
  return xs;
}

/** Secciones del manual por título (## y ###). */
export function secciones(md: string): { titulo: string; nivel: number; texto: string }[] {
  const out: { titulo: string; nivel: number; texto: string }[] = [];
  let cur: { titulo: string; nivel: number; lineas: string[] } | null = null;
  for (const l of md.split(/\r?\n/)) {
    const m = l.match(/^(#{2,3})\s+(.*)$/);
    if (m) { if (cur) out.push({ titulo: cur.titulo, nivel: cur.nivel, texto: cur.lineas.join("\n").trim() }); cur = { titulo: m[2].trim(), nivel: m[1].length, lineas: [] }; }
    else if (cur) cur.lineas.push(l);
  }
  if (cur) out.push({ titulo: cur.titulo, nivel: cur.nivel, texto: cur.lineas.join("\n").trim() });
  return out;
}

const sinTilde = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function proyectoDelPedido(pedido: string): { cfg: ProyectoCfg; manual: string } | null {
  const x = ` ${sinTilde(pedido)} `;
  for (const p of proyectosConManual()) {
    const alias = [p.cfg.nombre, ...(p.cfg.alias || [])].map(sinTilde);
    if (alias.some((a) => new RegExp(`[^a-z0-9]${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^a-z0-9]`).test(x))) return p;
  }
  return null;
}

/** Lo que va SIEMPRE al prompt cuando el pedido es de ese proyecto: reglas, permisos y decisiones. */
export function bloqueManual(pedido: string): string {
  const p = proyectoDelPedido(pedido);
  if (!p?.manual) return "";
  const claves = /^(4\.|5\.|6\.|7\.)|reglas que nunca|decisiones de/i;
  const xs = secciones(p.manual).filter((s) => claves.test(s.titulo));
  const indice = secciones(p.manual).filter((s) => s.nivel === 3 && !claves.test(s.titulo)).map((s) => s.titulo).join(" · ");
  const cuerpo = xs.map((s) => `### ${s.titulo}\n${s.texto}`).join("\n\n").slice(0, 7000);
  return `MANUAL DEL PROYECTO «${p.cfg.nombre}» (${p.cfg.titulo || ""}). Esto manda sobre cualquier otra costumbre tuya en este proyecto:\n${cuerpo}\n\nPara el paso a paso de una tarea (${indice.slice(0, 900)}), llama proyecto_manual(proyecto: "${p.cfg.nombre}", tema: "<tarea>") ANTES de hacerla.`;
}

/** Busca en el manual: secciones cuyo título o texto calzan con el tema. */
export function leerManual(nombre: string, tema?: string): string | null {
  const p = proyectosConManual().find((x) => x.cfg.nombre === nombre || (x.cfg.alias || []).map(sinTilde).includes(sinTilde(nombre)));
  if (!p) return null;
  const ss = secciones(p.manual);
  if (!tema) return `Manual de ${p.cfg.nombre}. Secciones:\n${ss.map((s) => `${s.nivel === 3 ? "  · " : "• "}${s.titulo}`).join("\n")}\n(Pide una con tema: "...")`;
  const pal = sinTilde(tema).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 2);
  const punt = ss.map((s) => { const t = sinTilde(s.titulo), c = sinTilde(s.texto); return { s, n: pal.reduce((a, w) => a + (t.includes(w) ? 3 : 0) + (c.includes(w) ? 1 : 0), 0) }; })
    .filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 3);
  if (!punt.length) return `No encontré «${tema}» en el manual de ${p.cfg.nombre}. Secciones: ${ss.map((s) => s.titulo).join(" · ")}`;
  return punt.map(({ s }) => `### ${s.titulo}\n${s.texto}`).join("\n\n").slice(0, 9000);
}

const ultimoPorConv = new Map<string, { nombre: string; t: number }>();
/** Como bloqueManual, pero recuerda el proyecto de la conversación: «sí, hazlo» sigue siendo de Any. */
export function bloqueManualConversacion(pedido: string, convId?: string | null): string {
  const p = proyectoDelPedido(pedido);
  if (p && convId) ultimoPorConv.set(convId, { nombre: p.cfg.nombre, t: Date.now() });
  if (p) return bloqueManual(pedido);
  const u = convId ? ultimoPorConv.get(convId) : undefined;
  if (u && Date.now() - u.t < 30 * 60_000) { u.t = Date.now(); return bloqueManual(` ${u.nombre} `); }
  return "";
}
