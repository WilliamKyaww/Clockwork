# Test guide

How to run Clockwork's tests and how to write new ones. Why the tests are shaped this way is in the [testing strategy](../PRD/testing-strategy.md).

## Running tests

| Command | Runs | Needs |
| --- | --- | --- |
| `pnpm test` | Unit and integration tests for every package (Vitest projects) | Nothing |
| `pnpm exec vitest run --project server` | Server tests only | Nothing |
| `pnpm exec vitest run --project web` | Interface unit tests only | Nothing |
| `pnpm test:e2e` | Builds the interface, starts a real server on port 4547 with the mock provider and a fresh temporary data folder, and runs the Playwright tests in Chromium | Playwright's Chromium (`pnpm exec playwright install chromium`) |
| `pnpm check` | Lint, type-check, then `pnpm test` | Nothing |

None of them need a FreeLLMAPI key, the network or the credential store.

## Where tests live

| Folder | What goes there |
| --- | --- |
| `apps/server/src/**/*.test.ts` | Unit tests beside the code: the permission engine, the state machine, retry, redaction, the FreeLLMAPI adapter against fixtures |
| `apps/server/test/integration` | Behaviour through the HTTP API: chat, providers, events over real HTTP, static files, agents, tasks and approvals |
| `apps/server/test/security` | Boundaries: the local API guard, workspace paths, the SSRF guard |
| `apps/server/test/fixtures` | Recorded FreeLLMAPI responses |
| `apps/web/src/lib/*.test.ts` | Pure interface logic: formatting, message reconciliation, the run-line builder, the diff parser |
| `e2e/*.spec.ts` | Whole flows in the browser |

## The test server

`apps/server/test/helpers/context.ts` creates a complete Clockwork with an in-memory database, an in-memory secret store, the mock provider (no streaming delay) and, by default, a running worker:

```ts
const h = await createHarness();
const response = await h.app.inject({ method: 'POST', url: '/api/agents', headers: h.headers, payload: { name: 'Scribe' } });
await h.ctx.worker.idle(); // wait for running tasks
await h.close();
```

Options: `guardedFetch` (replace the web tool's network with a fake), `fetch` (replace the provider's network), `databasePath` (a file, for restart tests), `worker: false` (to set up a state by hand, such as a crash), and `mockChunkDelayMs`.

`h.headers` carries the `Host` and content type a same-origin browser request would; the API guard rejects requests without them.

## Driving the mock provider

The mock provider reads directives from the latest user message (for tasks, the objective). They are documented in `apps/server/src/providers/mock/mock-adapter.ts`:

| Directive | Effect |
| --- | --- |
| `[[tool:write_file {"path":"a.md","content":"x"}]]` | Calls that tool. Several directives are called one per turn, in order. |
| `[[error:auth]]` | Fails before streaming with that provider error code (`rate_limited` is retried once) |
| `[[error-mid]]` | Fails part-way through the stream |
| `[[slow]]` | Streams slowly, which is useful for testing Stop and shutdown |
| `[[no-usage]]`, `[[usage:estimated]]` | No usage reported, or usage flagged as an estimate |

The directive's JSON must be on one line; use `\n` escapes for newlines. In tests, build directives with `JSON.stringify` (see the `tool()` helper in `tasks.test.ts`).

## Writing tests for new work

- **A new tool:** test `prepare` (validation, resource resolution, the category chosen), `execute`, and its boundary (a security test for anything that touches the file system or network). Add an integration test where an agent uses it under a profile that asks, and one where the safety floor or a guard refuses it.
- **A new permission rule:** add engine unit tests for the allow, ask and deny cases and their reasons, and for what grants and rules can and cannot override.
- **A new screen or flow:** pure logic in `apps/web/src/lib` with unit tests; the flow in an end-to-end test using accessible locators (roles and labels, not CSS classes).
- **A bug:** first a failing test that reproduces it.

## Design checks

Interface changes are also checked by eye:

- `node scripts/capture-ui.ts` (chat, overview, usage, settings) and `node scripts/capture-tasks-ui.ts` (agents, projects, tasks, approvals, with seeded data) save screenshots to `apps/web/.impeccable/review/` (ignored by git). Both expect a fresh server with the mock provider on port 4546; the second also reports browser console errors.
- The Impeccable detector checks the source for design anti-patterns: `~/.claude/skills/impeccable/scripts/impeccable detect apps/web/src`.

## Known gaps

No automated accessibility audit, no screen-reader testing, no live FreeLLMAPI test, and no load testing. See [known limitations](known-limitations.md).
