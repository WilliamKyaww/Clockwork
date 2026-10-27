# Memory system

Clockwork keeps different kinds of remembered information in separate, purpose-built stores. It retrieves only what is relevant and permitted. Code lives in `apps/server/src/memory/`; the screen is `apps/web/src/features/memory/`.

**Status:** built in Milestone 3 (27 October 2026), with full-text retrieval. Semantic retrieval is a planned improvement (§5).

## 1. Stores

| Kind of information | Store | Lifetime | Injected into prompts |
| --- | --- | --- | --- |
| Conversation history | `messages` | Until the conversation is deleted | That conversation only |
| Task working state | `task_messages`, `tool_calls`, `task_events` | Until the task is deleted | That task only |
| Agent instructions | `agents.instructions` | Agent lifetime | Always, for that agent's tasks |
| Project context | `projects.instructions` and workspaces | Project lifetime | Tasks in that project |
| User preferences, facts, decisions, notes | `memories` (scoped) | Until edited or deleted | Relevant items only (§3) |
| Retrieved documents | Workspace files (on demand, through tools) | — | Only when a tool reads them |

## 2. Memory items

`memories` (migration `0004_memories.sql`):

| Field | Values |
| --- | --- |
| `scope`, `scope_id` | `user` (everywhere; no `scope_id`), `project` (the project's ID) or `agent` (the agent's ID) |
| `kind` | `preference`, `fact`, `decision` or `note` |
| `content` | Up to 2,000 characters |
| `source` | `user` (written by the owner) or `agent` (proposed by an agent) |
| `status` | `active`, `pending_review` or `archived` |
| `reason` | The agent's stated reason for a proposal, shown as unverified |
| `origin_task_id`, `origin_agent_id` | Where a proposal came from |
| `origin_untrusted` | The proposing task had read outside content when it proposed |
| `last_used_at` | When the item was last put in a task's instructions or returned by a search |

`memories_fts` is an FTS5 external-content table over `content`, with `porter unicode61` tokenisation, kept in sync by triggers. It stores no copy of the text.

## 3. Rules

1. **Agents can only propose.** `propose_memory` creates `pending_review` items, invisible to retrieval until the owner approves them on the Memory page. A model statement is never stored as a verified fact about the owner ([D-014](../../DECISIONS.md#d-014-agents-propose-memory-users-approve)).
2. **Scope enforcement happens in SQL.** Retrieval for a task reads only active items in:
   - `user` scope
   - `project` scope matching the task's project
   - `agent` scope matching the task's agent

   The filter is built in `memory/service.ts` from the task itself. Tools receive memory access already bound to the task's scopes (`TaskMemory` in `tools/types.ts`) and cannot name a scope.
3. **Relevance, not bulk injection.**
   - At each model call, the runtime takes up to two of the owner's own preferences (they apply broadly), then the best full-text matches for the objective.
   - At most 6 items and 2,000 characters go into the task's instructions, labelled with their kind and scope, as context that cannot grant permissions.
   - The first model call records which memories were used (a "Using 2 of your memories" note in the timeline), and every use updates `last_used_at`.
   - Search text becomes quoted terms joined by OR, so it can never carry FTS syntax.
4. **Deletion is real.**
   - Deleting a memory removes the row and its index entries.
   - Archiving keeps the row but excludes it from retrieval.
   - A project's or agent's memories are deleted with that project or agent.
   - Memory content is never written to logs or the audit log.
5. **The owner is in control.** The Memory page shows proposals waiting for review first, each with the agent, the task it came from, the agent's reason and, when the task had read outside content, a warning to check for planted instructions. The owner can remember, edit first or discard a proposal; and can edit, archive, restore, delete, search and filter memories, or add new ones directly.

## 4. Tools

| Tool | Category | Behaviour |
| --- | --- | --- |
| `search_memory` | `memory.read` | Full-text search within the task's permitted scopes. Returns content, kind and scope. Marks the task as having read private data. |
| `propose_memory` | `memory.write` | Files a `pending_review` item in the task's project, or in the agent's scope if there is no project, with its kind and reason. |

Under the profile defaults, Manual allows searching and asks before proposing; Supervised and Autonomous allow both. "Approve for this task" is offered for proposals; a standing approval is not, as a memory has no folder or site to scope it to. The untrusted-input guard does not escalate proposals, because they do nothing until approved; the proposal is flagged for review instead ([D-017](../../DECISIONS.md#d-017-memory-proposals-are-flagged-not-escalated-after-untrusted-input)).

## 5. Planned improvements

- **Semantic retrieval** using FreeLLMAPI `/v1/embeddings`, with vectors stored per item and blended ranking with full-text search.
- **Memory consolidation:** merge duplicates, with a review step.
- **Conversation summaries** for long-context compaction.
- **Memory in chat:** using approved memories in ordinary conversations, not only in tasks.
