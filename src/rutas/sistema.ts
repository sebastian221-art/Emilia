// ARCHIVO: src/rutas/sistema.ts
// Control de Emilia desde la oficina: estado, reiniciar, apagar, «no molestar»
// y el MODO PRUEBAS (prender/apagar agentes y funciones sin borrar nada).
import { Router } from "express";
import fs from "node:fs";
import path from "node:path";

export const rutasSistema = Router();
const DATA = () => path.resolve(process.env.DATA_DIR || "data");
const INICIO = Date.now();

function vigia(): any | null {
  try { const e = JSON.parse(fs.readFileSync(path.join(DATA(), "vigia.json"), "utf8")); try { process.kill(e.pid, 0); e.vivo = true; } catch { e.vivo = false; } return e; } catch { return null; }
}

rutasSistema.get("/api/sistema/estado", async (_req, res, next) => {
  try {
    const { configIris, noMolestar } = await import("../motor/avisos.js");
    const cfg = await configIris();
    const v = vigia();
    const { listar } = await import("../motor/componentes.js");
    const cs = await listar();
    res.json({
      prendida: true, arriba_seg: Math.round((Date.now() - INICIO) / 1000), version: process.env.EMILIA_VERSION || null, pid: process.pid,
      vigia: !!(process.env.EMILIA_VIGIA === "1" || v?.vivo), caidas24h: (v?.reinicios || []).filter((x: any) => Date.now() - Date.parse(x.t) < 86_400_000).length,
      no_molestar_hasta: noMolestar(cfg) ? cfg.no_molestar_hasta : null,
      componentes: { total: cs.length, apagados: cs.filter((c) => !c.activo).length, ok: cs.filter((c) => c.prueba === "ok").length, falla: cs.filter((c) => c.prueba === "falla").length },
    });
  } catch (e) { next(e); }
});

function pedido(nombre: string) { fs.mkdirSync(DATA(), { recursive: true }); fs.writeFileSync(path.join(DATA(), nombre), new Date().toISOString()); }

rutasSistema.post("/api/sistema/reiniciar", (_req, res) => {
  if (process.env.EMILIA_VIGIA !== "1") return res.status(409).json({ error: "Corre sin vigía: no se puede reiniciar sola. En la terminal: npm run reiniciar" });
  pedido("reiniciar.pedido");
  res.json({ ok: true, mensaje: "Reiniciando… vuelve en unos segundos." });
});
rutasSistema.post("/api/sistema/apagar", (_req, res) => {
  if (process.env.EMILIA_VIGIA === "1") pedido("apagar.pedido");
  else setTimeout(() => process.exit(0), 500);
  res.json({ ok: true, mensaje: "Apagando. Para prenderla: npm run prender (o reinicia el PC)." });
});
rutasSistema.post("/api/sistema/no-molestar", async (req, res, next) => {
  try {
    const { fijarNoMolestar } = await import("../motor/avisos.js");
    const hasta = await fijarNoMolestar(Number(req.body?.horas || 0));
    res.json({ ok: true, hasta });
  } catch (e) { next(e); }
});

// ── Modo pruebas ──
rutasSistema.get("/api/componentes", async (_req, res, next) => {
  try { const { listar } = await import("../motor/componentes.js"); res.json(await listar()); } catch (e) { next(e); }
});
rutasSistema.post("/api/componentes/masivo", async (req, res, next) => {
  try {
    const { masivo } = await import("../motor/componentes.js");
    const tipo = ["agente", "fondo", "todo"].includes(req.body?.tipo) ? req.body.tipo : "fondo";
    res.json({ ok: true, cambiados: await masivo(tipo, !!req.body?.activo) });
  } catch (e) { next(e); }
});
rutasSistema.post("/api/componentes/reiniciar-pruebas", async (_req, res, next) => {
  try { const { query } = await import("../db/cliente.js"); await query(`UPDATE componentes SET prueba = 'pendiente', nota = '', probado_en = NULL, actualizado_en = now()`); res.json({ ok: true }); } catch (e) { next(e); }
});
rutasSistema.post("/api/componentes/:id", async (req, res, next) => {
  try {
    const { cambiar } = await import("../motor/componentes.js");
    const b = req.body || {};
    if (req.params.id === "agente:emilia" && b.activo === false) return res.status(400).json({ error: "Emilia no se apaga desde aquí: ella es la que te atiende. Para apagar todo usa el botón Apagar." });
    await cambiar(req.params.id, { activo: typeof b.activo === "boolean" ? b.activo : undefined, prueba: b.prueba, nota: typeof b.nota === "string" ? b.nota.slice(0, 500) : undefined });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Cancelar un encargo desde la oficina (lo mismo que «cancela E-xxxx» por WhatsApp).
rutasSistema.post("/api/encargos/:ref/cancelar", async (req, res) => {
  try { const { cancelarEncargo } = await import("../motor/administradora.js"); res.json({ ok: true, mensaje: await cancelarEncargo(req.params.ref) }); }
  catch (e: any) { res.status(400).json({ error: e?.message || String(e) }); }
});

// ── Examen de Arca: lanzarlo y verlo en vivo desde la oficina ──
rutasSistema.get("/api/arca/examen", async (_req, res, next) => {
  try {
    const X = await import("../arca/examen.js");
    const en = X.examenEnCurso();
    if (en) return res.json({ corriendo: true, corrida: en.corrida, total: en.total, actual: en.actual, resultados: en.hechos.map((r) => ({ caso: r.id, agente: r.agente, habilidad: r.habilidad, ok: r.ok, nota: r.nota, ms: r.ms, tools: r.tools.join(", "), fallas: r.fallas.join(" · "), respuesta: r.respuesta })) });
    res.json({ corriendo: false, ...(await X.ultimoExamen()), total: X.CATALOGO.length });
  } catch (e) { next(e); }
});
rutasSistema.post("/api/arca/examen", async (req, res) => {
  try {
    const X = await import("../arca/examen.js");
    if (X.examenEnCurso()) return res.status(409).json({ error: "Ya hay un examen corriendo." });
    const agentes = Array.isArray(req.body?.agentes) ? req.body.agentes.map(String) : [];
    X.correrExamen({ agentes }).catch((e) => console.warn("[examen]", e?.message || e));
    res.json({ ok: true });
  } catch (e: any) { res.status(400).json({ error: e?.message || String(e) }); }
});
