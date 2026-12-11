-- ─────────────────────────────────────────────────────────────────────────────
--  ARCA — la técnica: diagnóstico, tutorial de instalación, pruebas con nota
--  y mantenimiento del PC (cada acción queda anotada: «qué hiciste»).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS arca_chequeos (
  id              TEXT PRIMARY KEY,
  mision          TEXT NOT NULL,
  nombre          TEXT NOT NULL,
  estado          TEXT NOT NULL,
  detalle         TEXT NOT NULL DEFAULT '',
  pasos           JSONB NOT NULL DEFAULT '[]',
  instalable      TEXT,
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS arca_progreso (
  mision         TEXT PRIMARY KEY,
  completada_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS arca_informes (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo       TEXT NOT NULL,            -- pruebas | mantenimiento
  nota       NUMERIC,
  datos      JSONB NOT NULL DEFAULT '{}',
  texto      TEXT NOT NULL,
  creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS arca_acciones (
  id         BIGSERIAL PRIMARY KEY,
  tipo       TEXT NOT NULL,            -- instalar | limpiar | actualizar | llave | revisar
  que        TEXT NOT NULL,
  ok         BOOLEAN NOT NULL,
  detalle    TEXT NOT NULL DEFAULT '',
  creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_arca_acciones_fecha ON arca_acciones (creado_en DESC);

-- ─────────────────────────────────────────────────────────────────────────────
--  MODO PRUEBAS: cada agente y cada función de fondo se puede INACTIVAR (sin
--  borrar nada) y marcar como probada ✅ / con falla ❌, con una nota.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS componentes (
  id             TEXT PRIMARY KEY,           -- agente:<nombre> | fondo:<tarea>
  activo         BOOLEAN NOT NULL DEFAULT true,
  prueba         TEXT NOT NULL DEFAULT 'pendiente',   -- pendiente | ok | falla
  nota           TEXT NOT NULL DEFAULT '',
  probado_en     TIMESTAMPTZ,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Limpieza: propuestas de agenda que salieron de publicidad/boletines (sorteos, promos, preventas).
DELETE FROM agenda a USING correos c
 WHERE a.correo_id = c.id AND a.estado = 'propuesto' AND (c.categoria IN ('promocion','spam') OR c.estado = 'archivado');
