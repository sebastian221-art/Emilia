// ARCHIVO: src/tools/any-ops.ts
// ─────────────────────────────────────────────────────────────────────────────
//  ANY · operación: lo que Emilia necesita para manejar Any como dice su manual
//  (proyectos/any/manual.md): estado en 4 llamadas, trazas del orquestador, cualquier
//  dato del panel (solo lectura), exportar la planilla y el respaldo, probar una
//  pregunta, e importar una planilla (SIEMPRE con OK y con respaldo antes).
//  Nunca: exámenes con el modelo (cuestan) ni borrar nada.
// ─────────────────────────────────────────────────────────────────────────────
import type { DefTool } from "../registro/tipos.js";

const MODULO = "any";
const A = () => import("../motor/calidad-any.js");
const hora = (t: string) => { try { return new Date(t.endsWith("Z") || /[+-]\d\d:?\d\d$/.test(t) ? t : t + "Z").toLocaleString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch { return t; } };

export const anyEstado: DefTool = {
  nombre: "any_estado", modulo: MODULO,
  descripcion: "Chequeo rápido de Any (el manual dice: «con cuatro llamadas se sabe si Any está bien»): backend /health, /any/estado, /any3/estado y /any3/groq (modelo). Úsala primero ante «¿cómo está Any?», «¿Any está caída?». Para despliegues y logs: railway_servicios / railway_logs.",
  parametros: { type: "object", properties: {} },
  riesgo: "lectura", requiereAprobacion: false, timeoutSeg: 60,
  async ejecutar() {
    const { apiAny, urlAny } = await A();
    const lineas: string[] = []; const datos: any = {};
    const t0 = Date.now();
    try { const r = await fetch(`${urlAny()}/health`, { signal: AbortSignal.timeout(20_000) }); const j: any = await r.json().catch(() => ({})); datos.health = j; lineas.push(`${r.ok && j?.status === "healthy" ? "🟢" : "🔴"} backend /health: ${r.status} ${JSON.stringify(j).slice(0, 120)} (${Date.now() - t0} ms)`); }
    catch (e: any) { lineas.push(`🔴 backend /health: no responde (${e?.message || e})`); }
    for (const ruta of ["/any/estado", "/any3/estado", "/any3/groq"]) {
      try { const j = await apiAny(ruta); datos[ruta] = j; lineas.push(`🟢 ${ruta}: ${JSON.stringify(j).slice(0, 600)}`); }
      catch (e: any) { lineas.push(`🔴 ${ruta}: ${String(e?.message || e).slice(0, 200)}`); }
    }
    return { ok: true, datos, resumen: lineas.join("\n") };
  },
};

// Lecturas permitidas del panel (GET). Nada de exámenes (cuestan), nada que cambie.
const LECTURAS = /^\/(orquestador\/(trazas(\/fechas)?|mapa)|conversations(\/[^/?#]+)?|stats|analytics\/[a-z-]+|stores(\/export|\/\d+\/photos)?|events(\/export)?|marketing|knowledge(\/export)?|zones(\/stats)?|mall-info|raffles|cine-funciones|sync\/estado|info-points|flujo-bot|delivery-(transfers|managements)(\/stats)?|photos\/[a-z_]+\/\d+|orders(\/all|\/stats)?|any\/estado|any3\/(?!examen)[a-z0-9_\-\/]+)(\?.*)?$/i;

export const anyLeer: DefTool = {
  nombre: "any_leer", modulo: MODULO,
  descripcion: "Lee CUALQUIER dato del panel de Any (solo lectura, GET): locales (/stores), eventos (/events), promociones (/marketing), conocimiento (/knowledge), zonas (/zones), info del mall (/mall-info), sorteos (/raffles), cine (/cine-funciones, /sync/estado), conversaciones (/conversations, /conversations/<tel>), estadísticas (/stats, /analytics/summary|heatmap|top-stores|top-words|categories|insights), estado de Any 3 (/any3/…). Úsala para comprobar si un dato ESTÁ en la base antes de decir que Any respondió mal. Exámenes del modelo: prohibidos.",
  parametros: { type: "object", properties: {
    ruta: { type: "string", description: "Ruta con query, ej. /stores, /knowledge, /conversations/573001234567, /analytics/summary?days=7" },
    buscar: { type: "string", description: "Opcional: filtra el resultado a los elementos que contengan este texto (ej. «tennis»)." },
  }, required: ["ruta"] },
  riesgo: "lectura", requiereAprobacion: false, timeoutSeg: 60,
  async ejecutar(a) {
    const ruta = "/" + String(a.ruta || "").trim().replace(/^https?:\/\/[^/]+/i, "").replace(/^\/+/, "");
    if (/examen/i.test(ruta)) return { ok: false, error: "Los exámenes de Any están prohibidos (cuestan y Sebastián no los necesita)." };
    if (!LECTURAS.test(ruta)) return { ok: false, error: `Esa ruta no está en las de solo lectura. Usa una de: /stores, /events, /marketing, /knowledge, /zones, /mall-info, /raffles, /cine-funciones, /sync/estado, /conversations, /stats, /analytics/…, /orquestador/trazas, /any3/estado.` };
    const { apiAny } = await A();
    let j: any = await apiAny(ruta);
    if (a.buscar && Array.isArray(j)) { const b = String(a.buscar).toLowerCase(); j = j.filter((x: any) => JSON.stringify(x).toLowerCase().includes(b)); }
    const txt = JSON.stringify(j);
    return { ok: true, datos: Array.isArray(j) ? { total: j.length } : undefined, resumen: `${Array.isArray(j) ? `${j.length} elemento(s). ` : ""}${txt.length > 7000 ? txt.slice(0, 7000) + "… (recortado; usa buscar para filtrar)" : txt}` };
  },
};

export const anyTrazas: DefTool = {
  nombre: "any_trazas", modulo: MODULO,
  descripcion: "Trazas del orquestador de Any (lo que ve el panel en Orquestador → Trazas): qué preguntó el cliente, qué eligió el cerebro, qué respondió Any, qué dijo el vigilante/guardias y cuánto tardó. Para revisar respuestas, clasificar fallas (falta el dato / está y lo dijo mal / inventó) y ver lentitud. Sin fecha: las más recientes.",
  parametros: { type: "object", properties: {
    fecha: { type: "string", description: "AAAA-MM-DD (hora de la base, UTC aprox.)" },
    limite: { type: "integer", default: 20, minimum: 1, maximum: 100 },
    modo: { type: "string", enum: ["produccion", "prueba"], description: "Por defecto produccion." },
    buscar: { type: "string", description: "Filtra por texto en la pregunta o la respuesta." },
    detalle: { type: "boolean", description: "true = incluye los pasos (vigilante, guardias) de cada traza." },
  } },
  riesgo: "lectura", requiereAprobacion: false, timeoutSeg: 60,
  async ejecutar(a) {
    const { apiAny, enmascararTel } = await A();
    const q = new URLSearchParams({ limit: String(Math.min(100, Number(a.limite) || 20)), modo: a.modo || "produccion", ...(a.fecha ? { fecha: a.fecha } : {}) });
    let xs: any[] = await apiAny(`/orquestador/trazas?${q}`);
    if (a.buscar) { const b = String(a.buscar).toLowerCase(); xs = xs.filter((t) => `${t.mensaje_usuario} ${t.respuesta_bot}`.toLowerCase().includes(b)); }
    if (!xs.length) return { ok: true, resumen: "No hay trazas con ese filtro." };
    const lentas = xs.filter((t) => (t.tiempo_total_ms || 0) > 25_000).length;
    const txt = xs.map((t) => {
      const pasos = a.detalle ? (t.pasos || []).filter((p: any) => /vigil|guardia|corrig|rechaz|cerebro/i.test(p.paso)).map((p: any) => `     · ${p.paso}: ${String(p.detalle).replace(/\s+/g, " ").slice(0, 300)}`).join("\n") : "";
      return `#${t.id} ${hora(t.created_at)} ${enmascararTel(t.phone_number)} · ${Math.round((t.tiempo_total_ms || 0) / 100) / 10} s · ${t.herramienta_elegida || "?"}\n   cliente: ${String(t.mensaje_usuario || "").slice(0, 200)}\n   Any: ${String(t.respuesta_bot || "").replace(/\s+/g, " ").slice(0, 500)}${pasos ? `\n${pasos}` : ""}`;
    }).join("\n");
    return { ok: true, datos: { total: xs.length, lentas }, resumen: `${xs.length} traza(s)${lentas ? ` · ${lentas} de más de 25 s` : ""}:\n${txt}`.slice(0, 12000) };
  },
};

export const anyExportar: DefTool = {
  nombre: "any_exportar", modulo: MODULO,
  descripcion: "Baja de Any un Excel: tipo=verificacion (la «planilla de verificación» del Dashboard, la que se manda al centro comercial) o tipo=respaldo (respaldo COMPLETO de la base; obligatorio antes de importar). Devuelve archivo_id para mandarlo con whatsapp_enviar_documento.",
  parametros: { type: "object", properties: { tipo: { type: "string", enum: ["verificacion", "respaldo"] } }, required: ["tipo"] },
  riesgo: "lectura", requiereAprobacion: false, timeoutSeg: 180,
  async ejecutar(a, ctx) {
    const { apiAnyCrudo } = await A();
    const r = await apiAnyCrudo(a.tipo === "respaldo" ? "/respaldo/excel" : "/verificacion/excel", {}, 150_000);
    const buf = Buffer.from(await r.arrayBuffer());
    const fecha = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bogota" });
    const { guardarArchivo } = await import("../dominio/archivos.js");
    const f: any = await guardarArchivo({ nombre: `any-${a.tipo}-${fecha}.xlsx`, mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", contenido: buf, origen: "generado", conversacionId: ctx?.conversacionId ?? null, agenteId: ctx?.agenteId ?? null });
    return { ok: true, datos: { archivo_id: f.id, bytes: buf.length }, resumen: `Listo: ${f.nombre} (${Math.round(buf.length / 1024)} KB), archivo_id ${f.id}. Mándalo con whatsapp_enviar_documento.` };
  },
};

export const anyProbar: DefTool = {
  nombre: "any_probar", modulo: MODULO,
  descripcion: "Le hace una pregunta de PRUEBA a Any (POST /any3/prueba, modo prueba: no le llega a ningún cliente) y devuelve lo que respondió y su traza. Para reproducir una respuesta mala y para confirmar un arreglo. Usa Groq (cuesta poco); no lo uses en bucle.",
  parametros: { type: "object", properties: { mensaje: { type: "string", minLength: 1 }, fecha: { type: "string", description: "Opcional: simular otro momento, «AAAA-MM-DD HH:MM»." } }, required: ["mensaje"] },
  riesgo: "escritura", requiereAprobacion: false, timeoutSeg: 90,
  async ejecutar(a) {
    const { apiAny } = await A();
    const j: any = await apiAny("/any3/prueba", { method: "POST", body: JSON.stringify({ mensaje: a.mensaje, telefono: "prueba-emilia", nombre: "Emilia (prueba)", ...(a.fecha ? { fecha: a.fecha } : {}) }) });
    const msgs = (j.mensajes || []).map((m: any) => typeof m === "string" ? m : m.texto || m.text || JSON.stringify(m)).join("\n---\n");
    const pasos = Array.isArray(j.traza?.pasos) ? j.traza.pasos.filter((p: any) => /vigil|guardia|corrig|cerebro/i.test(p.paso || "")).map((p: any) => `· ${p.paso}: ${String(p.detalle || "").replace(/\s+/g, " ").slice(0, 300)}`).join("\n") : "";
    return { ok: true, datos: { flujo: j.flujo, traza_id: j.traza_id }, resumen: `Any respondió (flujo ${j.flujo || "?"}, traza ${j.traza_id || "?"}):\n${msgs.slice(0, 3000)}${j.adjuntos?.length ? `\n(+${j.adjuntos.length} adjunto/s)` : ""}${pasos ? `\n\nPasos clave:\n${pasos}` : ""}` };
  },
};

export const anyImportar: DefTool = {
  nombre: "any_importar", modulo: MODULO,
  descripcion: "Importa en la base de PRODUCCIÓN de Any una planilla de verificación en modo SOLO CAMBIOS (lo que el panel hace con «Importar planilla de verificación»). SIEMPRE pide OK. Antes baja el respaldo completo. Solo acepta planillas con la hoja «Cómo usar» en modo SOLO CAMBIOS (una celda vacía no borra nada). Sigue el manual (proyecto_manual any «Revisar la base que devuelve el centro comercial») ANTES de llamarla.",
  parametros: { type: "object", properties: { archivo_id: { type: "string", minLength: 8 } }, required: ["archivo_id"] },
  riesgo: "sistema", requiereAprobacion: true, timeoutSeg: 300,
  async ejecutar(a, ctx) {
    const { leerArchivo } = await import("../dominio/archivos.js");
    const { meta, contenido } = await leerArchivo(a.archivo_id) as any;
    const XLSX: any = await import("xlsx");
    const wb = (XLSX.default || XLSX).read(contenido, { type: "buffer" });
    const comoUsar = wb.Sheets["Cómo usar"];
    const a1 = comoUsar ? String(comoUsar["A1"]?.v || "") : "";
    if (!/solo cambios/i.test(a1)) return { ok: false, error: "La planilla no está en modo SOLO CAMBIOS (falta la hoja «Cómo usar» con «SOLO CAMBIOS» en A1). Así podría pisar datos: no la importo." };
    // Respaldo completo antes de tocar producción (regla del manual).
    const resp: any = await anyExportar.ejecutar({ tipo: "respaldo" }, ctx);
    if (!resp.ok) return { ok: false, error: `No pude bajar el respaldo antes de importar, así que no importo: ${resp.error}` };
    const { apiAnyCrudo } = await A();
    const fd = new FormData();
    fd.append("file", new Blob([contenido], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), meta.nombre || "planilla.xlsx");
    const r = await apiAnyCrudo("/verificacion/importar", { method: "POST", body: fd }, 240_000);
    const j: any = await r.json().catch(() => ({}));
    return { ok: true, datos: { respaldo: resp.datos?.archivo_id, resultado: j }, resumen: `Importado. Respaldo previo: ${resp.datos?.archivo_id}. Resultado de Any: ${JSON.stringify(j).slice(0, 2500)}` };
  },
};

export const proyectoManual: DefTool = {
  nombre: "proyecto_manual", modulo: "proyecto",
  descripcion: "Lee el MANUAL de un proyecto (cómo se trabaja en él: pasos del día a día, fallas típicas, base de datos, reglas). Sin tema: lista las secciones. Con tema: trae las secciones que calzan (ej. «exportar la base», «arreglar una respuesta mala», «fallas típicas»). Léelo ANTES de hacer una tarea de ese proyecto.",
  parametros: { type: "object", properties: { proyecto: { type: "string", description: "any, …" }, tema: { type: "string" } }, required: ["proyecto"] },
  riesgo: "lectura", requiereAprobacion: false, timeoutSeg: 10,
  async ejecutar(a) {
    const { leerManual, proyectosConManual } = await import("../motor/manuales.js");
    const t = leerManual(String(a.proyecto), a.tema);
    return t ? { ok: true, resumen: t } : { ok: false, error: `No hay manual para «${a.proyecto}». Hay: ${proyectosConManual().map((p) => p.cfg.nombre).join(", ") || "ninguno"}.` };
  },
};

export const toolsAnyOps = [anyEstado, anyLeer, anyTrazas, anyExportar, anyProbar, anyImportar, proyectoManual];
