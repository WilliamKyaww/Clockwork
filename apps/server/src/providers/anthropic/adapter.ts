import Anthropic from '@anthropic-ai/sdk';
import {
  ProviderError,
  type ProviderErrorOptions,
  parseRetryAfter,
  providerErrorFromException,
} from '../errors.ts';
import { RequestSignal } from '../request-signal.ts';
import type {
  ChatRequest,
  ChatStreamEvent,
  ConnectionCheck,
  ModelInfo,
  ProviderAdapter,
  ProviderContext,
  ResponseMeta,
} from '../types.ts';
import {
  type AnthropicTurnState,
  type BlockDraft,
  blockParam,
  buildRequest,
  draftFrom,
  finishReason,
  hasThinking,
  mapModel,
  usageFrom,
} from './mapping.ts';

const DEFAULT_IDLE_TIMEOUT_MS = 120_000;
const LIST_MODELS_TIMEOUT_MS = 15_000;
/** Time allowed for the response to start; the idle watchdog covers the stream after that. */
const CONNECT_TIMEOUT_MS = 120_000;
/**
 * Room for the model's thinking as well as its reply. Thinking counts towards
 * the limit even when its text is not returned. Every current model accepts it.
 */
const DEFAULT_MAX_TOKENS = 64_000;
/** Upper bound on streamed text, protecting memory from runaway responses. */
const MAX_STREAMED_CHARS = 2_000_000;

/**
 * The only headers that reach Anthropic, besides the key. The SDK also adds
 * headers from the environment (`ANTHROPIC_CUSTOM_HEADERS`, which may hold
 * another tool's gateway credentials) and describes the platform
 * (`x-stainless-*`); Clockwork sends neither.
 */
const SENT_HEADERS = new Set(['accept', 'content-type', 'user-agent', 'anthropic-version']);

/** The Anthropic message for a binding failure, which a retry without thinking recovers from. */
const THINKING_SIGNATURE_ERROR = /signature.*thinking|thinking.*signature/i;

/** Anthropic rejected a replayed thinking block; the request can go again without them. */
class ReplayRejected extends Error {
  readonly providerError: ProviderError;

  constructor(providerError: ProviderError) {
    super(providerError.message);
    this.providerError = providerError;
  }
}

function requireKey(ctx: ProviderContext): string {
  if (!ctx.apiKey) {
    throw new ProviderError(
      'auth',
      `Add the API key for ${ctx.connection.name} in Settings → Providers.`,
    );
  }
  return ctx.apiKey;
}

/**
 * A fetch that only reaches the configured base URL, with the configured key,
 * whatever the environment says. The SDK reads `ANTHROPIC_BASE_URL`,
 * `ANTHROPIC_AUTH_TOKEN` and `ANTHROPIC_CUSTOM_HEADERS` when they are set;
 * Clockwork passes its own values, and this is the backstop.
 */
export function lockedFetch(ctx: ProviderContext, apiKey: string): typeof globalThis.fetch {
  const base = new URL(ctx.connection.baseUrl);
  const basePath = base.pathname.replace(/\/+$/, '');
  return (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const inside = url.pathname === basePath || url.pathname.startsWith(`${basePath}/`);
    if (url.origin !== base.origin || !inside) {
      return Promise.reject(
        new ProviderError(
          'protocol',
          `Clockwork refused to send a request to ${url.host}, which is not the address set for ${ctx.connection.name}.`,
        ),
      );
    }
    const headers = new Headers();
    for (const [name, value] of new Headers(init?.headers)) {
      if (SENT_HEADERS.has(name)) {
        headers.set(name, value);
      }
    }
    headers.set('x-api-key', apiKey);
    return ctx.fetch(url, { ...init, headers });
  };
}

function client(ctx: ProviderContext, apiKey: string, timeoutMs: number): Anthropic {
  return new Anthropic({
    apiKey,
    // Explicit values everywhere, so neither the environment nor a profile on
    // disk can change the credentials, the address or what gets logged.
    authToken: null,
    webhookKey: null,
    baseURL: ctx.connection.baseUrl,
    fetch: lockedFetch(ctx, apiKey),
    // Clockwork's own policy retries at most once, before any output (retry.ts).
    maxRetries: 0,
    timeout: timeoutMs,
    logLevel: 'off',
    openTelemetry: false,
  });
}

