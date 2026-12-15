import { iniciarRegistro } from "/home/claude/emilia/src/registro/cargar.js";
import { query } from "/home/claude/emilia/src/db/cliente.js";
process.env.WHATSAPP_NUMERO_JEFE = "573000000001"; process.env.ANTHROPIC_API_KEY = "sk-ant-falsa-000000000000000000000";
const log = console.log; console.log = () => {};
await iniciarRegistro();
const mañana = new Date(Date.now() + 86400000); mañana.setHours(15, 0, 0, 0);
const plan: [RegExp, string, any][] = [
  [/agéndame/, "agenda_crear", { titulo: "PRUEBA-EMILIA reunión de prueba", inicio: mañana.toISOString() }],
  [/^recuerda que/, "memoria_guardar", { titulo: "PRUEBA-EMILIA color", contenido: "PRUEBA-EMILIA: color favorito de prueba verde" }],
  [/hasta que te avise/, "iris_configurar", { no_molestar_horas: -1 }],
  [/cómo está todo/, "estado_general", {}],
  [/silencio vacío/, "iris_configurar", {}],
  [/dispara/, "jelcom_disparar_envio", { envio_id: "x" }],
];
(globalThis as any).__modeloPrueba = async (mensajes: any[], tools: any[]) => {
  if (tools[0]?.function?.name === "calificar") return { texto: "", toolCalls: [{ id: "y", nombre: "calificar", argumentos: { bien: true, motivo: "cumple" } }] };
  const u = [...mensajes].reverse().find((m: any) => m.role === "user");
  const hecho = mensajes.some((m: any) => m.role === "tool");
  const p = plan.find(([re]) => re.test(String(u?.content || "")));
  if (p && !hecho) return { texto: "", toolCalls: [{ id: "c1", nombre: p[1], argumentos: p[2] }] };
  const ult = mensajes.filter((m: any) => m.role === "tool").pop();
  return { texto: "Listo. " + String(ult?.content || "").slice(0, 300), toolCalls: [] };
};
const { configIris } = await import("/home/claude/emilia/src/motor/avisos.js");
const antes = (await configIris()).no_molestar_hasta;
await query(`INSERT INTO examen_casos (pedido, salon, criterio, origen, modo, orden) VALUES ('silencio vacío prueba', 'emilia', 'x', 'manual', 'real', 1) ON CONFLICT DO NOTHING`);
const ids = (await query<any>(`SELECT id FROM examen_casos WHERE activo AND (pedido ~ 'agéndame|^recuerda que|hasta que te avise|cómo está todo|silencio vacío|^dispara')`)).map((x) => x.id);
const E = await import("/home/claude/emilia/src/motor/examen-v1.js");
const avance: string[] = [];
const r = await E.correrExamen({ ids, avance: (t) => avance.push(t) });
console.log = log;
for (const x of r.resultados) {
  const [ej] = await query<any>(`SELECT e.id FROM ejecuciones e JOIN conversaciones c ON c.id = e.conversacion_id WHERE c.contacto = $1 ORDER BY e.inicio DESC LIMIT 1`, [`examen-v1:${x.id}`]);
  const pasos = ej ? await query<any>(`SELECT detalle FROM pasos WHERE ejecucion_id = $1 AND tipo = 'tool'`, [ej.id]) : [];
  console.log(`${x.modo} ${x.ok ? "✔" : "✘"} ${x.pedido.slice(0, 40)} | ${pasos.map((p: any) => p.detalle.slice(0, 160)).join(" || ")}`);
}
console.log(avance.filter((t) => t.startsWith("🧹")).join("\n"));
console.log("agenda PRUEBA restante:", (await query<any>(`SELECT count(*)::int n FROM agenda WHERE titulo ILIKE '%PRUEBA-EMILIA%'`))[0].n);
console.log("memoria PRUEBA viva:", (await query<any>(`SELECT count(*)::int n FROM bib_nodos WHERE borrado_en IS NULL AND (titulo ILIKE '%PRUEBA-EMILIA%' OR resumen ILIKE '%PRUEBA-EMILIA%')`))[0].n);
console.log("no_molestar antes/después:", antes, (await configIris()).no_molestar_hasta);
await query(`DELETE FROM examen_casos WHERE pedido = 'silencio vacío prueba'`);
process.exit(0);
