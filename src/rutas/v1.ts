// ARCHIVO: src/rutas/v1.ts
// ─────────────────────────────────────────────────────────────────────────────
//  API DEL PANEL DE EMILIA V1 (/emilia): oficina por salones, actividad (ahora,
//  lo que hizo, logs), comentarios → lecciones, cerebro en carpetas, ajustes
//  (conexiones y llaves) y el examen real. Todo de solo lectura salvo lo que
//  dice POST.
// ─────────────────────────────────────────────────────────────────────────────
import { Router } from "express";
import fs from "node:fs";
import path from "node:path";
import { query } from "../db/cliente.js";
import { SALONES, salon as salonPorId, salonDe, salonesPara, NUCLEO_V1 } from "../motor/salones.js";
import { registro } from "../registro/registro.js";

export const rutasV1 = Router();
const r = rutasV1;
const envolver = (f: (req: any, res: any) => Promise<any>) => async (req: any, res: any) => {
  try { const x = await f(req, res); if (x !== undefined && !res.headersSent) res.json(x); }
  catch (e: any) { if (!res.headersSent) res.status(500).json({ error: String(e?.message || e) }); }
};

async function emilia(): Promise<{ id: string; nombre: string }> {
  const [a] = await query<any>(`SELECT id, nombre FROM agentes WHERE es_administrador ORDER BY creado_en LIMIT 1`);
  if (!a) throw new Error("Emilia no existe (npm run actualizar).");
  return a;
}

/** El pedido de una tarea vieja (antes de guardar «pedido»): el mensaje del jefe justo antes de que empezara. */
const PEDIDO_SQL = `COALESCE(e.pedido, (SELECT m.contenido FROM mensajes m WHERE m.conversacion_id = e.conversacion_id AND m.rol = 'usuario' AND m.creado_en <= e.inicio + interval '5 seconds' ORDER BY m.creado_en DESC LIMIT 1))`;
const TOOLS_SQL = `(SELECT array_agg(DISTINCT split_part(regexp_replace(p.detalle, '^\\[SIMULADO\\]\\s*(\\[pediría tu OK\\]\\s*)?', ''), '(', 1)) FROM pasos p WHERE p.ejecucion_id = e.id AND p.tipo = 'tool')`;

function salonesDeFila(f: any): string[] {
  const xs = new Set<string>((f.salones || []).filter(Boolean));
  for (const t of f.tools || []) { const s = salonDe(String(t).trim()); if (s && s !== "nucleo") xs.add(s); }
  if (!xs.size) for (const s of salonesPara(f.pedido || "")) xs.add(s);
  return [...xs];
}
const corto = (t: any, n = 300) => { const s = String(t ?? ""); return s.length > n ? s.slice(0, n) + "…" : s; };

