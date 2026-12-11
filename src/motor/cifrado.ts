// ARCHIVO: src/motor/cifrado.ts
// ─────────────────────────────────────────────────────────────────────────────
//  CIFRADO DE LA MEMORIA PERSONAL (AES-256-GCM)
//  Lo personal del jefe (relaciones, problemas, salud, logros, metas…) se
//  guarda cifrado: si alguien copia la base, no lo puede leer.
//  La llave (32 bytes) NO vive en la base:
//    • CEREBRO_LLAVE en el .env (base64), si se definió; si no,
//    • Windows: archivo data/cerebro.llave protegido con DPAPI (el mismo
//      mecanismo de las credenciales de Windows): solo TU usuario de Windows
//      en ESTE PC lo puede abrir. Se crea sola la primera vez.
//    • Otros sistemas: archivo data/cerebro.llave con permisos 600.
//  Respaldo: `npm run cerebro:llave` muestra la llave para guardarla en un
//  lugar seguro (si se reinstala Windows, sin ella no se recupera lo personal).
// ─────────────────────────────────────────────────────────────────────────────
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const ejec = promisify(execFile);
const RUTA = () => path.resolve(process.env.DATA_DIR || "data", "cerebro.llave");
let llave: Buffer | null | undefined;
let avisado = false;
let fallaHasta = 0;   // si DPAPI falló (p. ej. Windows recién arrancado y lento), se reintenta al minuto: no se da por perdida

async function dpapi(modo: "Protect" | "Unprotect", b64: string): Promise<string> {
  // -EncodedCommand (UTF-16LE en base64): sin problemas de comillas ni de $ al pasar por la línea de comandos.
  const ps = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String('${b64}'); [Convert]::ToBase64String([System.Security.Cryptography.ProtectedData]::${modo}($b, [Text.Encoding]::UTF8.GetBytes('Emilia-cerebro'), [System.Security.Cryptography.DataProtectionScope]::CurrentUser))`;
  try {
    const { stdout } = await ejec("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(ps, "utf16le").toString("base64")], { timeout: 90_000, windowsHide: true });
    const r = stdout.trim(); if (!r) throw new Error("PowerShell no devolvió nada"); return r;
  } catch (e: any) { throw new Error(`DPAPI: ${String(e?.stderr || e?.message || e).split("\n").find((l: string) => l.trim()) || "falló"}`); }
}
// Si DPAPI no funciona en este Windows, la llave queda en el archivo (como en Linux), marcada así:
const PLANO = "plano:";

/** La llave de 32 bytes (o null si no se pudo: entonces lo personal queda marcado privado pero sin cifrar, y se avisa). */
export async function obtenerLlave(): Promise<Buffer | null> {
  if (llave !== undefined) return llave;
  if (Date.now() < fallaHasta) return null;
  const env = process.env.CEREBRO_LLAVE;
  if (env) { const b = Buffer.from(env, "base64"); llave = b.length === 32 ? b : null; if (!llave) console.warn("[cifrado] CEREBRO_LLAVE no es de 32 bytes en base64."); return llave; }
  if (process.env.CEREBRO_CIFRADO === "false") return (llave = null);
  try {
    const guardada = (await fs.readFile(RUTA(), "utf8").catch(() => "")).trim();
    if (guardada) {
      let b64 = "";
      if (guardada.startsWith(PLANO)) b64 = guardada.slice(PLANO.length);
      else if (process.platform !== "win32") b64 = guardada;
      else {
        for (let i = 1; i <= 3 && !b64; i++) {   // al arrancar Windows PowerShell puede tardar: 3 intentos
          try { b64 = await dpapi("Unprotect", guardada); }
          catch (e: any) { if (i === 3) { fallaHasta = Date.now() + 60_000; console.warn(`[cifrado] No pude abrir la llave todavía (${e?.message || e}); reintento en 1 min. Lo personal no se guarda mientras tanto.`); return null; } await new Promise((r) => setTimeout(r, 5_000)); }
        }
      }
      const b = Buffer.from(b64, "base64"); if (b.length === 32) return (llave = b);
      throw new Error("la llave guardada está dañada");
    }
    const nueva = crypto.randomBytes(32);
    await fs.mkdir(path.dirname(RUTA()), { recursive: true });
    let contenido = nueva.toString("base64"), protegida = false;
    if (process.platform === "win32") {
      try { contenido = await dpapi("Protect", contenido); protegida = true; }
      catch (e: any) { console.warn(`[cifrado] ${e?.message || e}. Guardo la llave en el archivo sin la protección de Windows (sigue separada de la base).`); contenido = PLANO + contenido; }
    }
    await fs.writeFile(RUTA(), contenido, { mode: 0o600 });
    console.log(`[cifrado] Llave nueva de la memoria personal en ${RUTA()}${protegida ? " (protegida con tu usuario de Windows)" : ""}. Haz el respaldo: npm run respaldo:llaves`);
    return (llave = nueva);
  } catch (e: any) {
    if (!avisado) { avisado = true; console.warn(`[cifrado] No pude obtener la llave (${e?.message || e}): lo personal se guarda sin cifrar.`); }
    return (llave = null);
  }
}
/** Solo pruebas: olvidar la llave en memoria. */
export const _reiniciarLlave = () => { llave = undefined; };

export function cifrar(texto: string, k: Buffer): Buffer {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", k, iv);
  const datos = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), datos]);   // v1 | iv(12) | tag(16) | datos
}
export function descifrar(b: Buffer, k: Buffer): string {
  if (b[0] !== 1) throw new Error("Formato de cifrado desconocido.");
  const iv = b.subarray(1, 13), tag = b.subarray(13, 29), datos = b.subarray(29);
  const d = crypto.createDecipheriv("aes-256-gcm", k, iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(datos), d.final()]).toString("utf8");
}
export const MARCA_CIFRADO = "🔒";
/** Lo que se guarda en la base para un contenido privado: resumen = 🔒 y el texto real cifrado. */
export async function sellar(contenido: string): Promise<{ resumen: string; cifrado: Buffer | null }> {
  const k = await obtenerLlave();
  // Hay llave guardada pero ahora no abre: NO se guarda lo personal en claro (antes se guardaba sin cifrar).
  if (!k && !process.env.CEREBRO_LLAVE && process.env.CEREBRO_CIFRADO !== "false" && (await fs.readFile(RUTA(), "utf8").catch(() => "")).trim()) throw new Error("La memoria privada no está disponible ahora mismo (la llave no abrió); inténtalo en un minuto.");
  return k ? { resumen: MARCA_CIFRADO, cifrado: cifrar(JSON.stringify({ resumen: contenido }), k) } : { resumen: contenido, cifrado: null };
}
/** El resumen legible de un nodo (descifra si está cifrado y hay llave). */
export async function abrirResumen(n: { resumen: string; cifrado?: Buffer | null }): Promise<string> {
  if (!n.cifrado) return n.resumen;
  const k = await obtenerLlave();
  if (!k) return "(recuerdo privado cifrado: falta la llave)";
  try { return JSON.parse(descifrar(n.cifrado, k)).resumen ?? n.resumen; } catch { return "(no pude descifrar este recuerdo)"; }
}