interface ErrorContext {
  name: string;
  baseUrl: string;
  model?: string;
  timedOut: boolean;
  cancelled: boolean;
  outputStarted: boolean;
}

/** Turns an SDK error into Clockwork's taxonomy, with a message for people. */
export function fromSdkError(error: unknown, context: ErrorContext): ProviderError {
  if (error instanceof ProviderError) {
    return error;
  }
  const cause = (error as { cause?: unknown } | null)?.cause;
  if (cause instanceof ProviderError) {
    return cause;
  }
  const { name } = context;
  if (context.cancelled) {
    return new ProviderError('cancelled', 'Stopped.', { cause: error });
  }
  if (context.timedOut || error instanceof Anthropic.APIConnectionTimeoutError) {
    return new ProviderError('timeout', `${name} stopped responding. The request timed out.`, {
      cause: error,
    });
  }
  if (error instanceof Anthropic.APIUserAbortError) {
    return new ProviderError('cancelled', 'Stopped.', { cause: error });
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return providerErrorFromException(error.cause ?? error, {
      providerName: name,
      baseUrl: context.baseUrl,
      timedOut: false,
      cancelled: false,
    });
  }
  if (!(error instanceof Anthropic.APIError)) {
    return new ProviderError('unknown', `The request to ${name} failed unexpectedly.`, {
      cause: error,
    });
  }

  const body = error.error as { error?: { type?: unknown; message?: unknown } } | undefined;
  const type = typeof body?.error?.type === 'string' ? body.error.type : (error.type ?? '');
  const detail = typeof body?.error?.message === 'string' ? body.error.message : error.message;
  const retryAfterMs = parseRetryAfter(error.headers?.get('retry-after') ?? null);
  const options: ProviderErrorOptions = {
    requestId: error.requestID ?? null,
    providerMessage: detail,
    cause: error,
    ...(error.status === undefined ? {} : { status: error.status }),
    ...(retryAfterMs === null ? {} : { retryAfterMs }),
  };

  if (error.status === undefined) {
    // An `error` event in the stream: the response had already started.
    if (context.outputStarted) {
      return new ProviderError(
        'stream_interrupted',
        `${name} stopped part-way through the response.`,
        options,
      );
    }
    if (type === 'overloaded_error' || type === 'api_error') {
      return new ProviderError('upstream', `${name} is overloaded right now.`, options);
    }
    if (type === 'rate_limit_error') {
      return new ProviderError(
        'rate_limited',
        `${name} is rate-limiting requests. Try again shortly.`,
        options,
      );
    }
    return new ProviderError('stream_interrupted', `${name} ended the response early.`, options);
  }

  switch (error.status) {
    case 401:
      return new ProviderError(
        'auth',
        `${name} rejected the API key. Check the key in Settings → Providers.`,
        options,
      );
    case 403:
      return new ProviderError(
        'auth',
        `${name} refused the request: the key may not have access to this model. ${detail}`,
        options,
      );
    case 404:
      return new ProviderError(
        'not_found',
        context.model
          ? `${name} does not have a model called “${context.model}”. Refresh the model list and choose another.`
          : `${name} could not find the requested resource. Check the base URL.`,
        options,
      );
    case 413:
      return new ProviderError(
        'bad_request',
        `The request is too large for ${name}. Shorten the conversation or message.`,
        options,
      );
    case 429:
      if (retryAfterMs !== null && retryAfterMs > 30_000) {
        return new ProviderError(
          'quota_exceeded',
          `${name} has reached a usage limit for now. Try again later or choose another model.`,
          options,
        );
      }
      return new ProviderError(
        'rate_limited',
        `${name} is rate-limiting requests. Try again shortly.`,
        options,
      );
    case 500:
    case 502:
    case 503:
    case 504:
    case 529:
      return new ProviderError(
        'upstream',
        error.status === 529
          ? `${name} is overloaded right now.`
          : `${name} had an internal error (HTTP ${error.status}).`,
        options,
      );
    default:
      if (error.status >= 400 && error.status < 500) {
        return new ProviderError('bad_request', `${name} rejected the request: ${detail}`, options);
      }
      return new ProviderError(
        'unknown',
        `${name} returned an unexpected status (HTTP ${error.status}).`,
        options,
      );
  }
}

