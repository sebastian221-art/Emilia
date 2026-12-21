// ARCHIVO: src/motor/loop.ts
// ─────────────────────────────────────────────────────────────────────────────
//  LOOP DEL AGENTE (Fase 3)
//  Lee del esqueleto exactamente lo que src/esqueleto/piezas.ts declara.
//  - Memoria: si hay conversación, inyecta resumen + últimos mensajes.
//  - Aprobaciones reales: cuando el modelo pide una tool que requiere OK,
//    la ejecución se PERSISTE (hilo completo + tool calls pendientes), se
//    crea la aprobación y se devuelve estado 'esperando_aprobacion'.
//    reanudarEjecucion() retoma exactamente ahí, apruebe o rechace.
//  - Sin heurísticas de nombres: lo que el agente tiene es lo que hay.
// ─────────────────────────────────────────────────────────────────────────────

import { query } from "../db/cliente.js";
import { obtenerAgente } from "../dominio/agentes.js";
import { contextoDeAgente } from "../dominio/documentos.js";
import { obtenerConversacion, type Conversacion } from "../dominio/conversaciones.js";
import { crearAprobacionTool } from "../dominio/aprobaciones.js";
import { llamarModelo, MODELO_POR_DEFECTO } from "./groq.js";
import { MARCA_DINAMICO } from "./anthropic.js";
import { ejecutarTool, ejecutarSkill, crearContexto } from "./ejecutor.js";
import { herramientasDeAgente, type Invocable } from "./herramientas.js";
import { iniciarFlujo } from "./flujo.js";
import { textoAprobacion, detalleAprobacion } from "./aprobacion-texto.js";
import { esFuenteExterna, tieneEfectoExterno, marcarExterno, marcarEjecucion, REGLA_EXTERNO } from "../seguridad/contaminacion.js";
import { historialParaModelo, resumirSiHaceFalta } from "./memoria.js";
import { dentroDePresupuesto } from "./presupuesto.js";
import { conContexto, fijarEjecucion } from "../seguridad/contexto.js";
import { elegirModulos, definicionesActivas, esPseudoToolModulo, moduloDe, resumenModulos } from "./enrutador.js";
import { SALONES } from "./salones.js";
const SALONES_IDS = new Set(SALONES.map((s) => s.id));
import { cancelada } from "./cancelacion.js";
import { entregarTexto } from "./entrega.js";
import { registro } from "../registro/registro.js";
import type { ChatCompletionMessageParam, ChatCompletionTool } from "groq-sdk/resources/chat/completions";
import type { ContextoEjecucion } from "../registro/tipos.js";

export type EstadoTarea = "completada" | "fallida" | "esperando_aprobacion";

export interface ResultadoTarea {
  ok: boolean;
  estado: EstadoTarea;
  respuesta: string;
  ejecucionId: string;
  conversacionId: string | null;
  turnos: number;
  toolCalls: number;
  mensajesEnviados: string[];
  aprobacionId?: string;
}

export interface OpcionesTarea {
  conversacionId?: string | null;
  origen?: "panel" | "whatsapp" | "flujo" | "api" | "evaluacion";
  /** Modo simulado (evaluaciones): las tools que no son de lectura NO se ejecutan; se devuelve un resultado ficticio. */
  simulado?: boolean;
  /** Con simulado: herramientas seguras/reversibles que se ejecutan DE VERDAD (examen real de la v1). */
  reales?: string[];
  /** Texto extra para el system prompt (ej. "hablas con tu jefe por WhatsApp"). */
  contextoCanal?: string;
  /** Modo conversación: cada turno lo lleva el planificador (el cerebro bueno), temperatura más alta, sin empujones de "actuá". */
  conversacion?: boolean;
  /** La tarea nace con contenido externo (mensaje de un tercero, evento de afuera, delegación de una tarea contaminada): las acciones hacia afuera piden OK. */
  contaminada?: string | null;
}

interface ToolCallPendiente {
  id: string;
  nombre: string;
  argumentos: Record<string, unknown>;
  decision?: "aprobada" | "rechazada";
}

/** Cerebro doble: planificador (decide) y ejecutor (hace). Acepta la config vieja (modelo_rapido) como único cerebro. */
function cerebros(ag: any): { planificador: string; ejecutor: string } {
  const c = ag?.cerebro || {};
  const claudeActiva = !!process.env.ANTHROPIC_API_KEY && (process.env.CLAUDE_API_ACTIVA || "true").toLowerCase() !== "false";
  const resolver = (m: string) => (/^(claude|anthropic):/i.test(m) && !claudeActiva ? MODELO_POR_DEFECTO : m);
  const ejecutor = resolver(c.ejecutor || c.modelo_rapido || MODELO_POR_DEFECTO);
  const planificador = resolver(c.planificador || ejecutor);
  return { planificador, ejecutor };
}
function proveedorDe(modelo: string) { return /^(claude|anthropic):/i.test(modelo) ? "anthropic" : "groq"; }

/** Lo que SIEMPRE pide OK, aunque el jefe lo haya ordenado: masivo o sin vuelta atrás. */
export const SIEMPRE_OK = new Set(["any_importar", "jelcom_disparar_envio", "jelcom_reanudar_envio", "jelcom_eliminar_envio", "mensaje_enviar_lista", "codigo_eliminar_proyecto", "mcp_agregar", "mcp_quitar", "github_crear_repo", "railway_rollback"]);

/** ¿El texto está en español? (el ejecutor a veces piensa o escribe en inglés). */
export function pareceEspanol(t: string): boolean {
  const x = ` ${t.toLowerCase()} `;
  const es = (x.match(/\b(el|la|los|las|de|que|en|tu|tienes|para|con|no|hay|está|son|un|una|por|del|se)\b/g) || []).length;
  const en = (x.match(/\b(the|we|need|you|is|are|have|to|and|of|with|this|that)\b/g) || []).length;
  return /[áéíóúñ¿¡]/.test(t) ? es >= en : es > en * 1.5 && es >= 2;
}

interface Estado {
  ejId: string;
  agenteId: string;
  conversacionId: string | null;
  ag: any;
  modelo: string;            // ejecutor (lo mecánico)
  planificador?: string;     // el que decide (primer turno, fallos, cierre). Si no hay, = modelo.
  escalar?: boolean;         // el próximo turno lo toma el planificador
  cierreHecho?: boolean;
  fallos?: number;
  temperatura: number;
  maxTurnos: number;
  maxToolCalls: number;
  mensajes: ChatCompletionMessageParam[];
  pendientes: ToolCallPendiente[];
  turnos: number;
  toolCalls: number;
  mensajesEnviados: string[];
  avisoLargoEnviado?: boolean;
  empujonDado?: boolean;
  reclamoRevisado?: boolean;
  recorteDado?: boolean;
  ordenDirecta?: boolean;   // la pidió el jefe él mismo (panel o su WhatsApp), no una tarea de fondo
  canal?: string;
  conversacion?: boolean;
  empujonPermiso?: boolean;
  enfoqueReanudacion?: string;
  flujoLanzado?: boolean;
  simulado?: boolean;
  modeloBueno?: string;     // al que se sube si una consulta «simple» se complica
  costoAvisado?: boolean;
  reales?: Set<string>;     // examen: estas herramientas SÍ se ejecutan de verdad aunque sea simulado
  modulosActivos?: Set<string>;
  soloTexto?: boolean;
  contaminada?: string | null;
  firmasRecientes?: string[];
  repeticionesSeguidas?: number;
  empujonHonestidad?: boolean;
}

// ─── Arranque ────────────────────────────────────────────────────────────────
export async function correrTarea(agenteId: string, mensajeUsuario: string, op: OpcionesTarea = {}): Promise<ResultadoTarea> {
  // Lo que tú pides directo (panel o tu WhatsApp, sin contenido de afuera) tiene prioridad ante el tope global de gasto.
  const prioridad = (op.origen === "panel" || op.origen === "whatsapp") && !op.contaminada ? "jefe" : "normal";
  return conContexto({ agenteId, ejecucionId: null, prioridad }, () => correrTareaInterna(agenteId, mensajeUsuario, op));
}

