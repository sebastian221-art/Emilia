// ARCHIVO: src/scripts/examen.ts
// npm run examen                → examina TODAS las habilidades de todos los agentes (+ funciones de fondo)
// npm run examen -- iris lyra   → solo esos agentes ·  npm run examen -- fondo → solo funciones de fondo
// npm run examen -- fallidos    → repite solo lo que falló en el último examen
// Todo simulado: nada sale de verdad. Lo ves aquí en vivo, en la oficina (los agentes trabajan)
// y queda en logs/examen-*.log y en exportes/examen-*.md|json.
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";

const agentes = process.argv.slice(2).filter((x) => !x.startsWith("-"));
const LOGS = path.resolve(process.env.LOGS_DIR || "logs"); fs.mkdirSync(LOGS, { recursive: true });
const archivoLog = path.join(LOGS, `examen-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.log`);
const C = { r: "\x1b[0m", g: "\x1b[32m", y: "\x1b[33m", rojo: "\x1b[31m", d: "\x1b[2m", b: "\x1b[1m" };
const color = (t: string) => t.startsWith("✅") ? C.g + t + C.r : t.startsWith("❌") ? C.rojo + t + C.r : t.startsWith("🟡") ? C.y + t + C.r : t.startsWith("▶") ? C.d + t + C.r : t;
(async () => {
  const silencio = console.log; console.log = (...a: any[]) => { if (String(a[0] || "").startsWith("[examen]")) return; };   // el ruido del motor no; el avance sí
  const { correrExamen } = await import("../arca/examen.js");
  const r = await correrExamen({
    agentes,
    avance: (t) => { silencio(color(t)); fs.appendFileSync(archivoLog, `${new Date().toISOString()} ${t}\n`); },
  });
  console.log = silencio;
  console.log(`\n${C.b}${r.texto}${C.r}\n\nInforme completo: ${r.archivo}\nLog: ${archivoLog}\n`);
  const { db } = await import("../db/cliente.js").catch(() => ({ db: null as any }));
  await db?.end?.().catch(() => {});
  process.exit(0);
})().catch((e) => { console.error(e?.message || e); process.exit(1); });