/** The Messages API, through Anthropic's own SDK. */
export class AnthropicAdapter implements ProviderAdapter {
  async listModels(ctx: ProviderContext, signal?: AbortSignal): Promise<ModelInfo[]> {
    const { name, baseUrl } = ctx.connection;
    const sdk = client(ctx, requireKey(ctx), LIST_MODELS_TIMEOUT_MS);
    const models: ModelInfo[] = [];
    try {
      for await (const model of sdk.models.list({ limit: 100 }, signal ? { signal } : {})) {
        models.push(mapModel(model));
      }
    } catch (error) {
      throw fromSdkError(error, {
        name,
        baseUrl,
        timedOut: false,
        cancelled: signal?.aborted ?? false,
        outputStarted: false,
      });
    }
    return models;
  }

  async testConnection(ctx: ProviderContext): Promise<ConnectionCheck> {
    const started = performance.now();
    try {
      const models = await this.listModels(ctx);
      const ready = models.filter((model) => model.availability === 'ready').length;
      return {
        ok: true,
        message:
          models.length === 0
            ? 'Connected, but this key can use no models.'
            : `Connected. ${models.length} ${models.length === 1 ? 'model' : 'models'} listed.`,
        latencyMs: Math.round(performance.now() - started),
        modelCount: models.length,
        readyModelCount: ready,
      };
    } catch (error) {
      const message =
        error instanceof ProviderError ? error.message : 'The connection test failed.';
      return { ok: false, message, latencyMs: null, modelCount: null, readyModelCount: null };
    }
  }

  async *streamChat(ctx: ProviderContext, request: ChatRequest): AsyncGenerator<ChatStreamEvent> {
    const apiKey = requireKey(ctx);
    try {
      yield* this.attempt(ctx, apiKey, request, true);
    } catch (error) {
      if (!(error instanceof ReplayRejected)) {
        throw error;
      }
      // Thinking blocks are bound to the exact history they were produced
      // after. If Anthropic still finds one that no longer matches, send the
      // history once more without any, as its documentation advises. The
      // rejection comes before any output, so nothing is repeated.
      if (request.signal?.aborted) {
        throw error.providerError;
      }
      yield* this.attempt(ctx, apiKey, request, false);
    }
  }

