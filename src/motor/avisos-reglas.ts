// ARCHIVO: src/motor/avisos-reglas.ts
// Qué avisos salen por WhatsApp. Cada aviso tiene una FUENTE (el módulo que lo manda: vigilancia, correo, agenda…)
// y cada fuente una regla: enviar ya · resumen (junto, a las horas del resumen) · nunca.
// Además: el mismo aviso de la misma fuente no se repite en 6 h. Todo queda en avisos_log.
import { createHash } from "node:crypto";
import { query } from "../db/cliente.js";

export type Modo = "enviar" | "resumen" | "nunca";
export const FUENTES: Record<string, { nombre: string; modo: Modo }> = {
  vigilancia:   { nombre: "Caídas y vueltas de servicios", modo: "enviar" },
  agenda:       { nombre: "Recordatorios de tu agenda", modo: "enviar" },
  correo:       { nombre: "Correos importantes", modo: "enviar" },
  gasto:        { nombre: "Tope de gasto de IA", modo: "enviar" },
  "resumen-dia": { nombre: "Resumen de la mañana/noche", modo: "enviar" },
  "calidad-any": { nombre: "Calidad de Any", modo: "resumen" },
  evolucion:    { nombre: "Propuestas de mejora de Emilia", modo: "resumen" },
  administradora: { nombre: "Encargos y equipo", modo: "resumen" },
  guardia:      { nombre: "Guardia de proyectos", modo: "resumen" },
  vigilar:      { nombre: "Flujo vigilar servicio", modo: "enviar" },
  gestiones:    { nombre: "Gestiones con terceros (Lyra)", modo: "resumen" },
  terceros:     { nombre: "Mensajes de terceros (Lyra)", modo: "enviar" },
  "whatsapp-personal": { nombre: "Tu WhatsApp personal", modo: "resumen" },
  radar:        { nombre: "Radar de novedades", modo: "resumen" },
  sueno:        { nombre: "Sueño de la memoria", modo: "nunca" },
  arca:         { nombre: "Arca (instalación)", modo: "enviar" },
};

/** El archivo que mandó el aviso (sin la plomería de avisos/entrega). */
export function fuenteDeLaPila(): string {
  for (const l of String(new Error().stack || "").split("\n").slice(2)) {
    const m = l.match(/src[\\/][\w\-\\/]*?([\w\-]+)\.[mc]?[tj]s/);
    if (m && !["avisos", "avisos-reglas", "entrega"].includes(m[1])) return m[1];
  }
  return "otro";
}

let cache: { t: number; m: Map<string, Modo> } = { t: 0, m: new Map() };
export async function reglaDe(fuente: string): Promise<Modo> {
  if (Date.now() - cache.t > 30_000) {
    const xs = await query<{ fuente: string; modo: Modo }>(`SELECT fuente, modo FROM avisos_reglas`).catch(() => []);
    cache = { t: Date.now(), m: new Map(xs.map((x) => [x.fuente, x.modo])) };
  }
  return cache.m.get(fuente) || FUENTES[fuente]?.modo || "enviar";
}
export async function fijarRegla(fuente: string, modo: Modo) {
  await query(`INSERT INTO avisos_reglas (fuente, modo) VALUES ($1,$2) ON CONFLICT (fuente) DO UPDATE SET modo = EXCLUDED.modo, cambiado_en = now()`, [fuente, modo]);
  cache.t = 0;
}

/** Huella del aviso sin números ni horas: «Any lento 46 s» y «Any lento 52 s» cuentan como el mismo. */
export const huella = (t: string) => createHash("sha1").update(String(t).toLowerCase().replace(/[\d:.,%$]+/g, "#").replace(/\s+/g, " ").trim().slice(0, 300)).digest("hex").slice(0, 16);

export async function yaSalio(fuente: string, h: string, horas = 6): Promise<boolean> {
  const [x] = await query(`SELECT 1 FROM avisos_log WHERE fuente = $1 AND huella = $2 AND estado IN ('enviado','resumen') AND creado_en > now() - ($3 || ' hours')::interval LIMIT 1`, [fuente, h, String(horas)]).catch(() => []);
  return !!x;
}
export async function anotar(fuente: string, nivel: string, estado: string, texto: string, h = huella(texto)) {
  await query(`INSERT INTO avisos_log (fuente, nivel, estado, huella, texto) VALUES ($1,$2,$3,$4,$5)`, [fuente, nivel, estado, h, texto.slice(0, 2000)]).catch(() => {});
}

/** Para el jefe: qué fuentes le escribieron en los últimos días y cómo está cada una. */
export async function resumenFuentes(dias = 7) {
  const xs = await query<any>(`SELECT fuente, count(*) FILTER (WHERE estado = 'enviado')::int enviados, count(*) FILTER (WHERE estado = 'resumen')::int al_resumen,
      count(*) FILTER (WHERE estado IN ('repetido','apagado','silencio'))::int frenados, max(creado_en) ultimo
    FROM avisos_log WHERE creado_en > now() - ($1 || ' days')::interval GROUP BY fuente ORDER BY 2 DESC`, [String(dias)]).catch(() => []);
  const vistas = new Set(xs.map((x: any) => x.fuente));
  const filas = [...xs, ...Object.keys(FUENTES).filter((f) => !vistas.has(f)).map((f) => ({ fuente: f, enviados: 0, al_resumen: 0, frenados: 0, ultimo: null }))];
  return Promise.all(filas.map(async (x: any) => ({ ...x, nombre: FUENTES[x.fuente]?.nombre || x.fuente, modo: await reglaDe(x.fuente) })));
}