// ═══════════════════════════ ESTADO (oficina) ═══════════════════════════
// El panel pregunta cada pocos segundos: una sola consulta a la vez y caché de 3 s.
let cacheEstado: { t: number; v: any } | null = null, calculando: Promise<any> | null = null;
r.get("/api/v1/estado", envolver(async () => {
  if (cacheEstado && Date.now() - cacheEstado.t < 3000) return cacheEstado.v;
  if (!calculando) calculando = calcularEstado().then((v) => { cacheEstado = { t: Date.now(), v }; return v; }).finally(() => { calculando = null; });
  return calculando;
}));
async function calcularEstado() {
  const em = await emilia();
  const enCurso = await query<any>(`SELECT e.id, e.estado, e.inicio, ${PEDIDO_SQL} AS pedido, e.salones, ${TOOLS_SQL} AS tools,
      (SELECT p.detalle FROM pasos p WHERE p.ejecucion_id = e.id AND p.tipo IN ('tool','verificacion','aprobacion') ORDER BY p.creado_en DESC LIMIT 1) AS ultimo
    FROM ejecuciones e WHERE e.agente_id = $1 AND e.estado IN ('en_curso','esperando_aprobacion') AND e.inicio > now() - interval '3 hours' ORDER BY e.inicio DESC LIMIT 5`, [em.id]);
  const [hoy] = await query<any>(`SELECT count(*)::int AS tareas, count(*) FILTER (WHERE estado='completada')::int AS bien, count(*) FILTER (WHERE estado='fallida')::int AS mal
    FROM ejecuciones WHERE agente_id = $1 AND inicio >= date_trunc('day', now() AT TIME ZONE 'America/Bogota') AT TIME ZONE 'America/Bogota'`, [em.id]);
  const { gastoHoy } = await import("../seguridad/gasto.js");
  const gasto = await gastoHoy().catch(() => 0);
  let animo = ""; try { const A = await import("../motor/alma.js"); animo = A.describirEstado(await A.leerEstado()); } catch { /* sin alma */ }
  const actual = enCurso[0];
  const salonActual = actual ? salonesDeFila(actual)[0] || "emilia" : null;
  const conex = await estadoConexionesCache();
  const [lec] = await query<any>(`SELECT count(*)::int AS n FROM lecciones WHERE activa`).catch(() => [{ n: 0 }] as any[]);
  return {
    lecciones: lec?.n ?? 0,
    emilia: { id: em.id, nombre: em.nombre, estado: actual ? (actual.estado === "esperando_aprobacion" ? "esperando" : "trabajando") : "libre", salon: salonActual, actividad: actual ? corto(String(actual.ultimo || actual.pedido || "").replace(/\s+/g, " "), 80) : null, animo },
    resumen: { tareasHoy: hoy?.tareas || 0, exitoHoy: hoy?.tareas ? Math.round((hoy.bien / Math.max(1, hoy.bien + hoy.mal)) * 100) : null, gastoHoy: gasto },
    salones: SALONES.map((s) => ({ id: s.id, nombre: s.nombre, color: s.color, descripcion: s.descripcion, salud: saludSalon(s.id, conex), trabajando: enCurso.some((x) => salonesDeFila(x).includes(s.id)) })),
  };
}

// ═══════════════════════════ SALONES ═══════════════════════════
function infoTool(nombre: string) {
  const t: any = registro.tool(nombre) || registro.skill(nombre) || registro.flujo(nombre);
  if (!t) return null;
  const tipo = registro.tool(nombre) ? "herramienta" : registro.skill(nombre) ? "skill" : "flujo";
  return { nombre, tipo, descripcion: corto(t.descripcion || "", 260), riesgo: t.riesgo || null, pideOk: !!t.requiereAprobacion };
}
r.get("/api/v1/salones/:id", envolver(async (req) => {
  const s = salonPorId(req.params.id);
  if (!s) throw new Error("No existe ese salón.");
  const em = await emilia();
  const herramientas = s.tools.map(infoTool).filter(Boolean);
  const tareas = await query<any>(`SELECT e.id, e.estado, e.inicio, e.fin, ${PEDIDO_SQL} AS pedido, left(e.respuesta, 240) AS respuesta, e.salones, ${TOOLS_SQL} AS tools
    FROM ejecuciones e WHERE e.agente_id = $1 AND e.inicio > now() - interval '14 days' AND e.origen <> 'evaluacion' ORDER BY e.inicio DESC LIMIT 120`, [em.id]);
  const suyas = tareas.filter((t) => salonesDeFila(t).includes(s.id));
  const { listarLecciones } = await import("../motor/lecciones.js");
  const conex = await estadoConexionesCache();
  // Conocimiento: carpetas del cerebro que se llaman como el salón o sus proyectos.
  const carpetas = await query<any>(`SELECT e.slug, e.nombre, (SELECT count(*)::int FROM bib_nodos n WHERE n.espacio = e.slug AND n.borrado_en IS NULL) AS nodos FROM bib_espacios e
    WHERE e.slug <> 'emilia' AND (e.slug ILIKE $1 OR e.nombre ILIKE $1 OR e.slug ILIKE $2)`, [`%${s.id}%`, s.id === "jelcom" ? "%envios%" : s.id === "codigo" ? "proyecto:%" : s.id === "emilia" ? "personal" : `%${s.id}%`]).catch(() => [] as any[]);
  return {
    ...s, claves: undefined,
    conexiones: s.conexiones.map((c) => ({ ...c, ...conexionDe(c, conex) })),
    herramientas, lecciones: (await listarLecciones(s.id)).slice(0, 50), carpetas,
    tareas: suyas.slice(0, 25).map((t) => ({ id: t.id, estado: t.estado, inicio: t.inicio, pedido: corto(t.pedido, 160), respuesta: corto(t.respuesta, 160) })),
    stats: { semana: suyas.filter((t) => Date.now() - +new Date(t.inicio) < 7 * 864e5).length, fallas: suyas.filter((t) => t.estado === "fallida").length, total: suyas.length },
  };
}));
r.get("/api/v1/salones", envolver(async () => {
  const conex = await estadoConexionesCache();
  return SALONES.map((s) => ({ id: s.id, nombre: s.nombre, color: s.color, descripcion: s.descripcion, herramientas: s.tools.length, salud: saludSalon(s.id, conex) }));
}));

