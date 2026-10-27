# Architecture research

This document evaluates technology options against Clockwork's constraints and records the verified facts about FreeLLMAPI. The final choices are recorded in [DECISIONS.md](../../DECISIONS.md) and [tech-stack.md](../PRD/tech-stack.md).

## 1. Constraints from the baseline assessment

These were observed on the development machine on 2026-10-26.

| Item | Finding |
| --- | --- |
| Repository | New and empty: no commits, remote `WilliamKyaww/Clockwork`. No existing architecture to preserve. |
| OS | Windows 11 (build 26300) |
| Node.js | 24.14.0 |
| pnpm | 12.14.0 |
| Python | 3.14.3 and 3.13, with `uv` 0.10.6 available |
| Docker | Docker Desktop 29.6 is installed, but the daemon was **not running**. Container sandboxing cannot be verified on this machine yet. |
| `node:sqlite` | Works: SQLite 3.51.2 with FTS5, JSON functions, `STRICT` tables and an online `backup()` API. Emits an `ExperimentalWarning`. |
| FreeLLMAPI | Not running locally (`localhost:3001` unreachable). Live-provider tests are not possible in this session. |
| Missing tools | GitHub CLI (`gh`), Rust toolchain |

## 2. Options evaluated

### 2.1 Application shape

| Option | Pros | Cons | Verdict |
| --- | --- | --- | --- |
| Electron desktop app from day one | Native desktop feel; OS integration | Packaging, auto-update and code-signing effort before any feature works; slower iteration and testing | Deferred |
| Tauri | Small binaries | Requires Rust, which is not installed; a second language | Rejected for now |
| **Local web app: Node server and React SPA on `127.0.0.1`** | Fastest to build and test; Playwright can drive it; the same server can later run remotely or inside an Electron shell | Needs a browser tab; must defend against cross-site requests to localhost | **Chosen** |

Running the backend as a local HTTP server also gives a clean path to the brief's later goals: remote execution (the server moves to a host) and a desktop shell (Electron loads the same UI). The localhost attack surface must be closed explicitly. The OpenClaw one-click RCE (CVE-2026-25253) attacked a localhost-bound service through the victim's browser [S63]. See [security-research.md](security-research.md).

### 2.2 Backend language

| Option | Pros | Cons | Verdict |
| --- | --- | --- | --- |
| Python and FastAPI | Mature; rich AI libraries | Two toolchains; types not shared with the frontend; awkward to package as a desktop sidecar; the provider is HTTP anyway, so Python's AI libraries add little | Rejected |
| **TypeScript on Node 24** | One language and toolchain; zod schemas shared with the UI; official MCP TypeScript SDK; Playwright; Electron-compatible; Node 24 runs `.ts` files directly through type stripping | Smaller ML ecosystem, which is not needed for an API-based design | **Chosen** |

### 2.3 Database and retrieval

| Option | Pros | Cons | Verdict |
| --- | --- | --- | --- |
| PostgreSQL and pgvector | Powerful; vector search | Needs a running server or Docker (not running here); heavy for a single-user local app | Later, for a remote deployment |
| `better-sqlite3` | Mature, fast | Native module that needs prebuilt binaries or a build toolchain; pnpm blocks install scripts by default | Rejected |
| **`node:sqlite`** | Built in, no native install, synchronous API; FTS5, JSON and backup verified | Marked experimental | **Chosen**, behind a thin `Database` wrapper so swapping to `better-sqlite3` takes one file |
| ORM (Drizzle, Kysely) | Typed queries | Adds an abstraction; `node:sqlite` support uncertain | Rejected: plain SQL in repository modules with typed row mappers |

Semantic retrieval can be added later. FreeLLMAPI exposes `/v1/embeddings` [S2]. The vectors would be stored in SQLite and scored in process, which is adequate for a single user's memory, before any move to a dedicated vector store.

### 2.4 HTTP server and streaming

- **Fastify 5** is chosen.
  - It is mature, with good TypeScript support.
  - It includes built-in pino logging with path-based **redaction**.
  - `inject()` allows in-process integration tests.
  - The alternatives were Hono and Express. Hono is good, but Fastify's redaction and maturity decided it.
- **Server-Sent Events** carry chat deltas and task events. The stream is one-way, works through proxies and resumes with `Last-Event-ID`. WebSockets are not needed.

### 2.5 Frontend

The candidates are recorded with their versions on 2026-10-26.

