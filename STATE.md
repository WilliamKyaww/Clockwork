# Project state

**Last updated:** 27 October 2026, by Claude Opus 5.5 (`claude-opus-5-5`).

## Where things are

Three milestones are complete, covering the MVP's scope (phases 01 to 05) apart from attaching conversations to projects:

- **Milestone 1:** providers (FreeLLMAPI, OpenAI-compatible, mock), streaming chat, usage, settings and the interface's visual system.
- **Milestone 2:** agents, projects and workspaces, the task runtime and worker, the permission engine, approvals, file and web tools, and their screens.
- **Milestone 3:** memory. Owner and agent memories with user, project and agent scopes, full-text retrieval into tasks, agent tools to search and propose, and the review page. Also usage by task, a per-task model choice, and project pages that list their tasks.

Phases 00 to 05 are done, apart from the gaps listed in each checklist. See the [checklists](docs/checklists/README.md).

Nothing has been committed. The repository has no commits yet, by the owner's choice.

## What works

Everything below is covered by automated tests unless marked otherwise.

- Connect FreeLLMAPI (or any OpenAI-compatible server), test the connection, browse the model catalogue, choose default models. The key lives in the operating system's credential store.
- Chat with streaming replies generated on the server; stop and regenerate; see the route each reply took and where its token counts came from.
- Create agents with a profile (Manual, Supervised, Autonomous within boundaries, Custom), tools, internet access and limits; see exactly what each may do.
- Create projects and attach folders as read only or read and write, trusted or untrusted.
- Give an agent a task and follow its run line live. Actions the profile does not allow wait for approval: approve once, for the task, always (as a rule), deny with a note, or stop the task.
- Protected files, other projects' folders, private network addresses and cross-host redirects are refused. After a task reads web content, any change needs approval.
- Stop, retry and budget-limit tasks. A restart resumes interrupted tasks without repeating an action whose outcome is unknown.
- Remember preferences, facts and decisions for yourself, a project or an agent. Agents propose memories and you review them, with a warning when the task had read outside content. Relevant memories go into each task's instructions, and the timeline records which.
- Theme, density and start screen preferences; mobile layout. These were checked by screenshots, not automated tests.

## Verification on 27 October 2026

| Check | Command | Result |
| --- | --- | --- |
| Lint and format | `pnpm lint` | Clean (221 files) |
| Types | `pnpm typecheck` | Clean (server, web, shared, scripts and end-to-end tests) |
| Unit and integration | `pnpm test` | 266 passed: server 244, web 22 |
| End to end | `pnpm test:e2e` | 8 passed (Chromium, real server, mock provider) |
| Design detector | Impeccable `detect` on `apps/web/src` | 0 anti-patterns; 5 advisory notes on documented signage details |
| Screens | `scripts/capture-tasks-ui.ts`: every new screen at 1440 px; key screens in dark, at 390 px, sparse and dense | Inspected; no console errors |
| Documentation links | A link checker over every Markdown file | All relative links and anchors resolve |

## Not verified

- **A live FreeLLMAPI instance.** None was running. The adapter is tested against recorded responses taken from FreeLLMAPI's documentation and source.
- **The keyring on a fresh machine,** or on macOS and Linux. Tests use the in-memory store; the keyring was used during development on this Windows machine.
- **A screen reader, and an automated accessibility audit.** Both are planned for Phase 08.
- **A sandbox.** Docker was not running, so there is no shell tool.

## Known limitations

See [known limitations](docs/testing/known-limitations.md). The main ones:

- Conversations cannot yet be attached to projects in the interface.
- Memory retrieval matches words, not meaning, and memories are used in tasks but not in ordinary chat.
- A single model call is not cut off at a task's time limit; the 120 s idle timeout bounds it instead.
- The web bundle is one 870 kB chunk (about 260 kB compressed); it is served locally, so this matters little now.

## Next steps

1. Verify against a live FreeLLMAPI instance, and record the result in the journal.
2. Attach conversations to projects, which closes Phase 05.
3. Phase 06: verify a sandbox (Docker) and only then add a shell tool; schedules and unattended runs.
4. Phase 08 groundwork: an automated accessibility audit in the end-to-end suite, and route-level code splitting.

## Resuming work

Read [AGENTS.md](AGENTS.md), then this file, then the checklist of the phase in progress. Record decisions in [DECISIONS.md](DECISIONS.md) and each working day in [docs/journal](docs/journal/).
