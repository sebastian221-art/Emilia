// ARCHIVO: src/tools/reinicio.ts
// Emilia se reinicia de forma SEGURA: le deja el pedido al vigía (que sigue vivo), él reinicia solo el servidor,
// vuelve a leer el .env, y si con el .env nuevo no levanta vuelve al anterior. Al volver, el vigía te escribe.
// Reemplaza los scripts caseros que mataban al vigía (si fallaban a la mitad, nadie la levantaba).
import fs from "node:fs";
import path from "node:path";
import type { DefTool } from "../registro/tipos.js";

export const emiliaReiniciar: DefTool = {
  nombre: "emilia_reiniciar", modulo: "emilia",
  descripcion: "Reiniciarte a ti misma de forma segura (el vigía reinicia solo el servidor y RECARGA el .env). Úsala cuando cambió el .env (una clave, una URL) o cuando él te pide reiniciarte. NUNCA mates procesos ni escribas scripts para reiniciarte. Antes de llamarla, dile en tu respuesta que te vas a reiniciar y que te escribe el vigía al volver. motivo: por qué (corto). siguiente: qué vas a hacer al volver (si aplica).",
  parametros: { type: "object", properties: { motivo: { type: "string", minLength: 3 }, siguiente: { type: "string" } }, required: ["motivo"] },
  riesgo: "sistema", requiereAprobacion: false, timeoutSeg: 15,
  async ejecutar(a) {
    if (process.env.EMILIA_VIGIA !== "1") return { ok: false, error: "No estoy corriendo con el vigía, así que no me puedo reiniciar sola de forma segura. Que el jefe corra «npm run reiniciar»." };
    const data = path.resolve(process.env.DATA_DIR || "data");
    fs.mkdirSync(data, { recursive: true });
    // Pequeña espera del lado del vigía: revisa pedidos cada 3 s, así alcanzas a responder antes de caer.
    setTimeout(() => fs.writeFileSync(path.join(data, "reiniciar.pedido"), JSON.stringify({ motivo: String(a.motivo).slice(0, 200), siguiente: a.siguiente ? String(a.siguiente).slice(0, 300) : undefined, t: new Date().toISOString() })), 8000).unref?.();
    return { ok: true, resumen: "Reinicio pedido al vigía: en ~10 s me reinicio, recargo el .env y el vigía te escribe cuando vuelva (si el .env nuevo no funciona, vuelve solo al anterior)." };
  },
};
export const toolsReinicio = [emiliaReiniciar];