| Package | Version | Choice |
| --- | --- | --- |
| React | 19.3 | Chosen |
| Vite | 8.3 | Chosen |
| React Router | 8.5 | Chosen. Requires React 19.2.7 or later. |
| TanStack Query | 5 | Chosen, for server state and cache |
| Radix UI primitives (`radix-ui`) | 1.8 | Chosen, for accessible dialogs, menus, tooltips and switches |
| Lucide icons (`lucide-react`) | 1.x | Chosen. One consistent stroke-icon family. |

- **Styling** uses CSS custom-property design tokens and CSS Modules. This keeps the design system explicit and reviewable without a utility-class framework.
- **Rejected:** a component kit with a strong default look. It conflicts with the brief's requirement for a distinctive identity.

### 2.6 Tooling

- **TypeScript 7.0** (the native compiler, stable since July 2026) is used for type-checking only.
  - Node strips types at runtime. Vite and Vitest transpile their own code.
  - `erasableSyntaxOnly` keeps all source compatible with Node's type stripping.
- **Biome 2** handles lint and format.
  - typescript-eslint 8.72 supports TypeScript below 6.1 only, so ESLint with type-aware rules would pin TypeScript to 6.x. Biome also replaces Prettier.
- **Vitest 5** runs unit and integration tests.
- **Playwright 1.64** runs end-to-end tests and visual inspection.
- **pnpm workspaces** with `minimumReleaseAge` reduce exposure to freshly published malicious package versions.

### 2.7 Durable background execution

| Option | Verdict |
| --- | --- |
| Temporal | Excellent durability, but a heavy server dependency. Rejected for a local app. |
| Inngest, Trigger.dev | External services or extra processes. Rejected for the MVP. |
| BullMQ | Requires Redis. Rejected. |
| LangGraph checkpointing [S72] | The pattern is adopted (checkpoint each step, interrupt for approval, resume by re-invoking), but not the framework |
| **SQLite-backed task state machine with an in-process leased worker** | **Chosen.** Tasks, tool calls and events are rows. A worker claims a task with a lease and heartbeat. On restart, expired leases are requeued and resumed from the last completed step. |

Side effects must be idempotent or guarded. A tool call is recorded as `running` before execution. On recovery, a call left in `running` is **not** replayed automatically. It is reported to the agent as "interrupted, outcome unknown", following the guidance to wrap side effects for idempotency [S72].

### 2.8 Provider abstraction

| Option | Verdict |
| --- | --- |
| Vercel AI SDK (`ai` v7) | Strong, but its abstraction hides provider-specific details Clockwork needs: `X-Routed-Via`, `usage.estimated`, `execution_id` and `stream_error` frames. Its frequent major versions also mean churn. Rejected. |
| `openai` SDK | Viable, but FreeLLMAPI's extensions still need custom handling. Rejected to avoid a heavy dependency. |
| **Custom thin adapter over `fetch` with `eventsource-parser`** | **Chosen.** About 400 lines, fully testable with recorded SSE fixtures, and explicit about capabilities and errors. |

### 2.9 Browser automation, MCP and sandboxing (later phases)

- **Playwright** for browser automation (Phase 07), using an isolated profile for each task.
- **MCP:** the current specification is **2026-07-28**. It removed protocol sessions and the `initialize` handshake, making the protocol stateless [S70]. The official TypeScript SDK (`@modelcontextprotocol/sdk` 1.32) is the planned client. MCP is evaluated in Phase 07.
- **Command sandboxing:**
  - A Docker container gives a pragmatic baseline: no network, a read-only root filesystem, non-root user, resource limits, and only the workspace mounted.
  - Docker Sandboxes (microVM, with network allow-lists through a proxy) are stronger [S71].
  - Windows MXC is used by Codex [S40, S42], but no public integration is documented.
  - If no sandbox is available, the shell tool is **disabled**, not run on the host.

## 3. FreeLLMAPI: verified integration facts

FreeLLMAPI is a self-hosted, single-user, MIT-licensed proxy. It pools free tiers from many upstream providers behind one OpenAI-compatible endpoint [S1].