// ═══════════════════════════ ACTIVIDAD ═══════════════════════════
r.get("/api/v1/ahora", envolver(async () => {
  const em = await emilia();
  const xs = await query<any>(`SELECT e.id, e.estado, e.inicio, e.origen, ${PEDIDO_SQL} AS pedido, e.salones, ${TOOLS_SQL} AS tools FROM ejecuciones e
    WHERE e.agente_id = $1 AND e.estado IN ('en_curso','esperando_aprobacion') AND e.inicio > now() - interval '6 hours' ORDER BY e.inicio DESC LIMIT 10`, [em.id]);
  const out = [];
  for (const x of xs) {
    const pasos = await query<any>(`SELECT tipo, left(detalle, 400) AS detalle, creado_en FROM pasos WHERE ejecucion_id = $1 AND tipo <> 'pensamiento' ORDER BY creado_en DESC LIMIT 15`, [x.id]);
    out.push({ id: x.id, estado: x.estado, inicio: x.inicio, origen: x.origen, pedido: corto(x.pedido, 400), salones: salonesDeFila(x), pasos: pasos.reverse() });
  }
  const flujos = await query<any>(`SELECT id, nombre_flujo, estado, nodo_actual, inicio, despertar_en FROM flujo_ejecuciones WHERE estado IN ('en_curso','esperando','dormido','esperando_aprobacion') ORDER BY inicio DESC LIMIT 10`).catch(() => [] as any[]);
  return { tareas: out, flujos };
}));

r.get("/api/v1/hecho", envolver(async (req) => {
  const em = await emilia();
  const lim = Math.min(200, Number(req.query.limit) || 60);
  const q = String(req.query.q || "").trim();
  const xs = await query<any>(`SELECT * FROM (SELECT e.id, e.estado, e.inicio, e.fin, e.origen, e.tool_calls, ${PEDIDO_SQL} AS pedido, left(e.respuesta, 400) AS respuesta, e.salones, ${TOOLS_SQL} AS tools,
      (SELECT count(*)::int FROM comentarios c WHERE c.ejecucion_id = e.id) AS comentarios
    FROM ejecuciones e WHERE e.agente_id = $1 AND e.estado IN ('completada','fallida') AND e.origen <> 'evaluacion' ORDER BY e.inicio DESC LIMIT $2) t
    WHERE ($3 = '' OR t.pedido ILIKE '%' || $3 || '%' OR t.respuesta ILIKE '%' || $3 || '%')`, [em.id, q ? 300 : lim, q]);
  const salon = String(req.query.salon || "");
  return xs.map((x) => ({ id: x.id, estado: x.estado, inicio: x.inicio, fin: x.fin, ms: x.fin ? +new Date(x.fin) - +new Date(x.inicio) : null, origen: x.origen, pedido: corto(x.pedido, 300), respuesta: corto(x.respuesta, 300), herramientas: (x.tools || []).filter(Boolean), salones: salonesDeFila(x), comentarios: x.comentarios }))
    .filter((x) => !salon || x.salones.includes(salon)).slice(0, lim);
}));

r.get("/api/v1/tarea/:id", envolver(async (req) => {
  const { hechosDeTarea, salonDeHechos } = await import("../motor/lecciones.js");
  const h = await hechosDeTarea(req.params.id);
  if (!h) throw new Error("No existe esa tarea.");
  const pasos = await query<any>(`SELECT tipo, detalle, creado_en FROM pasos WHERE ejecucion_id = $1 ORDER BY creado_en`, [req.params.id]);
  const comentarios = await query<any>(`SELECT c.id, c.texto, c.creado_en, l.titulo AS leccion_titulo, l.leccion, l.salon FROM comentarios c LEFT JOIN lecciones l ON l.id = c.leccion_id WHERE c.ejecucion_id = $1 ORDER BY c.creado_en`, [req.params.id]);
  const [e] = await query<any>(`SELECT estado, inicio, fin, origen, contaminada FROM ejecuciones WHERE id = $1`, [req.params.id]);
  return { id: req.params.id, ...e, pedido: h.pedido, respuesta: h.respuesta, herramientas: h.tools, salon: salonDeHechos(h), pasos, comentarios };
}));