  private async *attempt(
    ctx: ProviderContext,
    apiKey: string,
    request: ChatRequest,
    replay: boolean,
  ): AsyncGenerator<ChatStreamEvent> {
    const { name, baseUrl } = ctx.connection;
    const built = buildRequest(request, { replay });
    const watchdog = new RequestSignal(
      request.signal,
      request.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS,
    );
    let outputStarted = false;
    const failure = (error: unknown): Error => {
      const mapped = fromSdkError(error, {
        name,
        baseUrl,
        model: request.model,
        timedOut: watchdog.timedOut,
        cancelled: request.signal?.aborted ?? false,
        outputStarted,
      });
      return built.replayed &&
        !outputStarted &&
        mapped.code === 'bad_request' &&
        THINKING_SIGNATURE_ERROR.test(mapped.providerMessage ?? '')
        ? new ReplayRejected(mapped)
        : mapped;
    };

    const params: Anthropic.MessageCreateParamsStreaming = {
      model: request.model,
      max_tokens: request.maxOutputTokens ?? DEFAULT_MAX_TOKENS,
      messages: built.messages,
      stream: true,
      // Caches the conversation so far; later calls in a task re-read it at a
      // fraction of the price instead of paying for it again.
      cache_control: { type: 'ephemeral' },
      ...(built.system ? { system: built.system } : {}),
      ...(built.tools ? { tools: built.tools } : {}),
      ...(built.tools && request.toolChoice
        ? {
            tool_choice:
              request.toolChoice === 'required'
                ? { type: 'any' as const }
                : { type: request.toolChoice },
          }
        : {}),
      // No temperature: Anthropic's current models accept only the default.
    };

    try {
      const sdk = client(ctx, apiKey, CONNECT_TIMEOUT_MS);
      let stream: AsyncIterable<Anthropic.RawMessageStreamEvent>;
      let requestId: string | null = null;
      try {
        const opened = await sdk.messages
          .create(params, { signal: watchdog.signal })
          .withResponse();
        stream = opened.data;
        requestId = opened.request_id ?? null;
      } catch (error) {
        throw failure(error);
      }
      watchdog.touch();

      const blocks: BlockDraft[] = [];
      let usage: Parameters<typeof usageFrom>[0] = {};
      let stopReason: string | null = null;
      let refusal: string | null = null;
      let servedModel: string | null = null;
      let stopped = false;
      let streamedChars = 0;
      try {
        for await (const event of stream) {
          watchdog.touch();
          switch (event.type) {
            case 'message_start': {
              servedModel = event.message.model;
              usage = { ...event.message.usage };
              const meta: ResponseMeta = {
                requestId,
                // Shown only when Anthropic served a different model from the one asked for.
                routedVia: servedModel && servedModel !== request.model ? servedModel : null,
                fallbackAttempts: null,
                cacheStatus: null,
              };
              yield { type: 'response', meta };
              break;
            }
            case 'content_block_start':
              blocks[event.index] = draftFrom(event.content_block);
              break;
            case 'content_block_delta': {
              const block = blocks[event.index];
              const delta = event.delta;
              if (delta.type === 'text_delta' && block?.type === 'text') {
                block.text += delta.text;
                streamedChars += delta.text.length;
                if (streamedChars > MAX_STREAMED_CHARS) {
                  throw new ProviderError(
                    'protocol',
                    `${name} sent an unexpectedly long response; it was stopped.`,
                  );
                }
                outputStarted = true;
                yield { type: 'text', text: delta.text };
              } else if (delta.type === 'thinking_delta' && block?.type === 'thinking') {
                block.thinking += delta.thinking;
              } else if (delta.type === 'signature_delta' && block?.type === 'thinking') {
                block.signature += delta.signature;
              } else if (delta.type === 'input_json_delta' && block?.type === 'tool_use') {
                block.json += delta.partial_json;
              }
              break;
            }
            case 'message_delta':
              usage = { ...usage, ...withoutNulls(event.usage) };
              stopReason = event.delta.stop_reason ?? stopReason;
              if (event.delta.stop_details?.type === 'refusal') {
                refusal = event.delta.stop_details.explanation ?? refusal;
              }
              break;
            case 'message_stop':
              stopped = true;
              break;
          }
        }
      } catch (error) {
        throw failure(error);
      }
      // An aborted stream ends without an error, so check why it ended.
      if (watchdog.timedOut || request.signal?.aborted) {
        throw failure(new Anthropic.APIUserAbortError());
      }
      if (!stopped) {
        throw new ProviderError('stream_interrupted', `${name} ended the response unexpectedly.`);
      }

      const report = usageFrom(usage);
      if (report) {
        yield { type: 'usage', usage: report };
      }
      const calls = blocks.filter(
        (block): block is Extract<BlockDraft, { type: 'tool_use' }> => block?.type === 'tool_use',
      );
      if (stopReason === 'refusal') {
        throw new ProviderError(
          'refused',
          `${name} declined to continue with this request.${refusal ? ` ${refusal}` : ''}`,
        );
      }
      if (calls.length > 0 && stopReason !== 'tool_use') {
        // A reply cut off by its length limit may hold a half-written action.
        throw new ProviderError(
          'truncated',
          'The reply reached its length limit part-way through an action, so the action was not run.',
        );
      }
      for (const call of calls) {
        yield {
          type: 'tool_call',
          call: { id: call.id, name: call.name, argumentsJson: call.json || '{}' },
        };
      }
      if (hasThinking(blocks)) {
        const state: AnthropicTurnState = {
          v: 1,
          content: blocks.flatMap((block) => {
            const param = block ? blockParam(block) : null;
            return param ? [param] : [];
          }),
          prefix: built.prefix,
        };
        yield { type: 'provider_state', state: { kind: 'anthropic', data: state } };
      }
      yield { type: 'finish', reason: finishReason(stopReason) };
    } finally {
      watchdog.dispose();
    }
  }
}

function withoutNulls<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== null && entry !== undefined),
  ) as Partial<T>;
}