| Topic | Verified fact | Source |
| --- | --- | --- |
| Base URL | `http://localhost:3001/v1` by default. OpenAI-style clients must include `/v1`. | S2, S3 |
| Auth | `Authorization: Bearer freellmapi-…` (the unified key from the dashboard). `x-api-key` is also accepted. Keys must never be put in URLs. | S2, S7 |
| Chat | `POST /v1/chat/completions`, OpenAI format. Forwarded parameters: `temperature`, `max_tokens`, `top_p`, `stop`, `tools`, `tool_choice`, `parallel_tool_calls`, `stream_options`, `response_format`. | S2, S7 |
| Model list | `GET /v1/models` (`?available=true` narrows to servable models). Item fields: `id`, `object`, `created`, `owned_by`, `name`, `context_window`, `context_length`, `available`, `unavailable_reason`, `execution_status` (`ready`, `needsKey` or `exhausted`) and `supported_parameters`. Router rows (`auto`, `auto:<strategy>`, `auto:<profile>`, `fusion`) omit the last two. | S2, S7 |
| Model IDs | Catalogue IDs are used verbatim, for example `gemini-2.5-flash`. `auto` follows the fallback chain. `auto:<strategy>` (`smart`, `fast`, `cheap`, `reliable`, `balanced`) ranks models. `fusion` fans out to a panel and has a judge synthesise. | S2 |
| Streaming | OpenAI SSE chunks, ending with `data: [DONE]`. A usage frame (`choices: []`) is emitted after the finish chunk, even without `stream_options.include_usage`. If the upstream gave no usage, the frame is an estimate flagged `estimated: true`. | S5, S7 |
| Mid-stream failure | `data: {"error":{"message":"…","type":"stream_error"}}` followed by `[DONE]` | S5, S7 |
| Tool calls | OpenAI `tools` and `tool_choice`. Tool-call deltas are buffered, and complete calls are emitted **in one chunk**, followed by `finish_reason: "tool_calls"`. Plain-text tool calls are rescued into structured calls. Tool requests are routed only to tool-capable models; otherwise the error is `422 no_tools_model`. | S4, S5, S7 |
| Non-streaming body | The upstream body, with a top-level `execution_id` added, `model` overwritten with the routed model, and `usage` estimated (`estimated: true`) when absent | S7 |
| Response headers | `X-Request-ID`, `X-Routed-Via: <platform>/<model>`, `X-Fallback-Attempts`, `X-Fallback-Trail`, `X-FreeLLM-Cache`, `Retry-After` (on 429) | S2, S6, S7 |
| Request headers | `x-request-id` (echoed), `x-session-id` (session affinity), `idempotency-key` (non-streaming only), `x-freellm-cache`, `x-freellm-compress` | S6, S7 |
| Errors | `{ "error": { "message", "type", "code"? }, "execution_id" }`. Statuses: 400 invalid request; 401 `authentication_error`; 404 `model_not_found`; 413 `request_token_budget`; 422 `no_tools_model` or `no_vision_model`; 429 `rate_limit_error` or `quota_exceeded` (with `Retry-After`); 502 `provider_error`; 503 `no_providers_configured` | S2, S7 |
| Usage endpoint | `GET /v1/usage`: monthly totals by platform and key. Requires the unified key. | S2 |
| Rate limits | No per-minute limits are documented for clients. Upstream rate limits are handled internally (cooldowns, key rotation, up to 20 failover attempts). Optional monthly caps per key. | S1, S2, S4 |
| Context limits | Present in `/v1/models` (`context_window`). No per-model output limits are documented. | S3, S7 |
| Structured output | `response_format` is forwarded upstream. Support depends on the routed model and is not documented, so it is treated as **unknown**. | S7 |
| Logging | "Request bodies never logged". Only metadata is logged, and errors are redacted. | S6 |

### Design consequences

1. **Capabilities are per model and partly unknown.**
   - `supported_parameters` includes `tools` for tool-capable models.
   - Router rows have no capability data, so Clockwork shows "unknown".
2. **Usage has three provenances.**
   - Provider-reported.
   - Estimated by FreeLLMAPI (`estimated: true`).
   - Estimated locally, when no usage arrives at all.
   - All three are labelled in the UI.
3. **There is no monetary cost data.** Cost is shown as "not reported", never as zero.
4. **FreeLLMAPI already retries and falls back internally.**
   - Clockwork retries at most once, and only for connection failures, 502/503, or a short `Retry-After`.
   - Requests are never retried after streaming has begun.
5. **Privacy.**
   - With `auto` routing, any upstream provider enabled in the user's FreeLLMAPI instance may receive the prompt.
   - Clockwork records `X-Routed-Via` on every response and shows it.
   - Pinning a catalogue model restricts routing to providers that serve that model family.
6. **Session affinity.** Clockwork sends `x-session-id` with the conversation or task ID, so FreeLLMAPI keeps a conversation on one model.
7. **Unverified assumptions.**
   - Exact chunk shapes for every upstream.
   - Behaviour of `response_format`.
   - Whether `stream_options` is required.
   - These are covered by fixture tests and must be confirmed against a live instance; see [known-limitations.md](../testing/known-limitations.md).
