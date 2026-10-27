-- Schedules: an agent's task on a timetable, run unattended. A schedule goes
-- with its agent or project; the tasks it started stay.

CREATE TABLE schedules (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents (id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  objective TEXT NOT NULL,
  cadence TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  next_run_at TEXT,
  last_run_at TEXT,
  last_task_id TEXT,
  last_outcome TEXT CHECK (
    last_outcome IN ('started', 'skipped_overlap', 'skipped_agent_off', 'failed_to_start')
  ),
  last_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX schedules_due ON schedules (enabled, next_run_at);

ALTER TABLE tasks ADD COLUMN schedule_id TEXT REFERENCES schedules (id) ON DELETE SET NULL;

CREATE INDEX tasks_schedule ON tasks (schedule_id, created_at);
