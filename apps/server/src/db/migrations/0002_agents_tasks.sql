-- Agents, workspaces, the task runtime, approvals and the audit log.

CREATE TABLE agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  letter TEXT NOT NULL,
  colour TEXT NOT NULL,
  provider_id TEXT REFERENCES providers (id) ON DELETE SET NULL,
  model_id TEXT,
  autonomy TEXT NOT NULL CHECK (autonomy IN ('manual', 'supervised', 'autonomous', 'custom')),
  base_profile TEXT NOT NULL CHECK (base_profile IN ('manual', 'supervised', 'autonomous')),
  overrides TEXT NOT NULL DEFAULT '{}',
  tools TEXT NOT NULL DEFAULT '[]',
  network TEXT NOT NULL,
  limits TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

-- Persistent allow/ask/deny rules per agent, optionally scoped to a path prefix or domain.
CREATE TABLE agent_rules (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents (id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('allow', 'ask', 'deny')),
  path_prefix TEXT,
  domain TEXT,
  source TEXT NOT NULL CHECK (source IN ('user', 'approval')),
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX agent_rules_agent ON agent_rules (agent_id);

-- Folders attached to a project. `path` is canonical (real path at registration).
CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  access TEXT NOT NULL CHECK (access IN ('read', 'read_write')),
  trust TEXT NOT NULL CHECK (trust IN ('trusted', 'untrusted')),
  created_at TEXT NOT NULL,
  UNIQUE (project_id, name)
) STRICT;

CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  agent_id TEXT REFERENCES agents (id) ON DELETE SET NULL,
  agent_name TEXT NOT NULL,
  project_id TEXT REFERENCES projects (id) ON DELETE SET NULL,
  parent_task_id TEXT REFERENCES tasks (id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  objective TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'waiting_approval', 'completed', 'failed', 'cancelled')),
  phase TEXT,
  provider_id TEXT,
  model_id TEXT,
  run_mode TEXT NOT NULL DEFAULT 'attended' CHECK (run_mode IN ('attended', 'unattended')),
  limits TEXT NOT NULL,
  taint_untrusted INTEGER NOT NULL DEFAULT 0 CHECK (taint_untrusted IN (0, 1)),
  taint_private INTEGER NOT NULL DEFAULT 0 CHECK (taint_private IN (0, 1)),
  model_calls INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  active_ms INTEGER NOT NULL DEFAULT 0,
  cancel_requested INTEGER NOT NULL DEFAULT 0 CHECK (cancel_requested IN (0, 1)),
  result TEXT,
  error TEXT,
  lease_owner TEXT,
  lease_expires_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT
) STRICT;

CREATE INDEX tasks_queue ON tasks (status, created_at);
CREATE INDEX tasks_agent ON tasks (agent_id, created_at);

-- The task's private conversation with the model; the checkpoint for resumption.
CREATE TABLE task_messages (
  task_id TEXT NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
  content TEXT,
  tool_calls TEXT,
  tool_call_id TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (task_id, seq)
) STRICT;

-- One row per tool call the model requested, with its permission decision and result.
CREATE TABLE tool_calls (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
  call_id TEXT NOT NULL,
  message_seq INTEGER NOT NULL,
  position INTEGER NOT NULL,
  tool_name TEXT NOT NULL,
  arguments TEXT NOT NULL,
  category TEXT,
  resources TEXT,
  purpose TEXT,
  status TEXT NOT NULL CHECK (
    status IN ('pending', 'awaiting_approval', 'approved', 'denied', 'running', 'succeeded', 'failed', 'interrupted')
  ),
  decision TEXT,
  decision_reason TEXT,
  result TEXT,
  error TEXT,
  meta TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
) STRICT;

CREATE INDEX tool_calls_task ON tool_calls (task_id, message_seq, position);

-- Append-only execution timeline.
CREATE TABLE task_events (
  task_id TEXT NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  type TEXT NOT NULL,
  summary TEXT NOT NULL,
  data TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (task_id, seq)
) STRICT;

CREATE TABLE approvals (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
  tool_call_id TEXT NOT NULL REFERENCES tool_calls (id) ON DELETE CASCADE,
  agent_id TEXT,
  category TEXT NOT NULL,
  risk TEXT NOT NULL,
  title TEXT NOT NULL,
  reason TEXT NOT NULL,
  request TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'denied', 'expired', 'cancelled')),
  decision TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  decided_at TEXT,
  expires_at TEXT
) STRICT;

CREATE INDEX approvals_status ON approvals (status, created_at);
CREATE UNIQUE INDEX approvals_one_per_call ON approvals (tool_call_id);

-- "Approve for this task" grants.
CREATE TABLE permission_grants (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  path_prefix TEXT,
  domain TEXT,
  approval_id TEXT REFERENCES approvals (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX permission_grants_task ON permission_grants (task_id);

-- Who did what, when. Details never contain secrets or message content.
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  subject_type TEXT,
  subject_id TEXT,
  details TEXT
);

CREATE INDEX audit_log_at ON audit_log (at);
