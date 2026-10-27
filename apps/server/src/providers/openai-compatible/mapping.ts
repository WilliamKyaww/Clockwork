import type { Capability, ModelAvailability } from '@clockwork/shared';
import { newId } from '../../lib/ids.ts';
import { ProviderError } from '../errors.ts';
import type { ChatMessage, FinishReason, ModelInfo, ToolCall, UsageReport } from '../types.ts';

export type Dialect = 'freellmapi' | 'openai' | 'generic';

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function asCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;
}

/**
 * OpenAI lists every model on the account, including ones for embeddings,
 * images, audio and moderation that Chat Completions cannot use. Those
 * families are left out; the rest are listed with unknown capabilities.
 */
const OPENAI_NOT_CHAT =
  /(embedding|whisper|tts|dall-e|moderation|davinci|babbage|transcribe|realtime|audio|image|sora|computer-use)/;

export function isOpenAIChatModel(id: string): boolean {
  return !OPENAI_NOT_CHAT.test(id);
}

/** FreeLLMAPI router entries choose an upstream model per request. */
export function isRouterModelId(id: string): boolean {
  const bare = id.startsWith('freellmapi/') ? id.slice('freellmapi/'.length) : id;
  return bare === 'auto' || bare.startsWith('auto:') || bare === 'fusion';
}

function mapAvailability(item: Json): { availability: ModelAvailability; reason: string | null } {
  const reason = asString(item.unavailable_reason);
  switch (item.execution_status) {
    case 'ready':
      return { availability: 'ready', reason: null };
    case 'needsKey':
      return {
        availability: 'needs_key',
        reason: reason ?? 'No enabled key can serve this model.',
      };
    case 'exhausted':
      return {
        availability: 'exhausted',
        reason: reason ?? 'All matching keys are temporarily exhausted.',
      };
  }
  if (item.available === false) {
    return { availability: 'unavailable', reason };
  }
  if (item.available === true) {
    return { availability: 'ready', reason: null };
  }
  return { availability: 'unknown', reason: null };
}

export function mapModel(item: unknown, dialect: Dialect): ModelInfo | null {
  if (!isObject(item)) {
    return null;
  }
  const id = asString(item.id);
  if (!id) {
    return null;
  }
  const contextWindow = asCount(item.context_window) ?? asCount(item.context_length);
  const parameters = Array.isArray(item.supported_parameters)
    ? item.supported_parameters.filter((value): value is string => typeof value === 'string')
    : null;
  const tools: Capability = parameters
    ? parameters.includes('tools')
      ? 'supported'
      : 'unsupported'
    : 'unknown';
  const json: Capability = parameters?.includes('response_format') ? 'supported' : 'unknown';
  const { availability, reason } = mapAvailability(item);
  return {
    id,
    name: asString(item.name) ?? id,
    kind: dialect === 'freellmapi' && isRouterModelId(id) ? 'router' : 'model',
    ownedBy: asString(item.owned_by),
    contextWindow: contextWindow && contextWindow > 0 ? contextWindow : null,
    availability,
    availabilityReason: reason,
    capabilities: {
      streaming: dialect === 'freellmapi' ? 'supported' : 'unknown',
      tools,
      vision: 'unknown',
      json,
    },
  };
}

export function mapModelList(body: unknown, dialect: Dialect): ModelInfo[] {
  const items = Array.isArray(body)
    ? body
    : isObject(body) && Array.isArray(body.data)
      ? body.data
      : null;
  if (!items) {
    throw new ProviderError(
      'protocol',
      'The provider returned a model list in an unexpected format.',
    );
  }
  const seen = new Set<string>();
  const models: ModelInfo[] = [];
  for (const item of items) {
    const model = mapModel(item, dialect);
    if (model && dialect === 'openai' && !isOpenAIChatModel(model.id)) {
      continue;
    }
    if (model && !seen.has(model.id)) {
      seen.add(model.id);
      models.push(model);
    }
  }
  return models;
}

export function mapUsage(usage: unknown): UsageReport | null {
  if (!isObject(usage)) {
    return null;
  }
  const inputTokens = asCount(usage.prompt_tokens) ?? asCount(usage.input_tokens);
  const outputTokens = asCount(usage.completion_tokens) ?? asCount(usage.output_tokens);
  const totalTokens =
    asCount(usage.total_tokens) ??
    (inputTokens !== null && outputTokens !== null ? inputTokens + outputTokens : null);
  if (inputTokens === null && outputTokens === null && totalTokens === null) {
    return null;
  }
  return {
    inputTokens,
    outputTokens,
    totalTokens,
    source: usage.estimated === true ? 'provider_estimate' : 'provider',
  };
}

export function mapFinishReason(value: unknown): FinishReason {
  switch (value) {
    case 'stop':
    case 'end_turn':
      return 'stop';
    case 'length':
    case 'max_tokens':
      return 'length';
    case 'tool_calls':
    case 'function_call':
      return 'tool_calls';
    case 'content_filter':
      return 'content_filter';
    default:
      return 'unknown';
  }
}

/**
 * Accumulates streamed tool-call deltas. Works whether a provider streams
 * argument fragments (OpenAI) or sends complete calls in one chunk (FreeLLMAPI).
 */
export class ToolCallAccumulator {
  private readonly calls = new Map<number, { id: string; name: string; args: string }>();

  add(deltas: readonly unknown[]): void {
    deltas.forEach((raw, position) => {
      if (!isObject(raw)) {
        return;
      }
      const index = typeof raw.index === 'number' ? raw.index : position;
      const current = this.calls.get(index) ?? { id: '', name: '', args: '' };
      if (typeof raw.id === 'string' && raw.id.length > 0) {
        current.id = raw.id;
      }
      const fn = isObject(raw.function) ? raw.function : {};
      if (typeof fn.name === 'string' && fn.name.length > 0 && fn.name !== current.name) {
        current.name = current.name.length === 0 ? fn.name : current.name + fn.name;
      }
      if (typeof fn.arguments === 'string') {
        current.args += fn.arguments;
      } else if (isObject(fn.arguments)) {
        current.args = JSON.stringify(fn.arguments);
      }
      this.calls.set(index, current);
    });
  }

  get size(): number {
    return this.calls.size;
  }

  complete(): ToolCall[] {
    return [...this.calls.entries()]
      .sort(([a], [b]) => a - b)
      .filter(([, call]) => call.name.length > 0)
      .map(([, call]) => ({
        id: call.id || newId('call'),
        name: call.name,
        argumentsJson: call.args.trim().length === 0 ? '{}' : call.args,
      }));
  }
}

/** Converts normalised messages to the OpenAI Chat Completions format. */
export function toOpenAIMessages(messages: readonly ChatMessage[]): Json[] {
  return messages.map((message) => {
    switch (message.role) {
      case 'system':
      case 'user':
        return { role: message.role, content: message.content };
      case 'assistant': {
        const toolCalls = message.toolCalls ?? [];
        return {
          role: 'assistant',
          content: message.content ?? (toolCalls.length > 0 ? null : ''),
          ...(toolCalls.length > 0
            ? {
                tool_calls: toolCalls.map((call) => ({
                  id: call.id,
                  type: 'function',
                  function: { name: call.name, arguments: call.argumentsJson },
                })),
              }
            : {}),
        };
      }
      default:
        return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
    }
  });
}
