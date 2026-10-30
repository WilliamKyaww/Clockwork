# Security review

**Reviewed:** 27 October 2026, after Milestone 2, and again for the OpenAI and Anthropic providers (Milestone 5, §5), by Claude Opus 5.5 (`claude-opus-5-5`), who also wrote the code. A self-review is not an independent review; one is planned before release (Phase 08).

**Scope:** the server (`apps/server`), the interface's handling of untrusted content, and the build configuration. The threats are listed in the [threat model](threat-model.md).

## 1. Credentials

The brief's rules, and how each is met:

| Rule | How it is met | Evidence |
| --- | --- | --- |
| Never hard-coded | No keys in source; tests use obvious fake keys and an in-memory store | `secrets/`, `test/helpers/context.ts` |
| Never committed | `.env` and `.env.*` are ignored; keys are not stored in files the app writes | `.gitignore` |
| Never in frontend bundles | The interface sends a key once, when it is entered; the API never returns it (only "configured", where from, and a masked form) | `ProviderSecrets.status`, `providers.test.ts` asserts the key is absent from responses |
| Never in ordinary logs | pino redaction paths for headers and key-like fields, plus a pattern redactor for audit details | `observability/redact.ts`, `redact.test.ts` |
| Never in agent prompts | Keys are read from the store only when a request is made, and travel only in the `Authorization` header (Anthropic: `x-api-key`). Prompts are built from agent, project and task text only. | `providers/openai-compatible/adapter.ts`, `providers/anthropic/adapter.ts`, `runtime/prompt.ts` |
| Appropriate secret storage | The operating system's credential store through `@napi-rs/keyring`, with an environment-variable overlay for headless use. It was used on Windows (Credential Manager) during development; macOS Keychain and Linux Secret Service are supported by the library but not tried. | `secrets/secret-store.ts`, [D-006](../../DECISIONS.md#d-006-secrets-in-the-os-credential-store) |
| Redacted from diagnostics | Status and diagnostics report only whether a key is configured | `api/routes/system.ts` |
| Sent only to the configured provider | A provider's key goes only to that provider's base URL. The Anthropic SDK is locked to the base URL, the configured key and five headers, so environment variables meant for other tools cannot add a credential or redirect a request (§5). The agents' web tool uses a separate client that never sends credentials. | `providers/service.ts` (`resolve`), `providers/anthropic/adapter.ts` (`lockedFetch`), `tools/net-guard.ts` |

The secret-access category is denied by the safety floor, and secret-like files are protected paths: `.env` files, keys and keystores, `.ssh/`, `.aws/`, `.npmrc` and others ([autonomy and permissions](../PRD/autonomy-and-permissions.md) §6). Agents can neither open nor change them, under any profile (integration test: "blocks protected files even for an Autonomous agent").

## 2. Local API

| Control | Evidence |
| --- | --- |
| Binds loopback only; non-loopback hosts refused at start-up | `config/config.ts`, `config.test.ts` |
| `Host` allow-list (DNS rebinding) | `api/security.ts`, `api-guard.test.ts` |
| `Origin` and `Sec-Fetch-Site` checks (cross-site requests, other localhost ports) | `api-guard.test.ts` |
| JSON required on POST, PUT and PATCH, which blocks HTML form posts | `api-guard.test.ts` |
| No CORS headers; preflights unanswered | `api-guard.test.ts` |
| Content security policy: no remote scripts, fonts or connections; no framing | `api/security.ts` |
| Errors do not leak stack traces or internals | `api/errors.ts`, `api-guard.test.ts` |

There is no authentication. That is acceptable only because the server never listens beyond loopback. Remote access needs authentication and TLS first (Phase 07).

## 3. Agent actions

