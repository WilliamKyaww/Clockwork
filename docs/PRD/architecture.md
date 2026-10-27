# Architecture

## 1. Overview

Clockwork is a single Node.js process. It serves a React single-page app and a JSON and SSE API on `127.0.0.1`. All state lives in one SQLite database in the user's data directory. Provider API keys live in the OS credential store.

```mermaid
flowchart LR
  subgraph Browser
    UI[React SPA]
  end
  subgraph Server["Clockwork server (Node 24)"]
    API[API layer<br/>Fastify routes + security guard]
    Hub[Event hub<br/>SSE fan-out]
    Chat[Chat service]
    Agents[Agent service]
    Tasks[Task service]
    Worker[Worker<br/>leases + recovery]
    Runtime[Agent runtime<br/>model/tool loop]
    Perm[Permission engine]
    Tools[Tool registry<br/>+ executors]
    Mem[Memory service]
    Prov[Provider registry<br/>+ adapters]
    Usage[Usage recorder]
    Audit[Audit log]
    DB[(SQLite)]
    Secrets[[Secret store<br/>OS keyring]]
  end
  FreeLLM[(FreeLLMAPI<br/>localhost:3001)]
  Web[(Public web)]
  FS[(Workspace folders)]

  UI -- REST/JSON --> API
  UI -- SSE --> Hub
  API --> Chat & Agents & Tasks & Mem & Usage
  Chat --> Prov
  Worker --> Runtime
  Runtime --> Prov
  Runtime --> Perm
  Runtime --> Tools
  Tools --> FS
  Tools --> Web
  Tools --> Mem
  Prov --> Secrets
  Prov --> FreeLLM
  Chat & Runtime & Tasks --> Hub
  Chat & Agents & Tasks & Mem & Usage & Audit & Perm --> DB
```

## 2. Module boundaries

The server code is under `apps/server/src/`, one directory per module. Modules import each other's files directly (a few older modules also have an `index.ts`). The rule that matters is the direction: imports flow downward through the layers below, and no module imports from a layer above it. Services that need to call upwards (the task service waking the worker, approvals requeueing a task) receive callbacks when the context is wired in `context.ts`.

```
api  ──►  services (chat, agents, tasks, projects, memory, schedules, usage, settings)
                │
runtime / worker ──► permissions ──► tools ──► (fs, net guards)
                │
providers ──► secrets
                │
db (connection, migrations, repositories)   events   observability   config
```

| Module | Responsibility | Must not |
| --- | --- | --- |
| `config` | Parse the environment and defaults with zod; resolve the data directory | Read secrets |
| `db` | Connection, migrations, transactions, repositories (typed row mappers) | Contain business rules |
| `secrets` | `SecretStore` interface: keyring, memory and environment implementations | Log or return secrets to the API layer |
| `observability` | pino logger with redaction; audit log writer; redaction helpers | Log message or prompt content by default |
| `events` | In-process pub/sub with a bounded replay buffer and SSE serialisation | Persist anything; the database is the record |
| `providers` | Normalised types, adapters (OpenAI-compatible with the FreeLLMAPI and OpenAI dialects, Anthropic through its SDK, mock), registry, retry, error taxonomy | Know about conversations or tasks; send a key anywhere but its own provider |
| `chat` | Conversations and messages; server-side streaming generation; cancellation; interruption recovery | Call tools |
| `usage` | Record and aggregate usage per call | Fabricate cost |
| `agents` | Agent CRUD; validation; effective-permission summary | Execute anything |
| `tasks` | Task CRUD; state machine; events; tool-call records | Call providers |
| `permissions` | Profiles, rules, grants, taint guard, protected paths, the pure `evaluate()` | Trust model-provided text; perform I/O |
| `approvals` | Approval requests and decisions; task grants and standing rules created by decisions; requeueing | Run tools |
| `tools` | Registry, tool definitions (zod schemas, `prepare` then `execute`), path and network guards | Decide permission (they *enforce* boundaries only) |
| `runtime` | Agent loop: context assembly, model call, tool dispatch through permissions, checkpointing | Bypass `permissions` |
| `worker` | Leasing, heartbeats, concurrency, recovery on start-up | Hold task state only in memory |
| `memory` | Memory items, FTS retrieval with scope filters built from the task, proposals, the task-bound access tools receive | Inject memory outside allowed scopes; log memory content |
| `projects` | Projects and workspace roots | — |
| `schedules` | Schedules and their timetables; the scheduler, which every 30 seconds lapses expired approvals and starts due runs as unattended tasks | Run anything itself; it only creates tasks for the worker |
| `api` | Routes, request validation, security guard, error mapping, SSE endpoints | Contain business logic |

