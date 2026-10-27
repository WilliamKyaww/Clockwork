/**
 * Responses shaped like the Anthropic Messages API: the documented streaming
 * events (a block is opened, extended by deltas and closed), error bodies and
 * the model catalogue. They are synthetic: no request reached Anthropic while
 * they were written.
 */

type Event = { type: string } & Record<string, unknown>;

/** Server-sent events as the API writes them: an `event:` line naming the type, then the data. */
export function sse(events: Event[]): string {
  return events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('');
}

export function messageStart(
  model = 'claude-opus-5-5',
  usage: Record<string, number> = {
    input_tokens: 412,
    output_tokens: 1,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
  },
): Event {
  return {
    type: 'message_start',
    message: {
      id: 'msg_01',
      type: 'message',
      role: 'assistant',
      model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage,
    },
  };
}

/** A thinking block as current models send it: no text (the default display), then a signature. */
export function thinking(index: number, signature: string): Event[] {
  return [
    {
      type: 'content_block_start',
      index,
      content_block: { type: 'thinking', thinking: '', signature: '' },
    },
    { type: 'content_block_delta', index, delta: { type: 'signature_delta', signature } },
    { type: 'content_block_stop', index },
  ];
}

export function text(index: number, ...pieces: string[]): Event[] {
  return [
    { type: 'content_block_start', index, content_block: { type: 'text', text: '' } },
    ...pieces.map((piece) => ({
      type: 'content_block_delta',
      index,
      delta: { type: 'text_delta', text: piece },
    })),
    { type: 'content_block_stop', index },
  ];
}

/** A tool call whose input arrives in fragments, as with eager input streaming. */
export function toolUse(index: number, id: string, name: string, ...fragments: string[]): Event[] {
  return [
    {
      type: 'content_block_start',
      index,
      content_block: { type: 'tool_use', id, name, input: {} },
    },
    ...fragments.map((partial_json) => ({
      type: 'content_block_delta',
      index,
      delta: { type: 'input_json_delta', partial_json },
    })),
    { type: 'content_block_stop', index },
  ];
}

export function messageEnd(
  stopReason: string,
  outputTokens = 24,
  stopDetails: Record<string, unknown> | null = null,
): Event[] {
  return [
    {
      type: 'message_delta',
      delta: { stop_reason: stopReason, stop_sequence: null, stop_details: stopDetails },
      usage: { output_tokens: outputTokens },
    },
    { type: 'message_stop' },
  ];
}

export const PING: Event = { type: 'ping' };

export const STREAM_HEADERS = {
  'content-type': 'text/event-stream',
  'request-id': 'req_011CAnthropicTest',
};

/** A reply after hidden thinking, with a keep-alive ping in the middle. */
export const TEXT_REPLY = sse([
  messageStart('claude-opus-5-5', {
    input_tokens: 40,
    output_tokens: 1,
    cache_creation_input_tokens: 300,
    cache_read_input_tokens: 2000,
  }),
  ...thinking(0, 'sig-text-1'),
  PING,
  ...text(1, 'Hello', ' there.'),
  ...messageEnd('end_turn', 24),
]);

/** Thinking, a sentence, then a call to list_files. */
export const TOOL_REPLY = sse([
  messageStart(),
  ...thinking(0, 'sig-tool-1'),
  ...text(1, 'I will look at the folder first.'),
  ...toolUse(2, 'toolu_01Files', 'list_files', '{"purp', 'ose": "See which ', 'notes exist"}'),
  ...messageEnd('tool_use', 61),
]);

export function errorBody(type: string, message: string): object {
  return { type: 'error', error: { type, message }, request_id: 'req_011CError' };
}

export const MODELS_PAGE_1 = {
  data: [
    {
      type: 'model',
      id: 'claude-opus-5-5',
      display_name: 'Claude Opus 5.5',
      created_at: '2026-09-01T00:00:00Z',
      max_input_tokens: 1_000_000,
      max_tokens: 128_000,
      lifecycle: 'active',
      deprecated_at: null,
      retires_at: null,
      line: 'opus',
      capabilities: {
        image_input: { supported: true },
        structured_outputs: { supported: true },
        thinking: { supported: true, types: { adaptive: { supported: true } } },
      },
    },
  ],
  has_more: true,
  first_id: 'claude-opus-5-5',
  last_id: 'claude-opus-5-5',
};

export const MODELS_PAGE_2 = {
  data: [
    {
      type: 'model',
      id: 'claude-sonnet-4-5',
      display_name: 'Claude Sonnet 4.5',
      created_at: '2025-09-29T00:00:00Z',
      max_input_tokens: 200_000,
      max_tokens: 64_000,
      lifecycle: 'deprecated',
      deprecated_at: '2026-08-01T00:00:00Z',
      retires_at: '2026-11-30T00:00:00Z',
      line: 'sonnet',
      capabilities: {
        image_input: { supported: true },
        structured_outputs: { supported: false },
      },
    },
    {
      type: 'model',
      id: 'claude-haiku-4-5',
      display_name: 'Claude Haiku 4.5',
      created_at: '2025-10-01T00:00:00Z',
      max_input_tokens: null,
      max_tokens: null,
      capabilities: null,
    },
  ],
  has_more: false,
  first_id: 'claude-sonnet-4-5',
  last_id: 'claude-haiku-4-5',
};
