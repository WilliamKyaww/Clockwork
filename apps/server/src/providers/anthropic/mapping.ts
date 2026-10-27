import { createHash } from 'node:crypto';
import type Anthropic from '@anthropic-ai/sdk';
import type { Capability } from '@clockwork/shared';
import type {
  ChatMessage,
  ChatRequest,
  FinishReason,
  ModelInfo,
  ProviderState,
  ToolDefinitionForModel,
  UsageReport,
} from '../types.ts';

/**
 * What Clockwork keeps of an assistant turn so it can be sent back exactly:
 * the content blocks in their original order, including the signed thinking
 * blocks, and a digest of everything the turn was produced after.
 */
export interface AnthropicTurnState {
  v: 1;
  content: Anthropic.ContentBlockParam[];
  prefix: string;
}

export function readTurnState(state: ProviderState | undefined): AnthropicTurnState | null {
  if (state?.kind !== 'anthropic') {
    return null;
  }
  const data = state.data as Partial<AnthropicTurnState> | null;
  return data?.v === 1 && Array.isArray(data.content) && typeof data.prefix === 'string'
    ? (data as AnthropicTurnState)
    : null;
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/**
 * A running digest of the request a turn was produced after: the system
 * prompt, the set of tools, then each message in order. A thinking block is
 * bound to exactly that history, so Anthropic rejects or drops it once
 * anything before it changes.
 */
class PrefixDigest {
  value: string;

  constructor(system: string | undefined, tools: Anthropic.Tool[] | undefined) {
    // Tools are bound as a set: reordering them changes nothing.
    const sorted = [...(tools ?? [])].sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    this.value = sha256(JSON.stringify({ system: system ?? null, tools: sorted }));
  }

  add(message: Anthropic.MessageParam): void {
    this.value = sha256(this.value + JSON.stringify(message));
  }
}

/** Anthropic accepts only letters, digits, `_` and `-` in tool call IDs. */
export function toolCallId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function parseInput(argumentsJson: string): unknown {
  try {
    const value: unknown = JSON.parse(argumentsJson || '{}');
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function toTool(tool: ToolDefinitionForModel): Anthropic.Tool {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters as Anthropic.Tool.InputSchema,
    // Large inputs (a whole file to write) stream as they are written instead of
    // arriving in one burst, which keeps the idle timeout from cutting them off.
    // The tool layer validates every input before it runs.
    eager_input_streaming: true,
  };
}

/** An assistant turn rebuilt from what Clockwork recorded, without thinking blocks. */
function plainContent(
  message: Extract<ChatMessage, { role: 'assistant' }>,
): Anthropic.ContentBlockParam[] {
  const blocks: Anthropic.ContentBlockParam[] = [];
  if (message.content) {
    blocks.push({ type: 'text', text: message.content });
  }
  for (const call of message.toolCalls ?? []) {
    blocks.push({
      type: 'tool_use',
      id: toolCallId(call.id),
      name: call.name,
      input: parseInput(call.argumentsJson),
    });
  }
  return blocks;
}

export interface BuiltRequest {
  system: string | undefined;
  tools: Anthropic.Tool[] | undefined;
  messages: Anthropic.MessageParam[];
  /** The digest a reply to this request is produced after. */
  prefix: string;
  /** Whether any stored turn was sent back verbatim, thinking included. */
  replayed: boolean;
}

/**
 * Converts Clockwork's conversation to the Messages API.
 *
 * - System messages become the top-level `system` prompt.
 * - Tool results and user text between two assistant turns become one user
 *   message, tool results first, as the API expects.
 * - A stored assistant turn goes back verbatim, thinking blocks included, while
 *   everything before it is unchanged. From the first turn whose history has
 *   changed (an edited system prompt, other tools, a shortened tool result),
 *   turns are rebuilt without thinking, as the API's own `drop_block` setting
 *   would do. Blocks removed from the end of the history leave the earlier
 *   ones valid.
 */
export function buildRequest(request: ChatRequest, options: { replay: boolean }): BuiltRequest {
  const systemParts = request.messages.flatMap((message) =>
    message.role === 'system' && message.content.trim() ? [message.content] : [],
  );
  const system = systemParts.length > 0 ? systemParts.join('\n\n') : undefined;
  const tools = request.tools && request.tools.length > 0 ? request.tools.map(toTool) : undefined;
  const digest = new PrefixDigest(system, tools);
  const messages: Anthropic.MessageParam[] = [];
  let replaying = options.replay;
  let replayed = false;
  let pending: Anthropic.ContentBlockParam[] = [];

  const push = (message: Anthropic.MessageParam) => {
    messages.push(message);
    digest.add(message);
  };
  const flush = () => {
    if (pending.length > 0) {
      // Tool results must lead the user message that answers a tool round.
      const results = pending.filter((block) => block.type === 'tool_result');
      const rest = pending.filter((block) => block.type !== 'tool_result');
      push({ role: 'user', content: [...results, ...rest] });
      pending = [];
    }
  };

  for (const message of request.messages) {
    if (message.role === 'system') {
      continue;
    }
    if (message.role === 'user') {
      if (message.content.trim()) {
        pending.push({ type: 'text', text: message.content });
      }
      continue;
    }
    if (message.role === 'tool') {
      pending.push({
        type: 'tool_result',
        tool_use_id: toolCallId(message.toolCallId),
        content: message.content || '(no output)',
      });
      continue;
    }
    flush();
    const state = readTurnState(message.providerState);
    let content: Anthropic.ContentBlockParam[];
    if (state && replaying && state.prefix === digest.value) {
      content = state.content;
      replayed = true;
    } else {
      if (state) {
        replaying = false;
      }
      content = plainContent(message);
    }
    if (content.length > 0) {
      push({ role: 'assistant', content });
    }
  }
  flush();
  return { system, tools, messages, prefix: digest.value, replayed };
}

/** A content block as it builds up from stream events. */
export type BlockDraft =
  | { type: 'text'; text: string }
  | { type: 'thinking'; thinking: string; signature: string }
  | { type: 'redacted_thinking'; data: string }
  | { type: 'tool_use'; id: string; name: string; json: string }
  | { type: 'other' };

export function draftFrom(block: Anthropic.RawContentBlockStartEvent['content_block']): BlockDraft {
  switch (block.type) {
    case 'text':
      return { type: 'text', text: block.text };
    case 'thinking':
      return { type: 'thinking', thinking: block.thinking, signature: block.signature };
    case 'redacted_thinking':
      return { type: 'redacted_thinking', data: block.data };
    case 'tool_use':
      return { type: 'tool_use', id: block.id, name: block.name, json: '' };
    default:
      // Server tools are never requested, so their blocks do not appear.
      return { type: 'other' };
  }
}

/** The block as it must be sent back on later requests. */
export function blockParam(draft: BlockDraft): Anthropic.ContentBlockParam | null {
  switch (draft.type) {
    case 'text':
      // The API rejects empty text blocks in a request.
      return draft.text.length > 0 ? { type: 'text', text: draft.text } : null;
    case 'thinking':
      return { type: 'thinking', thinking: draft.thinking, signature: draft.signature };
    case 'redacted_thinking':
      return { type: 'redacted_thinking', data: draft.data };
    case 'tool_use':
      return { type: 'tool_use', id: draft.id, name: draft.name, input: parseInput(draft.json) };
    default:
      return null;
  }
}

export function hasThinking(blocks: readonly BlockDraft[]): boolean {
  return blocks.some((block) => block.type === 'thinking' || block.type === 'redacted_thinking');
}

/**
 * Anthropic counts cached input separately. All of it was read by the model,
 * so Clockwork's input count is the sum.
 */
export function usageFrom(usage: {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}): UsageReport | null {
  const output = usage.output_tokens ?? null;
  const parts = [
    usage.input_tokens,
    usage.cache_creation_input_tokens,
    usage.cache_read_input_tokens,
  ].filter((value): value is number => typeof value === 'number');
  const input = parts.length > 0 ? parts.reduce((sum, value) => sum + value, 0) : null;
  if (input === null && output === null) {
    return null;
  }
  return {
    inputTokens: input,
    outputTokens: output,
    totalTokens: input !== null && output !== null ? input + output : null,
    source: 'provider',
  };
}

export function finishReason(reason: string | null | undefined): FinishReason {
  switch (reason) {
    case 'end_turn':
    case 'stop_sequence':
      return 'stop';
    case 'tool_use':
      return 'tool_calls';
    case 'max_tokens':
    case 'model_context_window_exceeded':
      return 'length';
    case 'refusal':
      return 'content_filter';
    default:
      return 'unknown';
  }
}

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

function support(value: { supported?: boolean } | null | undefined): Capability {
  if (typeof value?.supported !== 'boolean') {
    return 'unknown';
  }
  return value.supported ? 'supported' : 'unsupported';
}

/** Maps an entry of `GET /v1/models`. Fields are read defensively; older API versions omit some. */
export function mapModel(model: Anthropic.ModelInfo): ModelInfo {
  const capabilities = model.capabilities ?? null;
  const retires = model.retires_at ? day.format(new Date(model.retires_at)) : null;
  const reason =
    model.lifecycle === 'retired'
      ? 'Retired by Anthropic.'
      : model.lifecycle === 'deprecated'
        ? retires
          ? `Deprecated. Anthropic retires it on ${retires}.`
          : 'Deprecated by Anthropic.'
        : null;
  const maxInput = model.max_input_tokens;
  return {
    id: model.id,
    name: model.display_name || model.id,
    kind: 'model',
    ownedBy: 'Anthropic',
    contextWindow: typeof maxInput === 'number' && maxInput > 0 ? maxInput : null,
    availability: model.lifecycle === 'retired' ? 'unavailable' : 'ready',
    availabilityReason: reason,
    capabilities: {
      streaming: 'supported',
      // Every model the Messages API serves takes client tools; the catalogue
      // lists only the optional features.
      tools: 'supported',
      vision: support(capabilities?.image_input),
      json: support(capabilities?.structured_outputs),
    },
  };
}
