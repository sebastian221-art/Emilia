// ARCHIVO: src/motor/salones.ts
// ─────────────────────────────────────────────────────────────────────────────
//  LOS SALONES DE EMILIA (v1)
//  Emilia es el único agente. Lo que antes eran agentes (Iris, Echo, Sage, Soga,
//  Lara…) ahora son SALONES: un grupo de herramientas + su descripción + sus
//  conexiones. En cada orden se cargan solo los salones que hacen falta (el
//  núcleo siempre), y si le falta uno lo pide con modulo_cargar("<salón>").
//  La oficina 2D dibuja un cuarto por salón; Ajustes muestra sus conexiones.
//  Para agregar un proyecto nuevo: un salón más aquí.
// ─────────────────────────────────────────────────────────────────────────────

export interface Conexion {
  nombre: string;              // «API de Jelcom», «Gmail personal»…
  env?: string[];              // variables que necesita (se muestran sin valor)
  url_env?: string;            // variable con la URL a la que se le hace ping
}

export interface Salon {
  id: string;
  nombre: string;
  color: string;
  descripcion: string;         // lo que ve el jefe y lo que lee el modelo
  tools: string[];             // nombres exactos (tools, skills o flujos)
  claves: RegExp;              // palabras que, en una orden, piden este salón
  conexiones: Conexion[];
}

/** Siempre cargado: lo mínimo para hablar, recordar y mirar. */
export const NUCLEO_V1 = [
  "sistema_ahora", "memoria_recordar", "memoria_guardar", "memoria_sobre_mi",
  "archivo_leer", "archivo_listar", "vision_analizar",
  "whatsapp_enviar_texto", "whatsapp_enviar_documento", "whatsapp_listar_adjuntos",
  "estado_general", "observar_estado", "presupuesto_estado", "leccion_aprender",
];

