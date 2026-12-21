-- ─────────────────────────────────────────────────────────────────────────────
--  EMILIA V1: lecciones (aprender de las correcciones), el examen real y los
--  logs importados.
-- ─────────────────────────────────────────────────────────────────────────────

-- Una lección = una corrección del jefe convertida en regla corta, ligada a un salón.
CREATE TABLE IF NOT EXISTS lecciones (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  salon              TEXT NOT NULL DEFAULT 'general',
  titulo             TEXT NOT NULL,
  leccion            TEXT NOT NULL,          -- lo que debe hacer distinto (imperativo, corto)
  que_fallo          TEXT,                   -- qué pasó en la tarea comentada
  comentario         TEXT NOT NULL,          -- lo que escribió el jefe, tal cual
  ejecucion_id       UUID,                   -- tarea comentada (si fue una tarea)
  flujo_ejecucion_id UUID,                   -- o el flujo comentado
  activa             BOOLEAN NOT NULL DEFAULT true,
  usos               INTEGER NOT NULL DEFAULT 0,
  ultima_vez         TIMESTAMPTZ,
  creada_en          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lecciones_salon ON lecciones(salon, activa);

-- Comentarios sobre tareas y flujos (cada uno puede producir una lección).
CREATE TABLE IF NOT EXISTS comentarios (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ejecucion_id       UUID,
  flujo_ejecucion_id UUID,
  texto              TEXT NOT NULL,
  leccion_id         UUID,
  creado_en          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_comentarios_ej ON comentarios(ejecucion_id);
CREATE INDEX IF NOT EXISTS idx_comentarios_fl ON comentarios(flujo_ejecucion_id);

-- El examen real: pedidos de verdad + qué debe pasar. Se califica el RESULTADO.
CREATE TABLE IF NOT EXISTS examen_casos (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido       TEXT NOT NULL,
  salon        TEXT,
  espera_tools TEXT[] NOT NULL DEFAULT '{}',   -- debe usar al menos una de estas (regex simples por nombre)
  no_tools     TEXT[] NOT NULL DEFAULT '{}',   -- nunca estas
  criterio     TEXT,                           -- qué debe tener la respuesta/resultado
  origen       TEXT NOT NULL DEFAULT 'real',   -- real | leccion | manual
  leccion_id   UUID,
  mensaje_id   UUID,
  confirmado   BOOLEAN NOT NULL DEFAULT false, -- el jefe lo revisó
  activo       BOOLEAN NOT NULL DEFAULT true,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_examen_casos_pedido ON examen_casos(lower(pedido));

CREATE TABLE IF NOT EXISTS examen_corridas (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nota       NUMERIC NOT NULL,      -- 0-100: % de casos bien
  total      INTEGER NOT NULL,
  bien       INTEGER NOT NULL,
  detalle    JSONB NOT NULL DEFAULT '[]',
  creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Logs que el jefe importa (archivos .log / exportes) para verlos como trazas.
CREATE TABLE IF NOT EXISTS logs_importados (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre     TEXT NOT NULL,
  lineas     INTEGER NOT NULL DEFAULT 0,
  contenido  TEXT NOT NULL,
  resumen    JSONB,
  creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Cada tarea guarda su pedido y los salones que usó (para Actividad y la oficina).
ALTER TABLE ejecuciones ADD COLUMN IF NOT EXISTS pedido TEXT;
ALTER TABLE ejecuciones ADD COLUMN IF NOT EXISTS salones TEXT[] NOT NULL DEFAULT '{}';

-- El panel filtra por agente + origen + fecha.
CREATE INDEX IF NOT EXISTS idx_ejecuciones_panel ON ejecuciones(agente_id, origen, inicio DESC);
CREATE INDEX IF NOT EXISTS idx_pasos_tool ON pasos(ejecucion_id) WHERE tipo = 'tool';

-- Examen v1 por herramientas: 'real' = las herramientas seguras se ejecutan de verdad (marcadas PRUEBA-EMILIA y se limpian después).
ALTER TABLE examen_casos ADD COLUMN IF NOT EXISTS modo TEXT NOT NULL DEFAULT 'simulado';
ALTER TABLE examen_casos ADD COLUMN IF NOT EXISTS orden INT NOT NULL DEFAULT 1000;

-- Gasto: de dónde salió cada llamada (archivo que la pidió) y cuánto fue caché.
ALTER TABLE consumo ADD COLUMN IF NOT EXISTS origen TEXT;
ALTER TABLE consumo ADD COLUMN IF NOT EXISTS cache_lectura INTEGER NOT NULL DEFAULT 0;
ALTER TABLE consumo ADD COLUMN IF NOT EXISTS cache_escritura INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_consumo_fecha ON consumo(creado_en DESC);

-- Avisos por WhatsApp: qué salió, de dónde, y qué reglas tiene cada fuente (enviar / resumen / nunca).
CREATE TABLE IF NOT EXISTS avisos_log (
  id        BIGSERIAL PRIMARY KEY,
  fuente    TEXT NOT NULL,
  nivel     TEXT NOT NULL,
  estado    TEXT NOT NULL,            -- enviado | resumen | silencio | repetido | apagado | fallo
  huella    TEXT NOT NULL,
  texto     TEXT NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_avisos_log_fuente ON avisos_log(fuente, creado_en DESC);
CREATE TABLE IF NOT EXISTS avisos_reglas (
  fuente  TEXT PRIMARY KEY,
  modo    TEXT NOT NULL CHECK (modo IN ('enviar','resumen','nunca')),
  cambiado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Lo que Emilia cambió en tu PC (para revisarlo o deshacerlo): comandos que modifican, apps cerradas, archivos escritos, uso del PC.
CREATE TABLE IF NOT EXISTS cambios_pc (
  id           BIGSERIAL PRIMARY KEY,
  herramienta  TEXT NOT NULL,
  detalle      TEXT NOT NULL,
  resultado    TEXT,
  ejecucion_id UUID,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cambios_pc_fecha ON cambios_pc(creado_en DESC);
