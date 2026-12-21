// ARCHIVO: src/tools/proyecto-revision.ts
import type { DefTool } from "../registro/tipos.js";

export const proyectoRevision: DefTool = {
  nombre: "proyecto_revision", modulo: "proyecto",
  descripcion: "Ficha de vigilancia de un proyecto (o de todos): ruta, comandos, git contra GitHub, qué lo vigila hoy (salud, proceso, Railway, flujos, guardia), incidentes recientes y QUÉ FALTA para tenerlo bajo control. Úsala para «¿cómo vigilas X?», «revisa el proyecto X», «¿qué proyectos vigilas?». Solo lee.",
  parametros: { type: "object", properties: { proyecto: { type: "string", description: "Nombre del proyecto (emilia, jelcom_envios, prueba_api…). Vacío = todos." } } },
  riesgo: "lectura", requiereAprobacion: false, timeoutSeg: 120,
  async ejecutar(a) {
    const R = await import("../motor/proyecto-revision.js");
    const fs = a.proyecto ? [await R.fichaProyecto(String(a.proyecto))] : await R.fichasTodos();
    return { ok: true, datos: fs, resumen: fs.map(R.textoFicha).join("\n\n") };
  },
};
export const toolsProyectoRevision = [proyectoRevision];
