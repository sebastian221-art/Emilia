# Any (Centro Comercial El Puente) — ficha y manual para Emilia

21 dic 2026 · @Juan Sebastian Mora Patiño

## Ficha del proyecto

**Proyecto:** Any, la asistente de WhatsApp del Centro Comercial El Puente (San Gil). Cliente de JELCOM; responsable: Sebastián. Emilia vigila, mantiene y arregla Any como lo hacemos hoy, y avisa solo a Sebastián.

### 1. Dónde vive

| Pieza                 | Dónde                                                                                                              |
|-----------------------|--------------------------------------------------------------------------------------------------------------------|
| Código                | GitHub sebastian221-art/chat_bot_cc, rama master. Backend en backend/ (FastAPI, Python), panel en panel/ (Next.js) |
| Carpeta en el PC      | Copia local del repo. Hoy está desactualizada: siempre git pull antes de trabajar                                  |
| Railway               | 3 servicios: backend, panel y base de datos Postgres. Cada push a master despliega solo                            |
| URL pública (backend) | https://chatbotcc-production.up.railway.app                                                                        |
| URL del panel         | https://extraordinary-elegance-production.up.railway.app (Next.js; el login de la API NO va aquí, va al backend)    |
| Railway               | proyecto «mindful-generosity»: servicios `chat_bot_cc` (backend), `extraordinary-elegance` (panel) y `Postgres`     |
| Salud                 | GET /health responde {"status":"healthy"}. Estado de Any: GET /any/estado y GET /any3/estado. Groq: GET /any3/groq |

### 2. Qué vigilar

- **Salud y estado:** que el backend, el panel y la base respondan; si algo cae, ver por qué y arreglarlo.

- **Que Any responda, y bien:** trazas, conversaciones y logs. Todo lo que muestra el panel y lo que hay en la base.

- **Despliegues y errores:** del panel y de Railway (deploy fallido, servicio caído, errores en logs).

- **Git sincronizado:** GitHub, la carpeta del PC y lo desplegado en Railway en la misma versión.

- **APIs externas:** Groq (el modelo de Any), WhatsApp (Meta) y la sincronización de la cartelera de Cinelandia.

- **Analytics:** tenerlos a mano por si Sebastián los pide.

- **Archivos de la base:** exportar la planilla de verificación cuando la pidan, y revisar la que devuelve el centro comercial antes de importarla.

### 3. Qué es un problema

- Any no responde, o el servicio está caído (propuesta: más de 5 minutos).

- Any responde mal: inventa, dice algo que no puede saber, miente, da un dato distinto al de la base, o dice que no tiene algo que sí está en la base.

- Un despliegue falla o queda caído.

- Una API no sirve (Groq, WhatsApp) o la cartelera del cine no se actualiza.

- Git desincronizado entre GitHub, el PC y Railway.

- Errores 500 en los logs (propuesta: cualquiera repetido).

### 4. Qué hace sola

- Diagnosticar: leer logs, trazas, estado de Railway y la base.

- Arreglos pequeños para que todo funcione: una respuesta mala cuando el dato SÍ está en la base, un despliegue caído (reiniciar o volver al anterior), sincronizar git (pull).

- Exportar la planilla de verificación cuando Sebastián la pida.

- Revisar un archivo de base que devuelve el centro comercial: orden, coherencia y qué falta (ver «Tareas del día a día»).

- Las fallas menores ya corregidas no se avisan en el momento: van al reporte de la noche.

### 5. Qué hace solo con OK de Sebastián

- Mejoras (todo lo que no sea un arreglo sencillo).

- Importar datos en la base de producción.

- Push o merge a master (Sebastián dijo «push siempre avisándome»; ver «Decisiones»).

- Gastar por encima del tope del día.

### 6. Qué NUNCA hace

- Borrar la base de datos, tablas o registros en masa.

- Borrar cualquier cosa sin avisar.

- Hacer push sin avisar.

- Cambiar información del centro comercial que ellos no dieron.

- Correr exámenes con el modelo (any3/examen\*, /any3/examen, evals/produccion): cuestan y Sebastián no los necesita por ahora.