| Control | Evidence |
| --- | --- |
| Every tool call is evaluated by a pure, deterministic engine; model text is never an input | `permissions/engine.ts`, 28 unit tests |
| The engine decides on what the tool resolved (the real path, the host), not on what the model asked for | `tools/types.ts` (`prepare`), `runtime/runtime.ts` |
| Tools enforce their own boundaries as well: workspace containment and the SSRF guard | `tools/workspace-paths.ts`, `tools/net-guard.ts`, security tests |
| After untrusted input, every change needs approval, including new files ([D-015](../../DECISIONS.md#d-015-creating-files-after-untrusted-input-needs-approval)); with private data, fetching does too | engine tests; "prompt-injection guard" integration test |
| Standing approvals ("always allow") are offered only where the scope can be enforced (a folder prefix or a host), and never for a guard escalation | engine tests; approvals integration tests |
| An approved action is re-prepared before it runs; if its category changed, it is not carried out | `runtime/runtime.ts` |
| Redirects are followed only within the approved host | `net-guard.test.ts` |
| Untrusted content is wrapped and labelled; nested wrapper tags are neutralised. This is a soft defence: the engine is the hard one. | `runtime/prompt.ts` |
| No host shell; no command execution at all | absence of any such tool ([D-009](../../DECISIONS.md#d-009-no-host-shell-sandbox-only-command-execution)) |
| Interrupted actions are never replayed | "resumes an interrupted task" integration test |
| Memory is read only within the task's own scopes; tools get access already bound to them | `memory/service.ts`, "keeps memories inside their project and agent" test |
| Agent memory proposals do nothing until approved, and are flagged if the task had read outside content ([D-017](../../DECISIONS.md#d-017-memory-proposals-are-flagged-not-escalated-after-untrusted-input)) | `memory.test.ts` |
| Search text is reduced to quoted words, so it cannot carry FTS query syntax | `memory/query.ts`, `query.test.ts`, "treats search text as words" test |
| Budgets stop runaway tasks | "stops at the model-call budget" integration test |

## 4. Findings during Milestone 2

| # | Finding | Severity | Status |
| --- | --- | --- | --- |
| F1 | The web tool followed redirects to any public host, so an allowed site could send an agent to a site it was never approved for. That bypassed allow-lists and Supervised per-site approval. | High | Fixed: same-host redirects only, with a test |
| F2 | After reading web content, an agent under Autonomous could create new files without approval. A planted file (a test configuration, a CI workflow) can run code later. | Medium | Fixed: [D-015](../../DECISIONS.md#d-015-creating-files-after-untrusted-input-needs-approval), with a test |
| F3 | IP-literal URLs skipped the connect-time address check. | High | Fixed in Milestone 1: literals are checked before every hop, with tests |
| F4 | When a provider was deleted, agents and conversations kept its model ID, which was then sent to the default provider. | Low (correctness) | Fixed: migration 0003, with a test |
| F5 | A small font was inlined as a `data:` URI and blocked by the content security policy. The policy held, but the font failed to load. | Low (availability) | Fixed: asset inlining is off |
| F6 | A failed call with no usage was counted and labelled as estimated, though nothing was estimated (transparency, not security) | Low | Fixed, with a test |

## 5. Milestone 5: OpenAI, Anthropic and web search

| # | Finding | Severity | Status |
| --- | --- | --- | --- |
| F7 | Anthropic's SDK, even when given an explicit API key, also sent `ANTHROPIC_AUTH_TOKEN` from the environment as a bearer token and added every header in `ANTHROPIC_CUSTOM_HEADERS`. It honours `ANTHROPIC_BASE_URL` when no address is passed. On a machine that also runs other Claude tools, those variables can hold another tool's credentials. Observed directly with a recording fetch. | High | Fixed before release: every option is explicit, and a locked fetch sends only the configured key and five headers to the configured address ([D-020](../../DECISIONS.md#d-020-anthropic-through-its-official-sdk-locked-to-the-configured-key-and-address)). A test plants the variables and checks the request. |
| F8 | The SDK also describes the machine in `x-stainless-*` headers (operating system, architecture, runtime version). | Low (privacy) | Not sent |
| F9 | Thinking blocks are stored in the database, in `task_messages.provider_state`. Under the default display they hold no text, only a signature. | Low | Accepted: they are part of the task's record, like the rest of its conversation |

| F10 | Web search sends Brave's key in a header. A redirect followed by `fetch` would carry that header to the new address. | Medium | Fixed before release: search requests never follow redirects ([D-023](../../DECISIONS.md#d-023-web-search-goes-through-one-service-the-owner-chooses-checked-like-a-site)), with a test |
| F11 | Search queries are written by the model, so a persuaded agent could put what it read into one. | Medium | Mitigated: searching asks first once a task has read both private files and outside content, and results are untrusted content, like web pages |

The new dependency, `@anthropic-ai/sdk`, brings three packages of its own (`@opentelemetry/api`, `standardwebhooks`, `json-schema-to-ts`) and no install scripts. Tracing is turned off on the client, so nothing is exported even if a tracer is registered.

What leaves the computer: with OpenAI or Anthropic connected, conversations, task objectives and anything an agent reads for a task are sent to that company, as with any provider. The add-provider form says so, and that requests are billed to the owner's account.

## 6. Open risks

- **No encryption at rest.** The database holds conversations, task records and file excerpts in plain SQLite, so it relies on the operating system account and disk encryption ([threat model](threat-model.md) §4). Backups are copies of it, with the same protection and no API keys, kept in the data folder until the owner deletes them.
- **Write race.** `write_file` re-checks the real path of the destination folder just before writing, then renames a temporary file into place. Another process acting as the same user could still swap a folder for a link in the instant between the two. Local malware running as the user is out of scope (T17).
- **Injection within permitted actions.** A persuaded agent can still do anything its profile allows, such as writing misleading text into a file it may write. Review of the run line and approval previews is the defence.
- **Approved memories are trusted context.** Once the owner approves a memory, it enters every relevant task's instructions. A memory approved without care can steer later tasks, but never their permissions.
- **Inline styles are allowed** by the content security policy (`style-src 'unsafe-inline'`), for computed colours. Scripts are not.
- **Upstream providers** chosen by FreeLLMAPI may log prompts. Clockwork shows which upstream served each reply but cannot control its retention.
- **The audit log** is written and has an API, but no screen yet, so it is easy to overlook.
- **`node:sqlite` is experimental** in Node 24; its API may change.

## 7. Not reviewed

The keyring library's own security, FreeLLMAPI itself, Anthropic's SDK beyond its options and requests, and the browser's handling of the SSE stream. No penetration test, no fuzzing of the path parser beyond the table-driven cases, and no review by a second person.

## 8. Desktop app (30 October 2026)

The desktop app adds a window, not a new way in: the page talks to the same guarded API, with the same content security policy. Reviewed by Claude Opus 5.5 while building it, not independently. See [D-024](../../DECISIONS.md#d-024-the-desktop-app-is-an-electron-window-around-the-same-server) and threat T19.

| Concern | How it is met | Evidence |
| --- | --- | --- |
| The page reaching Node | Sandbox, context isolation, no Node integration, no preload, no IPC | The smoke test finds neither `require` nor `process` in the page |
| A link starting a program on the host | Only `http` and `https` leave the app; `file:`, `ms-msdt:`, `search-ms:` and custom schemes are refused | `policy.test.ts`; the smoke test tries a new window and navigation in the real app |
| The page gaining device access | Only notifications and writing to the clipboard, and only for the app's own origin | `policy.test.ts`; the smoke test queries the real app |
| The packaged app being repurposed | Fuses off: running as Node, `NODE_OPTIONS`, inspector flags. Fuses on: archive integrity, loading only from the archive | Read back from the built `Clockwork.exe` |
| Listening beyond this computer | The app forces `CLOCKWORK_HOST` to `127.0.0.1` | `server.ts`; the server refuses anything but loopback in any case |
| Install scripts | None were added. `electron-winstaller`'s is explicitly refused. | `pnpm-workspace.yaml` |

Open points:

- **The installer and app are not signed,** so nothing outside the archive's own integrity check tells the owner a copy is genuine.
- **`--remote-debugging-port` still works on the packaged app.** The smoke test relies on it. Only someone who can already start programs as the owner can pass it, and they could reach the local API and the database anyway (T17).
- **Links can look like something they are not:** `https://example.com@other.example` opens in the browser as a browser would open it, with no warning from Clockwork.
- **Electron's security fixes arrive only with a new installer,** because there are no automatic updates.