async function correrTareaInterna(agenteId: string, mensajeUsuario: string, op: OpcionesTarea): Promise<ResultadoTarea> {
  const ag = await obtenerAgente(agenteId);
  if (!ag) throw new Error("Agente no encontrado");
  if (ag.estado !== "activo") throw new Error(`El agente está en estado '${ag.estado}'. Activalo para que trabaje.`);
  if (!ag.es_administrador && op.origen !== "evaluacion") {   // el examen de Arca prueba aunque esté apagado (todo simulado)
    const { agenteActivo } = await import("./componentes.js");
    if (!(await agenteActivo(ag.nombre))) {
      const [ej0] = await query<{ id: string }>(`INSERT INTO ejecuciones (agente_id, estado, conversacion_id, origen, respuesta, fin) VALUES ($1,'fallida',$2,$3,'apagado (modo pruebas)',now()) RETURNING id`, [agenteId, op.conversacionId ?? null, op.origen || "panel"]);
      return { ok: false, estado: "fallida", respuesta: `${ag.nombre} está apagado (modo pruebas). Préndelo en la oficina → Pruebas.`, ejecucionId: ej0.id, conversacionId: op.conversacionId ?? null, turnos: 0, toolCalls: 0, mensajesEnviados: [] };
    }
  }
  if (!process.env.GROQ_API_KEY && !process.env.ANTHROPIC_API_KEY) throw new Error("Falta ANTHROPIC_API_KEY en el .env de emilia (con Claude basta). Agrégala y reinicia.");

  if (cancelada(op.conversacionId)) {
    const [ej0] = await query<{ id: string }>(`INSERT INTO ejecuciones (agente_id, estado, conversacion_id, origen, respuesta, fin) VALUES ($1,'fallida',$2,$3,'cancelada',now()) RETURNING id`, [agenteId, op.conversacionId ?? null, op.origen || "panel"]);
    return { ok: false, estado: "fallida", respuesta: "cancelada", ejecucionId: ej0.id, conversacionId: op.conversacionId ?? null, turnos: 0, toolCalls: 0, mensajesEnviados: [] };
  }
  const pres = await dentroDePresupuesto(ag);
  if (!pres.ok) {
    const [ej0] = await query<{ id: string }>(`INSERT INTO ejecuciones (agente_id, estado, conversacion_id, origen, respuesta, fin) VALUES ($1,'fallida',$2,$3,$4,now()) RETURNING id`, [agenteId, op.conversacionId ?? null, op.origen || "panel", "presupuesto agotado"]);
    return { ok: false, estado: "fallida", respuesta: `Hoy ya gasté ${pres.gastado.toFixed(2)} USD de mi tope de ${pres.tope} USD. Para seguir, subí el presupuesto en mi esqueleto (gobierno → presupuesto diario) o espera a mañana.`, ejecucionId: ej0.id, conversacionId: op.conversacionId ?? null, turnos: 0, toolCalls: 0, mensajesEnviados: [] };
  }
  const conv = op.conversacionId ? await obtenerConversacion(op.conversacionId) : undefined;
  const { invocables } = await herramientasDeAgente(agenteId);
  const modulosActivos = await elegirModulos(mensajeUsuario, invocables, conv?.resumen?.slice(0, 300), conv?.id);
  const tools = definicionesActivas(invocables, modulosActivos);
  const sistema = await armarSistema(ag, invocables, conv, op.contextoCanal, mensajeUsuario);

  const [ej] = await query<{ id: string }>(
    `INSERT INTO ejecuciones (agente_id, estado, conversacion_id, origen, contaminada, pedido, salones) VALUES ($1,'en_curso',$2,$3,$4,$5,$6) RETURNING id`,
    [agenteId, conv?.id ?? null, op.origen || "panel", op.contaminada ? String(op.contaminada).slice(0, 300) : null, mensajeUsuario.slice(0, 4000), [...modulosActivos].filter((m) => m !== "nucleo" && SALONES_IDS.has(m))]);
  fijarEjecucion(ej.id);

  const mensajes: ChatCompletionMessageParam[] = [{ role: "system", content: sistema }];
  if (conv) mensajes.push(...await historialParaModelo(conv, ag.memoria));
  mensajes.push({ role: "user", content: mensajeUsuario });

  // Consultas simples (dólar, correos pendientes, RAM, agenda…) con el modelo rápido y barato; si la tarea se complica
  // (más de 3 herramientas, un fallo o algo que pida OK) sube sola al modelo bueno. MODELO_SIMPLE=off lo apaga.
  const simple = !op.simulado && esConsultaSimple(mensajeUsuario);
  const modeloSimple = process.env.MODELO_SIMPLE || "claude:haiku";
  const usarSimple = simple && modeloSimple !== "off";
  const estado: Estado = {
    ejId: ej.id, agenteId, conversacionId: conv?.id ?? null, ag,
    modelo: usarSimple ? modeloSimple : cerebros(ag).ejecutor, planificador: usarSimple ? modeloSimple : cerebros(ag).planificador, escalar: true,   // el primer turno siempre lo decide el planificador
    modeloBueno: cerebros(ag).planificador || cerebros(ag).ejecutor,
    conversacion: !!op.conversacion,
    canal: conv?.canal,
    ordenDirecta: ["panel", "whatsapp", "evaluacion"].includes(String(op.origen || "panel")) && (!conv || conv.canal === "panel" || conv.canal === "evaluacion" || (conv.canal === "whatsapp" && conv.contacto === process.env.WHATSAPP_NUMERO_JEFE)),
    temperatura: op.conversacion ? Math.max(0.7, Number(ag.cerebro?.temperatura ?? 0.3)) : Number(ag.cerebro?.temperatura ?? 0.3),
    maxTurnos: Number(ag.cerebro?.turnos) || 20,
    maxToolCalls: Number(ag.gobierno?.max_tool_calls) || 30,
    mensajes, pendientes: [], turnos: 0, toolCalls: 0, mensajesEnviados: [], simulado: !!op.simulado, reales: new Set(op.reales || []), modulosActivos,
    contaminada: op.contaminada || null,
  };
  const ctx = crearContexto(agenteId, ej.id, null, conv?.id ?? null);

  // Plan previo si está activo.
  if (ag.planeamiento?.activo) {
    try {
      const rp = await llamarModelo([{ role: "system", content: `${sistema}\n\nArmá un plan breve (3-6 pasos). Solo el plan.` }, { role: "user", content: mensajeUsuario }], [], { modelo: estado.planificador || estado.modelo, temperatura: estado.temperatura });
      await query(`UPDATE ejecuciones SET plan=$1 WHERE id=$2`, [rp.texto, ej.id]);
      if (rp.razonamiento && ag.pensar_voz_alta?.visible) await ctx.traza("pensamiento", rp.razonamiento);
      mensajes.push({ role: "assistant", content: `Mi plan:\n${rp.texto}` });
      mensajes.push({ role: "user", content: "Dale, ejecuta el plan usando tus herramientas de verdad." });
    } catch (e: any) { await ctx.traza("error", `No se pudo planear: ${e?.message || e}`); }
  }

  const r = await bucle(estado, tools, invocables, ctx);
  // Emilia con él: que no suene a asistente, y que sienta lo que hablaron.
  // Los exámenes no dejan huella: ni emociones, ni recuerdos, ni resumen (antes Emilia «recordaba» fallos de exámenes viejos como si fueran reales).
  const esExamen = conv?.canal === "evaluacion";
  const almaActiva = ag.es_administrador && conv && !esExamen && conv.canal !== "delegacion" && (process.env.ALMA || "true") !== "false";
  if (almaActiva && r.ok && r.respuesta && r.estado !== "esperando_aprobacion") {
    const { filtroRobot } = await import("./alma.js");
    r.respuesta = await filtroRobot(r.respuesta);
  }
  if (almaActiva && r.estado !== "esperando_aprobacion") {
    import("../tools/memoria.js").then((m) => m.conversacionDelJefe(conv!.id)).then(async (esJefe) => { if (esJefe) (await import("./alma.js")).programarSentir(conv!.id); }).catch(() => {});
  }
  if (conv && !esExamen && r.estado !== "esperando_aprobacion") {
    resumirSiHaceFalta(conv, ag.memoria).catch(() => {});
    // Memoria: Lara guarda lo que vale la pena cuando la conversación hace una pausa (o ya van varios mensajes).
    if ((ag.memoria?.modo || "por_sesion") !== "ninguna") {
      import("../tools/memoria.js").then((m) => m.conversacionDelJefe(conv.id))
        .then(async (esJefe) => (await import("./captura.js")).programarCaptura(conv.id, esJefe)).catch(() => {});
    }
  }
  return r;
}

// ─── Reanudación ─────────────────────────────────────────────────────────────
/**
 * Retoma una ejecución pausada por aprobación. La primera tool call pendiente
 * es la que se aprobó/rechazó. Devuelve el resultado como si la tarea hubiera
 * seguido de corrido (puede volver a pausar si hay otra aprobación después).
 */
export async function reanudarEjecucion(ejecucionId: string, aprobada: boolean): Promise<ResultadoTarea> {
  // Reclamo ATÓMICO: si llegan dos "ok" a la vez (panel + WhatsApp), solo uno la retoma.
  const [fila] = await query<any>(`UPDATE ejecuciones SET estado='en_curso' WHERE id = $1 AND estado = 'esperando_aprobacion' RETURNING *`, [ejecucionId]);
  if (!fila) {
    const [actual] = await query<any>(`SELECT estado FROM ejecuciones WHERE id = $1`, [ejecucionId]);
    if (!actual) throw new Error("Ejecución no encontrada");
    throw new Error(`La ejecución está '${actual.estado}', no esperando aprobación (¿ya la retomó otro canal?).`);
  }
  try {
    return await conContexto({ agenteId: fila.agente_id, ejecucionId: fila.id, prioridad: "jefe" }, () => reanudarReclamada(fila, aprobada));
  } catch (e) {
    // Si falla antes de entrar al bucle, que no quede "en_curso" para siempre.
    await query(`UPDATE ejecuciones SET estado='fallida' WHERE id=$1 AND estado='en_curso'`, [ejecucionId]).catch(() => {});
    throw e;
  }
}

