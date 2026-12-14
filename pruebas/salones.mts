import "dotenv/config";
// Prueba de los salones de Emilia v1: cada orden típica carga el salón correcto y el modelo ve pocas herramientas.
// Solo lee la base (no escribe nada). npm run verificar
import { iniciarRegistro } from "../src/registro/cargar.js";
import { herramientasDeAgente } from "../src/motor/herramientas.js";
import { elegirModulos, definicionesActivas } from "../src/motor/enrutador.js";
import { query, db } from "../src/db/cliente.js";
{ const log = console.log; console.log = () => {}; await iniciarRegistro(); console.log = log; }   // sin la lista de 300 herramientas
const [em] = await query<any>(`SELECT id FROM agentes WHERE lower(nombre)='emilia'`);
const { invocables } = await herramientasDeAgente(em.id);
const casos: [string, string[]][] = [
  ["¿qué correos tengo sin responder?", ["mensajeria"]],
  ["agéndame reunión con Juan el martes a las 3", ["mensajeria"]],
  ["¿cómo va el envío de Cajasan?", ["jelcom"]],
  ["revisa los logs de railway de jelcom", ["jelcom"]],
  ["¿cómo va Any con los clientes?", ["any"]],
  ["arregla el bug del login en el repo de emilia", ["codigo"]],
  ["¿qué tengo en pantalla?", ["pc"]],
  ["busca un repo popular de OCR en Python", ["web"]],
  ["¿a cuánto está el dólar hoy?", ["web"]],
  ["recuerda que mi color favorito es el morado", ["emilia"]],
  ["deja de llenarme de notificaciones", ["mensajeria"]],
  ["dile a iris que eso es spam", ["mensajeria"]],
  ["dime por qué te caíste", ["emilia"]],
  ["puedes ejecutar arca prueba?", ["emilia"]],
  ["hola, ¿cómo estás?", []],
];
let mal = 0, maxTools = 0;
for (const [p, esp] of casos) {
  const act = await elegirModulos(p, invocables);
  const defs = definicionesActivas(invocables, act);
  maxTools = Math.max(maxTools, defs.length);
  const sal = [...act].filter((m) => m !== "nucleo");
  const ok = esp.every((e) => sal.includes(e));
  if (!ok) mal++;
  console.log(`${ok ? "✔" : "✘"} «${p}» → ${sal.join(",") || "(solo núcleo)"} · ${defs.length} herramientas visibles`);
}
// conversación: el salón se mantiene en la siguiente orden
const a1 = await elegirModulos("¿cómo va el envío de Cajasan?", invocables, undefined, "conv-x");
const a2 = await elegirModulos("¿y el otro?", invocables, undefined, "conv-x");
console.log(`${a2.has("jelcom") ? "✔" : "✘"} «¿y el otro?» sigue en jelcom`); if (!a2.has("jelcom")) mal++;
console.log(`total invocables Emilia: ${invocables.size} · máximo visibles: ${maxTools} · fallas: ${mal}`);
await db.end(); process.exit(mal ? 1 : 0);