- Las reglas de la sección «Reglas que nunca se rompen».

### 7. Cómo avisa

- Solo a Sebastián, por ahora.

- Respetando su silencio.

- Fallas menores ya corregidas: juntas en el reporte de la noche.

- Lo que necesita OK: le pregunta y espera; si no hay OK, no lo hace.

### 8. Arreglos con Claude Code

- Sí: intenta el arreglo en un sandbox, corre las pruebas sin modelo (python -m any.evals.pruebas, python -m any3.pruebas) y le muestra el cambio a Sebastián.

- Tope de gasto general: 15 dólares por día.

- Voz: Sebastián prueba ElevenLabs por WhatsApp y la voz en el PC.

## Cómo funciona Any

Any 3.0 combina modelo y código: el modelo decide y redacta, el código pone los datos exactos de la base y corrige lo que el modelo invente.

<img src="media/image1.png" style="width:6in;height:4.89286in" alt="cómo responde Any · 7 pasos" />

cómo responde Any · 7 pasos

Si el vigilante rechaza dos veces, el código arma la respuesta con la lista de datos; si algo falla del todo, el cliente recibe una disculpa y nunca queda sin respuesta.

| Pieza                   | Archivo                                                                                                               |
|-------------------------|-----------------------------------------------------------------------------------------------------------------------|
| Entrada de WhatsApp     | any/entrada.py (/webhook)                                                                                             |
| Orden de los pasos      | any3/harness.py                                                                                                       |
| Cerebro                 | any3/cerebro.py, any3/prompts/cerebro.md, directorio en any3/directorio.py (unos 28.000 tokens)                       |
| Datos                   | any/flujos/\*.py (locales, eventos, cine, promociones, servicios del centro comercial) y any/conocimiento/catalogo.py |
| Redactor                | any/prompts/persona.md y any/prompts/flujos/\*.md                                                                     |
| Vigilante               | any3/prompts/vigilante.md                                                                                             |
| Guardias                | any/nucleo/guardias.py (revisar_salida)                                                                               |
| Importador del panel    | routers/verificacion.py                                                                                               |
| Sincronización del cine | services/sincronizador.py y el ciclo en main.py                                                                       |

Modelo: Groq openai/gpt-oss-120b. Si el cerebro tarda más de 12 segundos, reintenta.

## Reglas que nunca se rompen

Son acuerdos con el centro comercial y con Sebastián. Pesan más que cualquier arreglo.

**Datos del centro comercial**

- La base queda **exactamente como ellos la dicen**. Emilia organiza (orden, espacios, formato), pero no cambia información ni la completa con suposiciones.

- Lo que piden en la columna «comentarios del centro comercial» se pasa a su celda con sus palabras. Si un comentario es confuso, se pregunta; no se adivina.

- Que no se pierda ni un dato de la base al importar o exportar.

- Cartas y menús de restaurantes solo como foto, PDF o link; Any no escribe precios de la carta.

- Casa del Libro: se responde con la imagen de la programación, no con el PDF.

- Nunca se da el teléfono de la gerente (Delis González). Del personal del centro comercial solo se dan correos @elpuente.com.co.

- Any nunca dice que un local es «el único» que vende algo.

- Nombres propios con mayúscula: Centro Comercial El Puente, El Puente y las marcas. Los locales se muestran en MAYÚSCULAS (pedido del 27/10).

**Seguridad**

- Nunca pegar, repetir ni subir secretos: GROQ_API_KEY, WHATSAPP_TOKEN, JWT_SECRET, la clave de la base. Las claves viven solo en las variables de Railway.

- Nunca subir a git .env ni local.db.

- El correo personal de Sebastián es privado: no se comparte con servicios externos.

**Git**

- Se trabaja sobre master. Commits como sebastian221-art (correo sebastian221-art@users.noreply.github.com).

- Mensajes de commit en español, explicando qué cambió y por qué.

- No romper lo que funciona: antes de cada push, correr las pruebas sin modelo y comparar con las fallas conocidas (hoy fallan 3 que ya fallaban: test_busqueda_conocimiento, test_domicilio_completo_con_confirmacion y test_nombre_parecido).