r.post("/api/v1/tarea/:id/comentar", envolver(async (req) => {
  const { aprenderDeComentario } = await import("../motor/lecciones.js");
  const x = await aprenderDeComentario({ ejecucionId: req.params.id, comentario: String(req.body?.texto || "") });
  if (!x.ok) throw new Error(x.error);
  return x;
}));

r.get("/api/v1/flujos", envolver(async () => {
  const xs = await query<any>(`SELECT f.id, f.nombre_flujo, f.estado, f.inicio, f.fin, f.error, f.nodo_actual, jsonb_array_length(f.log) AS pasos,
      (SELECT count(*)::int FROM comentarios c WHERE c.flujo_ejecucion_id = f.id) AS comentarios
    FROM flujo_ejecuciones f ORDER BY f.inicio DESC LIMIT 60`).catch(() => [] as any[]);
  return xs;
}));
r.get("/api/v1/flujo/:id", envolver(async (req) => {
  const [f] = await query<any>(`SELECT * FROM flujo_ejecuciones WHERE id = $1`, [req.params.id]);
  if (!f) throw new Error("No existe ese flujo.");
  const comentarios = await query<any>(`SELECT c.id, c.texto, c.creado_en, l.titulo AS leccion_titulo, l.leccion FROM comentarios c LEFT JOIN lecciones l ON l.id = c.leccion_id WHERE c.flujo_ejecucion_id = $1 ORDER BY c.creado_en`, [req.params.id]);
  return { ...f, comentarios };
}));
r.post("/api/v1/flujo/:id/comentar", envolver(async (req) => {
  const { aprenderDeComentario } = await import("../motor/lecciones.js");
  const x = await aprenderDeComentario({ flujoId: req.params.id, comentario: String(req.body?.texto || "") });
  if (!x.ok) throw new Error(x.error);
  return x;
}));

r.get("/api/v1/lecciones", envolver(async (req) => { const { listarLecciones } = await import("../motor/lecciones.js"); return listarLecciones(req.query.salon ? String(req.query.salon) : undefined); }));
r.post("/api/v1/lecciones/:id", envolver(async (req) => { const { cambiarLeccion } = await import("../motor/lecciones.js"); return cambiarLeccion(req.params.id, req.body || {}); }));

// ── Logs: los del día (vigía) y los que se importan ──
const LOGS = () => path.resolve(process.env.LOGS_DIR || "logs");
r.get("/api/v1/logs", envolver(async (req) => {
  const dir = LOGS(); if (!fs.existsSync(dir)) return { archivo: null, lineas: [] };
  const archivos = fs.readdirSync(dir).filter((f) => /\.log$/.test(f)).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
  const elegido = String(req.query.archivo || archivos[0]?.f || "");
  if (!elegido || !archivos.some((a) => a.f === elegido)) return { archivo: null, archivos: archivos.map((a) => a.f).slice(0, 30), lineas: [] };
  const { redactar } = await import("../seguridad/secretos.js");
  const texto = fs.readFileSync(path.join(dir, elegido), "utf8");
  const n = Math.min(3000, Number(req.query.lineas) || 400);
  const lineas = texto.split(/\r?\n/).filter(Boolean).slice(-n).map((l) => redactar(l));
  return { archivo: elegido, archivos: archivos.map((a) => a.f).slice(0, 30), lineas: lineas.map(analizarLinea) };
}));

