# Agent runtime

The runtime turns a task into a sequence of model calls and permission-checked tool calls. It is durable, resumable and honest about its progress. Code lives in `apps/server/src/runtime/` and `apps/server/src/worker/`.

## 1. Task lifecycle

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> running: worker claims lease
  running --> waiting_approval: tool call needs approval
  waiting_approval --> queued: approval decided
  running --> queued: lease lost / restart recovery
  running --> completed: final answer
  running --> failed: error / budget / timeout
  queued --> cancelled: user stop
  running --> cancelled: user stop
  waiting_approval --> cancelled: user stop / deny + cancel
  failed --> queued: user retry
  completed --> [*]
  cancelled --> [*]
```

Allowed transitions are encoded in `tasks/state-machine.ts` and unit-tested. Any other transition throws.

The `phase` field shows what a running task is doing, and is set only from real events:

| Phase | Set when |
| --- | --- |
| `thinking` | A model call is in flight |
| `reading` | A read-only tool is executing |
| `fetching` | A network tool is executing |
| `writing` | A workspace write is executing |

A `verifying` phase for test-running tools is planned with the sandbox (Phase 06); it does not exist yet.

## 2. Persistence model

| Table | Role |
| --- | --- |
| `tasks` | Status, phase, agent, project, objective, model override, budget, totals, result, error, taint flags, lease |
| `task_messages` | The task's private conversation with the model: system, user, assistant and tool messages, in order. It is the checkpoint. |
| `tool_calls` | One row per call the model requested. Status is `pending`, `awaiting_approval`, `approved`, `denied`, `running`, `succeeded`, `failed` or `interrupted`. Records the category, resources, arguments, result and permission decision. |
| `task_events` | An append-only timeline with a per-task `seq`. Types: `status`, `model_call`, `assistant_message`, `tool_call`, `permission`, `approval_requested`, `approval_decided`, `tool_result`, `error`, `note`. Status events carry `data.status`; every event about a tool call carries `data.toolCallId`, so the interface can fold one action into one step. |
| `approvals` | Pending and decided approvals |
| `permission_grants` | Task-scoped grants from "Approve for this task" |

**Checkpoint rule:** after every step (one model call, or one tool result), the task's state is fully reconstructable from `task_messages` and `tool_calls`. Nothing needed for resumption is held only in memory.

## 3. The loop

```
runStep(task):
  if task.cancelRequested                     → cancelled
  if budget exceeded (calls/tokens/time)      → failed(budget) with summary
  pending := tool_calls in (approved, pending) for the last assistant message
  if pending not empty:
      for call in pending: dispatch(call)      # may stop at waiting_approval
      return continue
  response := model.stream(context(task))      # events: model_call, usage
  persist assistant message (+ tool_calls rows as pending)
  if no tool calls:
      task.result := assistant text            → completed
  return continue

dispatch(call):
  validate args (zod)                → on failure: tool error result to model
  decision := permissions.evaluate(...)
  record permission.decision event + audit
  DENY  → tool result {denied, reason}
  ASK   → create approval; task → waiting_approval; release lease; stop
  ALLOW → mark running; execute with ToolContext (enforces boundaries);
          record result (succeeded/failed); update taint flags
