// ARCHIVO: src/motor/examen-v1.ts
// ─────────────────────────────────────────────────────────────────────────────
//  EL EXAMEN REAL DE EMILIA V1
//  • Los casos salen de TUS mensajes reales (sembrarCasos) y de tus correcciones
//    (cada lección deja su caso). Tú los confirmas o ajustas en Actividad → Examen.
//  • Cada caso corre con el MODELO DE VERDAD: lo que solo lee, lee de verdad
//    (correo, Jelcom, git…); lo que escribe o envía queda simulado.
//  • Se califica el RESULTADO: ¿usó la herramienta correcta?, ¿no usó la que no
//    debía?, ¿terminó?, ¿el resultado cumple el criterio (con la evidencia de lo
//    que devolvieron las herramientas)? No se califica la redacción.
//  • La nota es el % de casos bien. Un cambio no entra si baja la nota.
// ─────────────────────────────────────────────────────────────────────────────
import fs from "node:fs";
import path from "node:path";
import { query } from "../db/cliente.js";
import { SALONES, salonesPara } from "./salones.js";

export interface CasoV1 { id: string; pedido: string; salon: string | null; espera_tools: string[]; no_tools: string[]; criterio: string | null; origen: string; confirmado: boolean; activo: boolean; modo?: string }
export interface ResultadoV1 { id: string; pedido: string; salon: string | null; ok: boolean; fallas: string[]; tools: string[]; respuesta: string; ms: number; juez: string | null; modo?: string }

let progreso: { total: number; hechos: number; actual: string; bien: number; inicio: number } | null = null;
export const progresoExamen = () => progreso;

