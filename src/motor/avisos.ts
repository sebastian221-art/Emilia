// ARCHIVO: src/motor/avisos.ts
// ─────────────────────────────────────────────────────────────────────────────
//  AVISOS AL JEFE con horas de silencio, y configuración de Iris.
//   avisarJefe(texto, "critico")  → sale siempre, ya.
//   avisarJefe(texto, "normal")   → sale ya, salvo en horas de silencio: se guarda
//                                    y se entrega junto al terminar el silencio.
//  La configuración (personas importantes, silencio, horarios de resúmenes)
//  vive en iris_config y se cambia por WhatsApp con iris_configurar.
// ─────────────────────────────────────────────────────────────────────────────
import { query } from "../db/cliente.js";

export interface PersonaImportante { nombre: string; correo?: string; dominio?: string; nota?: string }
export interface ConfigIris {
  silencio: { desde: string; hasta: string } | null;         // "22:00" → "07:00", hora de Bogotá
  personas_importantes: PersonaImportante[];
  resumen_manana: string | null;                             // "07:00" o null
  resumen_noche: string | null;                              // "21:00" o null
  correo_avisar_desde: number;                               // importancia mínima para avisar al instante (1..5)
  correo_silenciados: string[];                              // correos o dominios que NUNCA se avisan ("@ejemplo.com", "x@y.com")
  no_molestar_hasta: string | null;                          // ISO: hasta cuándo no te escribe nada que no sea crítico
}
const POR_DEFECTO: ConfigIris = { silencio: null, personas_importantes: [], resumen_manana: "07:00", resumen_noche: null, correo_avisar_desde: 4, correo_silenciados: [], no_molestar_hasta: null };

let cache: { cfg: ConfigIris; t: number } | null = null;
export async function configIris(): Promise<ConfigIris> {
  if (cache && Date.now() - cache.t < 30_000) return cache.cfg;
  const filas = await query<{ clave: string; valor: any }>(`SELECT clave, valor FROM iris_config`).catch(() => [] as any[]);
  const cfg: any = { ...POR_DEFECTO };
  for (const f of filas) cfg[f.clave] = f.valor;
  cache = { cfg, t: Date.now() };
  return cfg;
}
export async function guardarConfigIris(cambios: Partial<ConfigIris>): Promise<ConfigIris> {
  for (const [k, v] of Object.entries(cambios)) {
    if (v === undefined) continue;
    await query(`INSERT INTO iris_config (clave, valor) VALUES ($1, $2) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now()`, [k, JSON.stringify(v)]);
  }
  cache = null;
  return configIris();
}

/** Hora y minutos actuales en Bogotá. */
export function ahoraBogota(fecha = new Date()): { h: number; m: number; dia: number } {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(fecha);
  const v = (t: string) => p.find((x) => x.type === t)?.value || "0";
  return { h: Number(v("hour")), m: Number(v("minute")), dia: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(v("weekday")) };
}
const minutos = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return (h || 0) * 60 + (m || 0); };

/** ¿Está activo el «no me molestes»? */
export function noMolestar(cfg: ConfigIris, fecha = new Date()): boolean {
  return !!cfg.no_molestar_hasta && Date.parse(cfg.no_molestar_hasta) > fecha.getTime();
}
/** «No me molestes» por N horas (0 = quitarlo). Lo usan el atajo de WhatsApp, la tool y la oficina. */
export async function fijarNoMolestar(horas: number): Promise<string | null> {
  // horas < 0 = hasta nueva orden (10 años); si no, máx. 72 h.
  const hasta = horas < 0 ? new Date(Date.now() + 3650 * 86_400_000).toISOString() : horas > 0 ? new Date(Date.now() + Math.min(horas, 72) * 3_600_000).toISOString() : null;
  await guardarConfigIris({ no_molestar_hasta: hasta });
  return hasta;
}

export function enSilencio(cfg: ConfigIris, fecha = new Date()): boolean {
  if (noMolestar(cfg, fecha)) return true;
  if (!cfg.silencio?.desde || !cfg.silencio?.hasta) return false;
  const { h, m } = ahoraBogota(fecha), ahora = h * 60 + m, d = minutos(cfg.silencio.desde), a = minutos(cfg.silencio.hasta);
  return d <= a ? ahora >= d && ahora < a : ahora >= d || ahora < a;
}

/**
 * Sale por el "cuaderno" del agente (conversación de delegación colgada de la del
 * jefe con Emilia): queda en la memoria del agente Y de Emilia, así cuando el jefe
 * responde "contéstale que sí", quien lo atienda sabe de qué se habla.
 */
async function enviar(texto: string, agente = "iris"): Promise<boolean> {
  const jefe = process.env.WHATSAPP_NUMERO_JEFE;
  if (!jefe) return false;
  try {
    const { agenteDeWhatsapp } = await import("../whatsapp/agente-canal.js");
    const { obtenerOCrearConversacion } = await import("../dominio/conversaciones.js");
    const { entregarTexto } = await import("./entrega.js");
    const admin = await agenteDeWhatsapp();
    const [ag] = await query<{ id: string }>(`SELECT id FROM agentes WHERE lower(nombre) = lower($1) AND estado = 'activo' LIMIT 1`, [agente]);
    if (admin) {
      const raiz = await obtenerOCrearConversacion(admin.id, "whatsapp", jefe.replace(/\D/g, ""));
      const conv = ag && ag.id !== admin.id ? await obtenerOCrearConversacion(ag.id, "delegacion", raiz.id) : raiz;
      await entregarTexto(conv, texto.slice(0, 3900));
      return true;
    }
  } catch { /* sin agentes: directo */ }
  const { enviarTextoWhatsapp } = await import("../whatsapp/enviar.js");
  const r = await enviarTextoWhatsapp(jefe, texto.slice(0, 3900)).catch((e) => ({ ok: false, error: String(e) }));
  return !!r.ok;
}

