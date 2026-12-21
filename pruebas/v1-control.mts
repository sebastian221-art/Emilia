import { iniciarRegistro } from "/home/claude/emilia/src/registro/cargar.js";
import { query } from "/home/claude/emilia/src/db/cliente.js";
process.env.ANTHROPIC_API_KEY = "sk-ant-falsa-000000000000000000000"; process.env.WHATSAPP_NUMERO_JEFE = "573000000001";
const log = console.log; console.log = () => {};
await iniciarRegistro();
const modelos: string[] = [];
let plan: any[] = [];
(globalThis as any).__modeloPrueba = async (mensajes: any[], tools: any[], op: any) => {
  modelos.push(op.modelo); (globalThis as any).__ultimos = mensajes;
  const n = mensajes.filter((m: any) => m.role === "tool").length;
  if (n < plan.length) return { texto: "", toolCalls: [{ id: "c" + n, nombre: plan[n][0], argumentos: plan[n][1] }] };
  return { texto: "Hecho, revisé lo que pediste y te cuento el resultado aquí.", toolCalls: [] };
};
const { correrTarea } = await import("/home/claude/emilia/src/motor/loop.js");
const [em] = await query<any>(`SELECT id FROM agentes WHERE lower(nombre)='emilia'`);
const { obtenerOCrearConversacion } = await import("/home/claude/emilia/src/dominio/conversaciones.js");
const conv = await obtenerOCrearConversacion(em.id, "panel", "prueba-control-" + Date.now());
console.log = log;
// 1) pregunta pura que intenta cerrar algo → debe pedir OK, legible
plan = [["pc_cerrar_app", { programa: "calculadora" }]];
let r: any = await correrTarea(em.id, "y por qué edge tiene tantos procesos?", { conversacionId: conv.id, origen: "panel" });
console.log("1) estado:", r.estado, "\n" + r.respuesta);
await query(`UPDATE aprobaciones SET estado='rechazada' WHERE estado='pendiente'`);
// 2) consulta simple → modelo rápido
modelos.length = 0; plan = [["presupuesto_estado", {}]];
r = await correrTarea(em.id, "¿cuánto llevamos gastado hoy?", { conversacionId: conv.id, origen: "panel" });
console.log("2) modelos usados:", [...new Set(modelos)].join(", "), "| estado", r.estado);
// 3) tarea larga → compacta resultados viejos y sube de modelo si es simple que se complica
modelos.length = 0; plan = [["observar_estado", {}], ["presupuesto_estado", {}], ["disparador_listar", {}], ["flujo_activos", {}], ["vigilancia_estado", {}]];
r = await correrTarea(em.id, "¿cómo está todo?", { conversacionId: conv.id, origen: "panel" });
const tools = ((globalThis as any).__ultimos || []).filter((m: any) => m.role === "tool");
console.log("3) modelos:", modelos.join(" > "), "| compactados:", tools.filter((m: any) => m.compactado).length, "de", tools.length, "| estado", r.estado);
// 4) exportar trazas
const { registro } = await import("/home/claude/emilia/src/registro/registro.js");
const ex: any = await (registro.tool("actividad_exportar") as any).ejecutar({ dias: 1 }, { conversacionId: conv.id, agenteId: em.id });
console.log("4)", ex.ok, ex.resumen);
process.exit(0);
