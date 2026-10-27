import { describe, expect, it } from 'vitest';
import {
  ESTIMATED_USAGE_STREAM,
  INCREMENTAL_TOOL_CALL_STREAM,
  MODELS_RESPONSE,
  ROUTED_HEADERS,
  STREAM_ERROR_STREAM,
  TEXT_STREAM,
  TOOL_CALL_STREAM,
  TRUNCATED_STREAM,
} from '../../../test/fixtures/freellmapi.ts';
import { connectionRefused, type FakeRoute, fakeFetch } from '../../../test/helpers/fake-fetch.ts';
import { ProviderError } from '../errors.ts';
import type { ChatRequest, ChatStreamEvent, ProviderContext } from '../types.ts';
import { joinUrl, OpenAICompatibleAdapter } from './adapter.ts';

const BASE_URL = 'http://localhost:3001/v1';

function context(
  routes: Record<string, FakeRoute>,
  apiKey: string | null = 'freellmapi-test-key-0001',
) {
  const fake = fakeFetch(routes);
  const ctx: ProviderContext = {
    connection: { id: 'prv_test', kind: 'freellmapi', name: 'FreeLLMAPI', baseUrl: BASE_URL },
    apiKey,
    fetch: fake.fetch,
  };
  return { ctx, requests: fake.requests };
}

const request: ChatRequest = {
  model: 'gemini-2.5-flash',
  messages: [{ role: 'user', content: 'Hello?' }],
  requestId: 'clockwork-req-1',
  sessionId: 'conv_1',
};

async function collect(iterable: AsyncIterable<ChatStreamEvent>): Promise<ChatStreamEvent[]> {
  const events: ChatStreamEvent[] = [];
  for await (const event of iterable) {
    events.push(event);
  }
  return events;
}

async function failure(
  iterable: AsyncIterable<ChatStreamEvent>,
): Promise<{ error: ProviderError; events: ChatStreamEvent[] }> {
  const events: ChatStreamEvent[] = [];
  try {
    for await (const event of iterable) {
      events.push(event);
    }
  } catch (error) {
    expect(error).toBeInstanceOf(ProviderError);
    return { error: error as ProviderError, events };
  }
  throw new Error('expected the stream to fail');
}

const adapter = new OpenAICompatibleAdapter('freellmapi');

describe('joinUrl', () => {
  it('joins without doubling slashes', () => {
    expect(joinUrl('http://h/v1/', '/models')).toBe('http://h/v1/models');
    expect(joinUrl('http://h/v1', 'chat/completions')).toBe('http://h/v1/chat/completions');
  });
});

describe('OpenAICompatibleAdapter.listModels (FreeLLMAPI dialect)', () => {
  it('maps catalogue entries, routers, capabilities and availability', async () => {
    const { ctx, requests } = context({ '/v1/models': { body: MODELS_RESPONSE } });
    const models = await adapter.listModels(ctx);
    expect(requests[0]?.headers.authorization).toBe('Bearer freellmapi-test-key-0001');
    expect(models.map((model) => model.id)).toEqual([
      'auto',
      'auto:fast',
      'gemini-2.5-flash',
      'llama-3.3-70b',
      'qwen3-coder',
    ]);

    const auto = models[0];
    expect(auto?.kind).toBe('router');
    expect(auto?.capabilities.tools).toBe('unknown');
    expect(auto?.availability).toBe('unknown');

    const gemini = models[2];
    expect(gemini).toMatchObject({
      kind: 'model',
      contextWindow: 1_048_576,
      availability: 'ready',
      ownedBy: 'google',
      capabilities: {
        tools: 'supported',
        json: 'supported',
        vision: 'unknown',
        streaming: 'supported',
      },
    });

    expect(models[3]).toMatchObject({
      availability: 'needs_key',
      capabilities: { tools: 'unsupported' },
    });
    expect(models[4]?.availability).toBe('exhausted');
  });

  it('rejects a body that is not a model list', async () => {
    const { ctx } = context({ '/v1/models': { body: { hello: 'world' } } });
    await expect(adapter.listModels(ctx)).rejects.toMatchObject({ code: 'protocol' });
  });

  it('reports an unreachable server helpfully', async () => {
    const { ctx } = context({ '/v1/models': { error: connectionRefused() } });
    await expect(adapter.listModels(ctx)).rejects.toMatchObject({
      code: 'network',
      message: expect.stringContaining('Is FreeLLMAPI running?'),
    });
  });

  it('maps a rejected key to an auth error', async () => {
    const { ctx } = context({
      '/v1/models': {
        status: 401,
        body: { error: { message: 'Invalid API key', type: 'authentication_error' } },
      },
    });
    await expect(adapter.listModels(ctx)).rejects.toMatchObject({ code: 'auth', status: 401 });
  });
});