r.get("/api/v1/logs/descargar", envolver(async (req, res) => {
  const dir = LOGS(), nombre = path.basename(String(req.query.archivo || ""));
  if (!nombre || !/\.log$/.test(nombre) || !fs.existsSync(path.join(dir, nombre))) throw new Error("No existe ese log.");
  const { redactar } = await import("../seguridad/secretos.js");
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${nombre.replace(/"/g, "")}"`);
  res.send(redactar(fs.readFileSync(path.join(dir, nombre), "utf8")));
}));

/** Una línea de log → {hora, nivel, origen, texto}. Entiende los logs de Emilia, JSON y texto suelto. */
function analizarLinea(l: string) {
  let hora: string | null = null, nivel = "info", origen = "", texto = l;
  try { const j = JSON.parse(l); if (j && typeof j === "object") { hora = j.time || j.t || j.ts || null; nivel = String(j.level || j.nivel || "info"); origen = String(j.origen || j.mod || ""); texto = String(j.msg || j.mensaje || j.texto || l); } } catch { /* texto */ }
  const m = texto.match(/^(\d{4}-\d{2}-\d{2}[T ][\d:.]+Z?)\s+(.*)$/); if (m) { hora = hora || m[1]; texto = m[2]; }
  const o = texto.match(/^\[([^\]]{1,30})\]\s*(.*)$/); if (o) { origen = origen || o[1]; texto = o[2]; }
  if (/\b(error|fall[oó]|ECONN|ENOTFOUND|exception|TypeError|❌)\b/i.test(l)) nivel = "error"; else if (/\b(warn|aviso|⚠)/i.test(l)) nivel = nivel === "info" ? "aviso" : nivel;
  return { hora, nivel, origen, texto: texto.slice(0, 1500) };
}

r.post("/api/v1/logs/importar", envolver(async (req) => {
  const nombre = String(req.body?.nombre || "log importado").slice(0, 160);
  const { redactar } = await import("../seguridad/secretos.js");
  const contenido = redactar(String(req.body?.texto || ""));
  if (contenido.length < 5) throw new Error("El archivo está vacío.");
  if (contenido.length > 8_000_000) throw new Error("Muy grande (máx. 8 MB).");
  const lineas = contenido.split(/\r?\n/).filter(Boolean);
  const an = lineas.map(analizarLinea);
  const errores = an.filter((x) => x.nivel === "error");
  const grupos = new Map<string, number>(); for (const e of errores) { const k = e.texto.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}|\d+/gi, "#").slice(0, 120); grupos.set(k, (grupos.get(k) || 0) + 1); }
  const origenes = new Map<string, number>(); for (const x of an) if (x.origen) origenes.set(x.origen, (origenes.get(x.origen) || 0) + 1);
  const resumen = { lineas: lineas.length, errores: errores.length, avisos: an.filter((x) => x.nivel === "aviso").length, desde: an.find((x) => x.hora)?.hora || null, hasta: [...an].reverse().find((x) => x.hora)?.hora || null,
    erroresTop: [...grupos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([texto, n]) => ({ texto, n })), origenes: [...origenes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([origen, n]) => ({ origen, n })) };
  const [x] = await query<any>(`INSERT INTO logs_importados (nombre, lineas, contenido, resumen) VALUES ($1,$2,$3,$4) RETURNING id, nombre, lineas, resumen, creado_en`, [nombre, lineas.length, contenido, JSON.stringify(resumen)]);
  return x;
}));
r.get("/api/v1/logs/importados", envolver(async () => query(`SELECT id, nombre, lineas, resumen, creado_en FROM logs_importados ORDER BY creado_en DESC LIMIT 50`)));
r.get("/api/v1/logs/importados/:id", envolver(async (req) => {
  const [x] = await query<any>(`SELECT * FROM logs_importados WHERE id = $1`, [req.params.id]);
  if (!x) throw new Error("No existe.");
  const nivel = String(req.query.nivel || "");
  const lineas = String(x.contenido).split(/\r?\n/).filter(Boolean).map(analizarLinea).filter((l) => !nivel || l.nivel === nivel);
  return { id: x.id, nombre: x.nombre, resumen: x.resumen, creado_en: x.creado_en, lineas: lineas.slice(-5000) };
}));
r.post("/api/v1/logs/importados/:id/borrar", envolver(async (req) => { await query(`DELETE FROM logs_importados WHERE id = $1`, [req.params.id]); return { ok: true }; }));

// ═══════════════════════════ CEREBRO (carpetas) ═══════════════════════════
r.get("/api/v1/cerebro", envolver(async () => {
  const xs = await query<any>(`SELECT e.slug, e.nombre, e.tipo, e.descripcion, (SELECT count(*)::int FROM bib_nodos n WHERE n.espacio = e.slug AND n.borrado_en IS NULL AND NOT (n.etiquetas @> ARRAY['seccion'])) AS nodos,
      (SELECT max(n.actualizado_en) FROM bib_nodos n WHERE n.espacio = e.slug AND n.borrado_en IS NULL) AS ultimo
    FROM bib_espacios e WHERE e.slug <> 'emilia' ORDER BY e.tipo, e.slug`).catch(() => [] as any[]);
  const [l] = await query<any>(`SELECT count(*)::int AS n, max(creada_en) AS ultimo FROM lecciones WHERE activa`).catch(() => [{ n: 0 }] as any[]);
  return [{ slug: "lecciones", nombre: "Lecciones", tipo: "lecciones", descripcion: "Lo que aprendió de tus correcciones", nodos: l?.n || 0, ultimo: l?.ultimo || null }, ...xs];
}));
r.get("/api/v1/cerebro/:slug", envolver(async (req) => {
  const slug = String(req.params.slug);
  if (slug === "emilia") throw new Error("Esa carpeta es privada de Emilia.");
  if (slug === "lecciones") {
    const { listarLecciones } = await import("../motor/lecciones.js");
    return { carpeta: { slug, nombre: "Lecciones" }, items: (await listarLecciones()).map((l) => ({ id: l.id, titulo: l.titulo, clase: `lección · ${l.salon}`, texto: l.leccion, extra: `Tu comentario: «${l.comentario}»${l.que_fallo ? `\nQué pasó: ${l.que_fallo}` : ""}`, activa: l.activa, usos: l.usos, fecha: l.creada_en })) };
  }
  const [e] = await query<any>(`SELECT * FROM bib_espacios WHERE slug = $1`, [slug]);
  if (!e) throw new Error("No existe esa carpeta.");
  const xs = await query<any>(`SELECT id, titulo, clase, resumen, cifrado, importancia, actualizado_en, ocurrio_en, etiquetas FROM bib_nodos WHERE espacio = $1 AND borrado_en IS NULL AND NOT (etiquetas @> ARRAY['seccion'])
    ORDER BY importancia DESC, actualizado_en DESC LIMIT 300`, [slug]);
  const { abrirResumen } = await import("../motor/cifrado.js");
  const items = [];
  for (const x of xs) items.push({ id: x.id, titulo: x.titulo, clase: x.clase, texto: x.cifrado ? await abrirResumen(x).catch(() => "(cifrado)") : x.resumen, fecha: x.ocurrio_en || x.actualizado_en, etiquetas: x.etiquetas });
  return { carpeta: e, items };
}));
r.post("/api/v1/cerebro", envolver(async (req) => {
  const nombre = String(req.body?.nombre || "").trim(); if (nombre.length < 2) throw new Error("Ponle un nombre.");
  const slug = nombre.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
  if (["emilia", "lecciones"].includes(slug)) throw new Error("Ese nombre está reservado.");
  const { asegurarEspacio } = await import("../motor/cerebro.js");
  await asegurarEspacio(slug, { nombre, descripcion: String(req.body?.descripcion || "") || undefined });
  return { ok: true, slug };
}));
r.post("/api/v1/cerebro/:slug/agregar", envolver(async (req) => {
  const slug = String(req.params.slug);
  if (slug === "emilia" || slug === "lecciones") throw new Error("Ahí no se agregan cosas a mano.");
  const titulo = String(req.body?.titulo || "").trim(), texto = String(req.body?.texto || "").trim();
  if (!titulo || !texto) throw new Error("Falta el título o el texto.");
  if (texto.length > 3000) {   // documentos largos: se importan completos por secciones
    const { importarTexto } = await import("../motor/carpetas.js");
    return { ok: true, importado: await importarTexto(slug, { nombre: titulo, texto, origen: "panel" }) };
  }
  const { guardarRecuerdo } = await import("../motor/cerebro.js");
  const x = await guardarRecuerdo({ titulo, contenido: texto, clase: "hecho", espacio: slug, origenRef: "panel", privado: slug === "personal", importancia: 0.7, confianza: 1 } as any);
  return { ok: true, accion: x.accion, id: x.nodo?.id };
}));
r.post("/api/v1/cerebro/nodo/:id/borrar", envolver(async (req) => { await query(`UPDATE bib_nodos SET borrado_en = now() WHERE id = $1 AND espacio <> 'emilia'`, [req.params.id]); return { ok: true }; }));

// ═══════════════════════════ AJUSTES: CONEXIONES Y LLAVES ═══════════════════════════
const CHEQUEO_DE: Record<string, string> = {
  "Base de datos": "postgres", "WhatsApp Business": "wa_token", "Correo (cuentas en la base)": "correo", "Google Calendar": "google",
  "API de Jelcom Envíos": "jelcom", "Railway": "railway", "GitHub": "github", "Any": "any", "Claude (Anthropic)": "anthropic", "Claude Code": "claude_code",
  "Groq (solo oído: transcribir)": "groq", "ElevenLabs (voz)": "voz", "Este PC (Windows)": "equipo", "SearXNG (buscador local)": "web", "Brave Search": "web",
};
const EXTRA_CHEQUEOS = ["tunel", "webhook", "docker", "copias", "cerebro_llave", "wa_seguridad"];
let cacheCon: { t: number; xs: any[] } | null = null;
let probando: Promise<any[]> | null = null;
async function probarConexiones(): Promise<any[]> {
  if (probando) return probando;
  probando = (async () => {
    const { diagnosticar } = await import("../arca/diagnostico.js");
    const ids = [...new Set([...Object.values(CHEQUEO_DE), ...EXTRA_CHEQUEOS])];
    const xs = await diagnosticar({ ids }).catch(() => [] as any[]);
    cacheCon = { t: Date.now(), xs };
    await query(`INSERT INTO iris_config (clave, valor) VALUES ('v1_conexiones', $1) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now()`, [JSON.stringify({ t: cacheCon.t, xs })]).catch(() => {});
    return xs;
  })().finally(() => { probando = null; });
  return probando;
}
async function estadoConexionesCache(): Promise<any[]> {
  if (cacheCon && Date.now() - cacheCon.t < 10 * 60_000) return cacheCon.xs;
  if (!cacheCon) { const [g] = await query<any>(`SELECT valor FROM iris_config WHERE clave = 'v1_conexiones'`).catch(() => [] as any[]); if (g?.valor?.xs) cacheCon = g.valor; }
  if (!cacheCon || Date.now() - cacheCon.t > 10 * 60_000) probarConexiones().catch(() => {});   // se refresca en segundo plano
  return cacheCon?.xs || [];
}
function conexionDe(c: { nombre: string; env?: string[] }, xs: any[]) {
  const ch = xs.find((x) => x.id === CHEQUEO_DE[c.nombre]);
  return { chequeo: CHEQUEO_DE[c.nombre] || null, estado: ch?.estado || "sin_probar", detalle: ch?.detalle || "", ms: ch?.ms ?? null, pasos: ch?.pasos || [], variables: (c.env || []).map((v) => ({ nombre: v, puesta: !!(process.env[v] || "").trim() })) };
}
function saludSalon(id: string, xs: any[]) {
  const s = salonPorId(id); if (!s) return "sin_probar";
  const es = s.conexiones.map((c) => conexionDe(c, xs).estado);
  if (!es.length || es.every((e) => e === "sin_probar")) return "sin_probar";
  if (es.some((e) => e === "error")) return "error";
  if (es.some((e) => e === "falta")) return "falta";
  return "ok";
}
r.get("/api/v1/conexiones", envolver(async (req) => {
  const xs = req.query.probar ? await probarConexiones() : await estadoConexionesCache();
  const { VARIABLES } = await import("../arca/env.js");
  const salones = SALONES.map((s) => ({ id: s.id, nombre: s.nombre, color: s.color, conexiones: s.conexiones.map((c) => ({ nombre: c.nombre, ...conexionDe(c, xs) })) }));
  const otras = xs.filter((x) => EXTRA_CHEQUEOS.includes(x.id)).map((x) => ({ nombre: x.nombre, chequeo: x.id, estado: x.estado, detalle: x.detalle, ms: x.ms ?? null, pasos: x.pasos || [] }));
  const variables = VARIABLES.map((v) => ({ nombre: v.nombre, pregunta: v.pregunta, secreto: v.secreto, chequeo: v.chequeo, puesta: !!(process.env[v.nombre] || "").trim(), valor: v.secreto ? null : (process.env[v.nombre] || "") }));
  return { probado_en: cacheCon?.t || null, salones, otras, variables };
}));
r.post("/api/v1/conexiones/clave", envolver(async (req) => {
  const { escribirVariable, variable } = await import("../arca/env.js");
  const nombre = String(req.body?.nombre || ""); const def = variable(nombre);
  if (!def) throw new Error("Esa variable no se cambia desde aquí.");
  let valor = String(req.body?.valor ?? "").trim(); if (!valor && def.generar) valor = def.generar();
  if (!valor) throw new Error("Vacío.");
  escribirVariable(nombre, valor);
  const { diagnosticar } = await import("../arca/diagnostico.js");
  const [ch] = await diagnosticar({ ids: [def.chequeo] }).catch(() => [] as any[]);
  if (cacheCon && ch) cacheCon.xs = [...cacheCon.xs.filter((x) => x.id !== ch.id), ch];
  return { ok: true, chequeo: ch || null, reiniciar: /^(DATABASE_URL|WHATSAPP_|NGROK_|CEREBRO_)/.test(nombre) };
}));

// ═══════════════════════════ EXAMEN REAL ═══════════════════════════
r.get("/api/v1/examen", envolver(async () => {
  const casos = await query<any>(`SELECT * FROM examen_casos ORDER BY activo DESC, confirmado DESC, creado_en DESC LIMIT 300`);
  const corridas = await query<any>(`SELECT id, nota, total, bien, creado_en FROM examen_corridas ORDER BY creado_en DESC LIMIT 20`);
  const { progresoExamen } = await import("../motor/examen-v1.js");
  return { casos, corridas, corriendo: progresoExamen() };
}));
r.get("/api/v1/examen/corridas/:id", envolver(async (req) => { const [x] = await query<any>(`SELECT * FROM examen_corridas WHERE id = $1`, [req.params.id]); if (!x) throw new Error("No existe."); return x; }));
r.post("/api/v1/examen/correr", envolver(async (req) => {
  const { correrExamen, progresoExamen } = await import("../motor/examen-v1.js");
  if (progresoExamen()) throw new Error("Ya hay un examen corriendo.");
  correrExamen({ ids: Array.isArray(req.body?.ids) ? req.body.ids : undefined }).catch((e) => console.warn("[examen]", e?.message || e));
  return { ok: true };
}));
r.post("/api/v1/examen/sembrar", envolver(async () => { const { sembrarCasos } = await import("../motor/examen-v1.js"); return sembrarCasos(); }));
r.post("/api/v1/examen/casos", envolver(async (req) => {
  const b = req.body || {}; const pedido = String(b.pedido || "").trim(); if (pedido.length < 3) throw new Error("Falta el pedido.");
  const [x] = await query<any>(`INSERT INTO examen_casos (pedido, salon, espera_tools, no_tools, criterio, origen, confirmado) VALUES ($1,$2,$3,$4,$5,'manual',true)
    ON CONFLICT (lower(pedido)) DO UPDATE SET salon = EXCLUDED.salon, espera_tools = EXCLUDED.espera_tools, no_tools = EXCLUDED.no_tools, criterio = EXCLUDED.criterio, confirmado = true, activo = true RETURNING *`,
    [pedido, b.salon || salonesPara(pedido)[0] || null, lista(b.espera_tools), lista(b.no_tools), String(b.criterio || "") || null]);
  return x;
}));
r.post("/api/v1/examen/casos/:id", envolver(async (req) => {
  const b = req.body || {};
  const [x] = await query<any>(`UPDATE examen_casos SET pedido = COALESCE($2, pedido), salon = COALESCE($3, salon), espera_tools = COALESCE($4, espera_tools), no_tools = COALESCE($5, no_tools), criterio = COALESCE($6, criterio), confirmado = COALESCE($7, confirmado), activo = COALESCE($8, activo) WHERE id = $1 RETURNING *`,
    [req.params.id, b.pedido ?? null, b.salon ?? null, b.espera_tools ? lista(b.espera_tools) : null, b.no_tools ? lista(b.no_tools) : null, b.criterio ?? null, b.confirmado ?? null, b.activo ?? null]);
  return x;
}));
const lista = (x: any): string[] => (Array.isArray(x) ? x : String(x || "").split(/[,\s]+/)).map((s: any) => String(s).trim()).filter((s: string) => /^[a-z_]+$/.test(s));

// Info estática para la interfaz: salones y su núcleo.
r.get("/api/v1/meta", envolver(async () => ({ nucleo: NUCLEO_V1, salones: SALONES.map((s) => ({ id: s.id, nombre: s.nombre, color: s.color })) })));
