// ARCHIVO: src/scripts/proyecto-aplicar.ts
// npm run proyecto:aplicar -- any   → aplica proyectos/any/proyecto.json en Emilia:
//   registra/actualiza el proyecto (ruta, rama, tests, salud), crea la vigilancia de su salud (URL)
//   y de sus despliegues en Railway. Se puede correr las veces que quieras (no duplica).
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { query, db } from "../db/cliente.js";

async function main() {
  const nombre = process.argv[2];
  if (!nombre) { console.log("Uso: npm run proyecto:aplicar -- <proyecto>   (carpetas en proyectos/)"); return; }
  const dir = path.resolve("proyectos", nombre);
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, "proyecto.json"), "utf8"));
  const salud = (cfg.salud || [])[0]?.url || null;

  // 1) Proyecto: si ya estaba registrado con otro nombre en la misma carpeta (p. ej. any_chat_bot_cc), se renombra.
  const [mismo] = await query<any>(`SELECT id, nombre FROM proyectos WHERE lower(nombre) = lower($1) OR lower(replace(ruta,'/','\\')) = lower(replace($2,'/','\\')) ORDER BY (lower(nombre) = lower($1)) DESC LIMIT 1`, [nombre, cfg.ruta_pc || ""]);
  if (mismo) {
    await query(`UPDATE proyectos SET nombre = $2, ruta = COALESCE($3, ruta), rama_base = COALESCE($4, rama_base), cmd_test = COALESCE($5, cmd_test), notas = COALESCE($6, notas), url_salud = COALESCE($7, url_salud), actualizado_en = now() WHERE id = $1`,
      [mismo.id, nombre, cfg.ruta_pc || null, cfg.rama || null, cfg.cmd_test || null, cfg.notas || null, salud]);
    console.log(`✔ Proyecto ${mismo.nombre !== nombre ? `${mismo.nombre} → ` : ""}${nombre} actualizado.`);
  } else {
    await query(`INSERT INTO proyectos (nombre, ruta, rama_base, cmd_test, notas, url_salud) VALUES ($1,$2,$3,$4,$5,$6)`, [nombre, cfg.ruta_pc, cfg.rama || "main", cfg.cmd_test || null, cfg.notas || null, salud]);
    console.log(`✔ Proyecto ${nombre} registrado.`);
  }
  if (cfg.ruta_pc && !fs.existsSync(cfg.ruta_pc)) console.log(`  ⚠️ La carpeta ${cfg.ruta_pc} no existe en este PC.`);

  // 2) Salud por URL. El monitor genérico viejo de Any (con la URL de antes) se apaga para no tener dos.
  if (nombre === "any") await query(`UPDATE monitores SET activo = false WHERE nombre = 'Any (chatbot)'`);
  const seg = Math.max(60, Math.round((cfg.cada_min || 5) * 60 / 2));   // 2 fallos seguidos ≈ el umbral de caída (5 min)
  for (const s of cfg.salud || []) {
    await query(`INSERT INTO monitores (nombre, tipo, config, cada_seg, fallos_para_alertar, critico, activo) VALUES ($1,'url',$2,$3,2,$4,true)
                 ON CONFLICT (nombre) DO UPDATE SET config = EXCLUDED.config, cada_seg = EXCLUDED.cada_seg, critico = EXCLUDED.critico, activo = true`,
      [s.nombre, JSON.stringify({ url: s.url, esperado: s.esperado, latencia_max_ms: s.latencia_max_ms, proyecto: nombre }), seg, !!s.critico]);
    console.log(`✔ Vigilancia de salud: ${s.nombre} → ${s.url} (cada ${seg / 60} min, ${s.critico ? "urgente: avisa aunque estés en silencio" : "normal"})`);
  }

  // 3) Despliegues en Railway.
  if (cfg.railway?.servicios?.length) {
    if (!process.env.RAILWAY_TOKEN) console.log("  ⚠️ Falta RAILWAY_TOKEN: no puedo vigilar los despliegues.");
    else {
      const { listarServicios } = await import("../motor/railway-ops.js");
      const todos = await listarServicios().catch((e: any) => { console.log(`  ⚠️ Railway: ${e?.message || e}`); return []; });
      for (const nom of cfg.railway.servicios) {
        const s = todos.find((x) => x.servicio.toLowerCase() === String(nom).toLowerCase() && (!cfg.railway.proyecto || x.proyecto === cfg.railway.proyecto) && x.entorno === "production")
          || todos.find((x) => x.servicio.toLowerCase() === String(nom).toLowerCase());
        if (!s) { console.log(`  ⚠️ No encontré «${nom}» en Railway.`); continue; }
        const n = `${nombre} · Railway ${s.servicio}`;
        await query(`INSERT INTO monitores (nombre, tipo, config, cada_seg, fallos_para_alertar, critico, activo) VALUES ($1,'railway',$2,$3,1,true,true)
                     ON CONFLICT (nombre) DO UPDATE SET config = EXCLUDED.config, activo = true`,
          [n, JSON.stringify({ servicio_id: s.servicio_id, entorno_id: s.entorno_id, servicio: s.servicio, proyecto: nombre, proyecto_railway: s.proyecto, dominio: s.dominio }), seg]);
        console.log(`✔ Vigilancia de despliegues: ${s.proyecto}/${s.servicio} (último: ${s.ultimo?.status || "?"})`);
      }
    }
  }
  console.log(`\nManual: proyectos/${nombre}/manual.md (Emilia lo lee solo cuando hablan de ${nombre}). Ficha: npm run proyectos ${nombre}\n`);
}
main().catch((e) => { console.error(e?.message || e); process.exitCode = 1; }).finally(() => db.end().catch(() => {}));