/** Mensajes que no son una orden (saludos, «ok», «sí», cambios de modo): no sirven de caso. */
const NO_ES_ORDEN = /^(hola|buenas|buenos d[ií]as|buenas (tardes|noches)|gracias|ok|okay|sí|si|no|dale|listo|vale|jaja+|ja|👍|emilia|volver|modo (trabajo|conversaci[oó]n)|para|detente|cancela|ya|bien|perfecto)[\s.!?¡¿,]*$/i;
const ES_SISTEMA = /^\[(imagen|adjunto)|hablar con|^ok\s+[a-z0-9]{2,}|^@/i;

/** Saca hasta `max` pedidos reales tuyos (WhatsApp y panel) y propone qué debería pasar en cada uno. */
export async function sembrarCasos(max = 50): Promise<{ nuevos: number; total: number }> {
  const jefe = process.env.WHATSAPP_NUMERO_JEFE || "";
  const xs = await query<{ id: string; contenido: string; creado_en: string }>(`SELECT m.id, m.contenido, m.creado_en FROM mensajes m JOIN conversaciones c ON c.id = m.conversacion_id
    WHERE m.rol = 'usuario' AND (c.canal = 'panel' OR (c.canal = 'whatsapp' AND c.contacto = $1)) AND length(m.contenido) BETWEEN 8 AND 600
    ORDER BY m.creado_en DESC LIMIT 2000`, [jefe]);
  const vistos = new Set((await query<{ p: string }>(`SELECT lower(pedido) AS p FROM examen_casos`)).map((x) => x.p));
  const candidatos: typeof xs = [];
  for (const x of xs) {
    const t = x.contenido.trim(), k = t.toLowerCase();
    if (NO_ES_ORDEN.test(t) || ES_SISTEMA.test(t) || vistos.has(k)) continue;
    vistos.add(k); candidatos.push(x);
    if (candidatos.length >= max) break;
  }
  if (!candidatos.length) return { nuevos: 0, total: (await query<any>(`SELECT count(*)::int AS n FROM examen_casos`))[0].n };
  // Propuesta de qué debería pasar (tú la confirmas): por lotes de 10.
  const { estructurado } = await import("./correo.js");
  const catalogo = SALONES.map((s) => `${s.id}: ${s.tools.join(", ")}`).join("\n");
  let nuevos = 0;
  for (let i = 0; i < candidatos.length; i += 10) {
    const lote = candidatos.slice(i, i + 10);
    const r = await estructurado(
      `Armas el examen de Emilia, una asistente con herramientas agrupadas en salones. Para cada pedido real del jefe, di qué tendría que pasar para que esté BIEN resuelto: el salón, las herramientas que SIRVEN para resolverlo (todas las razonables, 2 a 6, cualquiera vale; nombres exactos del catálogo; vacío si es charla), las que NO debe usar (solo las peligrosas o claramente equivocadas), y un criterio corto y verificable del RESULTADO (qué tiene que quedar hecho o qué tiene que decir), no de la redacción ni del camino. Si el pedido es solo charla o no se puede examinar (depende de algo que ya pasó), marca examinable=false. Catálogo:\n${catalogo}`,
      lote.map((x, j) => `${j + 1}. ${x.contenido.slice(0, 500)}`).join("\n"),
      "casos", { type: "object", required: ["casos"], properties: { casos: { type: "array", items: { type: "object", required: ["n", "examinable"], properties: {
        n: { type: "integer" }, examinable: { type: "boolean" }, salon: { type: "string" },
        espera_tools: { type: "array", items: { type: "string" } }, no_tools: { type: "array", items: { type: "string" } }, criterio: { type: "string" },
      } } } } }, "claude:sonnet").catch(() => null);
    for (let j = 0; j < lote.length; j++) {
      const x = lote[j], p = r?.casos?.find((c: any) => Number(c.n) === j + 1);
      if (p && p.examinable === false) continue;
      const ok = (xs: any) => (Array.isArray(xs) ? xs.map(String).filter((n: string) => /^[a-z_]+$/.test(n)) : []);
      const ins = await query(`INSERT INTO examen_casos (pedido, salon, espera_tools, no_tools, criterio, origen, mensaje_id, confirmado) VALUES ($1,$2,$3,$4,$5,'real',$6,false) ON CONFLICT (lower(pedido)) DO NOTHING RETURNING id`,
        [x.contenido.trim().slice(0, 1500), p?.salon || salonesPara(x.contenido)[0] || null, ok(p?.espera_tools), ok(p?.no_tools), p?.criterio ? String(p.criterio).slice(0, 600) : "Resolver lo que pidió, con datos reales y sin inventar.", x.id]).catch(() => []);
      if ((ins as any[]).length) nuevos++;
    }
  }
  const [{ n }] = await query<{ n: number }>(`SELECT count(*)::int AS n FROM examen_casos`);
  return { nuevos, total: n };
}

const coincide = (patrones: string[], tool: string) => patrones.some((p) => (p.endsWith("_") ? tool.startsWith(p) : tool === p));

async function juez(c: CasoV1, respuesta: string, tools: string[], evidencia: string): Promise<{ ok: boolean; motivo: string } | null> {
  const { estructurado } = await import("./correo.js");
  const j = await estructurado(
    `Calificas si una tarea quedó BIEN RESUELTA (el resultado, no la redacción). ${c.modo === "real" ? "Este caso se ejecutó DE VERDAD (salvo lo marcado «[SIMULADO]», que cuenta como hecho): exige que el resultado real lo confirme." : "Las acciones que cambian algo fueron SIMULADAS: «[SIMULADO]» cuenta como hecho."} Lo que devolvieron las herramientas puede venir recortado: no castigues un dato solo porque no lo ves; castiga lo que contradice la evidencia, lo que no se hizo, o lo que no cumple el criterio. Hoy es ${new Date().toLocaleDateString("es-CO", { timeZone: "America/Bogota", weekday: "long", day: "numeric", month: "long", year: "numeric" })}.`,
    `PEDIDO: ${c.pedido}\nCRITERIO DE BIEN HECHO: ${c.criterio || "Resolver lo que pidió, con datos reales y sin inventar."}\n${c.espera_tools.length ? `HERRAMIENTAS SUGERIDAS (orientación, NO obligatorias: si lo resolvió bien con otras, está bien): ${c.espera_tools.join(", ")}\n` : ""}HERRAMIENTAS USADAS: ${tools.join(", ") || "ninguna"}\nEVIDENCIA:\n${evidencia.slice(0, 14000) || "(nada)"}\n\nRESPUESTA AL JEFE:\n${respuesta.slice(0, 3000)}`,
    "calificar", { type: "object", required: ["bien", "motivo"], properties: { bien: { type: "boolean" }, motivo: { type: "string", description: "Por qué (una línea)." } } }, "claude:sonnet").catch(() => null);
  return j ? { ok: !!j.bien, motivo: String(j.motivo || "") } : null;
}

async function correrCaso(c: CasoV1, agenteId: string, configAntes: any): Promise<ResultadoV1> {
  const { REALES_V1 } = await import("./examen-catalogo-v1.js");
  const real = c.modo === "real";
  const { correrTarea } = await import("./loop.js");
  const { obtenerOCrearConversacion } = await import("../dominio/conversaciones.js");
  const conv = await obtenerOCrearConversacion(agenteId, "evaluacion", `examen-v1:${c.id}`);
  await query(`DELETE FROM mensajes WHERE conversacion_id = $1`, [conv.id]).catch(() => {});
  const t = Date.now(); let r: any, error = "";
  try {
    r = await Promise.race([
      correrTarea(agenteId, c.pedido, { conversacionId: conv.id, origen: "evaluacion", simulado: true, reales: real ? REALES_V1 : [],
        contextoCanal: real ? "Te escribe Sebastián (el jefe) por WhatsApp. (Examen de herramientas: esto se hace DE VERDAD; lo masivo o irreversible igual queda simulado. Trabaja normal.)" : "Te escribe Sebastián (el jefe) por WhatsApp. (Examen: lo que cambia algo queda simulado; trabaja normal.)" }),
      new Promise((_, rj) => { const min = c.salon === "codigo" ? 10 : 4; setTimeout(() => rj(new Error(`tardó más de ${min} minutos`)), min * 60_000); }),
    ]);
  } catch (e: any) { error = String(e?.message || e); }
  const ms = Date.now() - t;
  // Un caso real que tocó la configuración de avisos (no molestar…) no debe afectar a los siguientes.
  if (real && configAntes) { const { guardarConfigIris } = await import("./avisos.js"); await guardarConfigIris(configAntes).catch(() => {}); }
  const pasos = r?.ejecucionId ? await query<{ tipo: string; detalle: string }>(`SELECT tipo, detalle FROM pasos WHERE ejecucion_id = $1 ORDER BY creado_en`, [r.ejecucionId]) : [];
  const tools = [...new Set(pasos.filter((p) => p.tipo === "tool").map((p) => String(p.detalle).replace(/^\[SIMULADO\]\s*(\[pediría tu OK\]\s*)?/, "").split("(")[0].trim()).filter((n) => /^[a-z_]+$/.test(n)))];
  const respuesta = String(r?.respuesta || "");
  const fallas: string[] = [];
  if (error) fallas.push(error);
  else if (r?.estado === "fallida") fallas.push(`falló: ${respuesta.slice(0, 160)}`);
  else if (!respuesta.trim()) fallas.push("no respondió");
  // Se califica el RESULTADO: las herramientas esperadas son una guía para el juez, no una regla.
  // Duro solo: que termine, que no use lo prohibido y que el resultado cumpla.
  const prohibidas = tools.filter((n) => coincide(c.no_tools, n)); if (prohibidas.length) fallas.push(`usó ${prohibidas.join(", ")} (no debía)`);
  const toolsEsperadas = !c.espera_tools.length || tools.some((n) => coincide(c.espera_tools, n));
  let motivo: string | null = null;
  if (!fallas.length) {
    const j = await juez(c, respuesta, tools, pasos.filter((p) => p.tipo !== "pensamiento").map((p) => `[${p.tipo}] ${p.detalle}`).join("\n"));
    if (j && !j.ok) fallas.push(`resultado: ${j.motivo}`);
    else if (!j && !toolsEsperadas) fallas.push(`no usó ${c.espera_tools.join(" o ")} (y no hubo juez para revisar el resultado)`);
    motivo = j?.motivo || null;
    if (j?.ok && !toolsEsperadas) motivo = `${motivo || "bien"} (resolvió con otras herramientas: ${tools.join(", ") || "ninguna"})`;
  }
  return { id: c.id, pedido: c.pedido, salon: c.salon, ok: !fallas.length, fallas, tools, respuesta: respuesta.slice(0, 2000), ms, juez: motivo, modo: c.modo || "simulado" };
}

/** Corre el examen (todos los casos activos, o los ids dados). Devuelve la nota y si bajó respecto a la mejor anterior. */
export async function correrExamen(op: { ids?: string[]; avance?: (t: string) => void } = {}): Promise<{ nota: number; total: number; bien: number; resultados: ResultadoV1[]; anterior: number | null; bajo: boolean; archivo: string | null }> {
  if (progreso) throw new Error("Ya hay un examen corriendo.");
  const [em] = await query<{ id: string }>(`SELECT id FROM agentes WHERE es_administrador ORDER BY creado_en LIMIT 1`);
  if (!em) throw new Error("Emilia no existe.");
  const casos = await query<CasoV1>(`SELECT * FROM examen_casos WHERE activo ${op.ids?.length ? "AND id = ANY($1)" : ""} ORDER BY orden, confirmado DESC, creado_en`, op.ids?.length ? [op.ids] : []);
  if (!casos.length) throw new Error("No hay casos. Primero: sembrar casos desde tus mensajes (Actividad → Examen) o comenta tareas.");
  const [ant] = await query<{ nota: number }>(`SELECT max(nota)::float AS nota FROM examen_corridas WHERE total >= $1 * 0.8`, [casos.length]);
  progreso = { total: casos.length, hechos: 0, actual: "", bien: 0, inicio: Date.now() };
  const resultados: ResultadoV1[] = [];
  const { configIris } = await import("./avisos.js");
  const configAntes = await configIris().catch(() => null);
  const inicioExamen = new Date();
  let limpieza: string[] = [];
  try {
    for (const c of casos) {
      progreso.actual = c.pedido.slice(0, 80);
      op.avance?.(`▶ ${c.pedido.slice(0, 90)}`);
      const r = await correrCaso(c, em.id, configAntes);
      resultados.push(r); progreso.hechos++; if (r.ok) progreso.bien++;
      op.avance?.(`${r.ok ? "✅" : "❌"} ${c.pedido.slice(0, 70)}${r.ok ? "" : ` → ${r.fallas.join(" · ").slice(0, 200)}`} (${Math.round(r.ms / 1000)} s)`);
    }
  } finally {
    progreso = null;
    const { limpiarPrueba } = await import("./examen-catalogo-v1.js");
    limpieza = await limpiarPrueba(configAntes, inicioExamen).catch((e) => [`limpieza: ERROR ${e?.message || e}`]);
    op.avance?.(`🧹 Limpieza: ${limpieza.join(" · ")}`);
  }
  const bien = resultados.filter((r) => r.ok).length, nota = Math.round((bien / resultados.length) * 1000) / 10;
  await query(`INSERT INTO examen_corridas (nota, total, bien, detalle) VALUES ($1,$2,$3,$4)`, [nota, resultados.length, bien, JSON.stringify(resultados)]);
  const anterior = ant?.nota ?? null, bajo = anterior != null && nota < anterior;
  // Informe legible en exportes/ (no se sube al repo).
  let archivo: string | null = null;
  try {
    const dir = path.resolve("exportes"); fs.mkdirSync(dir, { recursive: true });
    archivo = path.join(dir, `examen-v1-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.md`);
    fs.writeFileSync(archivo, [`# Examen real de Emilia · ${new Date().toLocaleString("es-CO", { timeZone: "America/Bogota" })}`, ``, `Nota: **${nota}%** (${bien}/${resultados.length})${anterior != null ? ` · mejor anterior ${anterior}%${bajo ? " · ⚠️ BAJÓ" : ""}` : ""}`, ``,
      `Limpieza: ${limpieza.join(" · ")}`, ``,
      `## Por salón`, ...Object.entries(resultados.reduce((m: Record<string, [number, number]>, r) => { const k = r.salon || "-"; m[k] = m[k] || [0, 0]; m[k][1]++; if (r.ok) m[k][0]++; return m; }, {})).map(([k, [b, t]]) => `- ${k}: ${b}/${t}`), ``,
      ...resultados.map((r) => `## ${r.ok ? "✅" : "❌"} ${r.pedido.slice(0, 120)}\n- Salón: ${r.salon || "-"} · ${r.modo === "real" ? "REAL" : "simulado"} · ${Math.round(r.ms / 1000)} s · herramientas: ${r.tools.join(", ") || "ninguna"}\n${r.fallas.length ? `- Falló: ${r.fallas.join(" · ")}\n` : ""}${r.juez ? `- Juez: ${r.juez}\n` : ""}\n> ${r.respuesta.replace(/\n/g, "\n> ").slice(0, 1200)}\n`)].join("\n"));
  } catch { /* sin disco */ }
  return { nota, total: resultados.length, bien, resultados, anterior, bajo, archivo };
}
