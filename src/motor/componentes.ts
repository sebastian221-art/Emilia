// ARCHIVO: src/motor/componentes.ts
// ─────────────────────────────────────────────────────────────────────────────
//  MODO PRUEBAS — interruptores para aislar piezas de Emilia sin borrar nada.
//  · agente:<nombre>  → inactivo: no atiende tareas (ni delegadas ni directas)
//                        y sus funciones de fondo no corren.
//  · fondo:<tarea>    → inactiva: esa función del reloj no corre.
//  Además cada pieza tiene su estado de prueba (pendiente / ✅ ok / ❌ falla)
//  y una nota, para ir probando una por una desde la oficina.
// ─────────────────────────────────────────────────────────────────────────────
import { query } from "../db/cliente.js";

export interface Funcion { id: string; nombre: string; agente: string; que: string }

/** Las funciones de fondo (las que corren solas). El id es el de la tarea del reloj. */
export const FUNCIONES: Funcion[] = [
  { id: "correo", nombre: "Avisos de correo", agente: "Emilia", que: "Lee cada correo que llega y te avisa lo importante." },
  { id: "recordatorios", nombre: "Recordatorios y agenda", agente: "Emilia", que: "Te recuerda lo agendado a su hora." },
  { id: "vigilancia", nombre: "Vigilancia de servicios", agente: "Emilia", que: "Revisa PC, base, copias, Railway, correo, tareas programadas." },
  { id: "any", nombre: "Calidad de Any", agente: "Emilia", que: "Revisa las conversaciones de Any cada 15 min." },
  { id: "any_informe", nombre: "Informe semanal de Any", agente: "Emilia", que: "Resumen semanal de Any." },
  { id: "resumen", nombre: "Resumen del día (Iris)", agente: "Emilia", que: "Resumen de la mañana/noche." },
  { id: "diferidos", nombre: "Entregar avisos guardados", agente: "Emilia", que: "Al terminar el silencio, entrega lo guardado." },
  { id: "radar", nombre: "Radar de novedades", agente: "Soga", que: "Busca novedades de tus temas." },
  { id: "sueno", nombre: "Sueño de la memoria", agente: "Lara", que: "Consolida la memoria de noche." },
  { id: "captura", nombre: "Captura de recuerdos", agente: "Emilia", que: "Saca recuerdos de cada conversación." },
  { id: "lyra", nombre: "Mensajes de terceros", agente: "Lyra", que: "Avisos y propuestas cuando te escribe alguien." },
  { id: "gestiones", nombre: "Gestiones en curso", agente: "Lyra", que: "Sigue las conversaciones que Lyra lleva por ti." },
  { id: "wa_personal", nombre: "Revisión de tu WhatsApp personal", agente: "Lyra", que: "Revisión programada de WhatsApp de escritorio." },
  { id: "system", nombre: "Noche de System", agente: "System", que: "Medir, sensores y adaptación." },
  { id: "flujos", nombre: "Flujos que se repiten", agente: "Emilia", que: "Flujos con espera, como vigilar_servicio (revisa un servicio cada 5 min)." },
  { id: "disparadores", nombre: "Tareas programadas (cron)", agente: "Emilia", que: "Ronda de guardia y automatizaciones por horario." },
  { id: "emilia_encargos", nombre: "Seguimiento de encargos", agente: "Emilia", que: "Avisa demoras y reintenta lo delegado." },
  { id: "emilia_resumen", nombre: "Resumen del equipo", agente: "Emilia", que: "Junta lo no urgente en un mensaje." },
  { id: "emilia_noche", nombre: "Diario y curiosidad de Emilia", agente: "Emilia", que: "Su diario y lo que investiga de noche." },
  { id: "emilia_iniciativa", nombre: "Iniciativas de Emilia", agente: "Emilia", que: "A veces te escribe ella primero." },
  { id: "alma_sentir", nombre: "Emociones de Emilia", agente: "Emilia", que: "Cómo se siente tras cada conversación." },
];

/** v1: lo que viene APAGADO salvo que lo prendas a mano en Pruebas (no se borra nada). */
export const APAGADO_V1 = new Set(["fondo:radar", "fondo:sueno", "fondo:lyra", "fondo:gestiones", "fondo:wa_personal", "fondo:system",
  "fondo:emilia_encargos", "fondo:emilia_resumen", "fondo:emilia_noche", "fondo:emilia_iniciativa"]);

let cache: Map<string, { activo: boolean }> = new Map();
let cacheT = 0;
const agentesDeFondo = new Map(FUNCIONES.map((f) => [f.id, f.agente.toLowerCase()]));

