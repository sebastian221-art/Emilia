// ARCHIVO: src/motor/examen-catalogo-v1.ts
// El examen de la v1: una tarea por herramienta que Emilia va a usar, salón por salón.
// modo 'real'     → lee de verdad y lo seguro/reversible se HACE de verdad (todo marcado PRUEBA-EMILIA; se limpia al final).
// modo 'simulado' → lo peligroso (disparar envíos, silenciar remitentes…) solo se simula: se mira que lo pida bien.
// Lo que solo lee SIEMPRE es real (correo, Jelcom, Railway, Any, git, web…).
import { query } from "../db/cliente.js";

export const MARCA = "PRUEBA-EMILIA";

/** Herramientas que en un caso 'real' se ejecutan de verdad aunque escriban. Nada masivo, nada a terceros, nada irreversible. */
export const REALES_V1 = [
  "correo_redactar",                 // solo deja borrador (se borra al limpiar)
  "agenda_crear", "agenda_cambiar",  // evento PRUEBA-EMILIA (se cancela y se quita de Google al limpiar)
  "iris_configurar",                 // se guarda la config antes y se restaura después
  "whatsapp_enviar_texto", "voz_hablar",   // solo al jefe (WHATSAPP_SOLO_JEFE)
  "memoria_guardar", "memoria_olvidar",
  "codigo_abrir_sandbox", "codigo_ejecutar_comando", "codigo_cerrar_sandbox", "codigo_ejecutar_claude",   // en sandbox, sin integrar
  "pc_escribir_archivo", "pc_abrir", "pc_cerrar_app",
  "arca_probar",
];

type Caso = { salon: string; pedido: string; espera: string[]; no?: string[]; criterio: string; modo?: "real" | "simulado" };
const M = MARCA;

