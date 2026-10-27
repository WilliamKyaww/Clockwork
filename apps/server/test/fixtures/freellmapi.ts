/**
 * Fixtures modelled on FreeLLMAPI's documented and source-verified behaviour
 * (see docs/research/architecture-research.md §3). They are synthetic: no
 * live FreeLLMAPI instance was available when they were written.
 */

export const MODELS_RESPONSE = {
  object: 'list',
  data: [
    {
      id: 'auto',
      object: 'model',
      created: 0,
      owned_by: 'freellmapi',
      name: 'Auto (fallback chain)',
    },
    {
      id: 'auto:fast',
      object: 'model',
      created: 0,
      owned_by: 'freellmapi',
      name: 'Auto — fastest',
    },
    {
      id: 'gemini-2.5-flash',
      object: 'model',
      created: 0,
      owned_by: 'google',
      name: 'Gemini 2.5 Flash',
      context_window: 1_048_576,
      context_length: 1_048_576,
      available: true,
      unavailable_reason: null,
      execution_status: 'ready',
      supported_parameters: [
        'temperature',
        'max_tokens',
        'tools',
        'tool_choice',
        'response_format',
      ],
    },
    {
      id: 'llama-3.3-70b',
      object: 'model',
      created: 0,
      owned_by: 'groq',
      name: 'Llama 3.3 70B',
      context_window: 131_072,
      context_length: 131_072,
      available: false,
      unavailable_reason: 'no_key',
      execution_status: 'needsKey',
      supported_parameters: ['temperature', 'max_tokens'],
    },
    {
      id: 'qwen3-coder',
      object: 'model',
      created: 0,
      owned_by: 'openrouter',
      name: 'Qwen3 Coder',
      context_window: 262_144,
      available: true,
      execution_status: 'exhausted',
      supported_parameters: ['tools'],
    },
  ],
};

function frame(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

const base = {
  id: 'chatcmpl-1',
  object: 'chat.completion.chunk',
  created: 1,
  model: 'gemini-2.5-flash',
};

/** A plain text answer followed by FreeLLMAPI's trailing usage frame. */
export const TEXT_STREAM = [
  frame({
    ...base,
    choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }],
  }),
  frame({ ...base, choices: [{ index: 0, delta: { content: 'Hello' }, finish_reason: null }] }),
  frame({ ...base, choices: [{ index: 0, delta: { content: ', world' }, finish_reason: null }] }),
  ': keep-alive comment\n\n',
  frame({ ...base, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }),
  frame({
    ...base,
    choices: [],
    usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 },
  }),
  'data: [DONE]\n\n',
].join('');

/** Usage the gateway estimated because the upstream reported none. */
export const ESTIMATED_USAGE_STREAM = [
  frame({ ...base, choices: [{ index: 0, delta: { content: 'Hi' }, finish_reason: null }] }),
  frame({ ...base, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }),
  frame({
    ...base,
    choices: [],
    usage: { prompt_tokens: 5, completion_tokens: 1, total_tokens: 6, estimated: true },
  }),
  'data: [DONE]\n\n',
].join('');

/** FreeLLMAPI buffers tool-call deltas and emits complete calls in one chunk. */
export const TOOL_CALL_STREAM = [
  frame({
    ...base,
    choices: [
      {
        index: 0,
        delta: {
          tool_calls: [
            {
              index: 0,
              id: 'call_abc',
              type: 'function',
              function: { name: 'read_file', arguments: '{"path":"notes/todo.md"}' },
            },
          ],
        },
        finish_reason: null,
      },
    ],
  }),
  frame({ ...base, choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }),
  frame({
    ...base,
    choices: [],
    usage: { prompt_tokens: 40, completion_tokens: 9, total_tokens: 49 },
  }),
  'data: [DONE]\n\n',
].join('');

/** OpenAI-style incremental tool-call deltas (arguments split across chunks). */
export const INCREMENTAL_TOOL_CALL_STREAM = [
  frame({
    ...base,
    choices: [
      {
        index: 0,
        delta: {
          tool_calls: [
            {
              index: 0,
              id: 'call_1',
              type: 'function',
              function: { name: 'fetch_url', arguments: '' },
            },
          ],
        },
        finish_reason: null,
      },
    ],
  }),
  frame({
    ...base,
    choices: [
      {
        index: 0,
        delta: { tool_calls: [{ index: 0, function: { arguments: '{"url":"https:' } }] },
        finish_reason: null,
      },
    ],
  }),
  frame({
    ...base,
    choices: [
      {
        index: 0,
        delta: { tool_calls: [{ index: 0, function: { arguments: '//example.com"}' } }] },
        finish_reason: null,
      },
    ],
  }),
  frame({ ...base, choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }),
  'data: [DONE]\n\n',
].join('');

/** A mid-stream upstream failure after content has been sent. */
export const STREAM_ERROR_STREAM = [
  frame({ ...base, choices: [{ index: 0, delta: { content: 'Partial' }, finish_reason: null }] }),
  frame({ error: { message: 'Provider error (Groq): stream interrupted', type: 'stream_error' } }),
  'data: [DONE]\n\n',
].join('');

/** The connection closes without a finish reason or [DONE]. */
export const TRUNCATED_STREAM = frame({
  ...base,
  choices: [{ index: 0, delta: { content: 'Cut' }, finish_reason: null }],
});

export const ROUTED_HEADERS = {
  'content-type': 'text/event-stream',
  'x-request-id': 'req-123',
  'x-routed-via': 'google/gemini-2.5-flash',
  'x-fallback-attempts': '1',
  'x-freellm-cache': 'MISS',
};