The shared package `packages/shared` contains the zod schemas and TypeScript types for API contracts (DTOs), enums and constants. It is used by both the server and the web app.

## 3. Key flows

### 3.1 Chat message

1. `POST /api/conversations/:id/messages` validates the request. In one transaction it persists the user message and an empty assistant message with `status = streaming`, then returns both.
2. The chat service starts generation in the background. It registers an `AbortController` under the assistant message ID.
3. Each provider delta is published to the topic `conversation:<id>` as `message.delta { messageId, offset, text }`. The accumulated content is flushed to SQLite at least every 500 ms.
4. When the stream finishes, the message is updated with its final content, `routed_via`, usage and `status = complete`. A usage record is inserted and `message.updated` is published.
5. The UI subscribes to `GET /api/events?topics=conversation:<id>` (SSE). It applies a delta only when `offset` equals its current length; if the offsets do not line up, it re-fetches the message.
6. Stopping: `POST /api/messages/:id/cancel` aborts the provider stream and marks the message `cancelled`, keeping the partial content.
7. On server start, messages still marked `streaming` become `interrupted`. Model streams are never silently resumed.

### 3.2 Agent task

1. `POST /api/tasks` creates a task with `status = queued` for an agent, optionally in a project.
2. The worker claims it by setting a lease (`lease_owner`, `lease_expires_at`) inside a transaction, and renews the lease while running.
3. The runtime builds the context:
   - the system prompt (platform rules, agent instructions, project instructions, untrusted-content policy)
   - relevant memories from permitted scopes ([memory system](memory-system.md) §3)
   - the task conversation so far
   - the tool definitions allowed for this agent
4. It calls the model and records a `model_call` event and a usage record.
5. For each tool call it:
   - persists a `tool_calls` row
   - validates the arguments (zod)
   - has the tool `prepare` the call: resolve the exact resources and the category, without side effects
   - asks the permission engine to evaluate the prepared call, which returns allow, ask or deny
   - acts on the decision:
     - **deny:** the call result is a structured denial returned to the model
     - **ask:** an `approvals` row is created, the task moves to `waiting_approval`, the lease is released and the runtime stops
     - **allow:** the call is marked `running`, then executed. The tool enforces its own boundaries. The result, success or failure, is recorded as an event.
6. Tool results are appended to the task conversation, and the loop continues.
7. The run finishes when the model replies without tool calls. The final answer becomes the task result, and the status becomes `completed`.
8. On a budget breach, a timeout or an error, the task becomes `failed` with a report of what was attempted and what is unfinished.
9. When an approval is decided, the task is requeued. On resume, the runtime processes pending tool calls first, then continues the loop.

### 3.3 Restart recovery

On start-up, before the server accepts requests, the worker:

- requeues every task left `running` (Clockwork is a single process, so such a task belongs to the previous run)
- marks tool calls left in `running` as `interrupted`, so the model is told the outcome is unknown and they are never replayed automatically
- leaves `waiting_approval` tasks waiting

