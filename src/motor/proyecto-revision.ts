// ARCHIVO: src/motor/proyecto-revision.ts
// Ficha de vigilancia de UN proyecto: qué se sabe de él, qué lo vigila hoy y qué falta para tenerlo bajo control.
// Lo usan la herramienta proyecto_revision y `npm run proyectos`. Solo lee (salvo el fetch de git, que no toca archivos).
import { query } from "../db/cliente.js";

export interface Ficha { proyecto: string; lineas: string[]; faltas: string[] }

const tokens = (nombre: string) => nombre.toLowerCase().split(/[_\-\s]+/).filter((t) => t.length >= 3);

export async function fichaProyecto(nombre: string): Promise<Ficha> {
  const { obtenerProyecto } = await import("../dominio/proyectos.js");
  const p: any = await obtenerProyecto(nombre);
  if (!p) return { proyecto: nombre, lineas: [`No hay un proyecto registrado con «${nombre}».`], faltas: [] };
  const L: string[] = [], F: string[] = [];
  L.push(`📁 ${p.ruta} · rama ${p.rama_base}`);
  L.push(`⚙️ arrancar: ${p.cmd_start || "—"} · tests: ${p.cmd_test || "—"} · build: ${p.cmd_build || "—"} · puerto: ${p.puerto || "—"} · salud: ${p.url_salud || "—"}`);
  if (!p.cmd_test && !p.cmd_build) F.push("No tiene comando de tests ni de build: Emilia no puede comprobar que un cambio no rompió nada.");

  try {
    const { estadoGit } = await import("./sandbox.js");
    const g = await estadoGit(p.ruta);
    const sucios = g.estado === "(limpio)" ? 0 : g.estado.split("\n").length;
    L.push(`🌿 git: rama ${g.rama} · ${sucios ? `${sucios} archivo(s) sin commit` : "sin cambios locales"} · ${g.remoto}`);
  } catch (e: any) { L.push(`🌿 git: no pude leerlo (${String(e?.message || e).slice(0, 120)})`); F.push("No pude leer git de la carpeta: ¿la ruta sigue existiendo?"); }

  // Monitores que lo vigilan: los de proceso con su nombre en la config, o url/railway cuyo nombre o url lo mencionan.
  const ts = tokens(p.nombre);
  const mons = (await query<any>(`SELECT * FROM monitores`)).filter((m) => m.config?.proyecto === p.nombre ||
    ts.some((t) => String(m.nombre).toLowerCase().includes(t) || JSON.stringify(m.config || {}).toLowerCase().includes(t)) ||
    (p.url_salud && JSON.stringify(m.config || {}).includes(p.url_salud)));
  const icono: Record<string, string> = { ok: "🟢", lento: "🟡", aviso: "🟡", caido: "🔴", desconocido: "⚪" };
  if (mons.length) for (const m of mons) L.push(`${m.activo ? icono[m.estado] || "⚪" : "⏸️"} vigilancia «${m.nombre}» (${m.tipo}, cada ${Math.round(m.cada_seg / 60)} min)${m.activo ? "" : " — APAGADO"}: ${String(m.ultimo_detalle || "sin revisar aún").slice(0, 160)}`);
  const activos = mons.filter((m) => m.activo);
  if (!activos.some((m) => ["url", "proceso"].includes(m.tipo))) F.push("Nada revisa que RESPONDA (monitor url de su /health o de proceso local). Si se cae, nadie se entera.");
  if (/jelcom|railway/i.test(p.notas + p.nombre) && !activos.some((m) => m.tipo === "railway")) F.push("Si está en Railway: falta vigilar sus despliegues (si uno falla, te ofrece volver al anterior).");

  // Flujos y tareas programadas que lo tocan.
  const fl = await query<any>(`SELECT f.nombre, fe.estado, fe.contexto FROM flujo_ejecuciones fe JOIN flujos f ON f.id = fe.flujo_id WHERE fe.estado IN ('en_curso','esperando_aprobacion')`).catch(() => []);
  for (const f of fl.filter((x: any) => ts.some((t) => JSON.stringify(x.contexto || {}).toLowerCase().includes(t)))) L.push(`🔁 flujo ${f.nombre} (${f.estado})`);
  const ds = await query<any>(`SELECT nombre, estado, config->>'expresion' AS cron FROM disparadores`).catch(() => []);
  for (const d of ds.filter((x: any) => /guardia/.test(x.nombre))) L.push(`⏰ ${d.nombre} (${d.cron || ""}) — ${d.estado}${d.estado !== "activo" ? " (no corre)" : ""}`);

  // Incidentes recientes.
  const nombresMon = mons.map((m) => m.nombre);
  const inc = nombresMon.length ? await query<any>(`SELECT monitor, severidad, titulo, inicio, fin FROM incidentes WHERE monitor = ANY($1) ORDER BY inicio DESC LIMIT 3`, [nombresMon]).catch(() => []) : [];
  for (const i of inc) L.push(`${i.fin ? "✔️" : "🔴"} incidente ${new Date(i.inicio).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}: ${i.titulo}${i.fin ? "" : " (ABIERTO)"}`);
  if (!F.length) F.push("Nada crítico: está vigilado.");
  return { proyecto: p.nombre, lineas: L, faltas: F };
}

export async function fichasTodos(): Promise<Ficha[]> {
  const xs = await query<{ nombre: string }>(`SELECT nombre FROM proyectos ORDER BY nombre`);
  const out: Ficha[] = [];
  for (const x of xs) out.push(await fichaProyecto(x.nombre));
  return out;
}

export const textoFicha = (f: Ficha) => `*${f.proyecto}*\n${f.lineas.join("\n")}\n⚠️ Falta:\n${f.faltas.map((x) => `• ${x}`).join("\n")}`;
