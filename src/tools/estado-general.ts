// ARCHIVO: src/tools/estado-general.ts
// «¿Cómo está todo?» en UNA herramienta: sistema, servicios vigilados, incidentes abiertos y gasto de hoy.
// Antes dependía de que Emilia se acordara de 3-4 consultas y a veces decía «todo bien» sin revisar.
import type { DefTool } from "../registro/tipos.js";
import { registro } from "../registro/registro.js";

export const estadoGeneral: DefTool = {
  nombre: "estado_general", modulo: "estado",
  descripcion: "El estado de TODO en una llamada: Emilia (arriba, memoria, aprobaciones, flujos), los servicios vigilados (Any, Jelcom, base, correo…), los incidentes abiertos y el gasto de hoy. Úsala para «¿cómo está todo?», «¿cómo vas?», «¿hay algo caído?». Di solo lo que devuelve.",
  parametros: { type: "object", properties: {} },
  riesgo: "lectura", requiereAprobacion: false, timeoutSeg: 60,
  async ejecutar(_a, ctx) {
    const partes: string[] = [], datos: Record<string, any> = {};
    for (const [titulo, nombre, args] of [["SISTEMA", "observar_estado", {}], ["SERVICIOS VIGILADOS", "vigilancia_estado", {}], ["INCIDENTES (últimos 2 días; 🔴 = sigue abierto)", "vigilancia_incidentes", { dias: 2 }], ["GASTO", "presupuesto_estado", {}]] as const) {
      const t: any = registro.tool(nombre);
      if (!t) { partes.push(`${titulo}: (no disponible)`); continue; }
      try {
        const r = await t.ejecutar(args, ctx);
        datos[nombre] = r.datos ?? null;
        partes.push(`== ${titulo} ==\n${r.ok ? String(r.resumen || "").slice(0, 2500) : `No pude revisarlo: ${r.error}`}`);
      } catch (e: any) { partes.push(`== ${titulo} ==\nNo pude revisarlo: ${e?.message || e}`); }
    }
    return { ok: true, datos, resumen: partes.join("\n\n") };
  },
};

export const toolsEstadoGeneral = [estadoGeneral];
