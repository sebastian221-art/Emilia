// ARCHIVO: src/tools/avisos.ts
// «¿Qué avisos me mandas?», «no me mandes lo de Any», «lo de la guardia mándamelo en el resumen».
import type { DefTool } from "../registro/tipos.js";

export const avisosConfig: DefTool = {
  nombre: "avisos_config", modulo: "avisos",
  descripcion: "Los avisos que Emilia manda por WhatsApp, por FUENTE (vigilancia, agenda, correo, calidad-any, guardia, evolucion, gasto…). accion=listar: cuántos salieron en los últimos días y la regla de cada fuente. accion=fijar: cambia la regla de una fuente: enviar (sale ya), resumen (junto, a las 12:30 y 18:30), nunca. Úsala para «no me mandes notificaciones de X», «eso mándamelo en el resumen», «¿qué avisos me llegan?». Lo crítico sale siempre salvo «nunca».",
  parametros: { type: "object", properties: {
    accion: { type: "string", enum: ["listar", "fijar"] },
    fuente: { type: "string", description: "Para fijar: la fuente tal como sale en listar (ej. calidad-any)." },
    modo: { type: "string", enum: ["enviar", "resumen", "nunca"] },
    dias: { type: "number", description: "Para listar (por defecto 7)." },
  }, required: ["accion"] },
  riesgo: "escritura", requiereAprobacion: false, timeoutSeg: 20,
  async ejecutar(a) {
    const R = await import("../motor/avisos-reglas.js");
    if (a.accion === "fijar") {
      if (!a.fuente || !a.modo) return { ok: false, error: "Falta fuente y modo (enviar/resumen/nunca). Usa accion=listar para ver las fuentes." };
      const fuente = String(a.fuente).toLowerCase().trim();
      await R.fijarRegla(fuente, a.modo);
      return { ok: true, resumen: `Listo: «${R.FUENTES[fuente]?.nombre || fuente}» → ${a.modo === "enviar" ? "sale apenas pase" : a.modo === "resumen" ? "va al resumen (12:30 y 18:30)" : "no se manda"}.` };
    }
    const xs = await R.resumenFuentes(Number(a.dias) || 7);
    const linea = (x: any) => `• ${x.fuente} — ${x.nombre}: ${x.modo.toUpperCase()} · ${x.enviados} enviados${x.al_resumen ? `, ${x.al_resumen} al resumen` : ""}${x.frenados ? `, ${x.frenados} frenados (repetidos/silencio)` : ""}`;
    return { ok: true, datos: xs, resumen: `Avisos de los últimos ${Number(a.dias) || 7} días por fuente:\n${xs.map(linea).join("\n")}` };
  },
};
export const toolsAvisos = [avisosConfig];
