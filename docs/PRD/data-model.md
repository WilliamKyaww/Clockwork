# Data model

All state lives in one SQLite database, `<dataDir>/clockwork.db`. Secrets never do: they live in the operating system's credential store ([provider system](provider-system.md) §9).

## Conventions

- **Tables are `STRICT`.** Types are enforced, and enumerations are `CHECK` constraints.
- **Identifiers** are prefixed random strings, such as `tsk_q3J8x0bLk2ZcA9fP` for a task or `agt_…` for an agent. The prefix makes logs and URLs self-describing.
- **Timestamps** are ISO 8601 strings in UTC.
- **JSON columns** (`limits`, `network`, `overrides`, `tools`, `result`, `error`, `data`, `meta`, `request`) hold serialised objects, read through typed mappers in the repositories.
- **History survives deletion.** Usage records have no foreign keys. Tasks keep the agent's name, and set `agent_id` and `project_id` to NULL when those are deleted.
- **Migrations** are numbered SQL files in `apps/server/src/db/migrations`, applied in order, each in its own transaction, and recorded in `schema_migrations`. An applied migration is never edited; a change is a new file. So far: `0001_initial` (settings, providers, chat, usage), `0002_agents_tasks` (agents to audit log), `0003_provider_model_choices` (a trigger that clears model choices when their provider is deleted), `0004_memories` (memories, their full-text index and its triggers), `0005_schedules` (schedules, and the schedule that started a task), `0006_provider_kinds` (the OpenAI and Anthropic kinds, and the provider state kept with an assistant turn). Migration 0006 rebuilds `providers` with foreign keys off, which a migration asks for on its first line ([D-022](../../DECISIONS.md#d-022-migrations-that-rebuild-a-referenced-table-run-with-foreign-keys-off)).

## Relationships

```mermaid
erDiagram
  providers ||--o{ provider_models : lists
  providers |o--o{ conversations : "default for"
  providers |o--o{ agents : "model of"
  projects ||--o{ workspaces : has
  projects |o--o{ conversations : groups
  projects |o--o{ tasks : groups
  conversations ||--o{ messages : contains
  agents ||--o{ agent_rules : has
  agents |o--o{ tasks : runs
  tasks ||--o{ task_messages : "checkpoint"
  tasks ||--o{ tool_calls : requests
  tasks ||--o{ task_events : timeline
  tasks ||--o{ approvals : asks
  tasks ||--o{ permission_grants : "granted for"
  tool_calls ||--o| approvals : "decided by"
  projects |o--o{ memories : "scope of"
  agents |o--o{ memories : "scope of"
  agents ||--o{ schedules : "runs on"
  projects |o--o{ schedules : groups
  schedules |o--o{ tasks : starts
```

## Tables

### Settings and providers (migration 0001)

| Table | Holds |
| --- | --- |
| `settings` | Key–value app settings: default provider and model, theme, density, start screen, notifications, and under `search` the web search service (its kind, a SearXNG address and the last check; Brave's key is in the credential store) |
| `providers` | Configured providers: kind (`freellmapi`, `openai`, `anthropic`, `openai-compatible`, `mock`), name, base URL, enabled, default model, last health check |
| `provider_models` | The cached model catalogue per provider: kind (model or router), context window, availability, capabilities |

### Chat and usage (migration 0001)

| Table | Holds |
| --- | --- |
| `projects` | Projects: name, description, instructions for agents |
| `conversations` | Chat conversations, optionally in a project, with their chosen provider and model |
| `messages` | Messages with status (`streaming`, `complete`, `cancelled`, `interrupted`, `failed`), the model, `routed_via` (the upstream that served it), usage and error |
| `usage_records` | One row per provider call: provider, requested and served model, tokens, their `source` (`provider`, `provider_estimate`, `local_estimate`), latency, outcome, and the conversation, task or agent it belongs to. `cost_usd` stays NULL unless a price is configured. |

### Agents and tasks (migration 0002)

| Table | Holds |
| --- | --- |
| `agents` | Agent configuration: instructions, letter and colour, model, autonomy profile and base profile, overrides, tools, network policy, limits, enabled |
| `agent_rules` | Standing allow, ask or deny rules for a category, optionally scoped to a path prefix or a domain; `source` says whether the owner added it or an "always allow" approval did |
| `workspaces` | Folders attached to a project: name, canonical path, access (`read`, `read_write`), trust (`trusted`, `untrusted`) |
| `tasks` | Status, phase, objective, model override, run mode, limits, taint flags, totals (model calls, tokens, active time), cancel flag, result, error, lease and attempts |
| `task_messages` | The task's private conversation with the model, in order: the checkpoint for resumption. `provider_state` (migration 0006) holds what the provider needs sent back with an assistant turn, such as Anthropic's signed thinking blocks ([D-021](../../DECISIONS.md#d-021-thinking-blocks-go-back-only-while-the-history-before-them-is-unchanged)). |
| `tool_calls` | Each call the model requested: arguments, category, resources, the agent's stated purpose, status, permission decision and reason, result, error, `meta` (sources and files) |
| `task_events` | The append-only timeline, numbered per task |
| `approvals` | Requests for the owner's decision, with the prepared preview and the choices offered; at most one per tool call |
| `permission_grants` | "Approve for this task" grants: category plus path prefix or domain |
| `audit_log` | Who did what and when. Details are redacted and never contain message or file content. |

### Memory (migration 0004)

| Table | Holds |
| --- | --- |
| `memories` | Scoped memories: scope (`user`, `project`, `agent`) and its ID, kind, content, source (`user` or `agent`), status (`active`, `pending_review`, `archived`), the agent's reason, the task and agent a proposal came from, whether that task had read outside content, and when the memory was last used |
| `memories_fts` | FTS5 index over `content` (external content: no copy of the text), kept in step by triggers |

See [memory system](memory-system.md).

### Schedules (migration 0005)

| Table | Holds |
| --- | --- |
| `schedules` | An agent's task on a timetable: agent, optional project, title, objective, `cadence` (JSON: an interval in minutes, or a daily or weekly local time), enabled, the next run, and the last run's time, task, outcome (`started`, `skipped_overlap`, `skipped_agent_off`, `failed_to_start`) and message |

Tasks gain `schedule_id`, the schedule that started them. Tasks a schedule starts have `run_mode = unattended`, and their approvals have `expires_at` set 24 hours ahead ([D-018](../../DECISIONS.md#d-018-unattended-runs-need-advance-permission-and-their-requests-lapse)).

## Deletion

| When you delete | What happens |
| --- | --- |
| A provider | Its cached models go; conversations and agents that used it lose both the provider and the model choice (migration 0003) and fall back to the default model; if it was the default provider, the default is cleared; usage history stays |
| A conversation | Its messages go; usage history stays |
| An agent | Refused while it has unfinished tasks. Otherwise its rules, its schedules and its agent-scoped memories go; its tasks stay, showing its name |
| A project | Refused while it has unfinished tasks. Otherwise its folder list, its schedules and its project memories go (the folders on disk are untouched); its tasks and conversations stay, without the project |
| A schedule | No more runs start; the tasks it started stay, without the link |
| A memory | The row and its search index entries go |
| A task | Not offered in the interface yet. Its messages, tool calls, events, approvals and grants would go with it |