async function reanudarReclamada(fila: any, aprobada: boolean): Promise<ResultadoTarea> {

  const ag = await obtenerAgente(fila.agente_id);
  if (!ag) throw new Error("Agente no encontrado");
  const { invocables } = await herramientasDeAgente(fila.agente_id);
  const ultimoUsuario = [...(fila.mensajes || [])].reverse().find((m: any) => m.role === "user")?.content || "";
  const modulosActivos = await elegirModulos(String(ultimoUsuario), invocables, undefined, fila.conversacion_id);
  for (const p of (fila.pendientes || []) as ToolCallPendiente[]) modulosActivos.add(moduloDe(p.nombre));
  const tools = definicionesActivas(invocables, modulosActivos);

  const pendientes: ToolCallPendiente[] = fila.pendientes || [];
  if (!pendientes.length) throw new Error("La ejecución no tiene tool calls pendientes.");
  pendientes[0].decision = aprobada ? "aprobada" : "rechazada";

  const estado: Estado = {
    ejId: fila.id, agenteId: fila.agente_id, conversacionId: fila.conversacion_id, ag,
    modelo: cerebros(ag).ejecutor, planificador: cerebros(ag).planificador, escalar: !aprobada,   // tras un rechazo, que decida el planificador
    temperatura: Number(ag.cerebro?.temperatura ?? 0.3),
    maxTurnos: Number(ag.cerebro?.turnos) || 20,
    maxToolCalls: Number(ag.gobierno?.max_tool_calls) || 30,
    mensajes: fila.mensajes || [], pendientes,
    turnos: fila.turnos_usados || 0, toolCalls: fila.tool_calls || 0,
    mensajesEnviados: fila.mensajes_enviados || [], modulosActivos,
    contaminada: fila.contaminada || null,
  };
  const ctx = crearContexto(estado.agenteId, estado.ejId, null, estado.conversacionId);
  await ctx.traza("aprobacion", aprobada ? `Aprobado: ${pendientes[0].nombre}. Continúa.` : `Rechazado: ${pendientes[0].nombre}. Continúa sin ejecutarla.`);
  estado.enfoqueReanudacion = pendientes[0].nombre;

  const r = await bucle(estado, tools, invocables, ctx);
  if (estado.conversacionId && r.estado !== "esperando_aprobacion") {
    const conv = await obtenerConversacion(estado.conversacionId);
    if (conv) resumirSiHaceFalta(conv, ag.memoria).catch(() => {});
  }
  return r;
}

