// ARCHIVO: src/tools/lecciones.ts
// Emilia v1: cuando el jefe la corrige por chat («no, lo quería así»), ella misma
// convierte la corrección en una lección sobre la tarea anterior de esta conversación.
import type { DefTool } from "../registro/tipos.js";
import { query } from "../db/cliente.js";
import { aprenderDeComentario, listarLecciones } from "../motor/lecciones.js";

export const leccionAprender: DefTool = {
  nombre: "leccion_aprender", modulo: "leccion",
  descripcion: "Úsala cuando el jefe te CORRIGE algo que hiciste («no, lo quería así», «eso está mal», «la próxima vez…»): analiza tu tarea anterior en esta conversación con su comentario y guarda una lección para no repetir el error. Pasa su corrección tal cual.",
  parametros: { type: "object", required: ["comentario"], properties: {
    comentario: { type: "string", description: "La corrección del jefe, con sus palabras." },
  } },
  riesgo: "escritura", requiereAprobacion: false, timeoutSeg: 60,
  async ejecutar(a, ctx) {
    if (!ctx.conversacionId) return { ok: false, error: "No sé de qué conversación es la corrección." };
    const [ej] = await query<{ id: string }>(`SELECT id FROM ejecuciones WHERE conversacion_id = $1 AND id <> $2 AND estado IN ('completada','fallida') ORDER BY inicio DESC LIMIT 1`, [ctx.conversacionId, ctx.ejecucionId]);
    if (!ej) return { ok: false, error: "No encontré una tarea anterior en esta conversación." };
    const r = await aprenderDeComentario({ ejecucionId: ej.id, comentario: String(a.comentario) });
    if (!r.ok) return { ok: false, error: r.error };
    return { ok: true, datos: r.leccion, resumen: `Lección guardada (${r.leccion!.salon}): ${r.leccion!.leccion}` };
  },
};

export const leccionListar: DefTool = {
  nombre: "leccion_listar", modulo: "leccion",
  descripcion: "Las lecciones que has aprendido de las correcciones del jefe (opcional: de un salón).",
  parametros: { type: "object", properties: { salon: { type: "string" } } },
  riesgo: "lectura", requiereAprobacion: false,
  async ejecutar(a) {
    const xs = await listarLecciones(a.salon ? String(a.salon) : undefined);
    return { ok: true, datos: xs.slice(0, 40), resumen: xs.length ? xs.slice(0, 15).map((l) => `• [${l.salon}] ${l.titulo}: ${l.leccion}${l.activa ? "" : " (apagada)"}`).join("\n") : "Todavía no tengo lecciones." };
  },
};

export const toolsLecciones = [leccionAprender, leccionListar];
