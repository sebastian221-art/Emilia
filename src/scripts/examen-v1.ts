// ARCHIVO: src/scripts/examen-v1.ts
// npm run examen              → corre el examen real (tus pedidos de verdad, modelo de verdad, lo que escribe queda simulado)
// npm run examen:preparar   → carga las tareas v1 (una por herramienta) y desactiva los casos viejos
// npm run examen -- sembrar   → saca casos nuevos de tus mensajes reales (luego los confirmas en Actividad → Examen)
// Sale con código 1 si la nota BAJÓ respecto a la mejor anterior: así un cambio que empeora no entra.
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";

const C = { r: "\x1b[0m", g: "\x1b[32m", rojo: "\x1b[31m", d: "\x1b[2m", b: "\x1b[1m" };
const LOGS = path.resolve(process.env.LOGS_DIR || "logs"); fs.mkdirSync(LOGS, { recursive: true });
const archivoLog = path.join(LOGS, `examen-v1-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.log`);
(async () => {
  const { iniciarRegistro } = await import("../registro/cargar.js");
  const silencio = console.log; console.log = () => {};
  await iniciarRegistro();
  // Por si la base aún no tiene las columnas del examen v1 (p. ej. git pull sin npm run migrate).
  const { query } = await import("../db/cliente.js");
  await query(`ALTER TABLE examen_casos ADD COLUMN IF NOT EXISTS modo TEXT NOT NULL DEFAULT 'simulado'`);
  await query(`ALTER TABLE examen_casos ADD COLUMN IF NOT EXISTS orden INT NOT NULL DEFAULT 1000`);
  const E = await import("../motor/examen-v1.js");
  let codigo = 0;
  if (process.argv.includes("preparar")) {
    const { prepararCatalogo, CATALOGO_V1 } = await import("../motor/examen-catalogo-v1.js");
    const r = await prepararCatalogo();
    console.log = silencio;
    const porSalon = CATALOGO_V1.reduce((m: Record<string, number>, c) => ((m[c.salon] = (m[c.salon] || 0) + 1), m), {});
    console.log(`Examen v1 listo: ${r.cargados} tareas (${Object.entries(porSalon).map(([k, n]) => `${k} ${n}`).join(" · ")}). ${r.desactivados} caso(s) viejos desactivados (no borrados).`);
  } else if (process.argv.includes("sembrar")) {
    const r = await E.sembrarCasos(Number(process.env.EXAMEN_CASOS || 50));
    console.log = silencio;
    console.log(`${r.nuevos} caso(s) nuevo(s) de tus mensajes · ${r.total} en total. Revísalos y confírmalos en el panel: Actividad → Examen.`);
  } else {
    const r = await E.correrExamen({ avance: (t) => { silencio(t.startsWith("✅") ? C.g + t + C.r : t.startsWith("❌") ? C.rojo + t + C.r : C.d + t + C.r); fs.appendFileSync(archivoLog, `${new Date().toISOString()} ${t}\n`); } });
    console.log = silencio;
    console.log(`\n${C.b}Nota: ${r.nota}% (${r.bien}/${r.total})${r.anterior != null ? ` · mejor anterior: ${r.anterior}%` : ""}${C.r}`);
    if (r.bajo) { console.log(`${C.rojo}⚠ La nota BAJÓ. Lo último que cambió no debería entrar.${C.r}`); codigo = 1; }
    console.log(`Informe: ${r.archivo}\nLog: ${archivoLog}`);
  }
  const { db } = await import("../db/cliente.js"); await db.end().catch(() => {});
  process.exit(codigo);
})().catch((e) => { console.error(e?.message || e); process.exit(1); });