On shutdown it aborts running tasks with a shutdown reason, which leaves them `running` for this recovery ([D-016](../../DECISIONS.md#d-016-shutdown-leaves-tasks-resumable-interrupted-actions-are-never-replayed)).

The scheduler starts after the worker and stops before it. Its first tick, at start-up, starts one run of each schedule that fell due while Clockwork was stopped.

### 3.4 Scheduled run

1. Every 30 seconds the scheduler first lapses approvals from unattended runs that have waited 24 hours: each is marked `expired`, its tool call is denied with an explanation, and its task is requeued.
2. It then finds enabled schedules whose `next_run_at` has passed. For each, it records one of:
   - `started`: a task is created with `run_mode = unattended` and the schedule's ID, and the worker is woken
   - `skipped_overlap`: the schedule's previous task is still queued, running or waiting for approval
   - `skipped_agent_off`: the agent is turned off
   - `failed_to_start`: the task could not be created, with the reason
3. It sets `next_run_at` to the next time after now, so missed times are not run one by one ([D-019](../../DECISIONS.md#d-019-schedules-run-in-local-time-catch-up-once-and-never-overlap)).
4. The task runs like any other, except that the permission engine applies the unattended guard ([autonomy and permissions](autonomy-and-permissions.md) §6, [D-018](../../DECISIONS.md#d-018-unattended-runs-need-advance-permission-and-their-requests-lapse)).

## 4. Events and live updates

- **The database is the source of truth.** `task_events` is append-only, with a per-task sequence number. Messages and tasks are rows.
- **The event hub** is an in-memory publisher with a global monotonically increasing event ID and a bounded replay buffer (2,000 events). SSE clients subscribe to topics:
  - `conversation:<id>`
  - `task:<id>`
  - `global`: approvals, task status changes, notifications

  On reconnect they send `Last-Event-ID`. If the buffer no longer holds the requested ID, the server sends `resync`, and the client re-fetches over REST.
- **Event names** are typed in `packages/shared/src/events.ts`:
  - `message.created`, `message.delta`, `message.updated`
  - `conversation.updated`, `conversation.deleted`
  - `task.updated` (on `task:<id>` and `global`), `task.event` (on `task:<id>`)
  - `approval.updated` (on `global` and `task:<id>`)
  - `memory.updated`, `memory.deleted` (on `global`)
  - `schedule.updated`, `schedule.deleted` (on `global`)
  - `resync`

## 5. Data and configuration locations

| Item | Location |
| --- | --- |
| Database | `<dataDir>/clockwork.db`. `dataDir` is `CLOCKWORK_DATA_DIR`, or by default `%LOCALAPPDATA%\Clockwork` (Windows), `~/Library/Application Support/Clockwork` (macOS) or `$XDG_DATA_HOME/clockwork` (Linux). |
| Backups | Planned: `<dataDir>/backups/`, written with the SQLite online backup API (`Database.backupTo` exists; there is no command or screen yet). For now, stop Clockwork and copy the database file. |
| Development data | `.data/` in the repository when started with `pnpm dev` (git-ignored) |
| Secrets | OS credential store, service `Clockwork`, account `provider:<providerId>` |
| Logs | stdout, through pino. Diagnostic logs never include prompts or secrets. |

## 6. Local and remote execution

| Kind | Status |
| --- | --- |
| Local tasks | Run inside the local server process. They pause when the computer sleeps or the server stops, and resume afterwards. |
| Remote tasks | **Not implemented.** Needs authentication, TLS and a hosted worker (Phase 07). The UI labels every task "Runs on this computer". |
| Tasks that need a browser or sandbox | Not available in the MVP; see [known-limitations.md](../testing/known-limitations.md). |

## 7. Extension points

- **New provider:** implement `ProviderAdapter` (`providers/types.ts`) and register a kind. Capability metadata must say `unknown` where the provider does not document a capability.
- **New tool:** add a `ToolDefinition` (`tools/types.ts`) with a zod input schema, its categories, a side-effects sentence and `prepare(input, ctx)`. `prepare` validates, resolves the exact resources and category, and returns a `PreparedCall` whose `execute()` does the work. Register it in `tools/registry.ts`; the permission engine, the agent editor and approvals pick it up from there. A tool in a new category also needs that category in `packages/shared/src/permissions.ts`, with its risk and profile defaults.
- **New memory backend:** implement the retrieval interface in `memory/`. Scope filtering stays in the service layer, not the backend.

See also:

- [agent-runtime.md](agent-runtime.md)
- [provider-system.md](provider-system.md)
- [autonomy-and-permissions.md](autonomy-and-permissions.md)
- [data-model.md](data-model.md)
