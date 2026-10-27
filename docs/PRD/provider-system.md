# Provider system

The provider system keeps the rest of the application independent of any single model provider. Code lives in `apps/server/src/providers/`.

## 1. Concepts

| Concept | Description |
| --- | --- |
| **Provider kind** | An adapter implementation: `openai-compatible` (with dialects `freellmapi` and `generic`) and `mock`. Planned: `openai`, `anthropic`. |
| **Provider instance** | A configured connection in the `providers` table: ID, kind, display name, base URL, enabled flag, default model and options. **The API key is not stored in the database.** It lives in the secret store. |
| **Model** | An entry discovered from the provider (`/v1/models`) or configured by hand. It is cached in `provider_models` with its capability metadata. |
| **Capability** | `supported`, `unsupported` or `unknown`, for streaming, tools, vision and JSON output. Unknown is a first-class value and is never coerced to supported. |
| **Model kind** | `model` (a concrete model) or `router` (FreeLLMAPI `auto`, `auto:*` or `fusion`, which choose an upstream per request) |

## 2. Adapter interface

```ts
interface ProviderAdapter {
  readonly kind: ProviderKind;
  listModels(ctx: ProviderContext, signal?: AbortSignal): Promise<ModelInfo[]>;
  streamChat(ctx: ProviderContext, request: ChatRequest): AsyncIterable<ChatStreamEvent>;
  testConnection(ctx: ProviderContext): Promise<ConnectionCheck>;
}
```

`ProviderContext` carries the instance configuration and the resolved secret. The secret is resolved per call by the registry and never cached on the adapter.

`streamChat` yields normalised events:

| Event | Meaning |
| --- | --- |
| `response` | Response metadata from headers: `requestId`, `routedVia`, `fallbackAttempts`, `cacheStatus` |
| `text` | A text delta |
| `tool_call` | One complete tool call `{ id, name, argumentsJson }`. Deltas are accumulated by the adapter. |
| `usage` | `{ inputTokens, outputTokens, totalTokens, source }`. `source` is `provider`, `provider_estimate` or `local_estimate`. |
| `finish` | Finish reason: `stop`, `length`, `tool_calls`, `content_filter` or `unknown` |

Errors are thrown as `ProviderError`.

## 3. Error taxonomy and retries

| `ProviderError.code` | Typical cause | Retryable |
| --- | --- | --- |
| `auth` | 401 or 403 | No |
| `not_found` | 404 `model_not_found` | No |
| `bad_request` | 400 or 413 | No |
| `capability` | 422 `no_tools_model` or `no_vision_model` | No |
| `rate_limited` | 429 with a short `Retry-After` | Once, after waiting, if the wait is 30 s or less |
| `quota_exceeded` | 429 `quota_exceeded`, or a long `Retry-After` | No |
| `upstream` | 502 or 503 | Once, with backoff |
| `network` | Connection refused or reset; DNS failure | Once, with backoff |
| `timeout` | No first byte within the connect timeout | Once |
| `stream_interrupted` | A `stream_error` frame or truncated stream after output started | **No.** Output may already have been shown. |
| `cancelled` | User stop | No |

The retry policy (`providers/retry.ts`):

- At most **one** retry, and only before any output has been received.
- FreeLLMAPI already performs internal failover across upstream providers. More client retries would multiply load without improving reliability.
- Messages are user-facing and actionable. For example: "FreeLLMAPI is not reachable at http://localhost:3001/v1. Is it running?"

## 4. FreeLLMAPI dialect

