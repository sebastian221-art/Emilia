import http from "node:http";
const srv = http.createServer(async (req, res) => {
  const u = new URL(req.url!, "http://x"); let body = ""; for await (const c of req) body += c;
  const j = (o: any, s = 200) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  if (u.pathname === "/health") return j({ status: "healthy" });
  if (u.pathname === "/auth/login" && req.method === "POST") return j({ token: "tok" });
  if (req.headers.authorization !== "Bearer tok") return j({ detail: "no" }, 401);
  if (u.pathname === "/any/estado") return j({ activa: true });
  if (u.pathname === "/any3/estado") return j({ principal: true });
  if (u.pathname === "/any3/groq") return j({ ok: true });
  if (u.pathname === "/orquestador/trazas") return j([{ id: 1, phone_number: "573001112233", mensaje_usuario: "tennis", respuesta_bot: "TENNIS está en Pasillo Charalá 😀", herramienta_elegida: "locales", tiempo_total_ms: 31000, created_at: "2026-12-21T13:31:00", pasos: [{ paso: "vigilante", detalle: "ok" }] }]);
  if (u.pathname === "/stores") return j([{ id: 1, name: "TENNIS" }, { id: 2, name: "PEOPLE PLAYS" }]);
  if (u.pathname === "/verificacion/excel") { res.writeHead(200, { "content-type": "application/octet-stream" }); return res.end(Buffer.from("PK-falso")); }
  if (u.pathname === "/respaldo/excel") { res.writeHead(200); return res.end(Buffer.from("PK-respaldo")); }
  if (u.pathname === "/any3/prueba") return j({ mensajes: ["Hola, soy Any"], flujo: "saludo", traza_id: 9, traza: { pasos: [{ paso: "cerebro", detalle: "saludo" }] } });
  j({ detail: "404" }, 404);
}).listen(4999);
process.env.ANY_URL = "http://127.0.0.1:4999"; process.env.ANY_USUARIO = "u"; process.env.ANY_CLAVE = "c";
const { iniciarRegistro } = await import("/home/claude/emilia/src/registro/cargar.js");
const log = console.log; console.log = () => {}; await iniciarRegistro(); console.log = log;
const { registro } = await import("/home/claude/emilia/src/registro/registro.js");
const t = (n: string) => registro.tool(n) as any;
for (const [n, a] of [["any_estado", {}], ["any_trazas", { detalle: true }], ["any_leer", { ruta: "/stores", buscar: "tennis" }], ["any_leer", { ruta: "/any3/examen" }], ["any_leer", { ruta: "/users" }], ["any_exportar", { tipo: "verificacion" }], ["any_probar", { mensaje: "hola" }], ["proyecto_manual", { proyecto: "any", tema: "arreglar una respuesta mala" }]] as const) {
  const r = await t(n).ejecutar(a, {});
  console.log(`— ${n}:`, r.ok ? String(r.resumen).slice(0, 260).replace(/\n/g, " | ") : "ERROR " + r.error);
}
const { bloqueManualConversacion } = await import("/home/claude/emilia/src/motor/manuales.js");
console.log("— manual en prompt (Any):", bloqueManualConversacion("revisa las trazas de Any de hoy", "c1").length, "chars · seguimiento:", bloqueManualConversacion("sí hazlo", "c1").length, "· otro tema:", bloqueManualConversacion("¿a cuánto está el dólar?", "c2").length);
srv.close(); process.exit(0);
