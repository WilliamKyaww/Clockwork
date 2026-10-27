# Phase 03: Agents and the task runtime

**Status:** Done, 27 October 2026.

## Agents (R7)

- [x] Create, edit, duplicate (as a disabled copy, with its rules), turn on and off, and delete with confirmation (API and interface; tested end to end)
- [x] Configuration: name, letter and line colour, description, instructions, model (or the default), autonomy profile, tools, internet access, limits
- [x] Deleting an agent with unfinished tasks is refused
- [x] Effective permissions shown from the same engine that enforces them

## Task runtime (R8, R13)

- [x] Tasks persist in SQLite; the task's private conversation is the checkpoint (`task_messages`)
- [x] State machine with tested transitions (`tasks/state-machine.ts`)
- [x] Loop of model calls and permission-checked tool calls, one persisted step at a time (`runtime/runtime.ts`)
- [x] Budgets: model calls, tokens and working time; time waiting for approval does not count (tested)
- [x] Completion report: summary, sources, files changed; failure report says what was left unfinished (tested)
- [x] Stop a running, queued or waiting task (tested)
- [x] Retry a failed task from its checkpoint with fresh budgets (tested)
- [x] Live timeline from recorded events only; status, phase and approvals stream to the interface
- [x] Model calls recorded in usage against the task and agent
- [x] Tools offered only when usable (file tools need a workspace, write needs a writable one, web needs internet access, none for models without tool support)
- [x] History fitted to the model's context window by dropping the oldest tool results first
- [x] Per-task model override in the new-task form (defaults to the agent's model)

## Worker and recovery (N2)

- [x] In-process worker with database leases, heartbeat and a concurrency of two
- [x] Pause and resume the queue
- [x] Restart recovery: interrupted tasks are requeued; interrupted actions are reported to the model as "outcome unknown" and never replayed (tested with a simulated crash)
- [x] Shutdown leaves running tasks resumable rather than cancelling them ([D-016](../../DECISIONS.md#d-016-shutdown-leaves-tasks-resumable-interrupted-actions-are-never-replayed); tested)
