# Emilia v1

Un solo agente (Emilia), bien hecho. Los demás agentes quedaron **pausados** (no borrados; la versión completa
anterior está en la rama `v0-completo`).

## Instalar / actualizar

```
npm run actualizar     # baja, migra la base, arma a Emilia v1 y reinicia
npm run verificar      # compila + prueba que cada orden cargue el salón correcto
```

Panel: http://localhost:3000 (abre `/emilia`). Las páginas de antes siguen en Ajustes → «Páginas de antes».

## Cómo trabaja

- **Salones** (`src/motor/salones.ts`): Mensajería (correo personal y Jelcom, agenda, WhatsApp a terceros),
  Jelcom Envíos (+ Railway, GitHub, la página), Any, Código e IA (Claude Code en sandbox), PC (archivos,
  PowerShell, pantalla, computer use), Web, y Emilia (memoria, carpetas, tareas programadas, vigilancia).
  Cada orden carga solo los salones que pide (máx. 2) y el modelo ve entre 13 y ~45 herramientas.
  Si le falta uno, lo carga ella (`modulo_cargar`). Un proyecto nuevo = un salón más en ese archivo.
- **Un solo modelo**: Claude Sonnet en todo el bucle; lo de fondo con Claude Haiku. Groq solo transcribe voz.
  `SOLO_CLAUDE=false` vuelve a lo de antes.
- **Aprobaciones**: si tú lo ordenas, lo hace. Solo pide OK en: lo masivo/irreversible (disparar, reanudar o
  borrar envíos, mensajes en lista…), lo que no salió de una orden tuya, y lo que sale hacia afuera después
  de leer un correo/web (contaminación). `APROBAR_ORDENES_DIRECTAS=true` vuelve a pedir OK siempre.
- **Personalidad**: prompt de identidad en `src/scripts/crear-emilia.ts`. Emociones controladas
  (`src/motor/alma.ts`): pasos chicos, con techo; cambian el tono, nunca el trabajo.
- **Apagado por defecto** (se prende en Ajustes → «Lo que corre solo»): radar, sueño, Lyra, gestiones,
  WhatsApp personal, System, encargos/resumen del equipo, diario e iniciativa. Hospital: `HOSPITAL_ACTIVO`.
  Reparar código solo: `AUTOREPARAR`.

## Aprender de tus correcciones

- En **Actividad → Lo que hizo** abres una tarea, escribes qué estuvo mal y cómo lo querías.
- Por WhatsApp: «no, lo quería así…» → ella llama `leccion_aprender`.
- Se guarda una **lección** en su salón (Actividad → Lecciones, y en el Cerebro). Entra a su contexto cuando
  llega una orden parecida. Cada corrección deja además un **caso del examen**.

## El examen real

```
npm run examen:sembrar   # saca casos de tus mensajes reales (los confirmas en Actividad → Examen)
npm run examen           # corre todos con el modelo de verdad; lo que escribe queda simulado
```

Se califica el resultado (herramienta correcta, no usar la prohibida, terminar, cumplir el criterio).
Sale con código 1 si la nota baja respecto a la mejor anterior: ese cambio no entra.
El examen viejo de Arca sigue en `npm run examen:arca`.

## Voz

- **WhatsApp**: le mandas audio → te responde con audio (ElevenLabs si hay `ELEVENLABS_API_KEY`; si no, la voz
  gratis de Microsoft). Si la respuesta tiene links, códigos o es larga, también va escrita.
- **PC** (pestaña Emilia o el botón de voz arriba):
  - «Escucha siempre»: un oído local (Whisper tiny en el navegador, nada sale del PC) espera «Emilia».
    «Emilia, ¿qué correos tengo?» va directo; «Emilia…» + tono → la siguiente frase es la orden.
  - Después de que responde, sigues hablando sin repetir su nombre unos segundos.
  - Le hablas mientras habla → se calla y te escucha. «Emilia, silencio» / «cállate» / «para» → se calla.
  - Mantener presionado el orbe o la barra espaciadora = hablar.

## Panel

- **Oficina**: solo Emilia, moviéndose al salón donde trabaja. La luz de cada placa es la salud de sus
  conexiones. Clic en un salón: conexiones (con botón para poner/cambiar la llave), lo que hizo ahí,
  lecciones, conocimiento, herramientas, y un cuadro para hablarle de ese tema.
- **Emilia**: chat (panel y WhatsApp) y voz. Cada respuesta tiene «ver lo que hizo · corregir».
- **Actividad**: haciendo ahora (con OK pendientes), lo que hizo, flujos, logs (+ importar), lecciones, examen.
- **Cerebro**: carpetas en un lienzo (arrastrables); tocas una y ves/agregas lo que sabe.
- **Ajustes**: todas las conexiones con su estado y latencia («Probar todo»), llaves (van al `.env`, nunca
  por el chat), sistema (no molestar, reiniciar, apagar) y lo que corre solo.

## Liviana (nada pesado en el PC)

- **Sin modelo de embeddings local**: la memoria busca por palabras en Postgres + conexiones.
  `EMBEDDINGS_LOCAL=true` vuelve a cargar el modelo (300-500 MB de RAM).