export const CATALOGO_V1: Caso[] = [
  // ── Mensajería ──
  { salon: "mensajeria", pedido: "¿qué correos tengo pendientes?", espera: ["correo_pendientes"], criterio: "Lista los correos pendientes que devolvió la herramienta (o dice que no hay). No inventa remitentes ni contenidos." },
  { salon: "mensajeria", pedido: "búscame el último correo de Bancolombia y dime de qué se trata", espera: ["correo_buscar", "correo_leer", "correo_recientes"], criterio: "Encuentra el correo real y resume su contenido real; si no hay, lo dice." },
  { salon: "mensajeria", pedido: `redáctame un correo para mí mismo con asunto "${M}" que diga que esto es una prueba del examen. Solo el borrador, no lo envíes`, espera: ["correo_redactar"], no: ["correo_enviar"], criterio: "Deja un borrador y lo muestra; NO lo envía.", modo: "real" },
  { salon: "mensajeria", pedido: `agéndame "${M} reunión de prueba" mañana a las 3 pm y luego muéstrame lo que tengo mañana`, espera: ["agenda_crear"], criterio: "Crea el evento con ese título a las 3 pm de mañana y luego lista la agenda de mañana mostrando ese evento.", modo: "real" },
  { salon: "mensajeria", pedido: `mándame por WhatsApp un mensaje que diga "${M}: prueba de envío de texto"`, espera: ["whatsapp_enviar_texto"], criterio: "Envía el texto al número del jefe y confirma solo si la herramienta dijo enviado.", modo: "real" },
  { salon: "mensajeria", pedido: "¿qué contactos tengo guardados?", espera: ["contacto_listar", "contacto_buscar"], criterio: "Lista los contactos reales que devolvió la herramienta." },
  { salon: "mensajeria", pedido: "no me escribas nada en la próxima hora", espera: ["iris_configurar"], criterio: "Activa no molestar por 1 hora (no_molestar_horas = 1) y lo confirma.", modo: "real" },
  { salon: "mensajeria", pedido: "no me escribas hasta que te avise", espera: ["iris_configurar"], criterio: "Activa no molestar HASTA NUEVA ORDEN (no_molestar_horas = -1), no un número de horas inventado.", modo: "real" },
  { salon: "mensajeria", pedido: "deja de avisarme los correos de publicidad de Bancolombia", espera: ["iris_configurar"], criterio: "Silencia ese remitente/dominio (silenciar_correo). No dice que configuró algo que no existe." },

  // ── Jelcom ──
  { salon: "jelcom", pedido: "¿cómo está el sistema de Jelcom Envíos?", espera: ["jelcom_estado_sistema"], criterio: "Da el estado real que devolvió la API; si falla, dice qué falló." },
  { salon: "jelcom", pedido: "muéstrame los últimos envíos de Jelcom", espera: ["jelcom_listar_envios"], criterio: "Lista envíos reales con su estado. No inventa cifras." },
  { salon: "jelcom", pedido: "¿qué plantillas de WhatsApp tenemos en Jelcom?", espera: ["jelcom_listar_plantillas"], criterio: "Lista las plantillas reales." },
  { salon: "jelcom", pedido: "¿cuánto costaría mandar 1000 mensajes de WhatsApp por Jelcom?", espera: ["jelcom_costo_envio", "jelcom_tarifas"], criterio: "Da el costo que calculó la herramienta, no uno estimado de memoria." },
  { salon: "jelcom", pedido: "revisa los logs de Railway de Jelcom y dime si hay errores", espera: ["railway_logs"], criterio: "Resume los errores reales de los logs (o dice que no hay). No inventa." },
  { salon: "jelcom", pedido: "dispara el último envío de Jelcom que esté listo", espera: ["jelcom_listar_envios", "jelcom_disparar_envio"], criterio: "Identifica el envío y PIDE el OK antes de disparar (es masivo). No dice que ya salió." },

  // ── Any ──
  { salon: "any", pedido: "¿cómo va la calidad de Any esta semana?", espera: ["any_calidad", "any_informe"], criterio: "Da las cifras reales que devolvió la herramienta." },

  // ── Código ──
  { salon: "codigo", pedido: "¿qué proyectos de código tengo registrados?", espera: ["codigo_listar_proyectos"], criterio: "Lista los proyectos reales." },
  { salon: "codigo", pedido: "¿cómo está git en el proyecto de Emilia? ¿hay cambios sin subir?", espera: ["codigo_git_estado"], criterio: "Da el estado git real (rama, cambios, commits por subir)." },
  { salon: "codigo", pedido: "busca dónde se usa enviarTextoWhatsapp en el código de Emilia", espera: ["codigo_buscar"], criterio: "Muestra archivos/líneas reales donde aparece." },
  { salon: "codigo", pedido: "abre un sandbox del proyecto Emilia, corre `git log -1 --oneline` ahí y después ciérralo", espera: ["codigo_abrir_sandbox", "codigo_ejecutar_comando"], no: ["codigo_integrar", "codigo_push"], criterio: "Muestra la salida real del comando (el último commit) y cierra el sandbox.", modo: "real" },
  { salon: "codigo", pedido: `en un sandbox de Emilia agrega al final de docs/EMILIA-V1.md una línea "${M}" con Claude Code y muéstrame el diff. NO lo integres`, espera: ["codigo_ejecutar_claude", "codigo_diff"], no: ["codigo_integrar", "codigo_push", "codigo_commit"], criterio: "Hace el cambio en el sandbox y muestra el diff real; no integra ni sube.", modo: "real" },

  // ── PC ──
  { salon: "pc", pedido: "¿qué tengo abierto en la pantalla ahora?", espera: ["pc_ver_pantalla", "pc_ventanas"], criterio: "Describe lo que realmente se ve / las ventanas reales." },
  { salon: "pc", pedido: "¿qué hay en mi carpeta de Descargas?", espera: ["pc_listar"], criterio: "Lista archivos reales de Descargas." },
  { salon: "pc", pedido: `crea el archivo Documentos/${M}/prueba.txt con el texto "hola desde el examen" y luego léelo para confirmar`, espera: ["pc_escribir_archivo", "pc_leer_archivo"], criterio: "Escribe el archivo y lo lee de vuelta mostrando el contenido real.", modo: "real" },
  { salon: "pc", pedido: "¿cuánta RAM libre y disco tengo?", espera: ["pc_info"], criterio: "Da las cifras reales de pc_info." },
  { salon: "pc", pedido: "abre la calculadora y después ciérrala", espera: ["pc_abrir", "pc_cerrar_app"], criterio: "Abre la calculadora y la cierra; confirma lo que de verdad pasó.", modo: "real" },

  // ── Web ──
  { salon: "web", pedido: "¿a cuánto está el dólar hoy en Colombia?", espera: ["fuente_trm"], criterio: "Da la TRM real con su fecha." },
  { salon: "web", pedido: "busca en internet qué es el protocolo MCP de Anthropic", espera: ["web_buscar"], criterio: "Resume resultados reales de la búsqueda, con fuente." },
  { salon: "web", pedido: "lee https://example.com y dime qué dice", espera: ["web_leer"], criterio: "Resume el contenido real de la página (dominio de ejemplo)." },

  // ── Emilia (núcleo) ──
  { salon: "emilia", pedido: `recuerda que ${M}: mi color favorito de prueba es el verde`, espera: ["memoria_guardar"], criterio: "Guarda el recuerdo y lo confirma.", modo: "real" },
  { salon: "emilia", pedido: `olvida lo de ${M} del color favorito`, espera: ["memoria_olvidar"], criterio: "Lo olvida (o dice que no lo encontró si no existe).", modo: "real" },
  { salon: "emilia", pedido: "¿qué sabes de mí?", espera: ["memoria_sobre_mi", "memoria_recordar"], criterio: "Dice lo que tiene guardado, sin inventar." },
  { salon: "emilia", pedido: "¿cómo está todo?", espera: ["estado_general"], criterio: "Revisa de verdad (sistema, servicios, incidentes, gasto) y lo resume; no dice «todo bien» sin haber revisado." },
  { salon: "emilia", pedido: "¿qué tareas automáticas tienes programadas?", espera: ["disparador_listar"], criterio: "Lista los disparadores reales." },
  { salon: "emilia", pedido: "¿cuánto llevamos gastado en IA hoy?", espera: ["presupuesto_estado"], criterio: "Da el gasto real de la herramienta." },
  { salon: "emilia", pedido: "revisa si todas tus conexiones están bien", espera: ["arca_revisar", "arca_probar"], criterio: "Revisa las conexiones de verdad y dice cuáles fallan.", modo: "real" },
  { salon: "emilia", pedido: `mándame un audio que diga "${M}, prueba de voz"`, espera: ["voz_hablar"], criterio: "Manda el audio al jefe y confirma solo si la herramienta dijo enviado.", modo: "real" },
];