async function refrescar(forzar = false) {
  if (!forzar && Date.now() - cacheT < 10_000) return;
  try {
    const xs = await query<{ id: string; activo: boolean }>(`SELECT id, activo FROM componentes`);
    cache = new Map(xs.map((x) => [x.id, { activo: x.activo }]));
    cacheT = Date.now();
  } catch { /* sin tabla todavía: todo activo */ }
}

/** ¿Está activa esta pieza? (sin fila = activa). Para fondo:x mira también a su agente. */
export async function activo(id: string): Promise<boolean> {
  await refrescar();
  if (cache.get(id)?.activo === false) return false;
  if (!cache.has(id) && APAGADO_V1.has(id)) return false;
  if (id.startsWith("fondo:")) {
    const ag = agentesDeFondo.get(id.slice(6));
    if (ag && cache.get(`agente:${ag}`)?.activo === false) return false;
  }
  return true;
}
export const agenteActivo = (nombre: string) => activo(`agente:${String(nombre).toLowerCase()}`);
export const fondoActivo = (tarea: string) => activo(`fondo:${tarea}`);

export interface Componente { id: string; tipo: "agente" | "fondo"; nombre: string; agente: string; que: string; activo: boolean; prueba: string; nota: string; probado_en: string | null }

export async function listar(): Promise<Componente[]> {
  const ags = await query<{ nombre: string; mision: string | null }>(`SELECT nombre, identidad->>'mision' AS mision FROM agentes WHERE estado = 'activo' ORDER BY nombre`).catch(() => [] as any[]);
  const filas = new Map((await query<any>(`SELECT * FROM componentes`).catch(() => [] as any[])).map((x: any) => [x.id, x]));
  const de = (id: string) => filas.get(id) || { activo: !APAGADO_V1.has(id), prueba: "pendiente", nota: "", probado_en: null };
  const out: Componente[] = [];
  const orden = ["emilia", "iris", "lyra", "lara", "soga", "sage", "system", "echo", "arca"];
  ags.sort((a, b) => (orden.indexOf(a.nombre.toLowerCase()) + 99) % 99 - (orden.indexOf(b.nombre.toLowerCase()) + 99) % 99);
  for (const a of ags) { const f = de(`agente:${a.nombre.toLowerCase()}`); out.push({ id: `agente:${a.nombre.toLowerCase()}`, tipo: "agente", nombre: a.nombre, agente: a.nombre, que: (a.mision || "").slice(0, 160), activo: f.activo, prueba: f.prueba, nota: f.nota, probado_en: f.probado_en }); }
  for (const fn of FUNCIONES) { const f = de(`fondo:${fn.id}`); out.push({ id: `fondo:${fn.id}`, tipo: "fondo", nombre: fn.nombre, agente: fn.agente, que: fn.que, activo: f.activo, prueba: f.prueba, nota: f.nota, probado_en: f.probado_en }); }
  return out;
}

export async function cambiar(id: string, c: { activo?: boolean; prueba?: string; nota?: string }) {
  if (!/^(agente|fondo):[a-z0-9_]+$/.test(id)) throw new Error("componente inválido");
  if (c.prueba && !["pendiente", "ok", "falla"].includes(c.prueba)) throw new Error("prueba inválida");
  await query(`INSERT INTO componentes (id, activo, prueba, nota, probado_en) VALUES ($1, COALESCE($2, true), COALESCE($3, 'pendiente'), COALESCE($4, ''), CASE WHEN $3 IN ('ok','falla') THEN now() END)
    ON CONFLICT (id) DO UPDATE SET activo = COALESCE($2, componentes.activo), prueba = COALESCE($3, componentes.prueba), nota = COALESCE($4, componentes.nota),
      probado_en = CASE WHEN $3 IN ('ok','falla') THEN now() WHEN $3 = 'pendiente' THEN NULL ELSE componentes.probado_en END, actualizado_en = now()`,
    [id, c.activo ?? null, c.prueba ?? null, c.nota ?? null]);
  await refrescar(true);
}

/** Apagar/prender en bloque (p. ej. todo lo de fondo, para probar solo la conversación). */
export async function masivo(tipo: "agente" | "fondo" | "todo", activoNuevo: boolean) {
  const xs = (await listar()).filter((x) => tipo === "todo" || x.tipo === tipo).filter((x) => x.id !== "agente:emilia" || activoNuevo);
  for (const x of xs) await cambiar(x.id, { activo: activoNuevo });
  return xs.length;
}