This dialect is based on the verified facts in [architecture-research.md §3](../research/architecture-research.md#3-freellmapi-verified-integration-facts).

### Requests

- `POST {baseUrl}/chat/completions` with `stream: true` and `stream_options: { include_usage: true }`.
- Headers: `Authorization: Bearer <key>`, `x-request-id` (Clockwork's ID) and `x-session-id` (the conversation or task ID, so FreeLLMAPI keeps a session on one model).
- Tools are sent as OpenAI `tools` with JSON Schema parameters, exported from zod.

### Responses

- **Headers:** `X-Request-ID`, `X-Routed-Via`, `X-Fallback-Attempts` and `X-FreeLLM-Cache` are captured into the `response` event.
- **Usage frames:** frames with `choices: []` carry usage. `usage.estimated === true` maps to the `provider_estimate` source.
- **Mid-stream errors:** a frame with a top-level `error` becomes `stream_interrupted`.

### Models

`GET {baseUrl}/models` maps fields as follows:

| FreeLLMAPI field | Clockwork field |
| --- | --- |
| `context_window` or `context_length` | `contextWindow` |
| `supported_parameters` includes `tools` | `capabilities.tools = supported` (`unsupported` if the list exists without it; `unknown` if absent) |
| `execution_status` | `availability`: `ready`, `needs_key` or `exhausted` |
| `available === false` | `availability: unavailable`, with `unavailable_reason` |
| IDs `auto`, `auto:*` and `fusion` | `kind: router` |

Vision and JSON capabilities are `unknown`, because FreeLLMAPI does not expose them per model.

### Connection test

The test is `GET /models` and reports:

- the number of models
- whether any are `ready`
- the latency
- a specific error: unreachable, unauthorised, or not FreeLLMAPI-shaped

## 5. Generic OpenAI-compatible dialect

The same adapter is used without the FreeLLMAPI extras. This supports other OpenAI-compatible servers, such as local llama.cpp or vLLM. Unknown fields are ignored, and capabilities default to `unknown`.

## 6. Mock provider

`kind: mock` is deterministic and offline. It exists for tests, for end-to-end runs and for exploring the UI without credentials.

- It is enabled only when `CLOCKWORK_ENABLE_MOCK_PROVIDER=1` (always set in tests).
- It is labelled "Mock (development)" everywhere.
- Scripted behaviour:
  - It echoes a summary of the last user message, streamed word by word.
  - It can emit tool calls from a scenario table keyed by directives in the prompt, for example `[[tool:workspace.read_file {"path":"README.md"}]]`.
  - It can emit errors, for example `[[error:rate_limited]]`.
  - It reports usage as `local_estimate`.

## 7. Model selection

| Level | Where it is set | Used for |
| --- | --- | --- |
| Default | Settings → Providers (provider and model) | New conversations and agents |
| Conversation | Model picker in the chat composer | That conversation's messages |
| Agent | Agent editor | The agent's tasks |
| Task | Task creation (optional override) | That task only |

- **There is no automatic cross-provider routing.** Clockwork never switches provider on its own. If a call fails, it fails visibly.
- FreeLLMAPI's own `auto` routing happens inside the user's FreeLLMAPI instance. When a router model is selected, the UI shows a notice: *"FreeLLMAPI chooses the upstream provider for each request. Your prompt may be sent to any provider enabled in your FreeLLMAPI instance."* Each response shows the upstream that served it.

## 8. Secrets

`SecretStore` has three implementations:

| Implementation | When used |
| --- | --- |
| `KeyringSecretStore` | The default. Uses `@napi-rs/keyring`: Windows Credential Manager, macOS Keychain, or Secret Service on Linux. |
| `EnvSecretStore` | Read-only overlay from the environment: `CLOCKWORK_SECRET_<PROVIDER_ID>`. Useful for headless runs. |
| `MemorySecretStore` | Tests, and `CLOCKWORK_SECRET_STORE=memory` (not persisted) |

The API exposes only `hasSecret: boolean` and a masked hint, such as `freellmapi-…a1b2`. There is no endpoint that returns a secret.

## 9. Usage and cost

- Every provider call writes one `usage_records` row. It records:
  - the provider and the requested model
  - the served model (`X-Routed-Via`)
  - the conversation, task and agent
  - tokens, with their source
  - latency, the request ID and the outcome
- `cost_usd` stays `NULL` unless a price is configured for the model. When it is computed, it is marked `estimated`. FreeLLMAPI reports no monetary cost, so the UI shows "Not reported", never "$0.00".
