// ARCHIVO: src/motor/aprobacion-texto.ts
// Mensajes de aprobación legibles para el jefe (WhatsApp/panel):
// qué se va a hacer en palabras + los datos en líneas, sin JSON crudo.
import { registro } from "../registro/registro.js";

const ETIQUETAS: Record<string, string> = {
  pc_ejecutar: "Ejecutar un comando en tu PC", pc_abrir: "Abrir en tu PC", pc_escribir_archivo: "Escribir un archivo en tu PC",
  codigo_commit: "Hacer commit en el sandbox", codigo_push: "Subir la rama a GitHub", codigo_integrar: "Integrar al repo real",
  codigo_eliminar_proyecto: "Quitar un proyecto del registro", github_crear_repo: "Crear un repositorio en GitHub", github_push: "Subir a GitHub", github_abrir_pr: "Abrir un Pull Request",
  jelcom_disparar_envio: "Disparar el envío en Jelcom", jelcom_reanudar_envio: "Reanudar el envío en Jelcom", jelcom_dividir_envio: "Dividir el envío en Jelcom",
  empresa_crear_agente: "Crear un agente nuevo", empresa_crear_puesto: "Crear un puesto de trabajo", empresa_eliminar_puesto: "Eliminar un puesto",
  sistema_accion_sensible: "Acción sensible de prueba",
  pc_cerrar_app: "Cerrar un programa en tu PC", pc_operar: "Usar tu PC con mouse y teclado", emilia_reiniciar: "Reiniciarme (recargo el .env)",
  codigo_ejecutar_claude: "Pedirle a Claude Code un cambio en un sandbox", codigo_registrar_proyecto: "Registrar un proyecto", runtime_reiniciar: "Reiniciar un proyecto", railway_reiniciar: "Reiniciar el servicio en Railway",
  correo_enviar: "Enviar un correo", mensaje_enviar: "Mandar un WhatsApp a otra persona",
};

function etiqueta(nombre: string): string {
  if (ETIQUETAS[nombre]) return ETIQUETAS[nombre];
  const d = registro.tool(nombre)?.descripcion || registro.skill(nombre)?.descripcion || nombre;
  return d.split(/[.:(]/)[0].replace(/\s+Requiere aprobación.*$/i, "").trim().slice(0, 70);
}

function valor(v: unknown): string {
  if (v == null || v === "") return "";
  if (typeof v === "string") return v.length > 160 ? v.slice(0, 157) + "…" : v;
  if (typeof v === "object") return JSON.stringify(v).slice(0, 160);
  return String(v);
}

/** Texto de la pausa para el jefe. */
/** Qué tan delicado es, en palabras (no el nivel técnico). */
export function riesgoEnPalabras(nombre: string, args: Record<string, unknown>, riesgo?: string): string {
  const cmd = String((args as any)?.comando || "");
  if (nombre === "pc_ejecutar" && /^\s*(\$\w+\s*=[^;]+;\s*)*(get-|select-|test-|resolve-|invoke-webrequest[^;]*-method\s+get|git\s+(status|log|diff|show))/i.test(cmd) && !/\b(set-|remove-|stop-|new-item|reg\s+(add|delete)|rm\b|del\b)/i.test(cmd)) return "bajo: solo consulta, no cambia nada";
  if (nombre === "pc_ejecutar" && /(invoke-webrequest|invoke-restmethod|iwr|irm|curl|wget)\b/i.test(cmd)) return "medio: le envía una petición a un servicio de internet (no cambia nada en tu PC)";
  if (/^(codigo_push|github_|railway_|jelcom_disparar|jelcom_reanudar|correo_enviar|mensaje_enviar)/.test(nombre)) return "alto: sale hacia afuera (GitHub, Railway, mensajes) y no se deshace fácil";
  if (riesgo === "sistema" || /^pc_(ejecutar|operar|cerrar_app)/.test(nombre)) return "medio: cambia algo en tu PC";
  return riesgo === "lectura" ? "bajo: solo lee" : "medio: cambia algo";
}

export function textoAprobacion(nombre: string, args: Record<string, unknown>, extra?: string, ctx?: { para?: string; riesgo?: string }): string {
  const lineas = Object.entries(args || {}).filter(([k]) => !/^(timeout_seg|max_pasos|perfil|motor)$/.test(k)).map(([k, v]) => [k, valor(v)]).filter(([, v]) => v).map(([k, v]) => `• ${k.replace(/_/g, " ")}: ${v}`);
  return [`🔐 *Necesito tu OK*`, `*Quiero:* ${etiqueta(nombre).replace(/^./, (c) => c.toLowerCase())}`,
    ...lineas.slice(0, 4),
    ctx?.para ? `*Para:* ${ctx.para.length > 140 ? ctx.para.slice(0, 137) + "…" : ctx.para}` : "",
    `*Riesgo:* ${riesgoEnPalabras(nombre, args, ctx?.riesgo)}`,
    extra || "", `Responde *ok* o *no*.`].filter(Boolean).join("\n");
}

/** Detalle corto para la tabla de aprobaciones (panel). */
export function detalleAprobacion(nombre: string, args: Record<string, unknown>): string {
  const partes = Object.entries(args || {}).map(([k, v]) => [k, valor(v)]).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
  return `${etiqueta(nombre)}${partes.length ? " — " + partes.join(" · ") : ""}`;
}