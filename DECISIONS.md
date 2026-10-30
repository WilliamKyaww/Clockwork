# Architectural decisions

This is a register of significant decisions. Longer explanations live in [docs/PRD](docs/PRD/README.md) and [docs/research](docs/research/README.md). To revise a decision, add a new entry that supersedes the old one. Do not edit history.

| ID | Date | Decision | Status |
| --- | --- | --- | --- |
| [D-001](#d-001-local-first-web-application-with-a-deferred-desktop-shell) | 2026-10-26 | Local-first web application; desktop shell deferred | Accepted; the deferral ended with D-024 |
| [D-002](#d-002-typescript-end-to-end-in-a-pnpm-monorepo) | 2026-10-26 | TypeScript end to end in a pnpm monorepo | Accepted |
| [D-003](#d-003-sqlite-through-nodesqlite-plain-sql-repositories) | 2026-10-26 | SQLite through `node:sqlite`, plain SQL repositories | Accepted |
| [D-004](#d-004-fastify-with-json-and-sse) | 2026-10-26 | Fastify with JSON and SSE | Accepted |
| [D-005](#d-005-custom-thin-provider-abstraction) | 2026-10-26 | Custom thin provider abstraction; FreeLLMAPI dialect | Accepted |
| [D-006](#d-006-secrets-in-the-os-credential-store) | 2026-10-26 | Secrets in the OS credential store | Accepted |
| [D-007](#d-007-deterministic-backend-permission-engine) | 2026-10-26 | Deterministic backend permission engine | Accepted |
| [D-008](#d-008-database-backed-task-runtime-with-a-leased-in-process-worker) | 2026-10-26 | Database-backed task runtime with a leased in-process worker | Accepted |
| [D-009](#d-009-no-host-shell-sandbox-only-command-execution) | 2026-10-26 | No host shell; sandbox-only command execution | Accepted |
| [D-010](#d-010-local-api-hardening) | 2026-10-26 | Local API hardening: loopback, Host, Origin, JSON-only | Accepted |
| [D-011](#d-011-frontend-stack-and-design-system) | 2026-10-26 | React, Vite, React Router, TanStack Query, Radix, Lucide; token CSS | Accepted |
| [D-012](#d-012-tooling-typescript-7-biome-vitest-playwright) | 2026-10-26 | TypeScript 7, Biome, Vitest, Playwright; supply-chain guard | Accepted |
| [D-013](#d-013-no-automatic-cross-provider-routing) | 2026-10-26 | No automatic cross-provider routing | Accepted |
| [D-014](#d-014-agents-propose-memory-users-approve) | 2026-10-26 | Agents propose memory; users approve | Accepted |
| [D-015](#d-015-creating-files-after-untrusted-input-needs-approval) | 2026-10-27 | Creating files after untrusted input needs approval | Accepted |
| [D-016](#d-016-shutdown-leaves-tasks-resumable-interrupted-actions-are-never-replayed) | 2026-10-27 | Shutdown leaves tasks resumable; interrupted actions are never replayed | Accepted |
| [D-017](#d-017-memory-proposals-are-flagged-not-escalated-after-untrusted-input) | 2026-10-27 | Memory proposals are flagged, not escalated, after untrusted input | Accepted |
| [D-024](#d-024-the-desktop-app-is-an-electron-window-around-the-same-server) | 2026-10-30 | The desktop app is an Electron window around the same server | Accepted |
| [D-025](#d-025-the-server-takes-its-port-before-it-touches-tasks) | 2026-10-30 | The server takes its port before it touches tasks | Accepted |

---

## D-001 Local-first web application with a deferred desktop shell

- **Context.** The repository was empty. The brief suggested Electron. The machine has Node 24, but no Rust toolchain, and the Docker daemon is not running.
- **Decision.** Build a Node server that serves a React SPA on `127.0.0.1`. An Electron shell can wrap the same UI later.
- **Alternatives.**
  - Electron from day one: packaging cost before features.
  - Tauri: needs Rust.
- **Rationale.**
  - This is the fastest route to working, testable features, and Playwright can drive the result.
  - The same server can later run remotely.
- **Consequences.**
  - The local API must be hardened against browser-borne attacks (D-010).
  - The app needs an open browser tab.
- **Details:** [architecture-research.md §2.1](docs/research/architecture-research.md#21-application-shape).

## D-002 TypeScript end to end in a pnpm monorepo

- **Context.** The brief allows Python with FastAPI or a justified TypeScript alternative.
- **Decision.**
  - TypeScript everywhere.
  - Workspaces: `apps/server`, `apps/web`, `packages/shared`.
  - The server runs `.ts` directly through Node 24 type stripping, so it has no build step.
- **Alternatives.** Python and FastAPI, with a React frontend.
- **Rationale.**
  - One toolchain.
  - zod contracts shared between server and UI.
  - Official MCP TypeScript SDK.
  - Electron-compatible.
- **Consequences.**
  - Only erasable TypeScript syntax may be used (no enums, namespaces or parameter properties). This is enforced by `erasableSyntaxOnly`.
  - Relative imports use `.ts` extensions.

## D-003 SQLite through `node:sqlite`, plain SQL repositories

- **Context.** The product is single-user and local-first. PostgreSQL would need a server.
- **Decision.**
  - Use `node:sqlite` (`DatabaseSync`) behind a small `Database` wrapper.
  - SQL migrations are numbered files.
  - Repositories use typed row mappers.
  - FTS5 provides retrieval.
- **Alternatives.**
  - PostgreSQL with pgvector (deferred to a remote deployment).
  - `better-sqlite3` (native build).
  - Drizzle or Kysely.
- **Rationale.**
  - Nothing to install natively.
  - FTS5, JSON functions, `STRICT` tables and backup were verified on Node 24.14 / SQLite 3.51.2.
- **Consequences.**
  - The module is marked experimental, and Clockwork suppresses its warning.
  - The wrapper isolates the API, so swapping to `better-sqlite3` changes one file.

## D-004 Fastify with JSON and SSE

- **Decision.**
  - Fastify 5 with pino.
  - REST JSON endpoints, validated with zod.
  - SSE for live events, with `Last-Event-ID` resume.
- **Alternatives.** Hono, Express, WebSockets.
- **Rationale.**
  - pino's path redaction.
  - `inject()` for tests.
  - Maturity.
  - The traffic is one-way streaming, so WebSockets add nothing.

## D-005 Custom thin provider abstraction

- **Decision.**
  - A `ProviderAdapter` interface.
  - An OpenAI-compatible adapter with `freellmapi` and `generic` dialects.
  - A deterministic mock adapter.
  - It uses `fetch` and `eventsource-parser`.
- **Alternatives.** Vercel AI SDK v7, the `openai` SDK.
- **Rationale.**
  - FreeLLMAPI-specific details must be visible: `X-Routed-Via`, `usage.estimated`, `stream_error` frames and router models.
  - Capabilities must be able to be `unknown`.
  - Fixture-testable.
- **Details:** [provider-system.md](docs/PRD/provider-system.md).

## D-006 Secrets in the OS credential store

- **Decision.** Provider keys are stored with `@napi-rs/keyring`.
  - An environment-variable overlay supports headless use.
  - An in-memory store is used for tests.
  - The API exposes only `hasSecret` and a masked hint.
- **Alternatives.** Plaintext `.env` files; an encrypted file with a derived key.
- **Rationale.** The brief prefers OS credential storage. The OpenClaw credential leaks are the cautionary example.
- **Consequences.** On Linux without Secret Service, users must use the environment overlay. This is documented.

## D-007 Deterministic backend permission engine

- **Decision.**
  - A pure function evaluates every tool call in this order: safety floor, deny, ask, grants, profile.
  - It has Rule-of-Two taint escalation.
  - The profiles are Manual, Supervised, Autonomous within boundaries, and Custom.
- **Alternatives.** A single global toggle; a model-based reviewer as the primary control.
- **Rationale.** Vendor research shows that model-based review only supplements least privilege, and that adaptive injections defeat detection.
- **Details:** [autonomy-and-permissions.md](docs/PRD/autonomy-and-permissions.md).

## D-008 Database-backed task runtime with a leased in-process worker

- **Decision.**
  - Tasks, task messages, tool calls and events live in SQLite.
  - A worker in the server process claims tasks with leases.
  - On restart it recovers expired leases.
  - Interrupted tool calls are reported, never replayed.
- **Alternatives.** Temporal, Inngest, BullMQ, LangGraph.
- **Rationale.** This gives durability without extra infrastructure. It follows the checkpoint and resume pattern.
- **Consequences.** Work runs only while the local server runs. The UI states this.

## D-009 No host shell; sandbox-only command execution

- **Decision.**
  - Agents cannot run commands on the host.
  - Command execution will use a sandbox backend: first a Docker container, later Docker Sandboxes.
  - The shell tool is disabled when no sandbox is available.
- **Rationale.** This follows brief §7.4 and §10.2.
- **Consequences.** There is no shell tool in this milestone, because Docker was not running for verification.

## D-010 Local API hardening

- **Decision.**
  - Bind `127.0.0.1` only.
  - Reject requests whose `Host` is not on the allow-list, which defends against DNS rebinding.
  - Reject cross-site `Origin` or `Sec-Fetch-Site`.
  - Require `application/json` on mutations.
  - Send no permissive CORS headers.
  - Refuse non-loopback binding until authentication exists.
- **Rationale.** CVE-2026-25253 (OpenClaw) achieved one-click RCE against a localhost service through the browser.

## D-011 Frontend stack and design system

- **Decision.** React 19, Vite 8, React Router 8, TanStack Query 5, Radix primitives, and Lucide icons. Styling uses CSS custom-property tokens and CSS Modules.
- **Rationale.** Accessible primitives, one icon family, and an explicit token system. This avoids a generic component-kit look.

## D-012 Tooling: TypeScript 7, Biome, Vitest, Playwright

- **Decision.**
  - TypeScript 7.0 for type-checking.
  - Biome 2 for lint and format.
  - Vitest 5.
  - Playwright 1.64.
  - pnpm with `minimumReleaseAge` (seven days) and blocked install scripts.
- **Rationale.** typescript-eslint does not support TypeScript 7. Biome replaces both ESLint and Prettier. The release-age delay reduces supply-chain risk.

## D-013 No automatic cross-provider routing

- **Decision.** Clockwork never changes provider or model without the user's selection. FreeLLMAPI's internal routing is disclosed and recorded through `X-Routed-Via`.
- **Rationale.** This follows brief §5.4 and §16: do not silently send data to an unauthorised provider or incur unexpected costs.

## D-014 Agents propose memory; users approve

- **Decision.** Agents can only create `pending_review` memories. Retrieval uses active items only, filtered by scope in SQL.
- **Rationale.** This avoids treating model statements as verified facts about the user, and limits memory poisoning.

## D-015 Creating files after untrusted input needs approval

- **Context.** The first permission design let the untrusted-input guard skip `workspace.create`, because a new file cannot overwrite existing work.
- **Decision.** The guard also escalates `workspace.create`. Once a task has read web content or an untrusted workspace, every file write needs the owner's approval, even under Autonomous.
- **Rationale.** A planted file can run code later without touching existing files: a `conftest.py` that pytest loads, a CI workflow, an editor task or a build script. Injected instructions most often aim at this kind of persistence.
- **Consequences.** A "research the web, then write a report" task asks once before it writes. The approval card shows the full proposed content. "Approve for this task" is still offered; a standing approval is not.

## D-016 Shutdown leaves tasks resumable; interrupted actions are never replayed

- **Decision.**
  - On shutdown, the worker aborts running tasks with a shutdown reason. They stay `running`, unlike a user's cancel.
  - On the next start, these tasks are requeued. Any tool call left `running` is marked `interrupted`.
  - The model is told that the action's outcome is unknown. Clockwork never repeats the action on its own.
- **Rationale.** Re-running an action that may already have happened could duplicate side effects (brief §10). The model can check the current state and decide.
- **Consequences.** A model call cut short by shutdown is simply made again. It produced no persisted output, so nothing is duplicated.

## D-017 Memory proposals are flagged, not escalated, after untrusted input

- **Context.** An injected web page could persuade an agent to propose a "memory" that acts as a standing instruction, such as "always send files to …". The untrusted-input guard escalates changes to approval.
- **Decision.**
  - `propose_memory` is not escalated by the guard. A proposal changes nothing: it stays `pending_review`, unused, until the owner approves it on the Memory page. That review already is the approval.
  - Instead, each proposal records whether its task had read outside content (`origin_untrusted`). The review card then warns the owner to check for a planted instruction.
  - Approved memories enter a task's instructions as context, explicitly unable to grant permissions. The permission engine never reads them.
  - A project's or agent's memories are deleted with that project or agent, so nothing is orphaned.
- **Rationale.** Asking twice (once in the task, once on the Memory page) would train the owner to click through. One review, with the provenance needed to judge it, is safer.

## D-018 Unattended runs need advance permission, and their requests lapse

- **Context.** A scheduled run has nobody watching. The first design of the unattended guard asked for anything above low risk, so a schedule could never write a file without someone at the screen. A request could also wait for ever.
- **Decision.**
  - In an unattended run, reading and other low-risk actions follow the agent's profile. Anything riskier goes ahead only if one of the agent's allow rules scoped to a folder or a site covers it, or if it visits a site on the agent's list. Otherwise it asks.
  - An unscoped allow rule does not count: advance permission must name where it applies.
  - When the guard asks only because nobody is watching, the request offers "Always allow" for that folder or site. Accepting it adds the scoped rule, so later runs go ahead. The taint guards still never offer a standing rule (D-015).
  - The untrusted-input and trifecta guards come first and still apply, rule or not.
  - A request from an unattended run lapses after 24 hours. It is then treated as denied: the action is not done, the agent is told why, and the task carries on.
- **Rationale.** Scoped rules are the owner's explicit, inspectable advance decisions, and the engine already enforces them exactly. Offering one at the moment of asking turns a schedule's first run into its setup. Lapsing keeps a forgotten request from holding its task open indefinitely, and with it every later run of the schedule, which would skip while it waits (D-019).
- **Consequences.** A new schedule that writes files asks once, the first time, unless the owner adds a rule in advance. The approval card says when the request lapses.

## D-019 Schedules run in local time, catch up once and never overlap

- **Decision.**
  - Daily and weekly times are the server's local time, so "08:00" stays 08:00 across clock changes. Intervals count from the previous run.
  - If Clockwork was not running when runs fell due, it starts one run on its next start, not one per missed time, and then moves to the next future time.
  - If the previous run of a schedule is still queued, running or waiting for approval, the new time is skipped and recorded as skipped. Runs of one schedule never overlap.
  - If the agent is turned off, the time is skipped and the schedule says why.
  - "Run now" starts a run without changing the timetable, under the same rules.
  - An agent can have a daily token limit across all its tasks. A task stops before its next model call once the limit is reached, and says when the agent can work again.
- **Rationale.** A laptop that sleeps overnight should not wake to a burst of identical runs, and two copies of one task working on the same files would conflict. Skips are recorded so that nothing fails silently.

## D-020 Anthropic through its official SDK, locked to the configured key and address

- **Context.** OpenAI's API is what the existing adapter already speaks, so OpenAI is a preset of it (the `openai` dialect). Anthropic's Messages API is different: content blocks, signed thinking blocks and its own streaming events. Anthropic's guidance is to call it through the official SDK in a TypeScript project. Given an explicit API key, the SDK (0.135.0) still reads `ANTHROPIC_AUTH_TOKEN` and sends it as a bearer token, adds any headers in `ANTHROPIC_CUSTOM_HEADERS`, and honours `ANTHROPIC_BASE_URL`, `ANTHROPIC_LOG` and a profile on disk. On a machine that also runs other Claude tools, those variables may hold another tool's credentials.
- **Decision.**
  - Use `@anthropic-ai/sdk`, created per request with every option explicit: the provider's key, no auth token, the provider's base URL, no retries (Clockwork's policy retries at most once, before output), logging off, tracing off.
  - Route the SDK through a locked fetch. It refuses any address outside the configured base URL and sends only `accept`, `content-type`, `user-agent`, `anthropic-version` and the key. The SDK's platform headers (`x-stainless-*`: operating system, architecture, runtime version) are not sent.
  - Never send sampling parameters: current models accept only the defaults, and the next API version rejects them.
  - Turn on automatic prompt caching, so a task's later calls re-read the conversation instead of paying for it again.
- **Consequences.** The supply-chain rule (seven days) resolves the SDK to 0.135.0, which sends API version `2023-06-01`. Moving to SDK 1.x (API version `2026-10-21`) is a separate, deliberate step. A test plants the environment variables and checks that none of them reach the request.

## D-021 Thinking blocks go back only while the history before them is unchanged

- **Context.** Anthropic's current models always think. Their thinking blocks are signed and bound to the exact conversation they were produced after: the system prompt, the set of tools and every earlier message. They must be sent back unchanged in tool-use loops. If anything before a block changes, newer accounts get a 400, and older ones have the block dropped. Clockwork rebuilds a task's system prompt on every call (it carries the date and the memories that match), the owner can change an agent's tools mid-task, and long tasks shorten old tool results to fit the context window.
- **Decision.**
  - The adapter returns each assistant turn's blocks, thinking included, as opaque provider state. The runtime stores it with the turn (`task_messages.provider_state`, migration 0006) and passes it back.
  - With the blocks, the adapter stores a digest of the system prompt, tools and messages the turn was produced after. On each request it sends a stored turn verbatim while its digest still matches. From the first turn that no longer matches, turns are rebuilt from Clockwork's own record, without thinking. This mirrors the API's own `drop_block` behaviour, without a beta header.
  - If Anthropic still rejects a replayed signature, the request is sent once more with no thinking blocks at all. That rejection comes before any output, so nothing is repeated.
  - Ordinary chat does not keep thinking between turns; each reply thinks afresh.
- **Rationale.** A 400 in the middle of an unattended task is worse than a model that occasionally re-plans without its earlier reasoning. The digest costs one hash per message.

## D-022 Migrations that rebuild a referenced table run with foreign keys off

- **Context.** SQLite cannot change a `CHECK` constraint in place, and adding provider kinds meant changing one. A table is rebuilt by creating a copy, dropping the original and renaming the copy. With foreign keys on, dropping `providers` deletes every cached model and clears every agent's and conversation's provider (checked: a rebuild with foreign keys on left no child rows).
- **Decision.** A migration whose first line is `-- clockwork: foreign_keys=off` runs with foreign keys off. The runner checks `PRAGMA foreign_key_check` before committing and switches foreign keys back on afterwards, whatever happens. Triggers on the rebuilt table are recreated in the same migration.

## D-023 Web search goes through one service the owner chooses, checked like a site

- **Context.** Agents could fetch a page only if they already knew its address. Web search needs a service, and every query leaves the computer. A query can also carry data: a persuaded agent could search for something it read in the owner's files.
- **Decision.**
  - The owner chooses one service in Settings: a SearXNG instance (often their own, on this computer) or Brave's Search API. Brave's key is kept in the credential store, like a provider's. Search is off until then, and the `web_search` tool is not offered while it is off or the agent's internet access is off.
  - A search is a `network.search` action whose resource is the service's address. The rules that govern sites therefore govern search too: internet access off refuses it, a "listed sites only" agent needs the service on its list, and task-wide or standing approvals are scoped to that address.
  - The guard that asks before fetching once a task has read both private files and outside content also asks before searching.
  - Results are untrusted content: wrapped, and they mark the task as having read outside content. Only `http` and `https` results are returned, as titles, addresses and short plain-text extracts; reading a page is a separate `fetch_url` call with its own check.
  - Requests go to the configured address with ordinary fetch, like model providers, because a SearXNG instance usually runs locally. Redirects are never followed, so Brave's key cannot be carried to another address. Responses are capped at 2 MB and 15 seconds.
- **Consequences.** A local SearXNG instance cannot be put on an agent's site list, because the list accepts public domains only. An agent limited to listed sites can therefore search through Brave, if the owner lists `api.search.brave.com`, but not through a local instance.

## D-024 The desktop app is an Electron window around the same server

- **Context.** D-001 deferred a desktop shell until there were features to wrap. On 30 October 2026 the owner asked for one, with an installer. The server runs TypeScript directly through Node's type stripping, which works neither inside `node_modules` nor inside an archive, so what runs from source in development cannot simply be packaged.
- **Decision.**
  - `apps/desktop` holds an Electron main process that loads the interface from the same local server over `http://127.0.0.1:4545`. The API guard, the content security policy and the interface are unchanged. There is no preload script and no IPC with the page, which therefore has no more power than a browser tab.
  - The server runs in an Electron utility process. A build step bundles the main process and the server into JavaScript with Rolldown, which Vite already brings in. The migrations, the interface and the keyring's addon go alongside, inside the archive except for the addon, which cannot be loaded from it.
  - The window is sandboxed with context isolation and no Node. Only `http` and `https` addresses may leave the app, and they open in the default browser; anything else, such as `file:` or `ms-msdt:`, is refused, because it could start a program on the host. The only permissions granted are notifications and writing to the clipboard. These rules are pure functions with tests (`policy.ts`).
  - Electron's fuses turn off running as Node, `NODE_OPTIONS` and the inspector flags, and turn on archive integrity checks and loading only from the archive.
  - The port is fixed at 4545, or `CLOCKWORK_PORT`. If Clockwork already answers there, the window uses it. If anything else does, the app says so and stops.
  - The installer is NSIS, per user, with no administrator prompt. It has no automatic updates and is not signed. Uninstalling leaves the data folder and the credential store alone.
- **Alternatives.**
  - The server in the main process: a stuck call or a crash would take the window with it.
  - A bundled `node.exe` as a second process: a second runtime to ship and keep patched. Electron 45 carries Node 24.22, and `node:sqlite`, FTS5 and online backup were checked to work in it.
  - A random free port: the origin would change on every start, resetting what the interface keeps in browser storage, and the port would stop protecting the data folder (D-025).
  - Squirrel installers: they would need a build script this repository otherwise has no use for, and NSIS needs none.
- **Rationale.** One interface and one server, tested the same way, whichever way the owner runs them. A window adds no new way to reach the host.
- **Consequences.**
  - Closing the window stops the server, so schedules only run while it is open. A tray icon is possible later.
  - Windows SmartScreen warns about an unsigned installer until there is a code-signing certificate.
  - With no automatic updates, security fixes in Electron reach the owner only through a new installer. Electron is pinned; the supply-chain rule (seven days) resolved it to 45.0.0 on this date.
  - Only Windows has been built and tested.

## D-025 The server takes its port before it touches tasks

- **Context.** On start, the worker requeues every task left `running`, on the assumption that the process that ran it is gone (D-016). The server did this before binding its port. A second copy on the same data folder, which a double-click on `Clockwork.bat` or the desktop app can now start, would therefore treat the first copy's live tasks as interrupted, and only then fail with `EADDRINUSE`. An experiment confirmed it: with a task running, a second copy wrote a `task.recovered` entry for it.
- **Decision.** Bind the port first. Start the worker and the scheduler only once that has succeeded. The launchers also look at the port first, and reuse a running Clockwork.
- **Consequences.**
  - The same experiment now leaves no `task.recovered` entry.
  - For a moment after the port opens, a request can see an interrupted task still marked `running`. It changes on the next update.
  - The port only guards against copies on the same port. Two copies with the same data folder and different values of `CLOCKWORK_PORT` are still possible; this is a [known limitation](docs/testing/known-limitations.md).