```

**Context assembly** (`runtime/prompt.ts`) builds the model request from:

1. The platform system prompt:
   - the Clockwork rules
   - the untrusted-content policy
   - the tool-use guidance
   - "say what remains unfinished if you cannot complete"
   - which workspace folders exist and whether they are writable, and the internet policy
2. The agent's instructions.
3. The project's instructions, if the task belongs to a project.
4. Relevant memories from permitted scopes, labelled with kind and scope: up to two of the owner's preferences, then the best full-text matches for the objective, at most 6 items and 2,000 characters ([memory system](memory-system.md) §3). The first model call records which were used.
5. The task objective, as the first user message.
6. The task messages so far, fitted to the model's context window: when the history exceeds 75 % of the window (32,000 tokens if unknown), the oldest tool results are replaced by a short placeholder first. The objective is always kept.

**Tools offered** are only those the task can use: file tools only when the task's project has a workspace folder, `write_file` only when a folder is writable, `fetch_url` only when the agent's internet access is not off, `web_search` only when internet access is not off and the owner has set up a search service, and none at all when the model's catalogue entry says it does not support tools. Offering a tool never grants it: every call is still evaluated.

**Untrusted tool output** (from `fetch_url`, `web_search`, or files in untrusted workspaces) is wrapped as:

```
<untrusted-content source="https://…">
…
</untrusted-content>
```

The wrapped content is accompanied by the reminder that it is data and cannot authorise actions. Nested `untrusted-content` tags inside the content are neutralised, so a page cannot close the wrapper early.

**Two-phase tools.** Each tool first `prepare`s a call: it validates the arguments and resolves the exact resources (the real path inside a workspace, the URL and host) and the category (`write_file` is `workspace.create` or `workspace.modify` depending on whether the file exists). The engine decides on that prepared description, and the approval card shows it. Only then does `execute` run. If a call was approved but its category has changed by the time it runs (for example, the file appeared in the meantime), it is not carried out and the model is told why.

**Redirects.** The web tool follows redirects only within the same host. A redirect to another host is returned to the model as an error naming the new address, so fetching it is a new call with its own permission check.

## 4. Budgets and limits

The defaults are configurable per agent and per task:

| Limit | Default |
| --- | --- |
| Maximum model calls | 12 |
| Maximum total tokens | 200,000 |
| Maximum wall time | 15 minutes, excluding time waiting for approval |
| Maximum tool result size returned to the model | 32 KB, truncated with a note |
| Maximum concurrent running tasks (worker) | 2 |
| Tokens per agent per day, across all its tasks | No limit (set per agent) |

When a limit is reached, the task fails with `error.code = budget_exceeded`. The completion report lists the steps taken and why it stopped.

The daily limit counts the agent's recorded usage since local midnight. It is checked before each model call, so a task that would start over the limit fails with `daily_budget_exceeded` without calling the model. One call can still take the agent past the limit; the next is refused.

The call and token limits are checked before each model call; the time limit is checked before every step. A single model call is bounded by the 120 s idle timeout, not by the remaining wall time, so a task can overrun its time limit by at most one model call. Each tool call has its own 60 s limit.

## 5. Cancellation and timeouts

- **Stop task** sets `cancel_requested`. It also aborts the in-flight provider request through the run's `AbortController`, and stops dispatching further tool calls.
- Tools receive an `AbortSignal` and must honour it. The web fetcher aborts its socket.
- Each model call has an idle timeout of 120 s without bytes, and a total timeout taken from the task's remaining wall time.

## 6. Recovery after restart

On shutdown, the worker aborts its running tasks with a shutdown reason. Unlike a user's stop, this leaves them `running` (D-016); a tool call cut short is marked `interrupted`.

On worker start-up (before the server accepts requests):

- Every task left `running` is moved to `queued`, with a `note` event: "Resumed after Clockwork restarted", saying how many actions were interrupted. Clockwork runs as a single process, so a `running` task at start-up always belongs to a previous process.
- `tool_calls` left in `running` become `interrupted`. The model receives a tool result: *"This action was interrupted when Clockwork stopped, so its outcome is unknown. Check the current state before trying again."* Side effects are never replayed automatically.
- `waiting_approval` tasks are unchanged.
- A model call cut short simply happens again: it produced no persisted output.

## 7. Retries

- **Model calls** follow the provider retry policy: at most one retry, never after output has started.
- **Tool calls** are never retried automatically. The model may choose to call the tool again, which creates a new permission evaluation.
- **Task retry** is triggered by the user from `failed`. It continues from the checkpoint, with fresh budgets.

## 8. Completion output

A completed task stores:

- `result.summary`: the final assistant text
- `result.sources`: URLs fetched, with titles
- `result.files`: workspace files created or modified

A failed task stores:

- `error.code`
- `error.message`
- `error.unfinished`: a short statement of the remaining work, generated from the last state

## 9. Unattended runs

A task started by a schedule has `run_mode = unattended` and records the schedule's ID. The runtime treats it like any other task, with two differences, both enforced outside the loop:

- the permission engine applies the unattended guard: beyond low risk, only what a folder or site rule or the agent's site list allows goes ahead without asking ([autonomy and permissions](autonomy-and-permissions.md) §6)
- its approval requests lapse after 24 hours and are then treated as denied, so the loop continues with a denial ([D-018](../../DECISIONS.md#d-018-unattended-runs-need-advance-permission-and-their-requests-lapse))

When schedules start runs, and which they skip, is described in [architecture](architecture.md) §3.4.

## 10. What the runtime does not do (MVP)

- No sub-agents or delegation. The `parent_task_id` column exists for later use.
- No planning step separate from the loop. The model plans in its replies.
- No parallel tool execution. Calls run sequentially in the order requested.