describe('OpenAICompatibleAdapter.testConnection', () => {
  it('summarises a healthy connection', async () => {
    const { ctx } = context({ '/v1/models': { body: MODELS_RESPONSE } });
    const result = await adapter.testConnection(ctx);
    expect(result).toMatchObject({ ok: true, modelCount: 5, readyModelCount: 1 });
  });

  it('reports failure without throwing', async () => {
    const { ctx } = context({ '/v1/models': { error: connectionRefused() } });
    const result = await adapter.testConnection(ctx);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('connection was refused');
  });
});

describe('OpenAICompatibleAdapter.streamChat', () => {
  it('streams text, captures routing headers and provider usage', async () => {
    const { ctx, requests } = context({
      '/v1/chat/completions': { headers: ROUTED_HEADERS, body: TEXT_STREAM },
    });
    const events = await collect(adapter.streamChat(ctx, request));

    const sent = requests[0];
    expect(sent?.headers['x-request-id']).toBe('clockwork-req-1');
    expect(sent?.headers['x-session-id']).toBe('conv_1');
    expect(sent?.body).toMatchObject({
      model: 'gemini-2.5-flash',
      stream: true,
      stream_options: { include_usage: true },
    });
    expect(sent?.body).not.toHaveProperty('tools');

    expect(events[0]).toEqual({
      type: 'response',
      meta: {
        requestId: 'req-123',
        routedVia: 'google/gemini-2.5-flash',
        fallbackAttempts: 1,
        cacheStatus: 'MISS',
      },
    });
    const text = events.flatMap((event) => (event.type === 'text' ? [event.text] : [])).join('');
    expect(text).toBe('Hello, world');
    expect(events).toContainEqual({
      type: 'usage',
      usage: { inputTokens: 12, outputTokens: 4, totalTokens: 16, source: 'provider' },
    });
    expect(events.at(-1)).toEqual({ type: 'finish', reason: 'stop' });
  });

  it('labels gateway-estimated usage', async () => {
    const { ctx } = context({
      '/v1/chat/completions': { headers: ROUTED_HEADERS, body: ESTIMATED_USAGE_STREAM },
    });
    const events = await collect(adapter.streamChat(ctx, request));
    expect(events).toContainEqual({
      type: 'usage',
      usage: { inputTokens: 5, outputTokens: 1, totalTokens: 6, source: 'provider_estimate' },
    });
  });

  it('sends tools and emits complete tool calls', async () => {
    const { ctx, requests } = context({
      '/v1/chat/completions': { headers: ROUTED_HEADERS, body: TOOL_CALL_STREAM },
    });
    const events = await collect(
      adapter.streamChat(ctx, {
        ...request,
        tools: [
          {
            name: 'read_file',
            description: 'Read a file',
            parameters: { type: 'object', properties: {} },
          },
        ],
      }),
    );
    expect(requests[0]?.body).toMatchObject({
      tools: [{ type: 'function', function: { name: 'read_file' } }],
      tool_choice: 'auto',
    });
    expect(events).toContainEqual({
      type: 'tool_call',
      call: { id: 'call_abc', name: 'read_file', argumentsJson: '{"path":"notes/todo.md"}' },
    });
    expect(events.at(-1)).toEqual({ type: 'finish', reason: 'tool_calls' });
  });

  it('assembles incremental tool-call deltas', async () => {
    const { ctx } = context({
      '/v1/chat/completions': { headers: ROUTED_HEADERS, body: INCREMENTAL_TOOL_CALL_STREAM },
    });
    const events = await collect(adapter.streamChat(ctx, request));
    expect(events).toContainEqual({
      type: 'tool_call',
      call: { id: 'call_1', name: 'fetch_url', argumentsJson: '{"url":"https://example.com"}' },
    });
  });

  it('turns a stream_error frame into stream_interrupted after partial output', async () => {
    const { ctx } = context({
      '/v1/chat/completions': { headers: ROUTED_HEADERS, body: STREAM_ERROR_STREAM },
    });
    const { error, events } = await failure(adapter.streamChat(ctx, request));
    expect(error.code).toBe('stream_interrupted');
    expect(error.providerMessage).toContain('stream interrupted');
    expect(events.some((event) => event.type === 'text')).toBe(true);
  });

  it('detects a truncated stream', async () => {
    const { ctx } = context({
      '/v1/chat/completions': { headers: ROUTED_HEADERS, body: TRUNCATED_STREAM },
    });
    const { error } = await failure(adapter.streamChat(ctx, request));
    expect(error.code).toBe('stream_interrupted');
  });

  it.each([
    [401, { error: { message: 'Invalid API key', type: 'authentication_error' } }, {}, 'auth'],
    [
      404,
      {
        error: { message: 'Unknown model', type: 'invalid_request_error', code: 'model_not_found' },
      },
      {},
      'not_found',
    ],
    [422, { error: { message: 'No tools model', code: 'no_tools_model' } }, {}, 'capability'],
    [
      429,
      { error: { message: 'Monthly quota', code: 'quota_exceeded' } },
      { 'retry-after': '86400' },
      'quota_exceeded',
    ],
    [
      429,
      { error: { message: 'Slow down', type: 'rate_limit_error' } },
      { 'retry-after': '2' },
      'rate_limited',
    ],
    [503, { error: { message: 'No providers', code: 'no_providers_configured' } }, {}, 'upstream'],
  ] as const)('maps HTTP %i to %s', async (status, body, headers, code) => {
    const { ctx } = context({ '/v1/chat/completions': { status, body, headers } });
    const { error } = await failure(adapter.streamChat(ctx, request));
    expect(error.code).toBe(code);
    expect(error.status).toBe(status);
  });

  it('marks short rate limits as retryable and long ones as not', async () => {
    const short = context({
      '/v1/chat/completions': { status: 429, body: {}, headers: { 'retry-after': '2' } },
    });
    const long = context({
      '/v1/chat/completions': { status: 429, body: {}, headers: { 'retry-after': '3600' } },
    });
    expect((await failure(adapter.streamChat(short.ctx, request))).error.retryable).toBe(true);
    expect((await failure(adapter.streamChat(long.ctx, request))).error.retryable).toBe(false);
  });

  it('accepts a non-streaming JSON answer', async () => {
    const { ctx } = context({
      '/v1/chat/completions': {
        body: {
          execution_id: 'exec-1',
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: 'Plain answer' },
              finish_reason: 'stop',
            },
          ],
          usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5, estimated: true },
        },
      },
    });
    const events = await collect(adapter.streamChat(ctx, request));
    expect(events).toContainEqual({ type: 'text', text: 'Plain answer' });
    expect(events).toContainEqual({
      type: 'usage',
      usage: { inputTokens: 3, outputTokens: 2, totalTokens: 5, source: 'provider_estimate' },
    });
  });

  it('stops when the caller aborts', async () => {
    const controller = new AbortController();
    const { ctx } = context({
      '/v1/chat/completions': { headers: ROUTED_HEADERS, body: TEXT_STREAM, chunkDelayMs: 5 },
    });
    const events: ChatStreamEvent[] = [];
    let caught: unknown;
    try {
      for await (const event of adapter.streamChat(ctx, {
        ...request,
        signal: controller.signal,
      })) {
        events.push(event);
        if (event.type === 'response') {
          controller.abort();
        }
      }
    } catch (error) {
      caught = error;
    }
    expect(caught).toMatchObject({ code: 'cancelled' });
  });

  it('times out when the provider goes silent', async () => {
    const { ctx } = context({
      '/v1/chat/completions': { headers: ROUTED_HEADERS, body: TEXT_STREAM, chunkDelayMs: 200 },
    });
    const { error } = await failure(adapter.streamChat(ctx, { ...request, idleTimeoutMs: 50 }));
    expect(error.code).toBe('timeout');
  });

  it('never puts the API key anywhere but the authorization header', async () => {
    const { ctx, requests } = context({
      '/v1/chat/completions': { headers: ROUTED_HEADERS, body: TEXT_STREAM },
    });
    await collect(adapter.streamChat(ctx, request));
    const sent = requests[0];
    expect(sent?.url).not.toContain('freellmapi-test-key');
    expect(JSON.stringify(sent?.body)).not.toContain('freellmapi-test-key');
  });
});