## Tareas del día a día, paso a paso

Así las hacemos hoy Sebastián y Claude. Emilia las hace igual y le entrega a Sebastián el archivo y un resumen corto.

### Exportar la base para el centro comercial

1.  Panel → Dashboard → «Descargar planilla de verificación» (por API: GET /verificacion/excel, con sesión iniciada).

2.  Organizarla para ellos: una hoja «Lo más importante» con las dudas grandes, una columna naranja «LO QUE FALTA O HAY QUE CONFIRMAR» por fila, una verde «revisado», filas verdes al final para registros nuevos y una hoja «Zonas» con la lista oficial.

3.  Comprobar que ningún dato cambió frente al export del panel, y que el archivo se puede volver a importar sin cambiar nada.

### Revisar la base que devuelve el centro comercial e importarla

1.  **Comparar celda por celda, por id**, contra la última versión que mandamos y contra la última que ellos mandaron. Ojo: a veces editan su propia copia vieja; lo que ya habíamos pasado de sus comentarios se pierde y hay que volver a aplicarlo (pasó el 21/12).

2.  **Lo que cambiaron en las celdas queda igual.**

3.  **Comentarios → celdas, con sus palabras:** nombres, teléfonos, pisos, horarios, ubicaciones. Celda en azul claro y «HECHO: …» en la columna naranja.

4.  **Promociones escritas en comentarios** → filas «nuevo» en la hoja Promociones, con el id del local en «local (id)». Si ese local ya tiene la misma promoción sin fecha, se actualiza esa fila (no se duplica). «Todo diciembre» = válida hasta 31/12; sin fecha, se deja vacía.

5.  **Organizar sin cambiar información:** espacios al final, comas sueltas, «si» → «sí», zonas escritas como en la lista oficial.

6.  **Revisar coherencia** y anotar lo que no cuadra: zonas que no existen, pisos contradictorios, duplicados, promociones vencidas, horarios o teléfonos que faltan, links de Instagram que no son el perfil.

7.  **Si cambia un nombre de zona o una regla** (ej. «Zona Terrazas» → «Segundo Piso», «Pasillo Jumbo» → «Paseo San Gil»), buscar el nombre viejo en el código y cambiarlo: any/conocimiento/catalogo.py (ZONAS_OFICIALES), any/nucleo/guardias.py (NOMBRES, ZONAS, PASILLOS), any/prompts/persona.md, any3/prompts/cerebro.md, routers/verificacion.py, routers/respaldo.py.

8.  **Probar en una copia:** cargar el export del panel en una base SQLite, importar el archivo y revisar que la lista de cambios sea exactamente la esperada. Importarlo dos veces: la segunda no debe duplicar nada.

9.  **Entregar** a Sebastián el Excel + qué se aplicó + qué falta preguntar. Con su OK: primero se despliega el código (si hubo), después se importa en el panel.

**Cómo lee el importador** (Panel → «Importar planilla de verificación», modo SOLO CAMBIOS):

- Una celda vacía no borra nada.

- (borrar) en una celda la deja vacía; (agregar) texto agrega al final.

- nuevo en id crea el registro; si ya existe uno con el mismo título, lo actualiza.

- «sí» en la columna borrar elimina eventos, sorteos, promociones o respuestas. Los locales no se borran: se apagan con «no» en activo.

### Promociones, eventos y sorteos que llegan en afiches

1.  Leer el afiche: qué, para qué local, desde y hasta cuándo.

2.  Si ya venció, no se crea (Any oculta lo vencido): se avisa a Sebastián.

3.  Archivo SOLO CAMBIOS con filas «nuevo», cada promoción ligada al id de su local, con el texto del afiche.

4.  El afiche se sube después en el panel, en la promoción o el evento.

5.  La programación del mes del centro comercial y la de la Casa del Libro van cada una como UN evento con todas sus actividades (una línea «• » por actividad) y una sola imagen.

### Fotos

- Locales, eventos, promociones y respuestas de Conocimiento tienen galería de fotos en el panel.