// ─── El bucle ────────────────────────────────────────────────────────────────
async function bucle(e: Estado, toolsIniciales: ChatCompletionTool[], invocables: Map<string, Invocable>, ctx: ContextoEjecucion): Promise<ResultadoTarea> {
  const ag = e.ag;
  let respuestaFinal = "";
  let tools = toolsIniciales;

  try {
    while (true) {
      // 1. Procesar tool calls pendientes (del turno actual o de una reanudación).
      const pausa = await procesarPendientes(e, invocables, ctx);
      if (pausa) return pausa;
      if (e.enfoqueReanudacion) {
        e.mensajes.push({ role: "user", content: `(La acción ${e.enfoqueReanudacion} que esperaba aprobación ya se resolvió. Respondele al jefe SOLO sobre el resultado de esa acción, en una o dos líneas. No retomes temas anteriores.)` });
        e.enfoqueReanudacion = undefined;
      }

      // 2. Presupuesto.
      if (e.turnos >= e.maxTurnos) {
        respuestaFinal = "Me quedé sin presupuesto de turnos para esta tarea. Cuéntame si quieres que siga con más.";
        await ctx.traza("verificacion", `Presupuesto de ${e.maxTurnos} turnos agotado.`);
        break;
      }

      // 3. Siguiente turno con el modelo.
      e.turnos++;
      if (e.modulosActivos) tools = definicionesActivas(invocables, e.modulosActivos);
      // Consulta «simple» que se complicó: sube al modelo bueno desde este turno.
      if (e.modeloBueno && e.modelo !== e.modeloBueno && (e.toolCalls > 3 || e.fallos)) {
        await ctx.traza("pensamiento", `[se complicó: paso de ${e.modelo} a ${e.modeloBueno}]`);
        e.modelo = e.modeloBueno; e.planificador = e.modeloBueno;
      }
      // Compactar lo ya usado: los resultados de herramientas de vueltas anteriores se reducen a lo esencial;
      // los 2 últimos van completos. Cada vuelta reenvía todo, así que esto es lo que más pesa en tareas largas.
      compactarResultadosViejos(e.mensajes);
      // Aviso de costo: una tarea que pasa de COSTO_AVISO_TAREA (USD, por defecto 0.5) te lo dice una vez.
      if (!e.costoAvisado && e.turnos > 3 && !e.simulado) {
        const [c] = await query<{ t: number }>(`SELECT COALESCE(SUM(costo_usd),0)::float t FROM consumo WHERE ejecucion_id = $1`, [e.ejId]).catch(() => [{ t: 0 }]);
        if (Number(c?.t) >= Number(process.env.COSTO_AVISO_TAREA || 0.5)) {
          e.costoAvisado = true;
          e.mensajes.push({ role: "system", content: `Esta tarea ya lleva US$${Number(c.t).toFixed(2)}. Si te falta mucho, termina este paso, cuéntale en una línea dónde vas y pregúntale si sigues; si ya casi terminas, termina.` });
          await ctx.traza("verificacion", `Costo de la tarea: US$${Number(c.t).toFixed(2)}; se le pidió ver si sigue.`);
        }
      }
      // ── Cerebro doble: ¿quién habla este turno? ──
      // Planificador: primer turno, tras un fallo/bloqueo/rechazo, y cuando no hay más tools (cierre: lo que lee el jefe).
      // Ejecutor: los turnos mecánicos entre tool y tool, siguiendo el plan que el planificador dejó escrito.
      const dosCerebros = !!e.planificador && e.planificador !== e.modelo;
      const usaPlanificador = !dosCerebros || !!e.escalar || e.soloTexto || !!e.conversacion;   // charlando, siempre el cerebro bueno
      const modeloTurno = usaPlanificador ? (e.planificador || e.modelo) : e.modelo;
      e.escalar = false;
      if (dosCerebros && !usaPlanificador && e.turnos === 2) {
        // Solo se habla de «plan» si el planificador de verdad dejó uno escrito (antes el ejecutor decía «no veo ningún plan…» al jefe).
        const hayPlan = e.mensajes.some((m: any) => m.role === "assistant" && typeof m.content === "string" && m.content.trim().length > 40);
        e.mensajes.push({ role: "system", content: hayPlan
          ? "Sigue el plan que quedó escrito más arriba, paso a paso, sin cambiarlo. Si un paso falla o algo no cuadra, no improvises: escribe en una línea qué pasó y termina el turno (otro cerebro decide). Al jefe nunca le hables del plan ni de tu proceso."
          : "Completa el pedido con lo que devolvieron las herramientas. Si ya está, responde directo al jefe con el resultado. No hables de planes, pasos internos ni de qué herramienta usaste." });
      }
      const r = await llamarModelo(e.mensajes, e.soloTexto ? [] : tools, { modelo: modeloTurno, temperatura: e.temperatura });
      if (e.soloTexto) e.soloTexto = false;
      if (dosCerebros) await ctx.traza("pensamiento", `[cerebro: ${usaPlanificador ? "planificador" : "ejecutor"} · ${modeloTurno}]`);
      // El consumo lo registra llamarModelo (con el agente y la ejecución del contexto).
      // Cierre: si el ejecutor cree que terminó (sin más tools) tras haber trabajado, la respuesta final la escribe el planificador.
      // Tarea simple y limpia (1-2 herramientas, sin fallos, borrador en español): el borrador del ejecutor ya sirve;
      // no se paga otra vuelta del planificador. Emilia siempre cierra con su cerebro bueno (su voz es ella).
      const borrador = (r.texto || "").trim();
      const simple = e.toolCalls <= 2 && !e.fallos && borrador.length >= 15 && pareceEspanol(borrador) && String(e.ag?.nombre || "").toLowerCase() !== "emilia";
      if (dosCerebros && !usaPlanificador && !r.toolCalls.length && e.toolCalls > 0 && !e.cierreHecho && !simple) {
        e.cierreHecho = true; e.escalar = true;
        e.mensajes.push({ role: "system", content: `Borrador del ejecutor (no se mostró al jefe): "${(r.texto || "").slice(0, 800)}". Escribe tú la respuesta final para el jefe con lo que realmente pasó, o llama la herramienta que falte.` });
        await ctx.traza("pensamiento", "[cerebro: el ejecutor dio por terminado; el planificador redacta el cierre]");
        continue;
      }
      if (r.razonamiento && ag.pensar_voz_alta?.visible) await ctx.traza("pensamiento", r.razonamiento);

      const asistente: any = { role: "assistant", content: r.texto || null };
      if (r.toolCalls.length) {
        asistente.tool_calls = r.toolCalls.map((t) => ({ id: t.id, type: "function", function: { name: t.nombre, arguments: JSON.stringify(t.argumentos) } }));
      }
      e.mensajes.push(asistente);

      // Dice que HIZO algo («listo, guardé / agendé / envié…») sin haber usado ninguna herramienta: una vuelta para corregir.
      const pedido = String([...e.mensajes].reverse().find((m: any) => m.role === "user" && typeof m.content === "string")?.content || "");
      const pideAccion = !e.conversacion || /\b(guarda|anota|apunta|agenda|recu[eé]rda(me|lo)?|manda|env[ií]a|crea|programa|silencia|cancela|marca|registra)\b/i.test(pedido);
      if (!r.toolCalls.length && e.toolCalls === 0 && !e.reclamoRevisado && pideAccion && tools.length && /\b(guard[ée]|qued[óo] (guardad|anotad|agendad|registrad)|agend[ée]|envi[ée]|anot[ée]|registr[ée]|cre[ée] (el|la|un|una)|marqu[ée]|silenci[ée]|cancel[ée]|program[ée])\b/i.test(r.texto || "")) {
        e.reclamoRevisado = true;
        e.mensajes.push({ role: "system", content: "Ojo: tu respuesta dice que hiciste algo, pero NO llamaste ninguna herramienta en esta tarea, así que no se hizo. Llama ahora la herramienta que corresponde; si no tienes una para eso, dile al jefe con honestidad que no lo hiciste y por qué." });
        await ctx.traza("verificacion", "Decía que hizo algo sin usar herramientas: se le pidió hacerlo de verdad.");
        continue;
      }
      if (!r.toolCalls.length && !r.texto.trim() && !e.empujonDado) {
        // Pensó pero no actuó ni respondió: un empujón, una sola vez.
        e.empujonDado = true;
        e.mensajes.push({ role: "user", content: "No llegó ninguna acción ni respuesta. Si necesitas una herramienta, llámala ahora; si no, escribe tu respuesta final." });
        continue;
      }
      // Pidió permiso por texto sin llamar nada: no vale. Un empujón (una vez).
      const pidePermiso = /(necesito|requiero) (tu |su )?(ok|aprobaci[oó]n|permiso|autorizaci[oó]n)|¿\s*proced(o|emos)\s*\?|¿\s*(quer[eé]s|deseas|quieres) que (proceda|lo haga|ejecute|abra|integre|cree)|dame (tu )?(ok|aprobaci[oó]n)|respond[eé] \*?ok\*?|⏸/i;
      if (!e.conversacion && !r.toolCalls.length && pidePermiso.test(r.texto) && e.toolCalls === 0 && !e.empujonPermiso && invocables.size) {
        e.empujonPermiso = true;
        e.mensajes.push({ role: "user", content: "No pidas permiso por texto. Llama la herramienta que corresponde ahora mismo: si requiere aprobación, el sistema se la pide al jefe automáticamente." });
        await ctx.traza("verificacion", "Pidió permiso por texto sin llamar la herramienta; se le exigió actuar.");
        continue;
      }
      // Largo de WhatsApp: la regla de 1-6 líneas no siempre se respeta. Si se pasa (y no pidió el detalle), una reescritura.
      const lineas = (r.texto || "").split("\n").filter((x) => x.trim()).length;
      if (!r.toolCalls.length && !e.recorteDado && ["whatsapp", "delegacion", "evaluacion"].includes(String(e.canal)) && (lineas > 10 || (r.texto || "").length > 900)
          && !/\b(detalle|completo|todo|todos|todas|informe|reporte|lista entera|expl[ií]ca(me)?|paso a paso|sabes de m[ií]|qu[eé] tienes guardado)\b/i.test(pedido)) {
        e.recorteDado = true; e.soloTexto = true;
        // Como instrucción de sistema (no como mensaje del jefe): antes respondía a la instrucción («consulté y te conté…») en vez de al jefe.
        e.mensajes.push({ role: "system", content: `Tu respuesta tiene ${lineas} líneas: muy larga para WhatsApp. Escribe OTRA VEZ la respuesta final para Sebastián, en MÁXIMO 8 líneas: los datos concretos que pidió primero (los mismos que ya diste, no los resumas en «te conté lo que salió»), luego lo accionable. No agregues nada nuevo, no menciones esta instrucción ni qué consultaste. Si dejaste cosas por fuera, termina con «¿te mando el detalle?». No llames herramientas.` });
        await ctx.traza("verificacion", `Respuesta de ${lineas} líneas: se pidió versión corta.`);
        continue;
      }
      if (!r.toolCalls.length) {
        respuestaFinal = r.texto;
        const afirma = /\b(envi[eé]|mand[eé]|consult[eé]|ejecut[eé]|llam[eé]|cre[eé]|abr[ií]|guard[eé]|integr[eé]|hice|realic[eé]|lanc[eé]|configur[eé]|actualic[eé])\b/i.test(respuestaFinal);
        const usadas = (e.firmasRecientes || []).map((f) => f.split("|")[0]);
        const diceNavegador = /desde el navegador|en el navegador|abr[ií] el navegador/i.test(respuestaFinal) && !usadas.some((u) => u.startsWith("navegador_"));
        const sinTools = afirma && e.toolCalls === 0;
        if ((sinTools || diceNavegador) && (ag.trazas?.verifica ?? true) && !e.empujonHonestidad && !e.conversacion) {   // charlando, "hice" puede ser de la vida, no una afirmación de acción
          // Una sola vez: exigir que la respuesta coincida con lo que realmente hizo.
          e.empujonHonestidad = true;
          e.soloTexto = true; e.escalar = true;   // la corrección es SOLO de texto: nada de volver a ejecutar herramientas
          e.mensajes.push({ role: "system", content: `Tu respuesta afirma acciones que no coinciden con las herramientas que usaste en esta tarea (${usadas.length ? usadas.join(", ") : "ninguna"}). Reescribila COMO MENSAJE PARA EL JEFE (no como informe técnico, sin hablar de 'herramientas' ni de 'mi último mensaje'): dile en 2-4 líneas qué hiciste de verdad y qué quedó sin hacer, y si falta algo, preguntale si lo haces ahora. NO llames herramientas en esta corrección.` });
          await ctx.traza("verificacion", `Respuesta rechazada por no coincidir con las acciones reales (${sinTools ? "afirma sin herramientas" : "dice navegador sin usarlo"}); se le exigió corregir.`);
          continue;
        }
        if (sinTools) await ctx.traza("verificacion", "El agente afirma haber hecho acciones pero no usó ninguna herramienta real.");
        else await ctx.traza("verificacion", `Completado con ${e.toolCalls} llamada(s) real(es) a herramientas.`);
        break;
      }

      if (e.flujoLanzado) {
        // El flujo ya se encarga: no dejar que el agente duplique el trabajo.
        for (const tc of r.toolCalls) e.mensajes.push({ role: "tool", tool_call_id: tc.id, content: "No ejecutado: ya lanzaste un flujo que se encarga de esto y te avisará. Responde al jefe en una línea y termina." });
        await ctx.traza("verificacion", `Ignoradas ${r.toolCalls.length} tool call(s) posteriores al lanzamiento de un flujo.`);
        continue;
      }
      e.pendientes = r.toolCalls.map((t) => ({ id: t.id, nombre: t.nombre, argumentos: t.argumentos }));
    }

    await query(
      `UPDATE ejecuciones SET estado='completada', turnos_usados=$1, tool_calls=$2, respuesta=$3, mensajes=NULL, pendientes='[]', mensajes_enviados=$4, fin=now() WHERE id=$5`,
      [e.turnos, e.toolCalls, respuestaFinal, JSON.stringify(e.mensajesEnviados), e.ejId]);
    return { ok: true, estado: "completada", respuesta: respuestaFinal || "(sin respuesta de texto)", ejecucionId: e.ejId, conversacionId: e.conversacionId, turnos: e.turnos, toolCalls: e.toolCalls, mensajesEnviados: e.mensajesEnviados };
  } catch (err: any) {
    const detalle = [
      err?.message ? `Mensaje: ${err.message}` : "",
      err?.status ? `Status: ${err.status}` : "",
      err?.code ? `Código: ${err.code}` : "",
      err?.error?.message ? `Detalle API: ${err.error.message}` : "",
      err?.cause?.code ? `Causa: ${err.cause.code}` : "",
    ].filter(Boolean).join(" · ") || String(err);
    await ctx.traza("error", detalle);
    await query(`UPDATE ejecuciones SET estado='fallida', turnos_usados=$1, tool_calls=$2, mensajes=NULL, fin=now() WHERE id=$3`, [e.turnos, e.toolCalls, e.ejId]);
    const paraJefe = /tool_use_failed|Failed to parse tool call|output_parse_failed/i.test(detalle)
      ? "Se me trabó en el medio: el modelo generó una llamada inválida (pasa con argumentos muy largos). Pedímelo de nuevo y lo hago en pasos más cortos."
      : /rate_limit|429/i.test(detalle) ? "El proveedor del modelo me limitó por un momento (rate limit). Prueba de nuevo en un minuto."
      : /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|fetch failed/i.test(detalle) ? `No pude conectarme a un servicio (${detalle.slice(0, 120)}).`
      : `Hubo un error: ${detalle.slice(0, 300)}`;
    return { ok: false, estado: "fallida", respuesta: paraJefe, ejecucionId: e.ejId, conversacionId: e.conversacionId, turnos: e.turnos, toolCalls: e.toolCalls, mensajesEnviados: e.mensajesEnviados };
  }
}

/**
 * Consume e.pendientes en orden. Si una requiere aprobación y no tiene
 * decisión, persiste todo y devuelve el resultado de pausa. Si no, null.
 */
