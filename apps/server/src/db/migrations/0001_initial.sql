-- Clockwork initial schema: settings, providers, models, projects,
-- conversations, messages and usage records.
-- JSON columns hold serialised objects; timestamps are ISO 8601 UTC strings.

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;

CREATE TABLE providers (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('freellmapi', 'openai-compatible', 'mock')),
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

-- Cached model catalogue per provider, refreshed on demand.
CREATE TABLE provider_models (
  provider_id TEXT NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  model_id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('model', 'router')),
  owned_by TEXT,
  context_window INTEGER,
  availability TEXT NOT NULL,
  availability_reason TEXT,
  capabilities TEXT NOT NULL,
  position INTEGER NOT NULL,
  refreshed_at TEXT NOT NULL,
  PRIMARY KEY (provider_id, model_id)
) STRICT;

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT
) STRICT;

CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  project_id TEXT REFERENCES projects (id) ON DELETE SET NULL,
  provider_id TEXT REFERENCES providers (id) ON DELETE SET NULL,
  model_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_message_at TEXT
) STRICT;

CREATE INDEX conversations_recent ON conversations (coalesce(last_message_at, created_at) DESC);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('streaming', 'complete', 'cancelled', 'interrupted', 'failed')),
  provider_id TEXT,
  model_id TEXT,
  routed_via TEXT,
  usage TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (conversation_id, seq)
) STRICT;

-- One row per provider call. No foreign keys: history must survive the
-- deletion of the provider, conversation, task or agent it refers to.
CREATE TABLE usage_records (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  model_requested TEXT NOT NULL,
  model_served TEXT,
  conversation_id TEXT,
  task_id TEXT,
  agent_id TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  total_tokens INTEGER,
  source TEXT NOT NULL CHECK (source IN ('provider', 'provider_estimate', 'local_estimate')),
  cost_usd REAL,
  latency_ms INTEGER,
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'error', 'cancelled')),
  request_id TEXT
) STRICT;

CREATE INDEX usage_records_created_at ON usage_records (created_at);
CREATE INDEX usage_records_task ON usage_records (task_id);
