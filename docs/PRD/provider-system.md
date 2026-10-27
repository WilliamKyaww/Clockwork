# Provider system

The provider system keeps the rest of the application independent of any single model provider. Code lives in `apps/server/src/providers/`.

## 1. Concepts

| Concept | Description |
| --- | --- |
| **Provider kind** | Which adapter serves a connection: `freellmapi`, `openai` and `openai-compatible` (one adapter with three dialects), `anthropic` (its own adapter, through Anthropic's SDK) and `mock`. |
| **Provider instance** | A configured connection in the `providers` table: ID, kind, display name, base URL, enabled flag, default model and options. **The API key is not stored in the database.** It lives in the secret store. |
| **Model** | An entry discovered from the provider (`/v1/models`) or configured by hand. It is cached in `provider_models` with its capability metadata. |
| **Capability** | `supported`, `unsupported` or `unknown`, for streaming, tools, vision and JSON output. Unknown is a first-class value and is never coerced to supported. |
| **Model kind** | `model` (a concrete model) or `router` (FreeLLMAPI `auto`, `auto:*` or `fusion`, which choose an upstream per request) |

## 2. Adapter interface

```ts
interface ProviderAdapter {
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
| `provider_state` | Opaque data to store with the assistant turn and pass back on later requests. Only the Anthropic adapter emits it, for signed thinking blocks (§6). |

Errors are thrown as `ProviderError`.

## 3. Error taxonomy and retries

| `ProviderError.code` | Typical cause | Retryable |
| --- | --- | --- |
| `auth` | 401 or 403, or no key for a kind that needs one | No |
| `not_found` | 404 `model_not_found` | No |
| `bad_request` | 400 or 413 | No |
| `capability` | 422 `no_tools_model` or `no_vision_model` | No |
| `rate_limited` | 429 with a short `Retry-After` | Once, after waiting, if the wait is 30 s or less |
| `quota_exceeded` | 429 `quota_exceeded` or `insufficient_quota`, or a long `Retry-After` | No |
| `upstream` | 500, 502, 503, 504 or Anthropic's 529 (overloaded) | Once, with backoff |
| `network` | Connection refused or reset; DNS failure | Once, with backoff |
| `timeout` | No first byte within the connect timeout, or a silent stream | Once |
| `stream_interrupted` | A `stream_error` frame or truncated stream after output started | **No.** Output may already have been shown. |
| `refused` | Anthropic's `refusal` stop reason: the model declined to continue | No |
| `truncated` | The reply hit its length limit part-way through an action, so the action is not run | No |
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

## 5. Generic OpenAI-compatible and OpenAI dialects

The same adapter is used without the FreeLLMAPI extras. This supports other OpenAI-compatible servers, such as local llama.cpp or vLLM. Unknown fields are ignored, and capabilities default to `unknown`.

The `openai` dialect is the same, preset to `https://api.openai.com/v1`, with three differences:

- **The model list leaves out models Chat Completions cannot use.** OpenAI lists every model on the account. IDs naming embeddings, Whisper, text-to-speech, DALL·E, moderation, images, audio, realtime, transcription, Sora or computer use are left out. The rest are listed with `unknown` capabilities, because OpenAI's list does not describe them. A model that works only through OpenAI's newer Responses API fails with OpenAI's own message.
- **No `x-session-id` header.** It exists for FreeLLMAPI's session affinity; OpenAI has no use for it.
- **An exhausted balance** (`insufficient_quota`, sent as a 429) is a quota error, not a rate limit, so it is not retried.

## 6. Anthropic

The `anthropic` kind uses the Messages API through Anthropic's official SDK (`@anthropic-ai/sdk`), preset to `https://api.anthropic.com`. Code: `providers/anthropic/`.

### Credentials and address

See [D-020](../../DECISIONS.md#d-020-anthropic-through-its-official-sdk-locked-to-the-configured-key-and-address).

- A client is created per request with every option explicit: the provider's key, no auth token, the base URL, no retries, logging off and tracing off.
- The SDK sends through a locked fetch. It refuses any address outside the base URL, and sends only `accept`, `content-type`, `user-agent`, `anthropic-version` and `x-api-key`. Environment variables such as `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_CUSTOM_HEADERS` and `ANTHROPIC_BASE_URL` therefore have no effect.
- The SDK release (0.135.0, chosen by the seven-day supply-chain rule) sends API version `2023-06-01`.

### Requests

| Clockwork | Messages API |
| --- | --- |
| System messages | The top-level `system` prompt |
| A user message | A user message with one text block |
| Tool results and user text between two assistant turns | One user message, tool results first |
| An assistant turn | Its stored content blocks verbatim (below), or text and `tool_use` blocks rebuilt from Clockwork's record |
| Tools | `tools` with `input_schema`, and `eager_input_streaming`, so a large input (a file to write) streams instead of arriving in one burst that could trip the idle timeout. The tool layer validates every input before it runs. |
| `toolChoice` | `{ type: "auto" }` or `{ type: "none" }`. (`required` maps to `any`, which Anthropic's current models refuse; nothing in Clockwork uses it.) |

Always sent: `max_tokens` of 64,000 (room for thinking as well as the reply; every current model accepts it), `stream: true`, and automatic prompt caching (`cache_control` at the top level). Never sent: `temperature` and the other sampling parameters, which current models accept only at their defaults, and Clockwork's request and session IDs.

### Thinking blocks

See [D-021](../../DECISIONS.md#d-021-thinking-blocks-go-back-only-while-the-history-before-them-is-unchanged).

Current models always think. Their thinking blocks are signed and bound to the exact history they were produced after. When a turn contains thinking, the adapter emits its blocks, in order and as received, as `provider_state`, with a digest of the system prompt, the tools (as a set) and the messages before it. The runtime stores the state with the turn (`task_messages.provider_state`).

On later requests, a stored turn goes back verbatim while its digest still matches the history in front of it. From the first turn that does not match (a new day in the system prompt, a different set of tools, a shortened tool result), turns are rebuilt without thinking. If Anthropic still rejects a replayed signature, the request is sent once more with no thinking blocks; the rejection comes before any output. Ordinary chat does not keep thinking between turns.

### Responses

- `message_start` gives the request ID (header `request-id`) and the served model. The served model is recorded as the route only when it differs from the requested one.
- Text deltas stream as `text` events. Thinking text is not shown; with the default display it is empty anyway.
- Tool calls are emitted when the message ends, with the input exactly as streamed, and only for `stop_reason: tool_use`. A reply cut off by `max_tokens` with an action in it fails as `truncated`. A `refusal` fails as `refused`, with Anthropic's explanation.
- Usage: input tokens are `input_tokens` plus cache writes plus cache reads, since the model read all of them. Output tokens are as reported.

### Errors

| Anthropic | Clockwork |
| --- | --- |
| 401, 403 | `auth` |
| 404 | `not_found` |
| 413, other 4xx | `bad_request`, with Anthropic's message |
| 429 | `rate_limited`, or `quota_exceeded` when `retry-after` is over 30 seconds |
| 500, 502, 503, 504, 529 | `upstream` |
| An `error` event in the stream | `stream_interrupted` after output; otherwise by its type (`overloaded_error` is `upstream`) |

### Models

`GET /v1/models`, every page. The context window is `max_input_tokens`. Vision and JSON come from `capabilities.image_input` and `capabilities.structured_outputs`. Tools are always `supported`: every Messages API model takes client tools. Deprecated models stay usable, with their retirement date as the reason; retired models are marked unavailable.

## 7. Mock provider

`kind: mock` is deterministic and offline. It exists for tests, for end-to-end runs and for exploring the UI without credentials.

- It is enabled only when `CLOCKWORK_ENABLE_MOCK_PROVIDER=1` (always set in tests).
- It is labelled "Mock (development)" everywhere.
- Scripted behaviour:
  - It echoes a summary of the last user message, streamed word by word.
  - It can emit tool calls from a scenario table keyed by directives in the prompt, for example `[[tool:workspace.read_file {"path":"README.md"}]]`.
  - It can emit errors, for example `[[error:rate_limited]]`.
  - It reports usage as `local_estimate`.

## 8. Model selection

| Level | Where it is set | Used for |
| --- | --- | --- |
| Default | Settings → Providers (provider and model) | New conversations and agents |
| Conversation | Model picker in the chat composer | That conversation's messages |
| Agent | Agent editor | The agent's tasks |
| Task | Task creation (optional override) | That task only |

- **There is no automatic cross-provider routing.** Clockwork never switches provider on its own. If a call fails, it fails visibly.
- FreeLLMAPI's own `auto` routing happens inside the user's FreeLLMAPI instance. When a router model is selected, the UI shows a notice: *"FreeLLMAPI chooses the upstream provider for each request. Your prompt may be sent to any provider enabled in your FreeLLMAPI instance."* Each response shows the upstream that served it.
- When the owner adds OpenAI or Anthropic, the form says what is sent to that company and that requests are billed to their account.

## 9. Secrets

`SecretStore` has three implementations:

| Implementation | When used |
| --- | --- |
| `KeyringSecretStore` | The default. Uses `@napi-rs/keyring`: Windows Credential Manager, macOS Keychain, or Secret Service on Linux. |
| `EnvSecretStore` | Read-only overlay from the environment: `CLOCKWORK_SECRET_<PROVIDER_ID>`. Useful for headless runs. |
| `MemorySecretStore` | Tests, and `CLOCKWORK_SECRET_STORE=memory` (not persisted) |

The API exposes only `hasSecret: boolean` and a masked hint, such as `freellmapi-…a1b2`. There is no endpoint that returns a secret. FreeLLMAPI, OpenAI and Anthropic connections cannot be used without a key; an OpenAI-compatible server's key is optional.

## 10. Usage and cost

- Every provider call writes one `usage_records` row. It records:
  - the provider and the requested model
  - the served model (`X-Routed-Via`, or the model Anthropic reports when it differs)
  - the conversation, task and agent
  - tokens, with their source
  - latency, the request ID and the outcome
- `cost_usd` stays `NULL` unless a price is configured for the model. When it is computed, it is marked `estimated`. FreeLLMAPI reports no monetary cost, and Clockwork does not keep OpenAI's or Anthropic's prices, so the UI shows "Not reported", never "$0.00".
