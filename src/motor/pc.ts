// ARCHIVO: src/motor/pc.ts
// ─────────────────────────────────────────────────────────────────────────────
//  PC — control estructurado de la máquina donde corre Emilia (Windows)
//  PowerShell con timeout, captura de pantalla, abrir apps/URLs, portapapeles,
//  info del sistema. Todo detrás de PC_HABILITADO=true en el .env.
// ─────────────────────────────────────────────────────────────────────────────

import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { ejecutarComando, type SalidaComando } from "./sandbox.js";

export const pcHabilitado = () => (process.env.PC_HABILITADO || "").toLowerCase() === "true";
export const esWindows = process.platform === "win32";

export function exigirPc() { if (!pcHabilitado()) throw new Error("El control del PC está apagado. Pon PC_HABILITADO=true en el .env y reinicia Emilia."); }

/** Ejecuta PowerShell (Windows) o sh (otros) con timeout. */
/** Convierte el stderr en CLIXML de PowerShell en texto legible (solo los errores). */
export function limpiarClixml(t: string): string {
  if (!t || !t.includes("#< CLIXML")) return t;
  const errores = [...t.matchAll(/<S S="(?:Error|Warning)">([\s\S]*?)<\/S>/g)].map((m) => m[1]);
  const dec = (x: string) => x.replace(/_x000D_/g, "").replace(/_x000A_/g, "\n").replace(/_x([0-9A-F]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  return errores.length ? errores.map(dec).join("").replace(/\n{2,}/g, "\n").trim() : "";
}

export async function powershell(script: string, timeoutSeg = 60, cwd = os.homedir()): Promise<SalidaComando> {
  exigirPc();
  if (esWindows) {
    // Sin barras de progreso: con la salida redirigida PowerShell las manda como «#< CLIXML» y tapan el error real.
    const conUtf8 = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; $ProgressPreference = 'SilentlyContinue'\n${script}`;
    const codificado = Buffer.from(conUtf8, "utf16le").toString("base64");
    const r = await ejecutarComando(cwd, `powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${codificado}`, timeoutSeg);
    return { ...r, stderr: limpiarClixml(r.stderr) };
  }
  return ejecutarComando(cwd, script, timeoutSeg);
}

/**
 * Resuelve carpetas conocidas del usuario (Descargas, Escritorio, Documentos, Imágenes)
 * preguntándole a Windows: en equipos con OneDrive o carpetas redirigidas, "Descargas"
 * NO es C:\\Users\\X\\Downloads. Acepta nombres en español e inglés.
 */
const conocidas = new Map<string, string>();
export async function carpetaConocida(nombre: string): Promise<string | null> {
  const clave = nombre.toLowerCase().replace(/[^a-záéíóú]/g, "");
  const mapa: Record<string, { guid?: string; shell: string; ingles: string }> = {
    descargas: { guid: "{374DE290-123F-4565-9164-39C4925E467B}", shell: "Downloads", ingles: "Downloads" }, downloads: { guid: "{374DE290-123F-4565-9164-39C4925E467B}", shell: "Downloads", ingles: "Downloads" },
    escritorio: { shell: "Desktop", ingles: "Desktop" }, desktop: { shell: "Desktop", ingles: "Desktop" },
    documentos: { shell: "Personal", ingles: "Documents" }, documents: { shell: "Personal", ingles: "Documents" },
    imagenes: { shell: "My Pictures", ingles: "Pictures" }, imágenes: { shell: "My Pictures", ingles: "Pictures" }, pictures: { shell: "My Pictures", ingles: "Pictures" },
    videos: { shell: "My Video", ingles: "Videos" }, musica: { shell: "My Music", ingles: "Music" }, música: { shell: "My Music", ingles: "Music" },
  };
  const def = mapa[clave]; if (!def) return null;
  if (conocidas.has(clave)) return conocidas.get(clave)!;
  let ruta: string | null = null;
  if (esWindows) {
    const r = await powershell(`$k='HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders'; $v=(Get-ItemProperty -Path $k).'${def.guid || def.shell}'; if($v){[Environment]::ExpandEnvironmentVariables($v)}`, 15).catch(() => null);
    const t = r?.stdout?.trim(); if (t) ruta = t;
  }
  if (!ruta) ruta = path.join(os.homedir(), def.ingles);
  try { await fs.access(ruta); } catch { ruta = path.join(os.homedir(), def.ingles); }
  conocidas.set(clave, ruta);
  return ruta;
}

/** Normaliza una ruta escrita por el usuario/modelo: ~, nombres de carpetas conocidas en español, etc. */
export async function resolverRuta(entrada: string): Promise<string> {
  let r = (entrada || "~").trim().replace(/^~(?=$|[\\/])/, os.homedir());
  const m = r.match(/^(?:~[\\/])?(descargas|downloads|escritorio|desktop|documentos|documents|im[aá]genes|pictures|videos|m[uú]sica)(?=$|[\\/])(.*)$/i);
  if (m) { const base = await carpetaConocida(m[1]); if (base) r = base + m[2]; }
  return path.resolve(r);
}

const DIR_CAPTURAS = path.resolve(process.env.DATA_DIR || "data", "capturas");

export interface Captura { ruta: string; contenido: Buffer; ancho: number; alto: number; escala: number; origenX: number; origenY: number }

/**
 * Captura de pantalla → PNG. Por defecto SOLO el monitor principal, reducida a
 * `maxAncho` px (los modelos de visión ubican mejor en imágenes moderadas), con
 * rejilla de coordenadas opcional (líneas cada 100 px de la imagen, numeradas)
 * para que el modelo LEA posiciones en vez de estimarlas.
 * `escala` = píxeles reales por píxel de la imagen (para mapear clics).
 */
export async function capturarPantalla(op: { todo?: boolean; maxAncho?: number; rejilla?: boolean } = {}): Promise<Captura> {
  exigirPc();
  await fs.mkdir(DIR_CAPTURAS, { recursive: true });
  const ruta = path.join(DIR_CAPTURAS, `captura_${Date.now()}.png`);
  const maxAncho = op.maxAncho ?? 1280;
  if (esWindows) {
    const r = await powershell(`
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$bounds = ${op.todo ? "[System.Windows.Forms.SystemInformation]::VirtualScreen" : "[System.Windows.Forms.Screen]::PrimaryScreen.Bounds"}
$src = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$g = [System.Drawing.Graphics]::FromImage($src)
try { $g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size) } catch { [Console]::Error.WriteLine("CopyFromScreen: " + $_.Exception.Message + " (¿pantalla bloqueada o Emilia corriendo fuera de tu sesión de Windows?)"); exit 3 }
$g.Dispose()
$escala = [Math]::Max(1.0, $bounds.Width / ${maxAncho})
$w = [int]([Math]::Round($bounds.Width / $escala)); $h = [int]([Math]::Round($bounds.Height / $escala))
$dst = New-Object System.Drawing.Bitmap $w, $h
$g2 = [System.Drawing.Graphics]::FromImage($dst)
$g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g2.DrawImage($src, 0, 0, $w, $h)
${op.rejilla ? `
$pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(140, 255, 0, 255)), 1
$font = New-Object System.Drawing.Font 'Arial', 9, [System.Drawing.FontStyle]::Bold
$brush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(230, 255, 0, 255))
for ($x = 100; $x -lt $w; $x += 100) { $g2.DrawLine($pen, $x, 0, $x, $h); $g2.DrawString([string]$x, $font, $brush, $x + 2, 2) }
for ($y = 100; $y -lt $h; $y += 100) { $g2.DrawLine($pen, 0, $y, $w, $y); $g2.DrawString([string]$y, $font, $brush, 2, $y + 2) }` : ""}
$g2.Dispose()
$dst.Save('${ruta.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png)
$src.Dispose(); $dst.Dispose()
"$w $h $escala $($bounds.X) $($bounds.Y)"`, 40);
    if (r.codigo !== 0) throw new Error(`No pude capturar la pantalla: ${(r.stderr || r.stdout || `código ${r.codigo}`).trim().slice(-400)}`);
    const [w, h, esc, ox, oy] = r.stdout.trim().split("\n").pop()!.trim().split(/\s+/).map((v) => Number(String(v).replace(",", ".")));
    return { ruta, contenido: await fs.readFile(ruta), ancho: w, alto: h, escala: esc || 1, origenX: ox || 0, origenY: oy || 0 };
  } else {
    const r = await ejecutarComando(os.homedir(), `import -window root "${ruta}" || scrot "${ruta}"`, 30);
    if (r.codigo !== 0) throw new Error(`No pude capturar la pantalla (falta 'import' o 'scrot').`);
    return { ruta, contenido: await fs.readFile(ruta), ancho: 0, alto: 0, escala: 1, origenX: 0, origenY: 0 };
  }
}

/** Abre una app, archivo o URL con el programa por defecto. */
export async function abrir(objetivo: string): Promise<SalidaComando> {
  exigirPc();
  if (esWindows) return powershell(`Start-Process -FilePath '${objetivo.replace(/'/g, "''")}'`, 20);
  return ejecutarComando(os.homedir(), `xdg-open "${objetivo}"`, 20);
}

export async function leerPortapapeles(): Promise<string> {
  exigirPc();
  const r = esWindows ? await powershell("Get-Clipboard -Raw", 10) : await ejecutarComando(os.homedir(), "xclip -o -selection clipboard", 10);
  return r.stdout;
}
export async function escribirPortapapeles(texto: string): Promise<void> {
  exigirPc();
  if (esWindows) { await powershell(`Set-Clipboard -Value @'\n${texto}\n'@`, 10); return; }
  await ejecutarComando(os.homedir(), `printf %s "${texto.replace(/"/g, '\\"')}" | xclip -selection clipboard`, 10);
}

export async function infoSistema() {
  const cpus = os.cpus();
  const carga = os.loadavg();
  const total = os.totalmem(), libre = os.freemem();
  let discos = "";
  try {
    const r = esWindows ? await powershell("[System.IO.DriveInfo]::GetDrives() | Where-Object { $_.IsReady -and $_.DriveType -eq 'Fixed' } | ForEach-Object { '{0} libre {1:N1} GB de {2:N1} GB' -f $_.Name, ($_.AvailableFreeSpace/1GB), ($_.TotalSize/1GB) }", 40) : await ejecutarComando(os.homedir(), "df -h --output=target,used,avail | tail -n +2", 10);
    discos = r.stdout.trim() || `(no pude leer los discos: ${(r.stderr || (r.timeout ? "tardó demasiado" : "sin salida")).slice(0, 200)})`;
  } catch (e: any) { discos = `(no pude leer los discos: ${e?.message || e})`; }
  return { host: os.hostname(), so: `${os.type()} ${os.release()}`, usuario: os.userInfo().username, cpu: cpus[0]?.model, nucleos: cpus.length, carga_1m: carga[0], memoria_total_gb: +(total / 1073741824).toFixed(1), memoria_libre_gb: +(libre / 1073741824).toFixed(1), uptime_h: +(os.uptime() / 3600).toFixed(1), discos };
}

/** Comandos que nunca se ejecutan aunque haya aprobación. */
export function comandoProhibido(cmd: string): string | null {
  const c = cmd.toLowerCase();
  if (/format-volume|format\s+[a-z]:|diskpart|clear-disk|remove-partition|bcdedit|reg\s+delete\s+hklm|remove-item\s+.*(-recurse).*(c:\\\\?\s|c:\\\\windows|c:\\\\users\\\\?[^\\]*\s*$)|rm\s+-rf\s+[\/~]\s*$|shutdown|restart-computer|stop-computer|net\s+user\s+.*\/add|disable-computerrestore|vssadmin\s+delete/.test(c)) return "Ese comando está prohibido de forma permanente (destructivo o de sistema).";
  return null;
}