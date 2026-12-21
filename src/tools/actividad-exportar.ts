// ARCHIVO: src/tools/actividad-exportar.ts
// «Pásame las trazas de hoy»: un archivo con CADA pedido (qué pediste, qué herramientas usó y qué devolvieron,
// qué verificó, qué respondió y cuánto costó). No son los logs del servidor: es lo que hizo, paso a paso.
import type { DefTool } from "../registro/tipos.js";
import { query } from "../db/cliente.js";

export const actividadExportar: DefTool = {
  nombre: "actividad_exportar", modulo: "actividad",
  descripcion: "Genera un archivo .txt con las TRAZAS de tus tareas (pedido, herramientas usadas con su resultado, verificaciones, respuesta y costo de cada una) de los últimos días. Úsala para «pásame las trazas», «qué hiciste hoy en detalle». Devuelve un archivo_id: mándalo con whatsapp_enviar_documento. (Los logs del servidor son otra cosa: solo arranques y errores.)",
  parametros: { type: "object", properties: { dias: { type: "number", description: "1 = hoy (por defecto), 2 = hoy y ayer…" }, canal: { type: "string", description: "Opcional: whatsapp, panel, evaluacion." } } },
  riesgo: "lectura", requiereAprobacion: false, timeoutSeg: 60,
  async ejecutar(a, ctx) {
    const dias = Math.min(14, Math.max(1, Number(a.dias) || 1));
    const desde = `date_trunc('day', now() AT TIME ZONE 'America/Bogota') AT TIME ZONE 'America/Bogota' - interval '${dias - 1} days'`;
    const ejs = await query<any>(`SELECT e.id, e.inicio, e.estado, e.pedido, e.respuesta, cv.canal, COALESCE((SELECT SUM(costo_usd) FROM consumo c WHERE c.ejecucion_id = e.id),0)::float costo
      FROM ejecuciones e LEFT JOIN conversaciones cv ON cv.id = e.conversacion_id WHERE e.inicio >= ${desde} ${a.canal ? "AND cv.canal = $1" : ""} ORDER BY e.inicio`, a.canal ? [a.canal] : []);
    if (!ejs.length) return { ok: true, resumen: "No hay tareas en ese periodo." };
    const hora = (t: string) => new Date(t).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const bloques: string[] = [];
    let total = 0;
    for (const e of ejs) {
      total += Number(e.costo);
      const pasos = await query<any>(`SELECT tipo, detalle, creado_en FROM pasos WHERE ejecucion_id = $1 ORDER BY creado_en`, [e.id]);
      bloques.push([`════ ${hora(e.inicio)} · [${e.canal || "?"}] · ${e.estado} · US$${Number(e.costo).toFixed(3)}`, `PEDIDO: ${e.pedido || "(sin texto)"}`,
        ...pasos.map((p) => `  ${hora(p.creado_en).slice(-8)} ${p.tipo.padEnd(12)} ${String(p.detalle || "").replace(/\s+/g, " ").slice(0, 1200)}`),
        `RESPUESTA: ${String(e.respuesta || "(nada)").slice(0, 3000)}`, ""].join("\n"));
    }
    const texto = `Trazas de Emilia — últimos ${dias} día(s) · ${ejs.length} tareas · US$${total.toFixed(2)}\n\n${bloques.join("\n")}`;
    const { guardarArchivo } = await import("../dominio/archivos.js");
    const f: any = await guardarArchivo({ nombre: `trazas-emilia-${new Date().toISOString().slice(0, 10)}.txt`, mime: "text/plain", contenido: Buffer.from(texto, "utf8"), origen: "generado", conversacionId: ctx?.conversacionId ?? null, agenteId: ctx?.agenteId ?? null });
    return { ok: true, datos: { archivo_id: f.id, tareas: ejs.length, costo: total }, resumen: `Archivo listo (archivo_id ${f.id}): ${ejs.length} tareas, US$${total.toFixed(2)}. Mándalo con whatsapp_enviar_documento.` };
  },
};
export const toolsActividadExportar = [actividadExportar];