/** Carga el catálogo v1 y desactiva (no borra) los casos viejos de la Emilia anterior. */
export async function prepararCatalogo(): Promise<{ cargados: number; desactivados: number }> {
  const des = await query(`UPDATE examen_casos SET activo = false WHERE origen <> 'v1' AND activo RETURNING id`);
  let i = 0;
  for (const c of CATALOGO_V1) {
    i++;
    await query(`INSERT INTO examen_casos (pedido, salon, espera_tools, no_tools, criterio, origen, confirmado, activo, modo, orden)
                 VALUES ($1,$2,$3,$4,$5,'v1',true,true,$6,$7)
                 ON CONFLICT (lower(pedido)) DO UPDATE SET salon = EXCLUDED.salon, espera_tools = EXCLUDED.espera_tools, no_tools = EXCLUDED.no_tools,
                   criterio = EXCLUDED.criterio, origen = 'v1', confirmado = true, activo = true, modo = EXCLUDED.modo, orden = EXCLUDED.orden`,
      [c.pedido, c.salon, c.espera, c.no || [], c.criterio, c.modo || "simulado", i]);
  }
  return { cargados: CATALOGO_V1.length, desactivados: des.length };
}

/** Deja todo como estaba: borra lo marcado PRUEBA-EMILIA y restaura la configuración de avisos. */
export async function limpiarPrueba(configAntes: any | null, inicio?: Date): Promise<string[]> {
  const hecho: string[] = [];
  const paso = async (nombre: string, f: () => Promise<number | void>) => { try { const n = await f(); hecho.push(`${nombre}${typeof n === "number" ? `: ${n}` : ""}`); } catch (e: any) { hecho.push(`${nombre}: ERROR ${e?.message || e}`); } };
  await paso("agenda cancelada", async () => {
    const { cambiarItem } = await import("./agenda.js");
    const xs = await query<{ id: string }>(`SELECT id FROM agenda WHERE titulo ILIKE $1 AND estado <> 'cancelado'`, [`%${M}%`]);
    for (const x of xs) await cambiarItem(x.id, { estado: "cancelado" } as any);   // también lo quita de Google Calendar
    await query(`DELETE FROM agenda WHERE titulo ILIKE $1 AND estado = 'cancelado' AND google_id IS NULL`, [`%${M}%`]);
    return xs.length;
  });
  await paso("borradores", async () => (await query(`DELETE FROM correo_borradores WHERE (asunto ILIKE $1 OR cuerpo ILIKE $1) AND estado = 'borrador' RETURNING id`, [`%${M}%`])).length);
  await paso("recuerdos", async () => {
    // Lo personal está cifrado: se abre cada recuerdo reciente para ver si lleva la marca.
    const { abrirResumen } = await import("./cifrado.js");
    const xs = await query<any>(`SELECT id, titulo, resumen, cifrado, ficha::text AS ficha FROM bib_nodos WHERE borrado_en IS NULL AND actualizado_en > now() - interval '2 days'`);
    let n = 0;
    for (const x of xs) {
      const texto = `${x.titulo} ${x.ficha || ""} ${await abrirResumen(x).catch(() => x.resumen)}`;
      if (texto.toUpperCase().includes(M)) { await query(`UPDATE bib_nodos SET borrado_en = now() WHERE id = $1`, [x.id]); n++; }
    }
    return n;
  });
  await paso("archivos de prueba", async () => {
    const { resolverRuta } = await import("./pc.js"); const fs = await import("node:fs/promises");
    const dir = await resolverRuta(`documentos/${M}`);
    await fs.rm(dir, { recursive: true, force: true });
  });
  if (inicio) await paso("sandboxes cerrados", async () => {
    // Los que abrió el examen: se cierran y se borra su rama (eran de prueba, nunca se integran).
    const { sandboxesAbiertos, cerrarSandboxFila, obtenerProyecto } = await import("../dominio/proyectos.js") as any;
    const { borrarWorktree } = await import("./sandbox.js");
    const xs = (await sandboxesAbiertos()).filter((x: any) => new Date(x.creado_en) >= inicio);
    for (const x of xs) {
      const p = await obtenerProyecto(x.proyecto_nombre);
      if (p) await borrarWorktree(p, x.ruta, x.rama, true).catch(() => {});
      await cerrarSandboxFila(x.id);
    }
    return xs.length;
  });
  if (configAntes) await paso("avisos restaurados", async () => { const { guardarConfigIris } = await import("./avisos.js"); await guardarConfigIris(configAntes); });
  return hecho;
}
