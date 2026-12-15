// ARCHIVO: src/scripts/control.ts
// ─────────────────────────────────────────────────────────────────────────────
//  Control simple de Emilia desde la terminal (cualquier carpeta del proyecto):
//    npm run estado      → ¿está prendida? desde cuándo, versión, vigía
//    npm run reiniciar   → la reinicia (rápido: el vigía relanza el servidor)
//    npm run apagar      → la apaga del todo (hasta que la prendas o reinicies el PC)
//    npm run prender     → la prende en segundo plano (tarea «Emilia» de Windows)
// ─────────────────────────────────────────────────────────────────────────────
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import dotenv from "dotenv";
dotenv.config();

const PORT = Number(process.env.PORT ?? 3000);
const DATA = path.resolve(process.env.DATA_DIR || "data");
const esWin = process.platform === "win32";
const C = { r: "\x1b[0m", b: "\x1b[1m", g: "\x1b[32m", y: "\x1b[33m", rojo: "\x1b[31m", d: "\x1b[2m" };
const orden = (process.argv[2] || "estado").toLowerCase();

async function salud(): Promise<any | null> {
  return fetch(`http://127.0.0.1:${PORT}/api/salud`, { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).catch(() => null);
}
function vigia(): any | null {
  try { const e = JSON.parse(fs.readFileSync(path.join(DATA, "vigia.json"), "utf8")); if (e.pid) { try { process.kill(e.pid, 0); e.vivo = true; } catch { e.vivo = false; } } return e; } catch { return null; }
}
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function esperar(cond: () => Promise<boolean>, seg: number) { for (let i = 0; i < seg; i++) { if (await cond()) return true; await dormir(1000); } return false; }
const ps = (cmd: string) => spawnSync("powershell", ["-NoProfile", "-Command", cmd], { encoding: "utf8" });
const tareaExiste = () => esWin && ps("Get-ScheduledTask -TaskName Emilia -ErrorAction SilentlyContinue | Select -Expand TaskName").stdout.trim() === "Emilia";
const tiempo = (s: number) => s < 60 ? `${s} s` : s < 3600 ? `${Math.round(s / 60)} min` : s < 86400 ? `${(s / 3600).toFixed(1)} h` : `${(s / 86400).toFixed(1)} días`;

/** Mata cualquier proceso de Emilia que haya quedado suelto (vigía o servidor). */
function matarSueltos() {
  if (esWin) ps(`Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'vigia\\.ts|src[\\\\/]server\\.ts' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`);
  else spawnSync("pkill", ["-f", "src/(vigia|server)\\.ts"]);
}

async function estado() {
  const s = await salud(), v = vigia();
  if (s) {
    console.log(`\n${C.g}${C.b}● Emilia está PRENDIDA${C.r}`);
    console.log(`  Arriba hace ${tiempo(s.arriba_seg)} · versión ${s.version || "?"} · base de datos ${s.db ? "ok" : `${C.rojo}sin conexión${C.r}`}`);
    console.log(`  Vigía: ${v?.vivo ? `${C.g}sí${C.r} (si se cae, se levanta sola)` : `${C.y}no${C.r} (si se cae, se queda caída)`}`);
    const r = (v?.reinicios || []).filter((x: any) => Date.now() - Date.parse(x.t) < 86_400_000);
    if (r.length) console.log(`  ${C.y}Se cayó ${r.length} vez/veces en 24 h${C.r} (último: ${r[r.length - 1].motivo})`);
    console.log(`  Panel: http://127.0.0.1:${PORT}/emilia\n`);
    console.log(`${C.d}  npm run reiniciar · npm run apagar${C.r}\n`);
  } else {
    console.log(`\n${C.rojo}${C.b}○ Emilia está APAGADA${C.r}${v?.apagadaEn ? ` ${C.d}(la apagaste el ${new Date(v.apagadaEn).toLocaleString("es-CO")})${C.r}` : ""}`);
    if (v?.vivo) console.log(`  ${C.y}El vigía sigue vivo: está arrancándola o esperando tras caídas. Dale 1–2 min y vuelve a mirar.${C.r}`);
    console.log(`\n  Para prenderla: ${C.b}npm run prender${C.r}\n`);
  }
}

async function apagar() {
  if (!(await salud()) && !vigia()?.vivo) { console.log("Ya estaba apagada."); return; }
  console.log("Apagando a Emilia…");
  fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(path.join(DATA, "apagar.pedido"), new Date().toISOString());
  let ok = await esperar(async () => !(await salud()) && !vigia()?.vivo, 25);
  if (!ok) {   // sin vigía o colgada: a la fuerza
    if (esWin && tareaExiste()) ps("Stop-ScheduledTask -TaskName Emilia");
    matarSueltos();
    ok = await esperar(async () => !(await salud()), 10);
  }
  try { fs.unlinkSync(path.join(DATA, "apagar.pedido")); } catch {}
  console.log(ok ? `${C.g}✔ Apagada.${C.r} Para prenderla: npm run prender (o reinicia el PC).` : `${C.rojo}No pude apagarla. Abre el Administrador de tareas y cierra los «Node.js».${C.r}`);
}

async function prender() {
  if (await salud()) { console.log(`${C.g}Ya está prendida.${C.r} (npm run estado)`); return; }
  console.log("Prendiendo a Emilia en segundo plano…");
  const suelto = () => { const h = spawn(process.execPath, ["--import", "tsx", "src/vigia.ts"], { cwd: process.cwd(), detached: true, stdio: "ignore", windowsHide: true }); h.unref(); };
  if (esWin && tareaExiste()) {
    ps("Start-ScheduledTask -TaskName Emilia");
    // Windows ignora «iniciar» si cree que la tarea sigue corriendo (quedó trabada tras un apagado a la fuerza):
    // si a los 25 s no hay vigía, se destraba y se reintenta; si tampoco, se arranca el vigía directo.
    if (!(await esperar(async () => !!vigia()?.vivo || !!(await salud()), 25))) {
      console.log(`${C.y}La tarea de Windows no arrancó; la destrabo…${C.r}`);
      ps("Stop-ScheduledTask -TaskName Emilia"); await dormir(2000); ps("Start-ScheduledTask -TaskName Emilia");
      if (!(await esperar(async () => !!vigia()?.vivo || !!(await salud()), 20))) { console.log(`${C.y}Sigue sin arrancar: prendo el vigía directo.${C.r}`); suelto(); }
    }
  } else suelto();   // sin la tarea de Windows: el vigía queda corriendo suelto, sin ventana
  const ok = await esperar(async () => !!(await salud()), 90);
  console.log(ok ? `${C.g}✔ Prendida.${C.r} Panel: http://127.0.0.1:${PORT}/emilia` : `${C.y}Todavía no responde. Arrancar puede tardar; mira en 1 min con npm run estado (o los logs en la carpeta logs).${C.r}`);
}

async function reiniciar() {
  const v = vigia();
  if ((await salud()) && v?.vivo) {
    console.log("Reiniciando a Emilia…");
    fs.writeFileSync(path.join(DATA, "reiniciar.pedido"), new Date().toISOString());
    await esperar(async () => !(await salud()), 20);
    const ok = await esperar(async () => !!(await salud()), 90);
    console.log(ok ? `${C.g}✔ Reiniciada.${C.r}` : `${C.y}Está arrancando; mira en 1 min con npm run estado.${C.r}`);
    return;
  }
  await apagar(); await prender();
}

/** npm run actualizar: baja lo nuevo aunque el internet esté inestable (limpia DNS y reintenta), instala
 *  dependencias si cambiaron, actualiza los agentes y reinicia a Emilia. */
async function actualizar() {
  // Se compara contra lo último que se APLICÓ (no contra HEAD): si hiciste git pull a mano, igual migra y reinicia.
  const marca = path.resolve(process.env.DATA_DIR || "data", ".ultimo-aplicado");
  const head = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
  let antes = head; try { const x = fs.readFileSync(marca, "utf8").trim(); if (/^[0-9a-f]{40}$/.test(x)) antes = x; } catch { /* primera vez */ }
  let ok = false;
  for (let i = 1; i <= 6 && !ok; i++) {
    if (esWin) spawnSync("ipconfig", ["/flushdns"], { stdio: "ignore" });
    const r = spawnSync("git", ["pull"], { encoding: "utf8" });
    ok = r.status === 0;
    if (!ok) { console.log(`${C.y}Intento ${i}/6: ${(r.stderr || "").trim().split("\n").pop()}${C.r}`); await dormir(i * 5000); }
    else console.log(r.stdout.trim());
  }
  if (!ok) { console.log(`${C.rojo}No pude bajar los cambios: el internet está fallando. Revisa el Wi-Fi y vuelve a correr npm run actualizar.${C.r}`); return; }
  const despues = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
  if (antes === despues) { console.log(`${C.g}Ya estabas al día.${C.r}`); return; }
  if (antes !== head) console.log(`Hay cambios bajados que no se habían aplicado (${antes.slice(0, 7)} → ${despues.slice(0, 7)}); los aplico.`);
  const cambiados = spawnSync("git", ["diff", "--name-only", antes, despues], { encoding: "utf8" }).stdout;
  const npmBin = esWin ? "npm.cmd" : "npm";
  if (/package(-lock)?\.json/.test(cambiados)) { console.log("Instalando dependencias nuevas…"); spawnSync(npmBin, ["install"], { stdio: "inherit", shell: esWin }); }
  if (/src\/db\/.*\.sql/.test(cambiados)) { console.log("Actualizando la base…"); spawnSync(npmBin, ["run", "migrate"], { stdio: "inherit", shell: esWin }); }
  // v1: solo Emilia (los demás agentes están pausados; correr sus crear-* los reactivaría).
  if (/src\/scripts\/crear-emilia\.ts|src\/motor\/salones\.ts/.test(cambiados)) { console.log("Actualizando Emilia (salones)…"); spawnSync(process.execPath, ["--import", "tsx", "src/scripts/crear-emilia.ts"], { stdio: "inherit" }); }
  console.log("Reiniciando a Emilia…");
  await reiniciar();
  try { fs.mkdirSync(path.dirname(marca), { recursive: true }); fs.writeFileSync(marca, despues); } catch { /* sin disco */ }
}

const acciones: Record<string, () => Promise<void>> = { estado, apagar, prender, reiniciar, actualizar };
(acciones[orden] || estado)().then(() => process.exit(0)).catch((e) => { console.error(e?.message || e); process.exit(1); });
