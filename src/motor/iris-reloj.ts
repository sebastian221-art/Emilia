// ARCHIVO: src/motor/iris-reloj.ts
// ─────────────────────────────────────────────────────────────────────────────
//  Arranque de Iris al prender Emilia: correo en tiempo real + un reloj cada
//  minuto (recordatorios de la agenda, avisos diferidos por el silencio y
//  los demás relojes de Iris que se registren aquí).
// ─────────────────────────────────────────────────────────────────────────────
import { iniciarCorreo } from "./correo.js";
import { revisarRecordatorios } from "./agenda.js";
import { entregarDiferidos } from "./avisos.js";
import { vigilar, asegurarMonitoresSistema } from "./vigilancia.js";
import { revisarAnyEnFondo, informeSemanalSiToca } from "./calidad-any.js";
import { resumenSiToca } from "./resumen-dia.js";
import { radarSiToca } from "./radar.js";
import { suenoSiToca } from "./sueno.js";

type Tarea = { nombre: string; fn: () => Promise<unknown> };
const tareas: Tarea[] = [
  { nombre: "recordatorios", fn: () => revisarRecordatorios() },
  { nombre: "diferidos", fn: () => entregarDiferidos() },
  { nombre: "vigilancia", fn: () => vigilar() },
  { nombre: "any", fn: async () => { revisarAnyEnFondo(); } },   // cada ANY_CADA_MIN (15) por dentro; no frena el reloj
  { nombre: "any_informe", fn: () => informeSemanalSiToca() },
  { nombre: "resumen", fn: () => resumenSiToca() },
  { nombre: "radar", fn: () => radarSiToca() },               // Soga: la corrida va en segundo plano
  { nombre: "sueno", fn: () => suenoSiToca() },               // Lara: consolidación nocturna de la memoria
  { nombre: "lyra", fn: () => import("./terceros.js").then((t) => t.revisarTerceros()) },
  { nombre: "gestiones", fn: () => import("./gestiones.js").then((g) => g.revisarGestiones()) },
  { nombre: "emilia_encargos", fn: async () => { if (new Date().getMinutes() % 5 === 0) await import("./administradora.js").then((a) => a.seguimientoEncargos()); } },   // demoras y reintentos de lo delegado
  { nombre: "emilia_resumen", fn: () => import("./administradora.js").then((a) => a.resumenEquipoSiToca()) },   // una sola voz: lo no urgente, junto
  { nombre: "emilia_noche", fn: () => import("./vida.js").then((v) => v.nocheEmiliaSiToca()) },   // Emilia: su diario y su curiosidad (después de System)
  { nombre: "emilia_iniciativa", fn: () => import("./vida.js").then((v) => v.iniciativaSiToca()) },   // Emilia: a veces le escribe ella primero
  { nombre: "system", fn: () => import("./evolucion.js").then((e) => e.nocheSiToca()) },   // System: medir, sensores, adaptar (después del sueño de Lara)
  { nombre: "wa_personal", fn: () => import("./whatsapp-personal.js").then((w) => w.revisionProgramadaSiToca()) },   // Lyra: revisión programada de tu WhatsApp   // avisos de terceros pendientes y seguimientos
];
/** Otros módulos de Iris (vigilancia, resúmenes, Any) se cuelgan del mismo reloj. */
export function cadaMinuto(nombre: string, fn: () => Promise<unknown>) { tareas.push({ nombre, fn }); }

let reloj: NodeJS.Timeout | null = null;
let corriendo = false;
export async function tic() {
  if (corriendo) return;
  corriendo = true;
  const { fondoActivo } = await import("./componentes.js");
  try { for (const t of tareas) { if (!(await fondoActivo(t.nombre))) continue; await t.fn().catch((e) => console.warn(`[iris ${t.nombre}]`, e?.message || e)); } }
  finally { corriendo = false; }
}
export function iniciarIris() {
  iniciarCorreo();
  asegurarMonitoresSistema().catch((e) => console.warn("[iris] monitores:", e?.message || e));
  if (reloj) return;
  reloj = setInterval(() => { tic(); }, 60_000);
  setTimeout(() => tic(), 5_000);
  console.log("[iris] reloj activo (agenda, avisos, vigilancia, Any y resúmenes).");
}