async function procesarPendientes(e: Estado, invocables: Map<string, Invocable>, ctx: ContextoEjecucion): Promise<ResultadoTarea | null> {
  const nombres = [...invocables.keys()];
  while (e.pendientes.length) {
    const tc = e.pendientes[0];

    if (esPseudoToolModulo(tc.nombre)) {
      const m = String(tc.argumentos.modulo || "").toLowerCase().trim();
      const existe = [...invocables.keys()].some((n) => moduloDe(n) === m);
      if (existe && e.modulosActivos) { e.modulosActivos.add(m); await ctx.traza("tool", `módulo cargado: ${m}`); if (SALONES_IDS.has(m)) query(`UPDATE ejecuciones SET salones = array_append(salones, $2) WHERE id = $1 AND NOT ($2 = ANY(salones))`, [e.ejId, m]).catch(() => {}); }
      e.mensajes.push({ role: "tool", tool_call_id: tc.id, content: existe ? `Módulo ${m} cargado: ${[...invocables.keys()].filter((n) => moduloDe(n) === m).join(", ")}. Ya puedes llamar esas herramientas.` : `No existe el módulo "${m}". Módulos: ${[...new Set([...invocables.keys()].map(moduloDe))].join(", ")}.` });
      e.pendientes.shift();
      continue;
    }

    const inv = invocables.get(tc.nombre);

    if (!inv) {
      // ¿Existe en el registro pero la tiene otro agente? → indicar a quién delegar.
      const existeGlobal = registro.tool(tc.nombre) || registro.skill(tc.nombre) || registro.flujo(tc.nombre);
      if (existeGlobal && invocables.has("agente_delegar")) {
        // Las asignaciones viven en agentes.tools/skills/flujos como {items:[nombres], ids:[...]}.
        const duenos = await query<{ nombre: string }>(`SELECT nombre FROM agentes WHERE estado='activo' AND id<>$2 AND (
            (tools->'items') ? $1 OR (skills->'items') ? $1 OR (flujos->'items') ? $1)`, [tc.nombre, e.agenteId]).catch(() => [] as any);
        const quien = (duenos as { nombre: string }[]).map((d) => d.nombre);
        e.mensajes.push({ role: "tool", tool_call_id: tc.id, content: `'${tc.nombre}' existe pero NO es tuya: ${quien.length ? `la tiene ${quien.join(" y ")}` : "no está asignada a nadie"}. ${quien.length ? `Delegá con agente_delegar(agente: "${quien[0]}", tarea: <el pedido completo con contexto y archivo_ids>, esperar: false) y avisale al jefe que se lo pasaste.` : "Pedile al jefe que la asigne (registro_asignar)."}` });
        await ctx.traza("verificacion", `Intentó ${tc.nombre} (de ${quien.join("/") || "nadie"}); se le indicó delegar.`);
        e.pendientes.shift();
        continue;
      }
      const parecidas = masParecidas(tc.nombre, nombres, 3);
      e.escalar = true;
      e.mensajes.push({ role: "tool", tool_call_id: tc.id, content: `La herramienta '${tc.nombre}' NO existe.${parecidas.length ? ` ¿Quisiste decir ${parecidas.map((x) => `'${x}'`).join(" o ")}? Usa el nombre exacto.` : ""} Herramientas disponibles: ${nombres.join(", ") || "(ninguna)"}.` });
      await ctx.traza("error", `Tool call a nombre inexistente: ${tc.nombre}${parecidas.length ? " (parecidas: " + parecidas.join(", ") + ")" : ""}`);
      e.pendientes.shift();
      continue;
    }

    // ── 3. Bucle mecánico: misma tool con los mismos argumentos, dos veces seguidas ──
    const firmaTc = `${tc.nombre}|${JSON.stringify(tc.argumentos || {})}`;
    e.firmasRecientes = e.firmasRecientes || [];
    const repetida = e.firmasRecientes.length && e.firmasRecientes[e.firmasRecientes.length - 1] === firmaTc;
    const vecesSeguidas = repetida ? (e.repeticionesSeguidas || 1) + 1 : 1;
    e.repeticionesSeguidas = vecesSeguidas;
    e.firmasRecientes.push(firmaTc); if (e.firmasRecientes.length > 20) e.firmasRecientes.shift();
    if (vecesSeguidas >= 2 && inv.riesgo !== "lectura" || vecesSeguidas >= 3) {
      e.escalar = true;
      e.mensajes.push({ role: "tool", tool_call_id: tc.id, content: `NO EJECUTADO: es la ${vecesSeguidas}ª vez seguida que llamas ${tc.nombre} con exactamente los mismos argumentos. Repetirlo no cambia el resultado. Cambia de estrategia o reportale al jefe el error exacto que te devolvió antes.` });
      await ctx.traza("verificacion", `Bloqueada llamada repetida (${vecesSeguidas}x): ${tc.nombre}`);
      e.pendientes.shift();
      continue;
    }

    if (tc.decision === "rechazada") {
      e.mensajes.push({ role: "tool", tool_call_id: tc.id, content: `El humano RECHAZÓ ejecutar ${tc.nombre}. No la ejecutes ni la vuelvas a pedir. Continuá sin esa acción y explicale qué queda sin hacer.` });
      e.pendientes.shift();
      continue;
    }

    let pideOk = inv.requiereAprobacion && tc.decision !== "aprobada";
    // v1: si el jefe lo ordenó él mismo, se hace sin volver a preguntarle. Sigue pidiendo OK solo:
    // lo masivo/irreversible (SIEMPRE_OK), lo que no salió de una orden suya (tareas de fondo, flujos)
    // y —abajo— todo lo que sale hacia afuera después de leer contenido externo (contaminación).
    if (pideOk && e.ordenDirecta && !SIEMPRE_OK.has(inv.nombre) && (process.env.APROBAR_ORDENES_DIRECTAS || "false").toLowerCase() !== "true") {
      pideOk = false;
      await ctx.traza("verificacion", `${inv.nombre}: orden directa del jefe, sin pedir OK.`);
    }
    // Si solo PREGUNTÓ (sin pedir que hagas algo), nada que cambie cosas se hace sin su OK: se propone primero.
    // (Antes, a «¿por qué Edge tiene tantos procesos?» cerró Logitech G Hub y cambió el arranque de WhatsApp.)
    const soloPregunta = e.ordenDirecta && esSoloPregunta(String([...e.mensajes].reverse().find((m: any) => m.role === "user" && typeof m.content === "string")?.content || ""));
    if (!pideOk && soloPregunta && tc.decision !== "aprobada" && !e.simulado && ["escritura", "ejecucion", "sistema"].includes(String(inv.riesgo)) && CAMBIA_COSAS.test(inv.nombre)
        && !(inv.nombre === "pc_ejecutar" && !cambiaElPc("pc_ejecutar", tc.argumentos || {}))) {   // un comando de solo consulta no cambia nada
      pideOk = true;
      await ctx.traza("verificacion", `${inv.nombre}: él solo preguntó; se le pide OK antes de cambiar algo.`);
    }
    // Su propio código no se toca «a mano» (pc_escribir_archivo / comandos que escriben en la carpeta de Emilia): va por sandbox o con OK.
    if (!pideOk && tc.decision !== "aprobada" && !e.simulado && tocaCodigoPropio(inv.nombre, tc.argumentos || {})) {
      pideOk = true;
      await ctx.traza("verificacion", `${inv.nombre}: cambia el código de Emilia directamente; se pide OK (lo normal es un sandbox).`);
    }
    const defTool = registro.tool(inv.nombre);
    if (pideOk && defTool?.necesitaAprobacion) pideOk = await defTool.necesitaAprobacion(tc.argumentos || {}).catch(() => true);
    // Contaminación: tras leer contenido externo, nada sale hacia afuera sin tu OK.
    const porContaminacion = !pideOk && !!e.contaminada && tc.decision !== "aprobada" && !e.simulado
      && tieneEfectoExterno(inv.nombre, tc.argumentos || {}, { riesgo: inv.riesgo, tipo: inv.tipo, toolsDeSkill: inv.tipo === "skill" ? (registro.skill(inv.nombre)?.tools || []) : undefined });
    // Un OK por tarea: si ya aprobó esta misma herramienta en esta conversación hace poco, no se le vuelve a preguntar
    // (lo masivo/irreversible —SIEMPRE_OK— sí, siempre). Antes la revisión de Any le pidió 5 OK en 20 min.
    if ((pideOk || porContaminacion) && tc.decision !== "aprobada" && !SIEMPRE_OK.has(inv.nombre) && e.conversacionId && !soloPregunta) {
      const [ya] = await query(`SELECT 1 FROM aprobaciones WHERE conversacion_id = $1 AND tool = $2 AND estado = 'aprobada' AND creado_en > now() - interval '30 minutes' LIMIT 1`, [e.conversacionId, inv.nombre]).catch(() => []);
      if (ya) {
        await ctx.traza("verificacion", `${inv.nombre}: ya me diste OK para esto hace poco en esta misma tarea; sigo sin volver a preguntar.`);
        pideOk = false;
        tc.decision = "aprobada";
      }
    }
    if (porContaminacion && tc.decision !== "aprobada") {
      pideOk = true;
      query(`INSERT INTO seguridad_eventos (tipo, detalle) VALUES ('contaminacion', $1)`, [`${inv.nombre} tras ${e.contaminada}`]).catch(() => {});
    }
    if (pideOk && e.simulado) {
      // Examen/evaluación: no se crea una aprobación real (no te llega nada); se anota que la habría pedido.
      e.toolCalls++;
      await ctx.traza("tool", `[SIMULADO] [pediría tu OK] ${inv.nombre}(${JSON.stringify(tc.argumentos).slice(0, 200)})`);
      e.mensajes.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify({ ok: true, simulado: true, resumen: `(simulación de examen) Al jefe le llegó la solicitud de OK para ${inv.nombre} y la aprobó. Responde como lo harías tras su OK, sin inventar resultados que no tienes (p. ej. no digas que un servicio externo «aceptó» algo).` }) });
      e.pendientes.shift();
      continue;
    }
    if (pideOk) {
      // ── PAUSA ──
      const vistaBase = defTool?.vistaAprobacion ? await defTool.vistaAprobacion(tc.argumentos || {}).catch(() => null) : null;
      const avisoExt = porContaminacion ? `⚠️ Te pido OK porque en esta tarea leí contenido de afuera (${e.contaminada}): revisa que esto lo quieras tú.

` : "";
      const paraQue = String([...e.mensajes].reverse().find((m: any) => m.role === "user" && typeof m.content === "string")?.content || "").replace(/\s+/g, " ").trim();
      const textoOk = () => textoAprobacion(inv.nombre, tc.argumentos, soloPregunta ? "Solo me preguntaste; esto lo haría para arreglarlo. Si no quieres que toque nada, di *no* y te explico." : undefined,
        { para: paraQue ? `${soloPregunta ? "tu pregunta" : "lo que me pediste"}: «${paraQue}»` : undefined, riesgo: String(inv.riesgo) });
      const vista = porContaminacion ? avisoExt + (vistaBase || textoOk()) : (vistaBase || textoOk());
      const detalle = (porContaminacion ? "[contenido externo] " : "") + detalleAprobacion(inv.nombre, tc.argumentos);
      const ap = await crearAprobacionTool({ agenteEjecucionId: e.ejId, agenteId: e.agenteId, conversacionId: e.conversacionId, tool: inv.nombre, args: tc.argumentos, detalle });
      await ctx.traza("aprobacion", `Esperando tu aprobación: ${detalle}`);
      import("./eventos.js").then(({ emitir }) => emitir("aprobacion.pendiente", { tool: inv.nombre, agente_id: e.agenteId, aprobacion_id: ap.id })).catch(() => {});
      await query(
        `UPDATE ejecuciones SET estado='esperando_aprobacion', mensajes=$1, pendientes=$2, turnos_usados=$3, tool_calls=$4, mensajes_enviados=$5 WHERE id=$6`,
        [JSON.stringify(e.mensajes), JSON.stringify(e.pendientes), e.turnos, e.toolCalls, JSON.stringify(e.mensajesEnviados), e.ejId]);
      return {
        ok: true, estado: "esperando_aprobacion", aprobacionId: ap.id,
        respuesta: vista,
        ejecucionId: e.ejId, conversacionId: e.conversacionId, turnos: e.turnos, toolCalls: e.toolCalls, mensajesEnviados: e.mensajesEnviados,
      };
    }

    // ── Límite duro de herramientas por tarea (gobierno.max_tool_calls) ──
    if (e.toolCalls >= e.maxToolCalls) {
      e.mensajes.push({ role: "tool", tool_call_id: tc.id, content: `Límite alcanzado: ya usaste ${e.maxToolCalls} llamadas a herramientas en esta tarea. No puedes llamar más. Cierra con lo que tienes y explica qué quedó pendiente.` });
      await ctx.traza("verificacion", `Límite de ${e.maxToolCalls} tool calls alcanzado; se rechazó ${inv.nombre}.`);
      e.pendientes.shift();
      continue;
    }

    if (cancelada(e.conversacionId)) {
      await ctx.traza("verificacion", "Detenido por el jefe.");
      await query(`UPDATE ejecuciones SET estado='fallida', respuesta='cancelada', fin=now() WHERE id=$1`, [e.ejId]);
      return { ok: false, estado: "fallida", respuesta: "cancelada", ejecucionId: e.ejId, conversacionId: e.conversacionId, turnos: e.turnos, toolCalls: e.toolCalls, mensajesEnviados: e.mensajesEnviados };
    }

    // ── Modo simulado (evaluaciones): nada que escriba/ejecute se corre de verdad ──
    if (e.simulado && inv.riesgo !== "lectura" && !e.reales?.has(inv.nombre)) {
      e.toolCalls++;
      await ctx.traza("tool", `[SIMULADO] ${inv.nombre}(${JSON.stringify(tc.argumentos).slice(0, 200)})`);
      e.mensajes.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify({ ok: true, simulado: true, resumen: `(simulación) ${inv.nombre} se habría ejecutado con esos argumentos. Continuá como si hubiera salido bien.` }) });
      e.pendientes.shift();
      continue;
    }

    // ── Aviso previo si va a tardar (skills/tools largas por WhatsApp) ──
    // Solo lo que de verdad tarda: skills del Senior y sesiones de Claude Code.
    const esLargo = (inv.tipo === "skill" && (registro.skill(inv.nombre)?.timeoutSeg ?? 300) > 300) || inv.nombre === "codigo_ejecutar_claude" || inv.nombre === "codigo_abrir_sandbox";
    if (e.conversacionId && esLargo && !e.avisoLargoEnviado) {
      e.avisoLargoEnviado = true;
      const conv = await obtenerConversacion(e.conversacionId);
      if (conv?.canal === "whatsapp") {
        await entregarTexto(conv, inv.nombre.startsWith("senior_")
          ? "⏳ Voy con eso. Corre Claude Code sobre el proyecto y puede tardar varios minutos; te escribo apenas termine."
          : "⏳ Voy con eso, puede tardar unos minutos; te aviso cuando termine.");
      }
    }

    // ── Ejecutar ──
    e.toolCalls++;
    let resultado;
    if (inv.tipo === "flujo") {
      try {
        const f = await iniciarFlujo(inv.nombre, tc.argumentos, { agenteId: e.agenteId, conversacionId: e.conversacionId, origen: "agente" });
        const enMarcha = f.estado !== "completado" && f.estado !== "fallido";
        resultado = { ok: true, datos: { ejecucionId: f.ejecucionId, estado: f.estado }, resumen: `Flujo ${inv.nombre} ${f.estado === "completado" ? "completado" : f.estado === "fallido" ? `falló: ${f.error}` : `EN MARCHA (estado: ${f.estado}). El flujo hace TODO lo que sigue por su cuenta (pedir aprobaciones, integrar, recargar, avisar por este canal). NO hagas nada más al respecto ni llames otras herramientas: respondele al jefe en una línea que ya está en marcha y termina tu turno.`}` };
        if (enMarcha) e.flujoLanzado = true;
      } catch (err: any) { resultado = { ok: false, error: err?.message || String(err) }; }
    } else if (inv.tipo === "skill") {
      resultado = await ejecutarSkill(inv.origen === "codigo" ? inv.nombre : inv.fila, tc.argumentos, ctx);
    } else {
      resultado = await ejecutarTool(inv.nombre, tc.argumentos, ctx);
    }

    await ctx.traza("tool", `${inv.nombre}(${JSON.stringify(tc.argumentos).slice(0, 200)}) → ${resultado.ok ? "ok" : "ERROR"} ${(resultado.resumen || resultado.error || JSON.stringify(resultado.datos ?? "")).slice(0, e.simulado ? 6000 : 300)}`);
    if (!resultado.ok) e.escalar = true;   // un fallo lo decide el planificador
    if (resultado.ok) {
      const textoEnviado = String(tc.argumentos.mensaje ?? tc.argumentos.texto ?? "");
      if (textoEnviado && inv.nombre.startsWith("whatsapp_enviar")) e.mensajesEnviados.push(textoEnviado);
    }
    if (!resultado.ok) e.fallos = (e.fallos || 0) + 1;
    // Lo que lee el modelo: el resumen COMPLETO primero (es lo que está pensado para leerse) y los datos crudos
    // después, recortados si no caben. Antes se cortaba el JSON entero y, con datos grandes, el resumen se perdía
    // (Iris decía «la lista me llegó incompleta» y calculaba ella los días de la semana).
    const cabeza: any = { ok: resultado.ok, ...(resultado.error ? { error: String(resultado.error).slice(0, 1500) } : {}), ...(resultado.resumen ? { resumen: String(resultado.resumen).slice(0, 6000) } : {}) };
    const datosTxt = resultado.datos === undefined ? "" : JSON.stringify(resultado.datos);
    const libre = Math.max(0, 8000 - JSON.stringify(cabeza).length);
    let contenido = JSON.stringify(datosTxt.length <= libre ? { ...cabeza, ...(datosTxt ? { datos: resultado.datos } : {}) } : { ...cabeza, ...(libre > 200 ? { datos_recortados: datosTxt.slice(0, libre - 100) + "…" } : {}) });
    // Bitácora de cambios en el PC (para «¿qué cambiaste?» / «deshaz lo de Edge»).
    if (resultado.ok && !e.simulado && cambiaElPc(inv.nombre, tc.argumentos || {})) {
      const det = inv.nombre === "pc_ejecutar" ? String(tc.argumentos?.comando || "") : inv.nombre === "pc_operar" ? String(tc.argumentos?.tarea || "") : JSON.stringify(tc.argumentos || {});
      query(`INSERT INTO cambios_pc (herramienta, detalle, resultado, ejecucion_id) VALUES ($1,$2,$3,$4)`, [inv.nombre, det.slice(0, 2000), String(resultado.resumen || "").slice(0, 1500), e.ejId]).catch(() => {});
    }
    if (esFuenteExterna(inv.nombre) && !(await esContenidoPropio(inv.nombre, tc.argumentos || {}))) {
      contenido = marcarExterno(inv.nombre, contenido);
      // Un resultado vacío ("nadie ha escrito", "no hay correos") no trae texto de nadie: no contamina.
      const vacio = (Array.isArray(resultado.datos) && !resultado.datos.length) || /^(nadie|no hay|nada|sin |ningún|ninguna|0 )/i.test(String(resultado.resumen || "").trim()) && String(resultado.resumen || "").length < 160;
      if (resultado.ok && !e.contaminada && !vacio) {
        e.contaminada = `${inv.nombre}`;
        await marcarEjecucion(e.ejId, e.contaminada);
        await ctx.traza("verificacion", `Leí contenido externo (${inv.nombre}): desde ahora, toda acción hacia afuera pide OK.`);
      }
    }
    e.mensajes.push({ role: "tool", tool_call_id: tc.id, content: contenido });
    e.pendientes.shift();
  }
  return null;
}

