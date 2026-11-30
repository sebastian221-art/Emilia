// ARCHIVO: src/scripts/exportar-rendimiento.ts
// npm run rendimiento [-- dias=7]
// Junta en DOS archivos lo que hace falta para analizar cómo le fue a Emilia:
//   exportes/rendimiento-AAAA-MM-DD.json  → tareas, pasos, encargos, gasto, señales, seguridad, tus conversaciones con ella
//   exportes/rendimiento-AAAA-MM-DD-logs.txt → los logs de esos días, sin la lista de herramientas del arranque
// Las llaves salen tapadas y los números de terceros enmascarados. No incluye la memoria personal cifrada
// ni conversaciones con terceros.
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { query, db } from "../db/cliente.js";
import { redactar } from "../seguridad/secretos.js";

const dias = Number((process.argv.find((a) => a.startsWith("dias=")) || "dias=7").split("=")[1]) || 7;
const jefe = (process.env.WHATSAPP_NUMERO_JEFE || "").replace(/\D/g, "");
const limpio = (t: unknown, max = 600) => {
  let s = redactar(String(t ?? ""));
  s = s.replace(/\+?\d[\d\s-]{9,14}\d/g, (m) => (m.replace(/\D/g, "").endsWith(jefe.slice(-10)) && jefe ? "«jefe»" : `…${m.replace(/\D/g, "").slice(-4)}`));
  return s.length > max ? s.slice(0, max) + "…" : s;
};

const desde = `now() - make_interval(days => ${dias})`;
const ejecuciones = await query<any>(`
  SELECT e.id, a.nombre AS agente, e.estado, e.origen, e.inicio, e.fin,
         round(extract(epoch FROM (coalesce(e.fin, now()) - e.inicio))::numeric, 1) AS segundos,
         e.turnos_usados AS turnos, e.tool_calls, e.contaminada, e.respuesta
    FROM ejecuciones e LEFT JOIN agentes a ON a.id = e.agente_id
   WHERE e.inicio > ${desde} ORDER BY e.inicio`);
const ids = ejecuciones.map((e) => e.id);
const pasos = ids.length ? await query<any>(`SELECT ejecucion_id, tipo, detalle, creado_en FROM pasos WHERE ejecucion_id = ANY($1) ORDER BY creado_en`, [ids]) : [];
const porEj = new Map<string, any[]>();
for (const p of pasos) { const l = porEj.get(p.ejecucion_id) || []; l.push({ t: p.creado_en, tipo: p.tipo, detalle: limpio(p.detalle, 400) }); porEj.set(p.ejecucion_id, l); }

const gasto = await query<any>(`SELECT date_trunc('day', c.creado_en)::date AS dia, coalesce(a.nombre, '(fondo)') AS agente, c.proveedor, c.modelo,
  count(*)::int AS llamadas, sum(c.tokens_in)::int AS tokens_in, sum(c.tokens_out)::int AS tokens_out, round(sum(c.costo_usd)::numeric, 4) AS usd
  FROM consumo c LEFT JOIN agentes a ON a.id = c.agente_id WHERE c.creado_en > ${desde} GROUP BY 1,2,3,4 ORDER BY 1,2`).catch(() => []);
const encargos = await query<any>(`SELECT agente, estado, intentos, left(tarea, 300) AS tarea, left(resultado, 300) AS resultado, creado_en, terminado_en FROM encargos WHERE creado_en > ${desde} ORDER BY creado_en`).catch(() => []);
const senales = await query<any>(`SELECT tipo, agente, titulo, left(detalle, 300) AS detalle, estado, creado_en FROM sys_senales WHERE creado_en > ${desde}`).catch(() => []);
const cambios = await query<any>(`SELECT * FROM sys_cambios WHERE creado_en > ${desde}`).catch(() => []);
const seguridad = await query<any>(`SELECT tipo, detalle, creado_en FROM seguridad_eventos WHERE creado_en > ${desde}`).catch(() => []);
const aprobaciones = await query<any>(`SELECT * FROM aprobaciones WHERE creado_en > ${desde}`).catch(() => []);
// Solo TUS conversaciones (WhatsApp con tu número y el panel); nada de terceros.
const charlas = await query<any>(`SELECT a.nombre AS agente, c.canal, m.rol, m.contenido, m.creado_en
  FROM mensajes m JOIN conversaciones c ON c.id = m.conversacion_id LEFT JOIN agentes a ON a.id = c.agente_id
  WHERE m.creado_en > ${desde} AND (c.canal = 'panel' OR (c.canal = 'whatsapp' AND right(regexp_replace(c.contacto, '\\D', '', 'g'), 10) = $1))
  ORDER BY m.creado_en`, [jefe.slice(-10)]).catch(() => []);

const resumen = {
  generado: new Date().toISOString(), dias, version: process.env.EMILIA_VERSION || null,
  totales: {
    tareas: ejecuciones.length,
    por_estado: ejecuciones.reduce((m: any, e) => ((m[e.estado] = (m[e.estado] || 0) + 1), m), {}),
    por_agente: ejecuciones.reduce((m: any, e) => ((m[e.agente] = (m[e.agente] || 0) + 1), m), {}),
    usd: gasto.reduce((s: number, g: any) => s + Number(g.usd), 0).toFixed(4),
  },
};
const salida = {
  resumen,
  ejecuciones: ejecuciones.map((e) => ({ ...e, respuesta: limpio(e.respuesta, 800), pasos: porEj.get(e.id) || [] })),
  encargos: encargos.map((x: any) => ({ ...x, tarea: limpio(x.tarea), resultado: limpio(x.resultado) })),
  gasto, senales, cambios, seguridad,
  aprobaciones: aprobaciones.map((x: any) => limpio(JSON.stringify(x), 1500)),
  conversaciones_contigo: charlas.map((m: any) => ({ ...m, contenido: limpio(m.contenido, 700) })),
};

const dir = path.resolve("exportes"); fs.mkdirSync(dir, { recursive: true });
const hoy = new Date().toISOString().slice(0, 10);
const fJson = path.join(dir, `rendimiento-${hoy}.json`);
fs.writeFileSync(fJson, JSON.stringify(salida, (_k, v) => (typeof v === "bigint" ? Number(v) : v), 1));

// Logs de esos días, sin la lista de herramientas que se imprime en cada arranque.
const logs = path.resolve(process.env.LOGS_DIR || "logs");
const lineas: string[] = [];
if (fs.existsSync(logs)) {
  const lim = Date.now() - dias * 86_400_000;
  for (const f of fs.readdirSync(logs).filter((f) => /^emilia-\d{4}-\d{2}-\d{2}\.log$/.test(f)).sort()) {
    if (Date.parse(f.slice(7, 17)) < lim - 86_400_000) continue;
    lineas.push(`\n===== ${f} =====`);
    for (const l of fs.readFileSync(path.join(logs, f), "utf8").split("\n")) if (!/^\S+\s+\s*[⚙◇→] /.test(l)) lineas.push(limpio(l, 1000));
  }
}
const fLogs = path.join(dir, `rendimiento-${hoy}-logs.txt`);
fs.writeFileSync(fLogs, lineas.join("\n"));

const kb = (f: string) => `${Math.round(fs.statSync(f).size / 1024)} KB`;
console.log(`\n✅ Listo (${dias} días · ${ejecuciones.length} tareas · ${charlas.length} mensajes contigo · ${resumen.totales.usd} USD):\n   ${fJson} (${kb(fJson)})\n   ${fLogs} (${kb(fLogs)})\nAdjunta esos dos archivos en el chat.\n`);
await db.end(); process.exit(0);
