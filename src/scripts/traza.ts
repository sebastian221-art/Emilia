// ARCHIVO: src/scripts/traza.ts
// npm run traza -- "qué sabes de mí"   → paso a paso de la ÚLTIMA vez que Emilia atendió ese pedido
// (herramientas, verificaciones, correcciones) y lo que respondió. Para entender por qué contestó raro.
import { query, db } from "../db/cliente.js";

async function main() {
  const q = process.argv.slice(2).join(" ").trim();
  const [e] = await query<any>(`SELECT e.id, e.pedido, e.inicio, e.respuesta, cv.canal FROM ejecuciones e LEFT JOIN conversaciones cv ON cv.id = e.conversacion_id
    WHERE ${q ? "e.pedido ILIKE '%' || $1 || '%'" : "true"} ORDER BY e.inicio DESC LIMIT 1`, q ? [q] : []);
  if (!e) { console.log(`No encontré ninguna tarea con «${q}».`); return; }
  console.log(`\n🧾 ${new Date(e.inicio).toLocaleString("es-CO", { timeZone: "America/Bogota" })} · [${e.canal || "?"}] ${e.pedido}\n`);
  for (const p of await query<any>(`SELECT tipo, detalle FROM pasos WHERE ejecucion_id = $1 ORDER BY creado_en`, [e.id]))
    console.log(`${{ tool: "🔧", verificacion: "🛡️", error: "❌", pensamiento: "💭", plan: "🗺️" }[p.tipo as string] || "•"} ${p.tipo}: ${String(p.detalle || "").replace(/\s+/g, " ").slice(0, 400)}`);
  const [c] = await query<any>(`SELECT COALESCE(SUM(costo_usd),0) t, COUNT(*) n FROM consumo WHERE ejecucion_id = $1`, [e.id]).catch(() => [{ t: 0, n: 0 }]);
  console.log(`\n💬 Respondió:\n${String(e.respuesta || "(nada)").slice(0, 1500)}\n\n💸 ${c.n} llamadas al modelo · $${Number(c.t).toFixed(3)}\n`);
}
main().catch((e) => { console.error(e?.message || e); process.exitCode = 1; }).finally(() => db.end().catch(() => {}));
