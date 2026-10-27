# Phase 02: Providers, chat and usage

**Status:** Done. Verified with a mock provider and recorded FreeLLMAPI fixtures; not yet verified against a live FreeLLMAPI instance (none was running).

## Providers (R3, R4)

- [x] Provider kinds: FreeLLMAPI, any OpenAI-compatible server, and a development-only mock
- [x] Add, edit, disable and delete providers; the API key is stored in the credential store and never returned (`api/routes/providers.ts`, tested)
- [x] Test connection with a clear message and latency
- [x] Model catalogue from `/v1/models`: context window, availability (ready, needs a key, limit reached), capabilities; unknown shown as unknown
- [x] FreeLLMAPI dialect: `X-Routed-Via`, `X-Request-ID`, `X-Fallback-Attempts`, cache status, estimated usage, `stream_error` frames (tested against fixtures)
- [x] Default model; model per conversation
- [x] At most one retry, and never after output has started (`providers/retry.ts`, tested)
- [ ] Live verification against a running FreeLLMAPI instance

## Chat (R5, R6)

- [x] Replies generated on the server and streamed over SSE; the browser can close and reopen without losing the reply
- [x] Stop generation; regenerate the last reply
- [x] The route each reply took, from Clockwork through the provider to the upstream model that served it
- [x] Conversations persist; a reply cut short by a restart is marked interrupted and keeps its text (tested)
- [x] Markdown rendering without raw HTML; remote images are never loaded

## Usage (R16)

- [x] One record per provider call with tokens and their provenance: reported by the provider, estimated by the gateway, or estimated by Clockwork
- [x] Usage page by provider, model, served model and agent; estimated figures drawn hollow
- [x] Cost shows "not reported"; Clockwork never invents a price
- [x] Usage by task: totals on each task page, and the 20 tasks that used the most tokens on the Usage page (tested)
- [x] A failed call that reported no usage counts as a failure, never as an estimate (tested)