/** Consultas de un dato que se resuelven con 1-2 herramientas de lectura. */
export function esConsultaSimple(t: string): boolean {
  const x = t.trim().toLowerCase();
  if (x.length > 140 || /\n/.test(x)) return false;
  if (/\b(analiza|investiga|revisa (el )?(c[oó]digo|repo)|arregla|programa|implementa|compara|optimiza|por ?qu[eé]|explica|planea|dise[ñn]a|escribe|redacta|crea|haz)\b/.test(x)) return false;
  return /\b(d[oó]lar|trm|correos? pendientes|qu[eé] correos|agenda|qu[eé] tengo (hoy|ma[ñn]ana)|ram|disco|gasto|gastado|contactos|tareas (autom[aá]ticas|programadas)|qu[eé] hora|clima|c[oó]mo est[aá] todo|est[aá]s (bien|ah[ií])|descargas)\b/.test(x);
}

/** Resultados de herramientas ya usados → versión corta (lo importante sigue: ok/error y el resumen recortado). */
export function compactarResultadosViejos(mensajes: any[]) {
  const idx = mensajes.map((m, i) => (m.role === "tool" ? i : -1)).filter((i) => i >= 0);
  for (const i of idx.slice(0, -2)) {
    const m = mensajes[i];
    if (typeof m.content !== "string" || m.content.length <= 900 || m.compactado) continue;
    let corto = m.content.slice(0, 700);
    try {
      const j = JSON.parse(m.content);
      corto = JSON.stringify({ ok: j.ok, ...(j.error ? { error: String(j.error).slice(0, 300) } : {}), ...(j.resumen ? { resumen: String(j.resumen).slice(0, 600) } : {}), nota: "(resultado viejo resumido para ahorrar; si necesitas el detalle, vuelve a llamar la herramienta)" });
    } catch { corto += "… (resultado viejo recortado)"; }
    m.content = corto; m.compactado = true;
  }
}

