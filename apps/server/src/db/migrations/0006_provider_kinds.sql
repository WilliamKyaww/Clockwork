-- clockwork: foreign_keys=off
-- Adds the OpenAI and Anthropic provider kinds, and a place for what a
-- provider needs sent back with an assistant turn (Anthropic's signed
-- thinking blocks).
--
-- SQLite cannot change a CHECK constraint in place, so the providers table is
-- rebuilt as https://www.sqlite.org/lang_altertable.html#otheralter describes.
-- Foreign keys are off while this runs, so dropping the old table deletes and
-- nulls nothing that refers to it; the runner checks every reference before
-- it commits.

CREATE TABLE providers_new (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (
    kind IN ('freellmapi', 'openai', 'anthropic', 'openai-compatible', 'mock')
  ),
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  default_model TEXT,
  health_state TEXT NOT NULL DEFAULT 'unknown' CHECK (health_state IN ('unknown', 'ok', 'error')),
  health_checked_at TEXT,
  health_message TEXT,
  health_model_count INTEGER,
  health_ready_count INTEGER,
  health_latency_ms INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

INSERT INTO providers_new (
  id, kind, name, base_url, enabled, default_model, health_state, health_checked_at,
  health_message, health_model_count, health_ready_count, health_latency_ms, created_at,
  updated_at
)
SELECT
  id, kind, name, base_url, enabled, default_model, health_state, health_checked_at,
  health_message, health_model_count, health_ready_count, health_latency_ms, created_at,
  updated_at
FROM providers;

DROP TABLE providers;
ALTER TABLE providers_new RENAME TO providers;

-- The trigger from migration 0003 went with the old table.
CREATE TRIGGER providers_clear_model_choices
BEFORE DELETE ON providers
BEGIN
  UPDATE agents SET model_id = NULL WHERE provider_id = OLD.id;
  UPDATE conversations SET model_id = NULL WHERE provider_id = OLD.id;
END;

-- Opaque JSON from the adapter that produced the turn; see providers/types.ts.
ALTER TABLE task_messages ADD COLUMN provider_state TEXT;
