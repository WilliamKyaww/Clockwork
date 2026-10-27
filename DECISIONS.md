# Architectural decisions

This is a register of significant decisions. Longer explanations live in [docs/PRD](docs/PRD/README.md) and [docs/research](docs/research/README.md). To revise a decision, add a new entry that supersedes the old one. Do not edit history.

| ID | Date | Decision | Status |
| --- | --- | --- | --- |
| [D-001](#d-001-local-first-web-application-with-a-deferred-desktop-shell) | 2026-10-26 | Local-first web application; desktop shell deferred | Accepted |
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