describe('OpenAICompatibleAdapter (OpenAI dialect)', () => {
  const openai = new OpenAICompatibleAdapter('openai');

  function openaiContext(routes: Record<string, FakeRoute>) {
    const fake = fakeFetch(routes);
    const ctx: ProviderContext = {
      connection: {
        id: 'prv_openai',
        kind: 'openai',
        name: 'OpenAI',
        baseUrl: 'https://api.openai.com/v1',
      },
      apiKey: 'sk-test-openai-0001',
      fetch: fake.fetch,
    };
    return { ctx, requests: fake.requests };
  }

  it('lists only the models Chat Completions can use', async () => {
    const ids = [
      'gpt-5.1',
      'gpt-4o-mini',
      'o4-mini',
      'text-embedding-3-large',
      'whisper-1',
      'tts-1-hd',
      'dall-e-3',
      'omni-moderation-latest',
      'gpt-image-1',
      'gpt-4o-realtime-preview',
      'gpt-4o-audio-preview',
      'gpt-4o-transcribe',
      'babbage-002',
    ];
    const { ctx } = openaiContext({
      '/v1/models': {
        body: {
          object: 'list',
          data: ids.map((id) => ({ id, object: 'model', created: 0, owned_by: 'openai' })),
        },
      },
    });
    const models = await openai.listModels(ctx);
    expect(models.map((model) => model.id)).toEqual(['gpt-5.1', 'gpt-4o-mini', 'o4-mini']);
    expect(models[0]?.capabilities).toEqual({
      streaming: 'unknown',
      tools: 'unknown',
      vision: 'unknown',
      json: 'unknown',
    });
  });

  it('keeps Clockwork’s session identifier to itself', async () => {
    const { ctx, requests } = openaiContext({
      '/v1/chat/completions': { headers: ROUTED_HEADERS, body: TEXT_STREAM },
    });
    await collect(openai.streamChat(ctx, request));
    expect(requests[0]?.headers['x-session-id']).toBeUndefined();
    expect(requests[0]?.headers.authorization).toBe('Bearer sk-test-openai-0001');
  });

  it('reads an exhausted balance as a quota error, not a rate limit', async () => {
    const { ctx } = openaiContext({
      '/v1/chat/completions': {
        status: 429,
        body: {
          error: {
            message: 'You exceeded your current quota.',
            type: 'insufficient_quota',
            code: 'insufficient_quota',
          },
        },
      },
    });
    const { error } = await failure(openai.streamChat(ctx, request));
    expect(error.code).toBe('quota_exceeded');
    expect(error.retryable).toBe(false);
  });
});
