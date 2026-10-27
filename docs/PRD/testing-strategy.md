# Testing strategy

How Clockwork is tested, and which tests cover which requirement. How to run and write tests is in the [test guide](../testing/test-strategy.md).

## Principles

1. **No credentials needed.** The whole suite runs against a deterministic mock provider and recorded FreeLLMAPI responses (R17).
2. **Test behaviour through the API.** Server features are tested by HTTP requests to an in-memory server, the way the interface uses them, rather than by calling internals.
3. **Boundaries get their own tests.** Anything that keeps an agent in bounds (paths, the network, the local API, the permission engine) has dedicated, table-driven tests, including attempts to get around it.
4. **Failure paths count.** Denials, budgets, cancellation, provider errors, restarts and interrupted actions are tested as deliberately as success.
5. **The interface is checked twice.** Pure interface logic has unit tests; whole flows run end to end in a real browser against the real server. Design is checked with screenshots and the design detector.
6. **Nothing is mocked that is being tested.** Integration tests use the real database (in memory), the real permission engine and the real tools on real temporary folders.

## Requirement coverage

| Requirement | Covered by |
| --- | --- |
| R2 local only, API guard | `test/security/api-guard.test.ts`, `src/config/config.test.ts` |
| R3, R4 providers and models | `test/integration/providers.test.ts`, `src/providers/openai-compatible/adapter.test.ts` |
| R5, R6 streaming chat, persistence, interruption | `test/integration/chat.test.ts`, `test/integration/events.test.ts`, `e2e/chat.spec.ts` |
| R7 agents | `test/integration/tasks.test.ts` (agents API), `e2e/agent-tasks.spec.ts` |
| R8, R13 runtime, budgets, cancellation, retry, recovery | `test/integration/tasks.test.ts`, `src/tasks/state-machine.test.ts` |
| R9 tools | `test/security/workspace-paths.test.ts`, `test/security/net-guard.test.ts`, `src/tools/html-text.test.ts`, `test/integration/tasks.test.ts` |
| R10, R11 profiles and enforcement | `src/permissions/engine.test.ts`, `test/integration/tasks.test.ts` (safety boundaries) |
| R12 approvals | `test/integration/tasks.test.ts` (approvals), `e2e/agent-tasks.spec.ts` |
| R14 project isolation | `test/integration/tasks.test.ts` ("keeps a task inside its own project's folders"), `test/integration/memory.test.ts` ("keeps memories inside their project and agent") |
| R15 memory | `test/integration/memory.test.ts`, `src/memory/query.test.ts`, `src/runtime/prompt.test.ts`, `e2e/memory.spec.ts` |
| R16 usage and provenance | `test/integration/chat.test.ts`, `test/integration/tasks.test.ts`, `src/lib/format.test.ts` (web) |
| N1 secrets | `src/secrets/provider-secrets.test.ts`, `src/observability/redact.test.ts`, `test/integration/providers.test.ts` |
| N2 durability | `src/db/database.test.ts`, `test/integration/tasks.test.ts` (restarts) |
| N4 accessibility | `e2e/chat.spec.ts` (titles and headings); manual checks; an automated audit is planned |

Paths under `src/` and `test/` are in `apps/server` unless marked "web" (`apps/web`).
