-- Scoped memories with full-text search. Agents can only create
-- `pending_review` items; retrieval reads `active` items only (D-014).

CREATE TABLE memories (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('user', 'project', 'agent')),
  scope_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('preference', 'fact', 'decision', 'note')),
  content TEXT NOT NULL,
  reason TEXT,
  source TEXT NOT NULL CHECK (source IN ('user', 'agent')),
  status TEXT NOT NULL CHECK (status IN ('active', 'pending_review', 'archived')),
  origin_task_id TEXT,
  origin_agent_id TEXT,
  origin_untrusted INTEGER NOT NULL DEFAULT 0 CHECK (origin_untrusted IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_used_at TEXT,
  CHECK ((scope = 'user') = (scope_id IS NULL))
) STRICT;

CREATE INDEX memories_scope ON memories (scope, scope_id, status);
CREATE INDEX memories_status ON memories (status, updated_at);

-- External-content index: it stores no copy of the text, and deleting a
-- memory removes its entries.
CREATE VIRTUAL TABLE memories_fts USING fts5(
  content,
  content = 'memories',
  content_rowid = 'rowid',
  tokenize = 'porter unicode61'
);

CREATE TRIGGER memories_fts_insert AFTER INSERT ON memories BEGIN
  INSERT INTO memories_fts (rowid, content) VALUES (new.rowid, new.content);
END;

CREATE TRIGGER memories_fts_delete AFTER DELETE ON memories BEGIN
  INSERT INTO memories_fts (memories_fts, rowid, content) VALUES ('delete', old.rowid, old.content);
END;

CREATE TRIGGER memories_fts_update AFTER UPDATE OF content ON memories BEGIN
  INSERT INTO memories_fts (memories_fts, rowid, content) VALUES ('delete', old.rowid, old.content);
  INSERT INTO memories_fts (rowid, content) VALUES (new.rowid, new.content);
END;

-- A project's or agent's memories go with it.
CREATE TRIGGER projects_delete_memories AFTER DELETE ON projects BEGIN
  DELETE FROM memories WHERE scope = 'project' AND scope_id = old.id;
END;

CREATE TRIGGER agents_delete_memories AFTER DELETE ON agents BEGIN
  DELETE FROM memories WHERE scope = 'agent' AND scope_id = old.id;
END;
