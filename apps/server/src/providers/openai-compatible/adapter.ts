import { ProviderError, providerErrorFromException, providerErrorFromResponse } from '../errors.ts';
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
  type Dialect,
  mapFinishReason,
  mapModelList,
  mapUsage,
  ToolCallAccumulator,
  toOpenAIMessages,
} from './mapping.ts';
import { readSseMessages } from './sse.ts';

const DEFAULT_IDLE_TIMEOUT_MS = 120_000;
const LIST_MODELS_TIMEOUT_MS = 15_000;
/** Upper bound on streamed text, protecting memory from runaway responses. */
const MAX_STREAMED_CHARS = 2_000_000;

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Joins a base URL such as `http://host/v1` with a path such as `/models`. */
export function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

function readMeta(headers: Headers): ResponseMeta {
  const routedVia = headers.get('x-routed-via');
  const attempts = headers.get('x-fallback-attempts');
  let decodedRoute: string | null = null;
  if (routedVia) {
    try {
      decodedRoute = decodeURIComponent(routedVia);
    } catch {
      decodedRoute = routedVia;
    }
  }
  return {
    requestId: headers.get('x-request-id'),
    routedVia: decodedRoute,
    fallbackAttempts: attempts !== null && /^\d+$/.test(attempts) ? Number(attempts) : null,
    cacheStatus: headers.get('x-freellm-cache'),
  };
}

/**
 * An idle-timeout watchdog combined with the caller's abort signal. `touch()`
 * resets the timer whenever bytes arrive.
 */
class RequestSignal {
  readonly signal: AbortSignal;
  timedOut = false;
  private readonly controller = new AbortController();
  private readonly idleMs: number;
  private timer: NodeJS.Timeout | undefined;

  constructor(external: AbortSignal | undefined, idleMs: number) {
    this.idleMs = idleMs;
    this.signal = external
      ? AbortSignal.any([external, this.controller.signal])
      : this.controller.signal;
    this.touch();
  }

  touch(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timedOut = true;
      this.controller.abort(new Error('idle timeout'));
    }, this.idleMs);
  }

  dispose(): void {
    clearTimeout(this.timer);
  }
}

/**
 * Adapter for servers implementing the OpenAI Chat Completions API. The
 * `freellmapi` dialect additionally understands FreeLLMAPI's router models,
 * `X-Routed-Via` headers and estimated-usage flags.
 */
export class OpenAICompatibleAdapter implements ProviderAdapter {
  private readonly dialect: Dialect;

  constructor(dialect: Dialect) {
    this.dialect = dialect;
  }

  private get unreachableHint(): string | undefined {
    return this.dialect === 'freellmapi' ? 'Is FreeLLMAPI running?' : undefined;
  }

  private headers(
    ctx: ProviderContext,
    extra: Record<string, string> = {},
  ): Record<string, string> {
    return {
      accept: 'application/json',
      ...(ctx.apiKey ? { authorization: `Bearer ${ctx.apiKey}` } : {}),
      ...extra,
    };
  }