export const SALONES: Salon[] = [
  {
    id: "emilia", nombre: "Emilia · memoria y estado", color: "#a78bfa",
    descripcion: "Su memoria (lo que sabe de ti y de tus cosas), sus carpetas de conocimiento, las tareas programadas, la vigilancia de servicios y cómo va el sistema.",
    tools: ["memoria_olvidar", "memoria_restaurar", "memoria_persona", "personal_buscar", "personal_ver", "carpeta_listar", "carpeta_ver", "carpeta_crear", "carpeta_importar",
      "conocimiento_guardar", "conocimiento_buscar", "conocimiento_listar", "cerebro_estado", "leccion_listar",
      "observar_logs", "observar_ejecuciones", "observar_actividad", "actividad_exportar", "observar_flujos", "flujo_activos", "flujo_cancelar",
      "disparador_listar", "disparador_estado", "disparador_crear",
      "vigilancia_estado", "proyecto_revision", "vigilancia_incidentes", "vigilancia_informe", "vigilancia_agregar", "vigilancia_quitar", "copia_ahora", "emilia_reiniciar",
      "voz_hablar", "voz_transcribir", "voz_generar_audio", "arca_revisar", "arca_probar"],
    claves: /\barca\b|reinici|trazas?\b|qu[eé] hiciste hoy|\.env\b|conexi[oó]n(es)?|te ca[ií]ste|por qu[eé] (te )?(ca[ií]ste|reiniciaste|cerraste)|recuerd(a|as|o)\b|acu[eé]rdate|memoria|qu[eé] sabes de|olvida|\bnota\b|carpeta|conocimiento|tareas? programad|cada (d[ií]a|lunes|semana|hora)|todos los d[ií]as|\bflujos?\b|vigil|servicios?\b.*(ca[ií]d|arriba|bien)|c[oó]mo (est[aá]|va) el sistema|qu[eé] (hiciste|has hecho)|copia de seguridad|aud[ií]o|nota de voz|resp[oó]ndeme (con|en) voz/i,
    conexiones: [{ nombre: "Base de datos", env: ["DATABASE_URL"] }],
  },
  {
    id: "mensajeria", nombre: "Mensajería · correo, agenda y WhatsApp", color: "#38bdf8",
    descripcion: "Tus correos (personal y Jelcom): leer, resumir, avisar, redactar y enviar. Tu agenda y recordatorios. Tus contactos y los mensajes de WhatsApp a terceros.",
    tools: ["correo_recientes", "correo_leer", "correo_buscar", "correo_pendientes", "correo_redactar", "correo_enviar", "correo_marcar", "correo_adjunto", "correo_estado",
      "iris_resumen", "iris_configurar", "avisos_config", "agenda_listar", "agenda_crear", "agenda_cambiar",
      "contacto_buscar", "contacto_listar", "contacto_guardar", "contacto_permiso",
      "mensaje_enviar", "mensaje_enviar_lista", "mensaje_estado", "mensaje_recibidos", "mensaje_configurar", "whatsapp_enviar_plantilla"],
    claves: /correo|mail|gmail|bandeja|inbox|responde(le)? a|redact|agenda|agend|cita|reuni[oó]n|recu[eé]rdame|recordatorio|calendario|ma[ñn]ana a las|contacto|esc[ií]bele|m[aá]ndale|av[ií]sale|whatsapp|mensaje|qui[eé]n me (escribi|ha escrito)|no me avises|no me molestes|molest|notificaci|avisos|no me escribas|break|spam|silencia/i,
    conexiones: [{ nombre: "WhatsApp Business", env: ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_NUMERO_JEFE"] }, { nombre: "Correo (cuentas en la base)", env: [] }, { nombre: "Google Calendar", env: ["GOOGLE_CLIENT_ID"] }],
  },
  {
    id: "jelcom", nombre: "Jelcom Envíos", color: "#f59e0b",
    descripcion: "La plataforma de envíos masivos de Jelcom: campañas, plantillas, bases, envíos SMS/WhatsApp/voz, informes; y su despliegue (Railway, GitHub, la página).",
    tools: ["jelcom_estado_sistema", "jelcom_listar_campanas", "jelcom_crear_campana", "jelcom_listar_cuentas_sms", "jelcom_listar_cuentas_whatsapp",
      "jelcom_listar_plantillas", "jelcom_crear_plantilla", "jelcom_validar_base", "jelcom_listar_envios", "jelcom_ver_envio", "jelcom_estado_envio",
      "jelcom_costo_envio", "jelcom_crear_envio", "jelcom_subir_base", "jelcom_enviar_prueba", "jelcom_disparar_envio", "jelcom_reanudar_envio", "jelcom_pausar_envio",
      "jelcom_eliminar_envio", "jelcom_descargar_informe", "jelcom_informe_campana",
      "railway_servicios", "railway_logs", "railway_reiniciar", "github_estado", "runtime_web_salud", "jelcom_envio_completo"],
    claves: /jelcom|env[ií]o|campa[ñn]a|plantilla|sms|base de (datos|n[uú]meros|contactos)|cajasan|railway|despliegue|deploy/i,
    conexiones: [{ nombre: "API de Jelcom Envíos", env: ["JELCOM_API_KEY"], url_env: "JELCOM_URL" }, { nombre: "Railway", env: ["RAILWAY_TOKEN"] }, { nombre: "GitHub", env: ["GITHUB_TOKEN"] }],
  },
  {
    id: "any", nombre: "Any · centro comercial", color: "#f472b6",
    descripcion: "Any, la asistente del centro comercial: calidad de sus respuestas a clientes, informes, conocimiento y fallas para revisar. Si una falla es de código, la arreglas tú con el salón codigo (Claude Code en un sandbox).",
    tools: ["any_estado", "any_trazas", "any_leer", "any_calidad", "any_informe", "any_revisar_ahora", "any_ver", "any_marcar", "any_agregar_conocimiento",
      "any_probar", "any_exportar", "any_importar", "proyecto_manual", "proyecto_revision", "railway_servicios", "railway_logs", "railway_reiniciar", "railway_rollback", "whatsapp_enviar_documento"],
    claves: /\bany\b|centro comercial|el puente|chat_?bot_?cc|clientes de any|planilla de verificaci[oó]n|cinelandia|cartelera/i,
    conexiones: [{ nombre: "Any", env: ["ANY_URL"], url_env: "ANY_URL" }],
  },
  {
    id: "codigo", nombre: "Código e IA", color: "#34d399",
    descripcion: "Tus proyectos de código: leer, buscar, ver git; Claude Code trabaja en un sandbox y te trae el resultado; correr, revisar logs y salud. No publica sola.",
    tools: ["codigo_listar_proyectos", "proyecto_revision", "proyecto_manual", "codigo_registrar_proyecto", "codigo_abrir_sandbox", "codigo_listar_sandboxes", "codigo_cerrar_sandbox", "codigo_ejecutar_claude",
      "codigo_estado_sesion", "codigo_cancelar_sesion", "codigo_listar_sesiones", "codigo_ejecutar_comando", "codigo_verificar", "codigo_diff", "codigo_leer_archivo",
      "codigo_buscar", "codigo_actualizar_sandbox", "codigo_git_estado", "codigo_commit", "codigo_push", "codigo_integrar", "codigo_escribir_archivo",
      "github_push", "github_abrir_pr", "runtime_iniciar", "runtime_detener", "runtime_reiniciar", "runtime_estado", "runtime_logs", "runtime_salud", "entregar_cambios"],
    claves: /c[oó]digo|\brepo(sitorio)?\b(?!.*(popular|busca))|\bgit\b|commit|\bpush\b|\brama\b|branch|\bbug\b|arregla|implementa|funci[oó]n|\.(ts|js|py)\b|claude code|sandbox|proyecto|est[aá] corriendo|arranca|npm|endpoint/i,
    conexiones: [{ nombre: "Claude (Anthropic)", env: ["ANTHROPIC_API_KEY"] }, { nombre: "Claude Code", env: [] }, { nombre: "GitHub", env: ["GITHUB_TOKEN"] }, { nombre: "Groq (solo oído: transcribir)", env: ["GROQ_API_KEY"] }, { nombre: "ElevenLabs (voz)", env: ["ELEVENLABS_API_KEY"] }],
  },
  {
    id: "pc", nombre: "PC", color: "#94a3b8",
    descripcion: "Tu computador: archivos, comandos de PowerShell, abrir programas, ver la pantalla, y usarlo con mouse y teclado (computer use) cuando no hay otra vía.",
    tools: ["pc_operar", "pc_ver_pantalla", "pc_cambios", "pc_sesiones", "pc_detener", "pc_perfiles", "pc_info", "pc_listar", "pc_buscar_archivos", "pc_leer_archivo", "pc_escribir_archivo",
      "pc_adjuntar", "pc_ejecutar", "pc_abrir", "pc_ventanas", "pc_procesos", "pc_cerrar_app", "pc_portapapeles", "pc_ver_imagen"],
    claves: /\bpc\b|computador|cambiaste|deshaz|deshacer|registro de windows|edge|ram\b|procesos|pantalla|escritorio|descargas|documentos|carpeta de|archivo|abre|abr[ií]|cierra|programa|ventana|powershell|excel|word|clic|mouse|teclado/i,
    conexiones: [{ nombre: "Este PC (Windows)", env: [] }],
  },
  {
    id: "web", nombre: "Web", color: "#60a5fa",
    descripcion: "Buscar en internet (Brave), leer páginas y PDFs, datos del día (dólar), repos y papers. Para usar una página con clics: el salón pc (computer use).",
    tools: ["web_buscar", "web_leer", "web_verificar", "web_contrastar", "web_estado",
      "fuente_trm", "fuente_github_buscar", "fuente_github", "fuente_papers", "fuente_paquete", "web_investigar"],
    claves: /busca|investiga|averigua|qu[eé] es |internet|google|noticia|precio|d[oó]lar|trm|p[aá]gina|https?:\/\/|\.com\b|web\b|lee esto|github.*(repo|popular)|paper/i,
    conexiones: [{ nombre: "Brave Search", env: ["BRAVE_SEARCH_API_KEY"] }],
  },
];

/** Voz: va al núcleo solo si hay audio de por medio (lo decide el canal, no el enrutador). */
export const VOZ_V1: string[] = [];   // la voz va en el salón «emilia» (y en la semana 2, en el canal)

const SALON_DE = new Map<string, string>();
for (const s of SALONES) for (const t of s.tools) if (!SALON_DE.has(t)) SALON_DE.set(t, s.id);
for (const t of [...NUCLEO_V1, ...VOZ_V1]) SALON_DE.set(t, "nucleo");

/** Todas las herramientas de la v1 (para asignárselas a Emilia). */
export const TOOLS_V1 = [...new Set([...NUCLEO_V1, ...VOZ_V1, ...SALONES.flatMap((s) => s.tools)])];

/** El salón de una herramienta (o null si no es de la v1). */
export const salonDe = (nombre: string): string | null => SALON_DE.get(nombre) ?? null;
export const salon = (id: string) => SALONES.find((s) => s.id === id);

/** De lo más específico a lo más general: si una orden toca muchos, ganan los específicos. */
const PRIORIDAD = ["any", "jelcom", "mensajeria", "web", "pc", "codigo", "emilia"];
const MAX_SALONES = Number(process.env.MAX_SALONES || 2);

/** Salones que pide una orden, por palabras (rápido, gratis y predecible). Máximo 2. */
export function salonesPara(texto: string): string[] {
  return SALONES.filter((s) => s.claves.test(texto)).map((s) => s.id)
    .sort((a, b) => PRIORIDAD.indexOf(a) - PRIORIDAD.indexOf(b)).slice(0, MAX_SALONES);
}
