# Phase 05: Projects and memory

**Status:** Done. Memory was built in Milestone 3, and conversations were attached to projects in Milestone 6 (27 October 2026).

## Projects (R14)

- [x] Create, edit and delete projects, with instructions for agents
- [x] Attach workspace folders: an existing absolute folder, resolved to its real path; drives and Clockwork's own data folder refused; read only or read and write; trusted or untrusted
- [x] Tasks in a project can reach only that project's folders; tasks outside a project have none (tested)
- [x] Changing or removing folders is refused while the project has unfinished tasks
- [x] Project page lists folders, instructions and the project's recent tasks, with a shortcut to give a task in that project
- [x] Conversations attached to a project in the interface: chosen in the chat header or started from the project page; the project's instructions go into the chat's system prompt, and the project page lists its conversations

## Memory (R15, U6)

Designed in [memory system](../PRD/memory-system.md); decisions [D-014](../../DECISIONS.md#d-014-agents-propose-memory-users-approve) and [D-017](../../DECISIONS.md#d-017-memory-proposals-are-flagged-not-escalated-after-untrusted-input).

- [x] Memory items with user, project and agent scopes, kinds, provenance and status (migration 0004)
- [x] Full-text search (SQLite FTS5, porter stemming), filtered by scope in SQL from the task's context; search text cannot inject query syntax (tested)
- [x] Agent tools: `search_memory` and `propose_memory`; proposals stay inactive until the owner approves (tested)
- [x] Proposals record whether their task had read outside content, and the review warns about planted instructions (tested)
- [x] Relevant memories in the task's instructions: up to two of the owner's preferences plus the best matches, at most 6 items and 2,000 characters, recorded in the timeline (tested)
- [x] Memory page: review proposals, add, edit, archive, restore, delete, search and filter by scope; rail count of proposals (end-to-end tested)
- [x] Isolation: one project's or agent's memories are never visible to another's tasks (tested)
- [x] A project's or agent's memories are deleted with it (tested)
- [ ] Semantic retrieval with embeddings (planned improvement)
- [ ] Memories in ordinary chat conversations (planned improvement)
