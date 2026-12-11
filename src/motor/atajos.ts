// ARCHIVO: src/motor/atajos.ts
// Atajos del jefe por WhatsApp que NO pasan por un modelo (rápidos, gratis, exactos):
//   «no me molestes» [por N horas] · «ya puedes escribirme» · «más» · «cancela E-xxxx»
import { fijarNoMolestar, ultimoCompleto } from "./avisos.js";

const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" });
const NUM: Record<string, number> = { una: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, ocho: 8, diez: 10, doce: 12, media: 0.5 };

/** «Deja de llenarme de notificaciones», «no me escribas hasta que te diga», «dame un break»… → no molestar
 *  (antes caía en «para todo» y los avisos seguían llegando). Va ANTES del botón de parar. */
export async function atajoSilencio(texto: string): Promise<string | null> {
  const t = texto.trim().toLowerCase();
  if (t.length > 220) return null;
  const pide = /(deja(r)? de (llenarme|mandarme|enviarme|escribirme)|no (me )?(escribas|mandes|env[ií]es) (nada|m[aá]s|notificaciones|avisos)|no me escribas hasta|no quiero (ser molestado|que me escribas|notificaciones)|dame un (break|respiro|descanso)|para (las|los) (notificaciones|avisos)|silencio total|c[aá]llate)/.test(t);
  if (!pide) return null;
  const hastaOrden = /hasta (que|q) (te|yo te) (d[eé]|diga|avise|escriba)|hasta nueva orden|hasta que vuelva/.test(t);
  const h = t.match(/(\d+)\s*(horas?|h\b)/);
  const horas = h ? Number(h[1]) : hastaOrden ? 24 : 3;
  const hasta = await fijarNoMolestar(horas);
  return `Entendido, silencio. No te escribo hasta ${hastaOrden ? "que me digas «ya puedes escribirme»" : `las ${hora(hasta!)}`}, salvo algo urgente de verdad. Lo demás te lo guardo.`;
}

export async function atajoJefe(texto: string): Promise<string | null> {
  const t = texto.trim().toLowerCase().replace(/[¡!¿?.]+$/g, "").replace(/^[¡¿]/, "").trim();
  if (t.length > 80) return null;

  // «no me molestes», «no molestar 2 horas», «silencio por 3 horas», «modo no molestar hasta mañana»
  const nm = t.match(/^(?:modo\s+)?(?:no\s+me\s+molest[ée]s|no\s+molestar|silencio|no\s+me\s+escrib[aa]s|d[ée]jame\s+tranquilo|necesito\s+concentrarme)(?:\s+(?:por|durante|unas?|las?|hasta)?\s*(?:(\d+(?:[.,]\d+)?|una?|dos|tres|cuatro|cinco|seis|ocho|diez|doce|media)\s*(horas?|h|hrs?|minutos?|min)|(mañana|la\s+noche|hoy)))?$/);
  if (nm) {
    let horas = 2;
    if (nm[1]) { const n = NUM[nm[1]] ?? Number(nm[1].replace(",", ".")); horas = /^min/.test(nm[2]) ? n / 60 : n; }
    else if (nm[3]) { const ahora = new Date(); const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Bogota", hour: "numeric", hourCycle: "h23" }).format(ahora)); horas = Math.max(1, (24 - h) + 7); }
    const hasta = await fijarNoMolestar(Math.max(0.25, Math.min(horas, 72)));
    return `Va, no te escribo hasta las ${hora(hasta!)} salvo que algo sea urgente de verdad. Lo demás te lo guardo.`;
  }
  if (/^(ya\s+)?(puedes\s+(volver\s+a\s+)?(escribirme|hablarme|molestarme)|quita(r)?\s+(el\s+)?(no\s+molestar|silencio)|ya\s+estoy\s+(libre|disponible)|ya\s+volv[ií])$/.test(t)) {
    await fijarNoMolestar(0);
    return "Listo, vuelvo a escribirte normal. Si te guardé algo, te llega en un momento.";
  }

  // «más» / «el detalle»: el último aviso que se recortó
  if (/^(m[aá]s|dame\s+(el\s+)?detalle|el\s+detalle|completo|ver\s+m[aá]s|cu[eé]ntame\s+m[aá]s)$/.test(t)) {
    const c = ultimoCompleto();
    return c ? c.slice(0, 3800) : null;   // si no hay nada recortado, que lo atienda Emilia normal
  }

  // «cancela E-1a2b», «para E-1a2b», «ya no hace falta E-1a2b»
  const ce = t.match(/^(?:cancela(?:r|lo)?|para|det[eé]n|ya\s+no\s+hace\s+falta|olvida)\s+(?:el\s+)?(?:encargo\s+)?e-?([0-9a-f]{3,8})$/);
  if (ce) {
    const { cancelarEncargo } = await import("./administradora.js");
    try { return await cancelarEncargo(ce[1]); } catch (e: any) { return e?.message || String(e); }
  }
  return null;
}
