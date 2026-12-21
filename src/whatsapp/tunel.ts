// ARCHIVO: src/whatsapp/tunel.ts
import ngrok from "@ngrok/ngrok";

/**
 * Levanta el túnel ngrok al arrancar el servidor. Si NGROK_AUTHTOKEN no está
 * configurado, no hace nada (el sistema funciona igual sin webhook externo).
 * Imprime la URL exacta lista para pegar en Meta.
 */
/** La URL pública del túnel en esta corrida (la usa Arca para probar el webhook de punta a punta). */
export let urlTunel: string | null = null;

let listenerActual: any = null, reintento: NodeJS.Timeout | null = null, intentos = 0, vigilante: NodeJS.Timeout | null = null;

/** Si el túnel no levantó (sin internet al arrancar) o se cae después, se reintenta solo:
 *  antes quedaba muerto hasta el próximo reinicio y Emilia no recibía WhatsApp (el 20-dic, ~12 h). */
function reintentarLuego(puerto: number) {
  if (reintento) return;
  const seg = [30, 60, 120, 300][Math.min(intentos, 3)];
  intentos++;
  reintento = setTimeout(() => { reintento = null; iniciarTunel(puerto).catch(() => {}); }, seg * 1000);
  reintento.unref?.();
}
function vigilarTunel(puerto: number) {
  if (vigilante) return;
  vigilante = setInterval(async () => {
    if (!urlTunel) return;
    try {
      const r = await fetch(`${urlTunel}/webhook/whatsapp`, { signal: AbortSignal.timeout(15_000), headers: { "ngrok-skip-browser-warning": "1" } });
      if (!r.headers.get("ngrok-error-code")) return;   // respondió Emilia (aunque sea 403): el túnel está vivo
      console.warn(`[túnel] ngrok dice que el túnel no llega (${r.headers.get("ngrok-error-code")}): lo vuelvo a levantar.`);
    } catch { return; }   // sin internet: no hay nada que hacer todavía
    try { await listenerActual?.close?.(); } catch { /* ya estaba cerrado */ }
    urlTunel = null; listenerActual = null;
    iniciarTunel(puerto).catch(() => {});
  }, 5 * 60_000);
  vigilante.unref?.();
}

export async function iniciarTunel(puerto: number): Promise<string | null> {
  const authtoken = process.env.NGROK_AUTHTOKEN;
  if (!authtoken) {
    console.log("(ngrok no configurado — el webhook de WhatsApp no estará disponible. Agrega NGROK_AUTHTOKEN al .env para activarlo.)");
    return null;
  }
  try {
    // `puerto` es la puerta pública (solo webhooks); el panel nunca pasa por acá.
    const opciones: any = { addr: `127.0.0.1:${puerto}`, authtoken };
    // Si tienes un dominio fijo, ponelo en NGROK_DOMAIN del .env.
    if (process.env.NGROK_DOMAIN) opciones.domain = process.env.NGROK_DOMAIN;

    const listener = await ngrok.forward(opciones);
    const url = listener.url();
    urlTunel = url ?? null; listenerActual = listener;
    if (intentos) console.log(`[túnel] ngrok volvió a conectar tras ${intentos} intento(s).`);
    intentos = 0; vigilarTunel(puerto);
    console.log("\n════════════════════════════════════════");
    console.log(" Túnel ngrok activo");
    console.log(`   URL pública:   ${url}`);
    console.log(`   Webhook Meta:  ${url}/webhook/whatsapp`);
    console.log(`   Publica solo:  /webhook/whatsapp y /api/eventos/* (el panel NO es accesible desde internet)`);
    console.log(`   Verify token:  ${process.env.WHATSAPP_VERIFY_TOKEN ?? "(falta WHATSAPP_VERIFY_TOKEN)"}`);
    console.log("════════════════════════════════════════\n");
    return url ?? null;
  } catch (e: any) {
    console.error(`No se pudo levantar ngrok: ${e?.message ?? e}. Reintento solo en ${[30, 60, 120, 300][Math.min(intentos, 3)]} s.`);
    reintentarLuego(puerto);
    return null;
  }
}