// ARCHIVO: src/scripts/gasto.ts
// npm run gasto [dias]  → en qué se fue la plata de IA: por día, por quién la pidió, por modelo y las tareas más caras.
import { query, db } from "../db/cliente.js";

const dias = Math.max(1, Number(process.argv[2]) || 7);
const usd = (n: any) => `$${Number(n || 0).toFixed(2)}`;
const W = `c.creado_en >= now() - interval '${dias} days'`;

async function main() {
  console.log(`\n💸 Gasto de IA — últimos ${dias} día(s)\n`);
  const porDia = await query<any>(`SELECT to_char(date_trunc('day', c.creado_en AT TIME ZONE 'America/Bogota'), 'YYYY-MM-DD') d, SUM(costo_usd) t, COUNT(*) n FROM consumo c WHERE ${W} GROUP BY 1 ORDER BY 1`);
  for (const r of porDia) console.log(`  ${r.d}  ${usd(r.t).padStart(8)}  (${r.n} llamadas)`);
  const cc = await query<any>(`SELECT COALESCE(SUM(costo_usd),0) t, COUNT(*) n FROM sesiones_codigo WHERE inicio >= now() - interval '${dias} days'`).catch(() => [{ t: 0, n: 0 }]);
  console.log(`  + Claude Code: ${usd(cc[0].t)} en ${cc[0].n} sesión(es)`);

  // Quién lo pidió: la conversación (whatsapp/panel/examen…) o, si fue de fondo, el archivo que llamó.
  console.log(`\n📍 De dónde salió`);
  const porOrigen = await query<any>(`
    SELECT CASE WHEN c.ejecucion_id IS NOT NULL THEN 'tarea · ' || COALESCE(cv.canal, 'sin canal') ELSE 'fondo · ' || COALESCE(c.origen, '(antes de registrar origen)') END quien,
           SUM(c.costo_usd) t, COUNT(*) n, ROUND(AVG(c.tokens_in + c.cache_lectura + c.cache_escritura)) prom_in
    FROM consumo c LEFT JOIN ejecuciones e ON e.id = c.ejecucion_id LEFT JOIN conversaciones cv ON cv.id = e.conversacion_id
    WHERE ${W} GROUP BY 1 ORDER BY 2 DESC`);
  const total = porOrigen.reduce((a, r) => a + Number(r.t), 0) || 1;
  for (const r of porOrigen) console.log(`  ${usd(r.t).padStart(8)}  ${String(Math.round((Number(r.t) / total) * 100)).padStart(3)}%  ${r.quien}  (${r.n} llamadas, ~${Number(r.prom_in || 0).toLocaleString("es-CO")} tokens de entrada c/u)`);

  // ¿Funciona la caché? Lo que sale de caché cuesta ~10 veces menos. (Solo llamadas registradas desde que se mide.)
  const [k] = await query<any>(`SELECT COALESCE(SUM(tokens_in),0)::bigint n, COALESCE(SUM(cache_lectura),0)::bigint l, COALESCE(SUM(cache_escritura),0)::bigint w FROM consumo c WHERE ${W} AND proveedor = 'anthropic' AND (cache_lectura > 0 OR cache_escritura > 0 OR c.origen IS NOT NULL)`);
  const tot = Number(k.n) + Number(k.l) + Number(k.w);
  if (tot) console.log(`\n♻️ Caché: ${Math.round((Number(k.l) / tot) * 100)}% de la entrada salió de caché (barato) · ${Math.round((Number(k.w) / tot) * 100)}% se escribió en caché · ${Math.round((Number(k.n) / tot) * 100)}% sin caché.`);

  console.log(`\n🧠 Por modelo`);
  for (const r of await query<any>(`SELECT COALESCE(modelo,'?') m, SUM(costo_usd) t, COUNT(*) n FROM consumo c WHERE ${W} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`)) console.log(`  ${usd(r.t).padStart(8)}  ${r.m} (${r.n})`);

  console.log(`\n🔝 Las 10 tareas más caras`);
  for (const r of await query<any>(`
    SELECT SUM(c.costo_usd) t, COUNT(*) n, COALESCE(cv.canal,'?') canal, LEFT(REPLACE(COALESCE(e.pedido,'(sin pedido)'), E'\\n', ' '), 80) pedido, to_char(MIN(c.creado_en) AT TIME ZONE 'America/Bogota', 'MM-DD HH24:MI') cuando
    FROM consumo c JOIN ejecuciones e ON e.id = c.ejecucion_id LEFT JOIN conversaciones cv ON cv.id = e.conversacion_id
    WHERE ${W} GROUP BY e.id, cv.canal, e.pedido ORDER BY 1 DESC LIMIT 10`)) console.log(`  ${usd(r.t).padStart(7)}  ${r.cuando}  [${r.canal}] ${r.pedido}  (${r.n} vueltas)`);
  console.log("");
}
main().catch((e) => { console.error(e?.message || e); process.exitCode = 1; }).finally(() => db.end().catch(() => {}));
