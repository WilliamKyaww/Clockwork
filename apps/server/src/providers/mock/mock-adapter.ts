import { newId } from '../../lib/ids.ts';
import { sleep } from '../../lib/time.ts';
import { ProviderError, type ProviderErrorCode } from '../errors.ts';
import { estimateTokens } from '../token-estimate.ts';
import type {
  ChatMessage,
  ChatRequest,
  ChatStreamEvent,
  ConnectionCheck,
  ModelInfo,
  ProviderAdapter,
  ProviderContext,
  ToolCall,
} from '../types.ts';

/**
 * A deterministic, offline provider for tests, end-to-end runs and exploring
 * the interface without credentials. It is only available when
 * `CLOCKWORK_ENABLE_MOCK_PROVIDER=1`.
 *
 * Directives in the latest user message control its behaviour:
 * - `[[tool:<name> <json args>]]` — call tools, one per turn, in order.
 * - `[[error:<code>]]` — fail before streaming (e.g. `rate_limited`, `auth`).
 * - `[[error-mid]]` — fail part-way through the stream.
 * - `[[slow]]` — stream slowly (useful for testing Stop).
 * - `[[no-usage]]` — report no usage; `[[usage:estimated]]` — flag usage as estimated.
 */
export const MOCK_MODELS: ModelInfo[] = [
  {
    id: 'mock-echo',
    name: 'Mock Echo',
    kind: 'model',
    ownedBy: 'clockwork',
    contextWindow: 32_768,
    availability: 'ready',
    availabilityReason: null,
    capabilities: {
      streaming: 'supported',
      tools: 'supported',
      vision: 'unsupported',
      json: 'unknown',
    },
  },
  {
    id: 'mock-small',
    name: 'Mock Small (no tools)',
    kind: 'model',
    ownedBy: 'clockwork',
    contextWindow: 8_192,
    availability: 'ready',
    availabilityReason: null,
    capabilities: {
      streaming: 'supported',
      tools: 'unsupported',
      vision: 'unsupported',
      json: 'unknown',
    },
  },
];

const TOOL_DIRECTIVE = /\[\[tool:([A-Za-z0-9_-]+)\s*(\{.*?\})?\]\]/g;
const ERROR_DIRECTIVE = /\[\[error:([a-z_]+)\]\]/;

function lastUserMessage(messages: readonly ChatMessage[]): string {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role === 'user') {
      return message.content;
    }
  }
  return '';
}

/** Tool-call turns the assistant has already taken since the latest user message. */
function toolTurnsSinceLastUser(messages: readonly ChatMessage[]): number {
  let turns = 0;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role === 'user') {
      break;
    }
    if (message?.role === 'assistant' && (message.toolCalls?.length ?? 0) > 0) {
      turns += 1;
    }
  }
  return turns;
}

function words(text: string): string[] {
  return text.match(/\S+\s*/g) ?? [];
}

export interface MockAdapterOptions {
  /** Delay between streamed chunks, in milliseconds. */
  chunkDelayMs?: number;
}

export class MockAdapter implements ProviderAdapter {
  private readonly chunkDelayMs: number;

  constructor(options: MockAdapterOptions = {}) {
    this.chunkDelayMs = options.chunkDelayMs ?? 12;
  }

  async listModels(): Promise<ModelInfo[]> {
    return MOCK_MODELS.map((model) => ({ ...model, capabilities: { ...model.capabilities } }));
  }

  async testConnection(): Promise<ConnectionCheck> {
    return {
      ok: true,
      message: `Mock provider ready. ${MOCK_MODELS.length} models listed.`,
      latencyMs: 0,
      modelCount: MOCK_MODELS.length,
      readyModelCount: MOCK_MODELS.length,
    };
  }

  async *streamChat(ctx: ProviderContext, request: ChatRequest): AsyncGenerator<ChatStreamEvent> {
    const model = MOCK_MODELS.find((candidate) => candidate.id === request.model);
    if (!model) {
      throw new ProviderError(
        'not_found',
        `${ctx.connection.name} does not have a model called “${request.model}”.`,
        {
          status: 404,
        },
      );
    }
    const prompt = lastUserMessage(request.messages);
    const errorMatch = ERROR_DIRECTIVE.exec(prompt);
    if (errorMatch?.[1]) {
      const code = errorMatch[1] as ProviderErrorCode;
      throw new ProviderError(code, `Mock provider simulated a “${code}” error.`, {
        ...(code === 'rate_limited' ? { retryAfterMs: 0 } : {}),
      });
    }
    const delay = prompt.includes('[[slow]]') ? 150 : this.chunkDelayMs;

    yield {
      type: 'response',
      meta: {
        requestId: request.requestId ?? null,
        routedVia: `mock/${model.id}`,
        fallbackAttempts: 0,
        cacheStatus: null,
      },
    };

    const lastMessage = request.messages.at(-1);
    const directives = [...prompt.matchAll(TOOL_DIRECTIVE)];
    const turn = toolTurnsSinceLastUser(request.messages);
    const canCallTools =
      (request.tools?.length ?? 0) > 0 && model.capabilities.tools === 'supported';

    let output: string;
    const calls: ToolCall[] = [];
    if (canCallTools && turn < directives.length && lastMessage?.role !== 'assistant') {
      const directive = directives[turn];
      const name = directive?.[1] ?? '';
      calls.push({ id: newId('call'), name, argumentsJson: directive?.[2] ?? '{}' });
      output = `I'll use the ${name} tool.`;
    } else if (lastMessage?.role === 'tool') {
      const preview = lastMessage.content.replace(/\s+/g, ' ').slice(0, 160);
      output = `Done. The last tool returned: ${preview}`;
    } else {
      const quoted = prompt
        .replace(/\[\[[^\]]*\]\]/g, '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 120);
      output =
        `This is a mock reply from Clockwork's development provider. You said: “${quoted}”. ` +
        'No real model was called, so this text is generated locally for testing.';
    }

    const pieces = words(output);
    for (const [index, piece] of pieces.entries()) {
      if (request.signal?.aborted) {
        throw new ProviderError('cancelled', 'Stopped.');
      }
      if (prompt.includes('[[error-mid]]') && index === Math.floor(pieces.length / 2)) {
        throw new ProviderError(
          'stream_interrupted',
          `${ctx.connection.name} stopped part-way through the response.`,
        );
      }
      if (delay > 0) {
        try {
          await sleep(delay, request.signal);
        } catch {
          throw new ProviderError('cancelled', 'Stopped.');
        }
      }
      yield { type: 'text', text: piece };
    }

    for (const call of calls) {
      yield { type: 'tool_call', call };
    }

    if (!prompt.includes('[[no-usage]]')) {
      const inputTokens = request.messages.reduce(
        (sum, message) => sum + estimateTokens(message.content ?? ''),
        0,
      );
      const outputTokens = estimateTokens(output);
      yield {
        type: 'usage',
        usage: {
          inputTokens,
          outputTokens,
          totalTokens: inputTokens + outputTokens,
          source: prompt.includes('[[usage:estimated]]') ? 'provider_estimate' : 'provider',
        },
      };
    }
    yield { type: 'finish', reason: calls.length > 0 ? 'tool_calls' : 'stop' };
  }
}
