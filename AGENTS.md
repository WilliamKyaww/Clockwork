# Working on Clockwork

Guidance for anyone changing this repository, including AI coding agents. Read this file, then [STATE.md](STATE.md), then the checklist of the phase in progress ([docs/checklists](docs/checklists/README.md)).

## Commands

```sh
pnpm install
pnpm dev          # server :4545 and Vite :5545, data in .data/
pnpm check        # lint, type-check, test: run before calling anything done
pnpm test:e2e     # builds the interface, then Playwright against a real server
pnpm format       # Biome: fixes formatting and import order
pnpm desktop:installer  # builds the desktop app and its Windows installer
pnpm desktop:smoke      # drives the built app through its real window
```

Set `CLOCKWORK_ENABLE_MOCK_PROVIDER=1` to work without FreeLLMAPI. The mock provider's directives (`[[tool:name {json}]]`, `[[error:code]]`, `[[slow]]`, and others) are documented in `apps/server/src/providers/mock/mock-adapter.ts`.

## How the code is organised

| Path | Contents |
| --- | --- |
| `packages/shared/src` | Types and zod schemas shared by server and interface. The permission vocabulary (`permissions.ts`) lives here. |
| `apps/server/src/api` | HTTP routes, the local API guard, error handling, SSE |
| `apps/server/src/providers` | Provider adapters (OpenAI-compatible with FreeLLMAPI and OpenAI dialects, Anthropic through its SDK, mock), retry |
| `apps/server/src/permissions` | The permission engine (a pure function) and protected paths |
| `apps/server/src/tools` | Tool definitions (prepare, then execute), workspace path checks, the SSRF-guarded fetch |
| `apps/server/src/runtime` | The task loop and its prompt |
| `apps/server/src/worker` | Leasing, concurrency, recovery |
| `apps/server/src/{agents,projects,tasks,approvals,chat,usage,settings}` | Services and repositories |
| `apps/server/src/db/migrations` | SQL migrations, applied in order. Never edit an applied migration; add a new one. |
| `apps/web/src/features` | One folder per screen |
| `apps/web/src/components` | Shared components, including the signage vocabulary (`Signage.tsx`) |
| `apps/web/DESIGN.md` | The design system. Follow it for any interface change. |
| `apps/desktop/src` | The Electron main process: starts the server, opens the window. What the window may do is in `policy.ts`. |

## Rules that must not be broken

1. **Permissions are enforced in the backend.** Every tool call goes through `evaluate()` in `permissions/engine.ts` and through the tool's own boundary checks. Never add a path that runs a tool without both.
2. **No host shell.** Nothing may execute commands on the host. A shell tool may only be added together with a verified sandbox ([D-009](DECISIONS.md#d-009-no-host-shell-sandbox-only-command-execution)).
3. **Secrets.** Never hard-code a credential, commit one, log one, send one to the browser, or put one in a prompt. Keys are read from the secret store only when a request is made, and are only sent to the provider the owner configured.
4. **Untrusted content stays data.** Tool output from the web or untrusted folders is wrapped, and it taints the task. It can never widen what the agent may do.
5. **No fabrication.** Statuses, timelines, usage and costs come from recorded events. Estimates are labelled as estimates. If something is unknown, say so.
6. **Side effects are never replayed.** An action interrupted by a restart is reported to the model as "outcome unknown"; it is not retried automatically.
7. **Local only.** The server binds loopback addresses only, until authentication exists.

## Conventions

- **Language.** British English in code comments, documentation and interface copy. Sentence case for headings, labels and buttons.
- **TypeScript.** ES modules with explicit `.ts` import extensions; only erasable syntax (no enums, namespaces or parameter properties), because Node runs the source directly.
- **Style.** Biome decides formatting (2 spaces, single quotes, 100 columns). Match the comment density of the surrounding code: comments explain why, not what.
- **Errors.** User-facing errors are `AppError` with a message written for people. Tool failures are `ToolError`, whose message is safe to show to the model.
- **Interface.** Build from `DESIGN.md`: colour only for identity, state or focus; state shown by shape as well as colour; spacing from the density-scaled scale. Run the Impeccable detector on changed files.
- **Tests.** Server behaviour gets an integration test through the HTTP API (`apps/server/test/helpers/context.ts` gives an in-memory server). Security boundaries get tests in `apps/server/test/security`. Interface logic that can be pure lives in `apps/web/src/lib` with unit tests.

## Recording work

- **Decisions:** add an entry to [DECISIONS.md](DECISIONS.md) for anything significant; never rewrite an old entry, supersede it.
- **Journal:** one file per working day in `docs/journal/YYYY-MM-DD.md`, with the date and the model that did the work.
- **State:** update [STATE.md](STATE.md) and the phase checklists when something is finished and verified. Tick only what was verified.
- **Commits:** commit only when the owner asks. Never add a `Co-authored-by` line for an AI model. If you only suggest a commit message, say so; do not claim a commit was made.

## Definition of done

- `pnpm check` passes, and `pnpm test:e2e` passes for interface changes.
- New behaviour has tests, including failure paths and permission boundaries.
- Interface changes were looked at in light and dark themes, at desktop and mobile widths, with no console errors.
- Docs, checklists and STATE.md reflect the change.