// ── «más»: el último aviso largo que se recortó, para dártelo completo si lo pides ──
let completo: { texto: string; t: number } | null = null;
export function guardarCompleto(texto: string) { completo = { texto, t: Date.now() }; }
export function ultimoCompleto(): string | null { return completo && Date.now() - completo.t < 6 * 3_600_000 ? completo.texto : null; }

/** Recorta un aviso a pocas líneas: por WhatsApp se lee como de una persona, no como un informe. */
export function recortarAviso(texto: string, lineas = 4, max = 420): string {
  const ls = texto.split("\n").filter((l, i, a) => l.trim() || (i > 0 && a[i - 1].trim()));
  if (ls.length <= lineas && texto.length <= max) return texto;
  guardarCompleto(texto);
  let corto = ls.slice(0, lineas).join("\n");
  if (corto.length > max) corto = corto.slice(0, max).replace(/\s+\S*$/, "") + "…";
  return `${corto}\n_(di «más» si quieres el detalle)_`;
}

/** Aviso al jefe respetando las horas de silencio (lo crítico sale siempre). */
/** agente: quién habla (su cuaderno guarda el contexto para que pueda seguir la conversación). */
export async function avisarJefe(texto: string, nivel: "critico" | "normal" = "normal", origen = "iris", agente = "iris"): Promise<"enviado" | "diferido" | "fallo"> {
  const cfg = await configIris();
  // Reglas por fuente (enviar / resumen / nunca) y nada repetido en 6 h. Lo crítico siempre sale, salvo «nunca».
  const R = await import("./avisos-reglas.js");
  const fuente = R.fuenteDeLaPila(), h = R.huella(texto);
  const modo = await R.reglaDe(fuente);
  if (modo === "nunca") { await R.anotar(fuente, nivel, "apagado", texto, h); return "diferido"; }
  if (nivel !== "critico" && await R.yaSalio(fuente, h)) { await R.anotar(fuente, nivel, "repetido", texto, h); return "diferido"; }
  if (nivel !== "critico" && modo === "resumen") {
    await query(`INSERT INTO avisos_diferidos (texto, origen, digesto) VALUES ($1, $2, true)`, [texto, R.FUENTES[fuente]?.nombre || fuente]);
    await R.anotar(fuente, nivel, "resumen", texto, h);
    return "diferido";
  }
  const anotarFinal = async (r: "enviado" | "diferido" | "fallo", estado?: string) => { await R.anotar(fuente, nivel, estado || (r === "enviado" ? "enviado" : r === "fallo" ? "fallo" : "silencio"), texto, h); return r; };
  // Una sola voz: lo no urgente de ciertos agentes espera al resumen de Emilia (a las horas configuradas).
  if (nivel !== "critico") {
    const { vaAlResumen } = await import("./administradora.js");
    if (await vaAlResumen(origen, agente).catch(() => false)) {
      await query(`INSERT INTO avisos_diferidos (texto, origen, digesto) VALUES ($1, $2, true)`, [texto, agente || origen]);
      return anotarFinal("diferido", "resumen");
    }
  }
  if (nivel !== "critico" && enSilencio(cfg)) {
    await query(`INSERT INTO avisos_diferidos (texto, origen) VALUES ($1, $2)`, [texto, origen]);
    return anotarFinal("diferido", "silencio");
  }
  const salio = await enviar(nivel === "critico" ? texto : recortarAviso(texto), agente);
  // Sin red (o WhatsApp caído): no se pierde. Queda guardado y el reloj lo entrega cuando vuelva la conexión.
  if (!salio) await query(`INSERT INTO avisos_diferidos (texto, origen) VALUES ($1, $2)`, [`(no te llegó a su hora) ${texto}`, origen]).catch(() => {});
  return anotarFinal(salio ? "enviado" : "fallo");
}

/** Al terminar el silencio, entrega lo guardado en UN mensaje. Lo llama el reloj cada minuto. */
export async function entregarDiferidos(): Promise<number> {
  const cfg = await configIris();
  if (enSilencio(cfg)) return 0;
  const xs = await query<{ id: string; texto: string; creado_en: string }>(`SELECT id, texto, creado_en FROM avisos_diferidos WHERE enviado_en IS NULL AND NOT digesto ORDER BY creado_en`);
  if (!xs.length) return 0;
  const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit" });
  // Corto: una línea por aviso (el detalle se pide con «más» o «lee el correo #ref»).
  const linea = (t: string) => t.replace(/\*/g, "").split("\n").filter((l) => l.trim()).slice(0, 2).join(" — ").slice(0, 160);
  const lista = xs.slice(0, 8).map((x) => `• ${hora(x.creado_en)} ${linea(x.texto)}`).join("\n");
  const texto = `🌙 Lo que quedó guardado (${xs.length}):\n${lista}${xs.length > 8 ? `\n…y ${xs.length - 8} más. Di «más» para verlos.` : ""}`;
  guardarCompleto(xs.map((x) => `🕐 ${hora(x.creado_en)} · ${x.texto}`).join("\n\n"));
  if (await enviar(texto)) await query(`UPDATE avisos_diferidos SET enviado_en = now() WHERE id = ANY($1::uuid[])`, [xs.map((x) => x.id)]);
  return xs.length;
}
