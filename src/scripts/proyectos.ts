// npm run proyectos [nombre] → ficha de vigilancia de cada proyecto y lo que le falta.
import { db } from "../db/cliente.js";
import { fichaProyecto, fichasTodos, textoFicha } from "../motor/proyecto-revision.js";
const n = process.argv[2];
(n ? fichaProyecto(n).then((f) => [f]) : fichasTodos())
  .then((fs) => console.log("\n" + fs.map((f) => textoFicha(f).replace(/\*/g, "")).join("\n\n────────\n\n") + "\n"))
  .catch((e) => { console.error(e?.message || e); process.exitCode = 1; }).finally(() => db.end().catch(() => {}));