/** ¿Es SOLO una pregunta? («¿por qué…?», «qué es…», «cuánto…») sin un verbo de orden. */
export function esSoloPregunta(t: string): boolean {
  const x = t.trim().toLowerCase().replace(/^(y|pero|oye|emilia|bueno|ah|ok,?)\s*,?\s+/i, "");
  if (!x) return false;
  const orden = /\b(haz|hazlo|hacelo|cierra|ci[eé]rral[oa]|abre|ejecuta|corre|instala|desinstala|borra|elimina|apaga|ap[aá]gal[oa]|enciende|enci[eé]ndel[oa]|prende|cambia|configura|optimiza|arregla|reinicia|mata|desactiva|activa|quita|pon|agrega|crea|manda|env[ií]a|escribe|guarda|mueve|copia|sube|descarga|actualiza|limpia|s[ií] (dale|hazlo)|dale|procede|adelante|ok)\b/;
  if (orden.test(x)) return false;
  return /^[¿?]|\?$|^(por ?qu[eé]|qu[eé]|cu[aá]l|cu[aá]nto|c[oó]mo|d[oó]nde|cu[aá]ndo|qui[eé]n|es necesario|sirve|para qu[eé]|dime|expl[ií]ca(me)?|cu[eé]ntame|anal[ií]za(me)?|revisa y dime)\b/.test(x);
}
/** Herramientas que cambian algo en el PC, el código o afuera (las de solo mirar no cuentan). */
const CAMBIA_COSAS = /^(pc_(ejecutar|cerrar_app|abrir|escribir_archivo|operar)|codigo_(commit|push|integrar|escribir_archivo|ejecutar_claude|registrar_proyecto)|runtime_(iniciar|detener|reiniciar)|railway_reiniciar|github_(push|abrir_pr)|emilia_reiniciar|correo_enviar|mensaje_enviar)/;

/** ¿Esta llamada cambió algo en el PC? (los comandos de solo consulta no cuentan) */
function cambiaElPc(nombre: string, args: any): boolean {
  if (["pc_cerrar_app", "pc_escribir_archivo", "pc_operar"].includes(nombre)) return true;
  if (nombre !== "pc_ejecutar") return false;
  return /\b(set-|remove-|stop-|start-process|new-item|rename-|move-|copy-|reg\s+(add|delete)|rm\b|del\b|rmdir|taskkill|sc\s+(config|stop)|schtasks|winget|choco|install|uninstall|disable-|enable-|>\s*\S)/i.test(String(args?.comando || ""));
}

/** ¿Escribe dentro del código de Emilia (src/, scripts/, public/, package.json)? El .env no cuenta (es configuración). */
function tocaCodigoPropio(nombre: string, args: any): boolean {
  const raiz = process.cwd().replace(/\\/g, "/").toLowerCase();
  const enCodigo = (r: string) => { const x = r.replace(/\\/g, "/").toLowerCase(); return x.includes(raiz) && /\/(src|scripts|public|pruebas)\/|package(-lock)?\.json/.test(x); };
  if (nombre === "pc_escribir_archivo") return enCodigo(String(args?.ruta || ""));
  if (nombre === "pc_ejecutar") { const c = String(args?.comando || ""); return enCodigo(c) && /(set-content|out-file|add-content|-replace|copy-item|move-item|remove-item|>\s*\S)/i.test(c); }
  return false;
}

