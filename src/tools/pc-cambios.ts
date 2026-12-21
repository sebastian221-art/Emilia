// ARCHIVO: src/tools/pc-cambios.ts
import type { DefTool } from "../registro/tipos.js";
import { query } from "../db/cliente.js";

export const pcCambios: DefTool = {
  nombre: "pc_cambios", modulo: "pc",
  descripcion: "Lo que TÚ cambiaste en el PC del jefe (comandos que modifican, registro, apps cerradas, archivos escritos, uso del PC), con fecha. Úsala para «¿qué cambiaste en mi PC?» y ANTES de deshacer algo («deshaz lo de Edge»): mira el comando original y arma el inverso (el deshacer pide su OK).",
  parametros: { type: "object", properties: { dias: { type: "number", description: "Por defecto 3." }, buscar: { type: "string", description: "Filtra por texto (ej. edge, registro, whatsapp)." } } },
  riesgo: "lectura", requiereAprobacion: false, timeoutSeg: 20,
  async ejecutar(a) {
    const xs = await query<any>(`SELECT herramienta, detalle, resultado, creado_en FROM cambios_pc WHERE creado_en > now() - ($1 || ' days')::interval
      ${a.buscar ? "AND (detalle ILIKE '%' || $2 || '%' OR resultado ILIKE '%' || $2 || '%')" : ""} ORDER BY creado_en DESC LIMIT 30`, a.buscar ? [String(Number(a.dias) || 3), a.buscar] : [String(Number(a.dias) || 3)]);
    if (!xs.length) return { ok: true, resumen: "No tengo registrado ningún cambio en tu PC en ese periodo." };
    const h = (t: string) => new Date(t).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    return { ok: true, datos: xs, resumen: xs.map((x) => `• ${h(x.creado_en)} ${x.herramienta}: ${String(x.detalle).slice(0, 300)}${x.resultado ? `\n   → ${String(x.resultado).replace(/\s+/g, " ").slice(0, 200)}` : ""}`).join("\n") };
  },
};
export const toolsPcCambios = [pcCambios];