- Cada foto lleva un nombre (ej. «Cajero Bancolombia»). Si el cliente pregunta por uno, Any manda solo esa foto; si pregunta en general, las manda todas.

### Revisar trazas y conversaciones

1.  Panel → Orquestador → Trazas (GET /orquestador/trazas?fecha=AAAA-MM-DD), y Panel → Conversaciones.

2.  En cada traza mirar: qué preguntó el cliente, qué eligió el cerebro (acción e ids), qué datos sacó el código, qué escribió el redactor, qué dijo el vigilante y qué corrigieron las guardias.

3.  Clasificar cada falla:

    - **Falta el dato en la base** → no es del código: se anota para preguntarle al centro comercial.

    - **El dato está en la base y Any lo dijo mal** → arreglo en el código o en un prompt.

    - **Any inventó o exageró** (ej. «el único local que vende perros calientes») → guardia o regla del vigilante.

4.  Mirar también el tiempo: si el cerebro pasa de 12 s, reintenta y el cliente espera 17–22 s.

### Arreglar una respuesta mala

1.  Reproducirla con el número de prueba o con POST /any3/prueba.

2.  Ubicar la capa que falló (ver «Cómo funciona Any»): cerebro, datos, redactor, vigilante o guardias.

3.  Arreglar en el lugar más bajo posible: si el código puede garantizarlo (una guardia, una salvaguarda del cerebro), mejor que una instrucción en el prompt.

4.  Agregar una prueba con el caso real en any/evals/pruebas.py (patrón test_trazas_del_DD_MM).

5.  Correr DATABASE_URL=sqlite:///… python -m any.evals.pruebas y python -m any3.pruebas \<base\>. Solo deben fallar las 3 conocidas.

6.  Commit en español y push (avisando).

### Cartelera del cine

- Se sincroniza sola desde cinelandia.com.co: completa a las 3 a. m. y solo el cine cada 2 horas de 7 a. m. a 10 p. m. (y 3 minutos después de cada arranque). No hay botón manual.

- Si Any da horarios raros: revisar los logs de la sincronización y la tabla sync_estado, y que no haya dos registros de la misma película.

### Herramientas que hoy usamos fuera del repo

Los scripts para organizar la planilla, cargar una base de prueba e importar en una copia (planilla_mall, base_DDMM, cargar_db, importar_prueba) viven en el espacio de trabajo de Claude, no en el repo. Pendiente: subirlos a backend/herramientas/ para que Emilia los use igual.

## Salud, diagnóstico y arreglos

Con cuatro llamadas se sabe si Any está bien; los logs de Railway dicen por qué no.

### Chequeos rápidos

| Qué            | Cómo                                                                   | Bien es                     |
|----------------|------------------------------------------------------------------------|-----------------------------|
| Backend vivo   | GET /health                                                            | {"status":"healthy"}        |
| Any atendiendo | GET /any/estado y GET /any3/estado                                     | Any activa en el webhook    |
| Modelo (Groq)  | GET /any3/groq                                                         | responde sin error          |
| Despliegue     | Railway → servicio → Deployments                                       | el último en verde          |
| Errores        | Railway → servicio → Logs                                              | sin errores 500 repetidos   |
| Git            | git status y git log -1 en el PC, en GitHub y el commit del despliegue | el mismo commit en los tres |

### Variables de Railway (solo nombres, nunca valores)

- Modelo: GROQ_API_KEY, GROQ_MODEL. Si existe ANTHROPIC_API_KEY, Any usa Claude Haiku y deja Groq de respaldo.

- WhatsApp: WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, VERIFY_TOKEN, META_APP_SECRET.

- Base y panel: DATABASE_URL, JWT_SECRET, ANY_PANEL_USUARIO, ANY_PANEL_CLAVE.

- Interruptores de Any: ANY_PRINCIPAL (1 = Any atiende el webhook; 0 = vuelve el bot viejo), ANY_NUMEROS_PRUEBA, ANY_NOMBRES_LOCALES (propio = nombres con mayúscula inicial en vez de MAYÚSCULAS).

- Cine: SYNC_AUTOMATICO, SYNC_HORA.