  async listModels(ctx: ProviderContext, signal?: AbortSignal): Promise<ModelInfo[]> {
    const timeout = AbortSignal.timeout(LIST_MODELS_TIMEOUT_MS);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const { name, baseUrl } = ctx.connection;
    let response: Response;
    try {
      response = await ctx.fetch(joinUrl(baseUrl, '/models'), {
        headers: this.headers(ctx),
        signal: combined,
      });
    } catch (error) {
      throw providerErrorFromException(error, {
        providerName: name,
        baseUrl,
        timedOut: timeout.aborted,
        cancelled: signal?.aborted ?? false,
        ...(this.unreachableHint ? { hint: this.unreachableHint } : {}),
      });
    }
    if (!response.ok) {
      throw await providerErrorFromResponse(response, { providerName: name });
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch (error) {
      throw new ProviderError('protocol', `${name} returned a model list that is not valid JSON.`, {
        cause: error,
      });
    }
    return mapModelList(body, this.dialect);
  }

  async testConnection(ctx: ProviderContext): Promise<ConnectionCheck> {
    const started = performance.now();
    try {
      const models = await this.listModels(ctx);
      const latencyMs = Math.round(performance.now() - started);
      const ready = models.filter((model) => model.availability === 'ready').length;
      const message =
        models.length === 0
          ? 'Connected, but the provider lists no models.'
          : this.dialect === 'freellmapi' && ready === 0
            ? `Connected. ${models.length} models listed, but none can serve requests yet — add provider keys in your FreeLLMAPI dashboard.`
            : `Connected. ${models.length} models listed.`;
      return { ok: true, message, latencyMs, modelCount: models.length, readyModelCount: ready };
    } catch (error) {
      const message =
        error instanceof ProviderError ? error.message : 'The connection test failed.';
      return { ok: false, message, latencyMs: null, modelCount: null, readyModelCount: null };
    }
  }

  async *streamChat(ctx: ProviderContext, request: ChatRequest): AsyncGenerator<ChatStreamEvent> {
    const { name, baseUrl } = ctx.connection;
    const watchdog = new RequestSignal(
      request.signal,
      request.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS,
    );
    const exceptionContext = () => ({
      providerName: name,
      baseUrl,
      timedOut: watchdog.timedOut,
      cancelled: request.signal?.aborted ?? false,
      ...(this.unreachableHint ? { hint: this.unreachableHint } : {}),
    });

    const body: Json = {
      model: request.model,
      messages: toOpenAIMessages(request.messages),
      stream: true,
      stream_options: { include_usage: true },
    };
    if (request.tools && request.tools.length > 0) {
      body.tools = request.tools.map((tool) => ({
        type: 'function',
        function: { name: tool.name, description: tool.description, parameters: tool.parameters },
      }));
      body.tool_choice = request.toolChoice ?? 'auto';
    }
    if (request.temperature !== undefined) {
      body.temperature = request.temperature;
    }
    if (request.maxOutputTokens !== undefined) {
      body.max_tokens = request.maxOutputTokens;
    }

    const extraHeaders: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'text/event-stream',
    };
    if (request.requestId) {
      extraHeaders['x-request-id'] = request.requestId;
    }
    if (request.sessionId) {
      extraHeaders['x-session-id'] = request.sessionId;
    }

    try {
      let response: Response;
      try {
        response = await ctx.fetch(joinUrl(baseUrl, '/chat/completions'), {
          method: 'POST',
          headers: this.headers(ctx, extraHeaders),
          body: JSON.stringify(body),
          signal: watchdog.signal,
        });
      } catch (error) {
        throw providerErrorFromException(error, exceptionContext());
      }
      if (!response.ok) {
        throw await providerErrorFromResponse(response, {
          providerName: name,
          model: request.model,
        });
      }
      watchdog.touch();
      yield { type: 'response', meta: readMeta(response.headers) };

      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.includes('text/event-stream') || !response.body) {
        // Some servers ignore `stream: true` and answer with a single JSON body.
        let json: unknown;
        try {
          json = await response.json();
        } catch (error) {
          throw new ProviderError(
            'protocol',
            `${name} returned a response that is neither a stream nor JSON.`,
            {
              cause: error,
            },
          );
        }
        yield* this.eventsFromCompletion(json);
        return;
      }

      const tools = new ToolCallAccumulator();
      let finishReason: unknown = null;
      let sawDone = false;
      let streamedChars = 0;
      try {
        for await (const message of readSseMessages(response.body)) {
          watchdog.touch();
          const data = message.data.trim();
          if (data === '[DONE]') {
            sawDone = true;
            break;
          }
          if (data.length === 0) {
            continue;
          }
          let frame: unknown;
          try {
            frame = JSON.parse(data);
          } catch {
            continue; // Tolerate keep-alive noise and non-JSON frames.
          }
          if (!isObject(frame)) {
            continue;
          }
          if (frame.error !== undefined) {
            const detail =
              isObject(frame.error) && typeof frame.error.message === 'string'
                ? frame.error.message
                : undefined;
            throw new ProviderError(
              'stream_interrupted',
              `${name} stopped part-way through the response.`,
              {
                ...(detail ? { providerMessage: detail } : {}),
              },
            );
          }
          const usage = mapUsage(frame.usage);
          if (usage) {
            yield { type: 'usage', usage };
          }
          const choices = Array.isArray(frame.choices) ? frame.choices : [];
          for (const choice of choices) {
            if (!isObject(choice)) {
              continue;
            }
            const delta = isObject(choice.delta) ? choice.delta : {};
            if (typeof delta.content === 'string' && delta.content.length > 0) {
              streamedChars += delta.content.length;
              if (streamedChars > MAX_STREAMED_CHARS) {
                throw new ProviderError(
                  'protocol',
                  `${name} sent an unexpectedly long response; it was stopped.`,
                );
              }
              yield { type: 'text', text: delta.content };
            }
            if (Array.isArray(delta.tool_calls)) {
              tools.add(delta.tool_calls);
            }
            if (choice.finish_reason !== null && choice.finish_reason !== undefined) {
              finishReason = choice.finish_reason;
            }
          }
        }
      } catch (error) {
        throw providerErrorFromException(error, exceptionContext());
      }

      if (!sawDone && finishReason === null) {
        throw new ProviderError('stream_interrupted', `${name} ended the response unexpectedly.`);
      }
      for (const call of tools.complete()) {
        yield { type: 'tool_call', call };
      }
      yield {
        type: 'finish',
        reason: tools.size > 0 ? 'tool_calls' : mapFinishReason(finishReason),
      };
    } finally {
      watchdog.dispose();
    }
  }

  private *eventsFromCompletion(json: unknown): Generator<ChatStreamEvent> {
    const choice =
      isObject(json) && Array.isArray(json.choices) && isObject(json.choices[0])
        ? json.choices[0]
        : null;
    const message = choice && isObject(choice.message) ? choice.message : {};
    if (typeof message.content === 'string' && message.content.length > 0) {
      yield { type: 'text', text: message.content };
    }
    const tools = new ToolCallAccumulator();
    if (Array.isArray(message.tool_calls)) {
      tools.add(message.tool_calls);
    }
    for (const call of tools.complete()) {
      yield { type: 'tool_call', call };
    }
    const usage = isObject(json) ? mapUsage(json.usage) : null;
    if (usage) {
      yield { type: 'usage', usage };
    }
    yield {
      type: 'finish',
      reason: tools.size > 0 ? 'tool_calls' : mapFinishReason(choice?.finish_reason),
    };
  }
}