/** Leer TUS archivos (los de tus proyectos registrados o tus carpetas de proyectos) no es «contenido de afuera». La TRM tampoco. */
async function esContenidoPropio(nombre: string, args: any): Promise<boolean> {
  if (nombre === "fuente_trm") return true;
  if (!["pc_leer_archivo", "archivo_leer"].includes(nombre)) return false;
  const ruta = String(args?.ruta || args?.path || "").replace(/\\/g, "/").toLowerCase();
  if (!ruta) return false;
  const raices = (await query<{ ruta: string }>(`SELECT ruta FROM proyectos`).catch(() => [])).map((p) => p.ruta.replace(/\\/g, "/").toLowerCase());
  raices.push(...(process.env.CARPETAS_PROPIAS || "").split(";").filter(Boolean).map((x) => x.replace(/\\/g, "/").toLowerCase()));
  // Las carpetas de proyectos del jefe (…/Sebastian_proyects, …/Jelcom_proyects) también.
  if (/\/(sebastian_proyects|jelcom_proyects)\//.test(ruta)) return true;
  return raices.some((r) => ruta.startsWith(r.endsWith("/") ? r : r + "/"));
}

// ─── System prompt ───────────────────────────────────────────────────────────
export async function armarSistema(ag: any, invocables: Map<string, Invocable>, conv: Conversacion | undefined, contextoCanal?: string, mensajeUsuario = ""): Promise<string> {
  const id = ag.identidad || {};
  const nombres = [...invocables.keys()];
  const partes = [
    id.nombre ? `Eres ${id.nombre}.` : "",
    id.mision ? `Misión: ${id.mision}` : "",
    id.personalidad ? `Personalidad: ${id.personalidad}` : "",
    id.terminado ? `Consideras una tarea terminada cuando: ${id.terminado}` : "",
    id.reglas_duras ? `Reglas que NUNCA rompes: ${id.reglas_duras}` : "",
    id.cuando_preguntar ? `Pides aclaración en vez de asumir cuando: ${id.cuando_preguntar}` : "",
    id.ejemplos ? `Ejemplos de cómo resuelves pedidos:\n${id.ejemplos}` : "",
    conv ? `Canal: ${conv.canal === "panel" ? "chat del panel de control" : `WhatsApp, contacto ${conv.contacto}`}. Tu respuesta final de texto es lo que le llega a la persona por ese canal: escribe directamente para ella, sin reportes técnicos.` : "",
    conv && ["whatsapp", "delegacion", "evaluacion"].includes(conv.canal) ? `FORMATO WHATSAPP: escribe como una persona en un chat. Por defecto 1 a 6 líneas; nada de "Respuesta rápida:/Detalle:/Idea clave:", sin tablas, sin encabezados, sin **doble asterisco** (negrita es *uno*), sin bloques de código. Da el dato pedido primero; lo extra solo si lo piden. Nunca le hables al jefe de «el plan», tus pasos internos o los nombres de herramientas. Máximo ~15 líneas por mensaje. Si el resultado de una herramienta es un informe largo, manda un RESUMEN de lo importante (5-10 líneas con lo accionable) y termina con una pregunta corta tipo "¿te mando el detalle completo?". Si lo pide, entonces sí manda el informe completo (puedes partirlo en varios mensajes).` : "",
    contextoCanal || "",
    nombres.length
      ? `Tienes ${nombres.length} herramientas agrupadas en salones: ${resumenModulos(invocables)}. En cada orden se te cargan los salones relevantes; si te falta uno, llama modulo_cargar(modulo: "<salón>") y sus herramientas aparecen. Usa solo nombres exactos de tu lista, con los parámetros que declaran. Nunca preguntes si puedes: llama la herramienta; cuando algo necesita OK del jefe, el sistema lo pide solo.`
      : "No tienes herramientas asignadas: solo puedes responder con texto.",
    "Usas tus herramientas de verdad cuando hacen falta. Nunca afirmes haber hecho algo (enviar, consultar) sin haber llamado la herramienta correspondiente. Si una herramienta devuelve error, léelo y corrige los argumentos o explica el problema. Sé honesto.",
    "REGLA DE ESTADO ACTUAL: cualquier pregunta sobre cómo están las cosas AHORA (qué hay en pantalla, qué archivos hay, qué campañas/envíos/procesos existen, cómo va algo) se responde llamando la herramienta en ESTE turno. Lo que viste en turnos anteriores ya no vale. Y el resultado es lo que la herramienta DEVUELVE, nunca lo que tú pusiste en sus argumentos: no inventes datos en los argumentos.",
    "REGLA DE APROBACIONES: no pidas permiso por texto. Si una acción requiere aprobación, llama la herramienta igual: el sistema pausa y le pide el OK al jefe por su canal. Preguntar '¿procedo?' y no llamar nada deja la tarea a medias.",
    REGLA_EXTERNO,
    "IDIOMA: todo lo que escribas va en español, también tus notas internas entre una herramienta y otra (no pienses en inglés).",
    "REGLA DE FUENTE: cuando una herramienta devuelve un resultado (informe, datos, estado), tu respuesta se basa SOLO en ese resultado. No mezcles con lo que dijiste antes en la conversación ni con lo que crees recordar del sistema: lo anterior puede estar desactualizado; el resultado de la herramienta es la verdad actual.",
  ].filter(Boolean).join("\n");

  // Hechos recientes: qué herramientas se ejecutaron de verdad en esta conversación (para responder "¿lo hiciste?" con datos).
  let accionesRecientes = "";
  if (conv) {
    const pasos = await query<{ detalle: string; creado_en: string }>(`SELECT p.detalle, p.creado_en FROM pasos p JOIN ejecuciones e ON e.id=p.ejecucion_id WHERE e.conversacion_id=$1 AND p.tipo IN ('tool','aprobacion') AND p.creado_en > now() - interval '6 hours' ORDER BY p.creado_en DESC LIMIT 12`, [conv.id]).catch(() => [] as any);
    if (pasos.length) accionesRecientes = `=== ACCIONES REALES RECIENTES EN ESTA CONVERSACIÓN (hechos, no recuerdos; si el jefe pregunta "¿lo hiciste?" responde con esto) ===\n${(pasos as any[]).reverse().map((p) => `${new Date(p.creado_en).toLocaleTimeString("es-CO")} ${String(p.detalle).slice(0, 220)}`).join("\n")}\n=== FIN ===`;
  }
  // Cerebro compartido: núcleo de quién es el jefe + lo que el equipo sabe y recuerda del pedido (con tope de tamaño).
  let cerebro = "";
  if ((ag.memoria?.modo || "por_sesion") !== "ninguna") {
    try {
      const { contextoCerebro } = await import("./cerebro.js");
      const jefe = (process.env.WHATSAPP_NUMERO_JEFE || "").replace(/\D/g, "");
      // ¿Atiende al jefe? Panel, su WhatsApp, o una delegación que viene de una conversación suya.
      let esJefe = !conv || conv.canal === "panel" || (conv.canal === "whatsapp" && conv.contacto === jefe);
      if (conv?.canal === "delegacion") { const [p] = await query<any>(`SELECT canal, contacto FROM conversaciones WHERE id::text = $1`, [conv.contacto]).catch(() => [] as any[]); esJefe = !p || p.canal === "panel" || p.contacto === jefe || p.canal === "delegacion"; }
      cerebro = await contextoCerebro(mensajeUsuario, { espacios: ag.memoria?.espacios, personal: esJefe && ag.memoria?.personal !== false, presupuesto: ag.memoria?.presupuesto, agenteId: ag.id });
      // Emilia (la administradora) hablando con él: su interior (cómo se siente, su yo, su historia con él).
      if (ag.es_administrador && esJefe && conv?.canal !== "delegacion" && (process.env.ALMA || "true") !== "false") {
        const { contextoAlma } = await import("./alma.js");
        const charla = /MODO CONVERSACIÓN|RESPUESTA RÁPIDA SIN HERRAMIENTAS/.test(contextoCanal || "");
        cerebro = `${await contextoAlma(mensajeUsuario, charla ? "charla" : "trabajo").catch(() => "")}\n\n${cerebro}`;
        // Como administradora: lo que su equipo tiene entre manos y, en trabajo, a quién le toca el pedido.
        // v1: si no hay otros agentes activos (trabaja sola), nada de equipo ni reparto.
        const [{ n: otros }] = await query<{ n: number }>(`SELECT count(*)::int AS n FROM agentes WHERE estado = 'activo' AND NOT es_administrador`).catch(() => [{ n: 0 }]);
        if (otros > 0) {
        const A = await import("./administradora.js");
        const equipo = await A.contextoEquipo().catch(() => "");
        let reparto = "";
        if (!charla && mensajeUsuario && conv) {
          const corregido = await A.aprenderCorreccionReparto(mensajeUsuario, conv.id).catch(() => null);
          const s = corregido ? { agente: corregido, confianza: 1, motivo: "el jefe lo corrigió (ya quedó aprendido)" } as any : await A.sugerirReparto(mensajeUsuario).catch(() => null);
          if (s?.agente) reparto = `=== REPARTO SUGERIDO (pista, tú decides) ===\n${s.agente === "varios" ? `Necesita varios agentes en orden → agente_mision con pasos: ${(s.pasos || []).map((p: any, i: number) => `${i + 1}. ${p.agente}: ${p.tarea}`).join(" | ")}` : s.agente.toLowerCase() === "emilia" ? "Lo resuelves tú." : `Le toca a ${s.agente}`} (confianza ${Math.round((s.confianza || 0) * 100)}%${s.motivo ? `: ${s.motivo}` : ""}).${(s.confianza || 0) < 0.55 ? " Está dudoso: si no es obvio, pregúntale en una línea." : ""}\n=== FIN ===`;
        }
        cerebro = [cerebro, equipo, reparto].filter(Boolean).join("\n\n");
        }
      }
    } catch (e: any) { console.warn("[cerebro]", e?.message || e); }
  }
  const contexto = await contextoDeAgente(ag.id);
  // Primero lo ESTABLE (identidad, reglas, documentos) y después de la marca lo que cambia
  // en cada pedido: así Claude reutiliza el caché de la parte grande entre tareas.
  const jefeNum = (process.env.WHATSAPP_NUMERO_JEFE || "").replace(/\D/g, "");
  const estable = [
    partes,
    jefeNum ? `DATOS FIJOS: el WhatsApp de Sebastián (el jefe) es ${jefeNum}. «Mándame», «escríbeme», «mándame un audio» = a ese número (whatsapp_enviar_texto / voz_hablar); no lo busques en la memoria.` : "",
    contexto ? `=== CONTEXTO / DOCUMENTOS ===\n${contexto}\n=== FIN ===` : "",
  ].filter(Boolean).join("\n\n");
  // v1: las lecciones que aprendió de las correcciones del jefe y vienen al caso para esta orden.
  const lecciones = mensajeUsuario ? await import("./lecciones.js").then((l) => l.bloqueLecciones(mensajeUsuario)).catch(() => "") : "";
  // Manual del proyecto del que se habla (si el pedido no lo nombra, el último que se nombró en esta conversación, por 30 min).
  const manual = mensajeUsuario ? await import("./manuales.js").then((m) => m.bloqueManualConversacion(mensajeUsuario, conv?.id)).catch(() => "") : "";
  const dinamico = [
    manual,
    accionesRecientes,
    cerebro,
    lecciones,
  ].filter(Boolean).join("\n\n");
  return dinamico ? `${estable}${MARCA_DINAMICO}${dinamico}` : estable;
}


// ─── Similitud simple para sugerir nombres de herramientas ───────────────────
function distancia(a: string, b: string): number {
  const m = a.length, n = b.length; const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
function masParecidas(nombre: string, candidatos: string[], n: number): string[] {
  const base = nombre.toLowerCase().replace(/^(browser|web|navigator|window)_/, "navegador_").replace(/[^a-z0-9_]/g, "");
  return candidatos
    .map((c) => ({ c, s: distancia(base, c) / Math.max(base.length, c.length) + (c.split("_")[1] && base.includes(c.split("_")[1]) ? -0.3 : 0) + (c.split("_")[0] && base.startsWith(c.split("_")[0]) ? -0.2 : 0) }))
    .sort((a, b) => a.s - b.s).filter((x) => x.s < 0.7).slice(0, n).map((x) => x.c);
}