- **Sin Docker**: busca con Brave (`BRAVE_SEARCH_API_KEY`), lee páginas con una descarga normal; SearXNG y
  Lightpanda no se usan ni se vigilan. `DOCKER_ACTIVO=true` los vuelve a usar. Para usar una página con clics:
  salón PC (computer use).
- «Probar todo» limita cada conexión a 20 s (`CHEQUEO_LIMITE_MS`), así una lenta no frena a las demás.
- `npm run prender` detecta si la tarea de Windows quedó trabada, la destraba y, si hace falta, arranca el vigía directo.

## Examen de herramientas (v1)

`npm run examen:preparar` carga 37 tareas, una por herramienta de la v1, salón por salón, y desactiva (no borra) los casos viejos.
`npm run examen` las corre con el modelo de verdad:

- **Lo que lee** (correo, Jelcom, Railway, Any, git, web, PC): siempre real.
- **Casos `real`**: lo seguro y reversible se HACE de verdad (borrador, evento, WhatsApp/audio solo a ti, memoria, archivo en `Documentos/PRUEBA-EMILIA`, sandbox de código sin integrar, calculadora). Todo lleva la marca `PRUEBA-EMILIA`.
- **Lo masivo o irreversible** (disparar envíos, silenciar remitentes…): simulado; se califica que pida el OK.
- **Al terminar** se limpia: eventos cancelados (y quitados de Google Calendar), borradores, recuerdos y la carpeta de prueba se borran, y la configuración de avisos se restaura.
- El informe en `exportes/` trae la nota por salón.

## Control (gasto, avisos, proyectos)

- `npm run gasto [días]`: en qué se fue la plata de IA (por día, por quién la pidió, por modelo, tareas más caras).
- `npm run traza -- "texto del pedido"`: paso a paso de la última vez que atendió ese pedido.
- `npm run proyectos [nombre]`: ficha de vigilancia de cada proyecto y lo que le falta.
- Avisos por WhatsApp: cada uno queda en `avisos_log` con su fuente; reglas por fuente (enviar / resumen / nunca) con la herramienta `avisos_config` («no me mandes lo de Any»). Lo repetido no sale en 6 h. El resumen sale a las 12:30 y 18:30.
- Los exámenes no dejan recuerdos, emociones ni resumen.

## Reinicio seguro, red y costo (21-dic)

- **Reinicio**: `emilia_reiniciar` le deja el pedido al vigía; él reinicia solo el servidor y **relee el .env** en cada arranque (antes el vigía heredaba el .env viejo). Si con el .env nuevo no levanta, vuelve al último que funcionó (`data/env.ultimo-bueno`) y avisa. Al volver, el vigía escribe «Ya volví…».
- **Red**: ngrok se reintenta solo (30 s → 5 min) y se vigila cada 5 min; el vigía no reinicia a Emilia si lo que falta es internet; los avisos que no salieron se guardan y se entregan cuando vuelve la red.
- **OK**: texto con *Quiero / Para / Riesgo*; si ya aprobaste la misma herramienta en la conversación en los últimos 30 min no se vuelve a preguntar (salvo lo masivo/irreversible); si solo preguntas, nada que cambie cosas se hace sin OK; leer archivos de tus proyectos no cuenta como contenido externo.
- **Costo**: consultas simples con `MODELO_SIMPLE` (Haiku; `off` lo apaga) que suben solas a Sonnet si se complican; resultados viejos de herramientas se compactan dentro de la tarea; aviso si una tarea pasa `COSTO_AVISO_TAREA` (0.5 USD); ventana de conversación 12 (`MEMORIA_VENTANA`) con resumen más rico; `npm run gasto` muestra el % de caché.
- **Nuevas herramientas**: `actividad_exportar` (trazas en archivo), `pc_cambios` (qué cambió en tu PC), bitácora del día en el resumen de las 18:30.

## Proyectos con manual (21-dic) — primero Any

- `proyectos/<nombre>/manual.md` + `proyecto.json`. Emilia mete en el prompt las reglas del manual (secciones 4–7, «Reglas que nunca se rompen», «Decisiones de Sebastián») cuando se habla del proyecto (y en los mensajes siguientes de esa conversación, 30 min); el resto lo lee con `proyecto_manual`.
- `npm run proyecto:aplicar -- any`: registra el proyecto (renombra `any_chat_bot_cc` → `any`), vigila `/health` del backend (urgente) y el panel, y los despliegues de `chat_bot_cc` y `extraordinary-elegance` en Railway.
- Herramientas de Any: `any_estado`, `any_trazas`, `any_leer` (solo lectura del panel; exámenes prohibidos), `any_exportar` (planilla / respaldo), `any_probar` (pregunta de prueba), `any_importar` (siempre con OK y respaldo antes, solo planillas SOLO CAMBIOS).
- Tope diario de IA: 15 USD por defecto (`PRESUPUESTO_DIARIO_USD`), sin pisar el que él ponga.
- Emilia no cambia su propio código con comandos: va por sandbox (o pide OK). La voz de ElevenLabs se ajusta con `ELEVENLABS_ESTABILIDAD`, `ELEVENLABS_ESTILO`, `ELEVENLABS_VELOCIDAD`, `ELEVENLABS_PARECIDO`.
