# Project state

**Last updated:** 27 October 2026, by Claude Opus 5.5 (`claude-opus-5-5`).

## Where things are

Six milestones are complete. The first three cover the MVP's scope (phases 01 to 05); the fourth is most of Phase 06; the fifth is the first part of Phase 07; the sixth is groundwork for release (Phase 08):

- **Milestone 1:** providers (FreeLLMAPI, OpenAI-compatible, mock), streaming chat, usage, settings and the interface's visual system.
- **Milestone 2:** agents, projects and workspaces, the task runtime and worker, the permission engine, approvals, file and web tools, and their screens.
- **Milestone 3:** memory. Owner and agent memories with user, project and agent scopes, full-text retrieval into tasks, agent tools to search and propose, and the review page. Also usage by task, a per-task model choice, and project pages that list their tasks.
- **Milestone 4:** schedules and unattended runs. Timetables in local time with catch-up and overlap rules, the unattended permission guard with advance rules and lapsing requests, a daily token limit per agent, desktop notifications, and the Schedules page.
- **Milestone 5:** OpenAI and Anthropic with the owner's own key, and web search. Anthropic goes through its official SDK, locked to the configured key and address, and keeps its signed thinking across a task's turns. Web search goes through a SearXNG instance or Brave Search that the owner sets up, checked like a visit to that service.
- **Milestone 6:** groundwork for release. An automated WCAG 2.2 AA audit of 20 screens in both themes, screens split into their own chunks, backups from Settings, a "Getting started" checklist, conversations attached to projects, and CHANGELOG and CONTRIBUTING files.

Phases 00 to 05 are done, apart from the improvements listed in each checklist. Phase 06 is in progress: event triggers and the sandbox remain. Phase 07 is in progress: the direct providers and web search are done; MCP, browser automation, delegation and remote access are not started. Phase 08 is in progress: packaging, the screen-reader pass, an independent security review and the licence remain. See the [checklists](docs/checklists/README.md).

The owner committed Milestones 1 to 3 (`b4d0ae8`). Milestones 4 to 6 are in the working tree, not committed.

## What works

Everything below is covered by automated tests unless marked otherwise.

- Connect FreeLLMAPI, OpenAI, Anthropic or any OpenAI-compatible server, test the connection, browse the model catalogue, choose default models. The key lives in the operating system's credential store and goes only to its own provider.
- Chat with streaming replies generated on the server; stop and regenerate; see the route each reply took and where its token counts came from.
- Create agents with a profile (Manual, Supervised, Autonomous within boundaries, Custom), tools, internet access and limits; see exactly what each may do.
- Create projects and attach folders as read only or read and write, trusted or untrusted.
- Give an agent a task and follow its run line live. Actions the profile does not allow wait for approval: approve once, for the task, always (as a rule), deny with a note, or stop the task.
- Protected files, other projects' folders, private network addresses and cross-host redirects are refused. After a task reads web content, any change needs approval.
- Stop, retry and budget-limit tasks. A restart resumes interrupted tasks without repeating an action whose outcome is unknown.
- Chat in a project, following its instructions; the project page lists its conversations.
- Back up the database from Settings while Clockwork runs.
- Remember preferences, facts and decisions for yourself, a project or an agent. Agents propose memories and you review them, with a warning when the task had read outside content. Relevant memories go into each task's instructions, and the timeline records which.
- Put an agent's task on a timetable: every day, on chosen days, or every so many hours. Scheduled runs have nobody watching, so beyond reading they only do what a folder or site rule allows; anything else waits for you, offers to become a rule, and lapses after 24 hours. Run now, pause, edit and delete schedules.
- Limit an agent's tokens per day across all its tasks, and get a desktop notification when a task ends or needs you while Clockwork is in the background.
- Let agents search the web through a service you choose. Results are untrusted, and a task that has read both your files and outside content asks before it searches again.
- Theme, density and start screen preferences; mobile layout. These were checked by screenshots, not automated tests.

## Verification on 27 October 2026

| Check | Command | Result |
| --- | --- | --- |
| Lint and format | `pnpm lint` | Clean (260 files) |
| Types | `pnpm typecheck` | Clean (server, web, shared, scripts and end-to-end tests) |
| Unit and integration | `pnpm test` | 339 passed: server 305, web 27, shared 7 |
| End to end | `pnpm test:e2e` | 15 passed (Chromium, real server, mock provider, and local stand-ins for Anthropic and SearXNG), including the accessibility audit |
| Accessibility | axe, WCAG 2.2 AA rules, 20 screens, light and dark | No violations (one contrast failure found and fixed) |
| Design detector | Impeccable `detect --no-advisory` on `apps/web/src` | 0 anti-patterns |
| Screens | `scripts/capture-tasks-ui.ts`: every new screen at 1440 px; key screens in dark, at 390 px, sparse and dense | Inspected; no console errors |
| Documentation links | A link checker over every Markdown file | All relative links and anchors resolve |

## Not verified

- **A live FreeLLMAPI instance.** None was running. The adapter is tested against recorded responses taken from FreeLLMAPI's documentation and source.
- **OpenAI's and Anthropic's live APIs, a real SearXNG instance and Brave's API.** No key was used and no instance was running. All are tested against their documented formats; Anthropic and SearXNG also end to end, against local stand-ins.
- **The keyring on a fresh machine,** or on macOS and Linux. Tests use the in-memory store; the keyring was used during development on this Windows machine.
- **A screen reader.** The automated audit passes; a pass with NVDA is planned for Phase 08.
- **A sandbox.** The Docker client is installed but its daemon was not running on 27 October 2026, so there is no shell tool.
- **A real desktop notification.** The end-to-end test replaces the browser's notifications with a stand-in and checks what would be shown.

## Known limitations

See [known limitations](docs/testing/known-limitations.md). The main ones:

- Memory retrieval matches words, not meaning, and memories are used in tasks but not in ordinary chat.
- A single model call is not cut off at a task's time limit; the 120 s idle timeout bounds it instead.

## Next steps

1. Verify against a live FreeLLMAPI instance, and record the result in the journal.
2. A screen-reader pass (NVDA) and an independent security review, before any release.
3. The owner's choices: a licence, and when to make the first commit and release.
4. Phase 07 remainder: MCP servers, then browser automation and delegation, each with its own threat-model review.
5. Phase 06 remainder: event triggers; a sandbox (Docker) and only then a shell tool.
6. Upgrade `@anthropic-ai/sdk` to 1.x (API version `2026-10-21`) once the supply-chain rule allows it.

## Resuming work

Read [AGENTS.md](AGENTS.md), then this file, then the checklist of the phase in progress. Record decisions in [DECISIONS.md](DECISIONS.md) and each working day in [docs/journal](docs/journal/).