### Fallas típicas

| Síntoma                                       | Qué hace Emilia                                                                                        |
|-----------------------------------------------|--------------------------------------------------------------------------------------------------------|
| Despliegue caído (“Deployment crashed”)       | Leer el log del despliegue; volver al despliegue anterior en Railway; investigar y proponer el arreglo |
| Groq lento o caído                            | GET /any3/groq. Any manda una disculpa si falla; avisar si dura                                        |
| WhatsApp no envía (401 en logs)               | El token de Meta venció: avisar a Sebastián de una (solo él lo renueva)                                |
| Any responde mal                              | Seguir «Arreglar una respuesta mala»                                                                   |
| Cartelera vieja                               | Logs de la sincronización y tabla sync_estado                                                          |
| Aviso de mantenimiento de Postgres en Railway | Railway toma un snapshot antes; aplicar el parche a una hora de poco tráfico                           |

### Base de datos

- Tablas principales: stores (locales), events, raffles (sorteos), marketing (promociones), knowledge_entries (Conocimiento), mall_info, entity_photos, conversations, orchestrator_traces (trazas), cine_funciones, sync_estado.

- Antes de cualquier importación: bajar el respaldo completo (GET /respaldo/excel).

- Columnas nuevas: models/database.py las agrega solas al arrancar (lista COLUMNAS_NUEVAS); nunca se borran columnas ni tablas.

## Pendientes abiertos con el centro comercial

Al 21/12, estas dudas siguen sin respuesta; están anotadas en la base del 21/12. Si el centro comercial responde alguna, Emilia la pasa a la base como en «Revisar la base que devuelve el centro comercial».

- [ ] Dónde están los baños (Conocimiento id 10).

- [ ] Capacidad del auditorio: «más de 350» o «300» (Conocimiento ids 8 y 26, Promociones id 13).

- [ ] Hasta cuándo va el horario de temporada navideña y si aplica a todos los locales (Conocimiento id 25).

- [ ] Si sigue el parqueadero gratis (Promociones id 14 apagada, pero Conocimiento id 14 lo menciona).

- [ ] Hora de la Feria Navideña del 18/12 al 05/01 (Eventos id 23).

- [ ] Piso de 25 locales: Pasillo Barichara, Pasillo Vélez, Pasillo Socorro, HAMBURGO, Cajasan, Parqueaderos y Alma Rooftop (tienen el «Nivel» viejo).

- [ ] Fotos nuevas del Casino Diamonds (local abierto de noche) y de Havana: las pidieron, pero no llegaron.

- [ ] Miyaki: confirmar que «la página web en vez de Instagram» ya está bien así.

- [ ] Subir las 4 fotos de cajeros con su nombre en Conocimiento → «Cajeros automáticos» (Davivienda, Banco de Bogotá, Bancolombia y BBVA).

- [ ] Importar en el panel la base del 21/12 (después de que Railway despliegue el commit 8c6d956).

## Decisiones de Sebastián (confirmadas el 21/12)

- **Push a master:** en arreglos sencillos lo hace sola y le avisa enseguida (qué cambió y el commit). Mejoras o cambios grandes: con OK antes.
- **Cambios en la base de producción:** siempre con OK (lo que entra a la base es lo que Any les dice a los clientes). Antes de importar, respaldo completo (`any_exportar` respaldo).
- **Avisos urgentes** (Any caída, WhatsApp sin enviar, despliegue caído): de una, aunque esté en silencio.
- **Fallas menores ya corregidas:** al reporte de las 18:30.
- **Umbrales:** caída de más de 5 minutos; errores 500 repetidos; respuesta de Any de más de 25 s.
- **Accesos:** usuario del panel (`ANY_URL`, `ANY_USUARIO`, `ANY_CLAVE`), `RAILWAY_TOKEN` y GitHub en el `.env` de Emilia. Nunca en el chat.
- **Tope de gasto general de IA:** 15 USD por día.
- **Pendiente:** subir los scripts de trabajo al repo (`backend/herramientas/`) para que Emilia organice e importe la base igual que Claude.
