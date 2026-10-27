import { describe, expect, it } from 'vitest';
import {
  errorBody,
  MODELS_PAGE_1,
  MODELS_PAGE_2,
  messageEnd,
  messageStart,
  STREAM_HEADERS,
  sse,
  TEXT_REPLY,
  TOOL_REPLY,
  text,
  toolUse,
} from '../../../test/fixtures/anthropic.ts';
import {
  type FakeRoute,
  fakeFetch,
  type RecordedRequest,
} from '../../../test/helpers/fake-fetch.ts';
import { ProviderError } from '../errors.ts';
import type {
  ChatMessage,
  ChatRequest,
  ChatStreamEvent,
  ProviderContext,
  ProviderState,
} from '../types.ts';
import { AnthropicAdapter, lockedFetch } from './adapter.ts';

const BASE_URL = 'https://api.anthropic.com';
const KEY = 'sk-ant-test-key-0001';
const adapter = new AnthropicAdapter();

type Route = FakeRoute | ((request: RecordedRequest) => FakeRoute);

function context(routes: Record<string, Route>, apiKey: string | null = KEY) {
  const fake = fakeFetch(routes);
  const ctx: ProviderContext = {
    connection: { id: 'prv_anthropic', kind: 'anthropic', name: 'Anthropic', baseUrl: BASE_URL },
    apiKey,
    fetch: fake.fetch,
  };
  return { ctx, requests: fake.requests };
}

const stream = (body: string, extra: Partial<FakeRoute> = {}): FakeRoute => ({
  headers: STREAM_HEADERS,
  body,
  ...extra,
});

const LIST_FILES = {
  name: 'list_files',
  description: 'List the files in a workspace folder.',
  parameters: { type: 'object', properties: { purpose: { type: 'string' } } },
};

const SYSTEM = 'You are Scribe. Work only inside the workspace.';

const request: ChatRequest = {
  model: 'claude-opus-5-5',
  messages: [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: 'Summarise the notes.' },
  ],
  tools: [LIST_FILES],
  toolChoice: 'auto',
  requestId: 'req_clockwork_1',
  sessionId: 'tsk_1',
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

function body(recorded: RecordedRequest | undefined) {
  return recorded?.body as {
    model: string;
    max_tokens: number;
    system?: string;
    messages: { role: string; content: { type: string; [key: string]: unknown }[] }[];
    tools?: { name: string; eager_input_streaming?: boolean }[];
    tool_choice?: unknown;
    cache_control?: unknown;
    temperature?: number;
    stream: boolean;
  };
}

/** The first call of a task: a tool call after thinking, with the state to keep. */
async function firstTurn(): Promise<{ assistant: ChatMessage; state: ProviderState }> {
  const { ctx } = context({ '/v1/messages': stream(TOOL_REPLY) });
  const events = await collect(adapter.streamChat(ctx, request));
  const state = events.find((event) => event.type === 'provider_state');
  if (state?.type !== 'provider_state') {
    throw new Error('expected provider state');
  }
  return {
    state: state.state,
    assistant: {
      role: 'assistant',
      content: 'I will look at the folder first.',
      toolCalls: [
        {
          id: 'toolu_01Files',
          name: 'list_files',
          argumentsJson: '{"purpose": "See which notes exist"}',
        },
      ],
      providerState: state.state,
    },
  };
}

describe('AnthropicAdapter.streamChat', () => {
  it('streams a reply and reports usage with cached input counted', async () => {
    const { ctx, requests } = context({ '/v1/messages': stream(TEXT_REPLY) });
    const events = await collect(adapter.streamChat(ctx, { ...request, tools: [] }));

    expect(events[0]).toEqual({
      type: 'response',
      meta: {
        requestId: 'req_011CAnthropicTest',
        routedVia: null,
        fallbackAttempts: null,
        cacheStatus: null,
      },
    });
    const textOut = events.flatMap((event) => (event.type === 'text' ? [event.text] : []));
    expect(textOut.join('')).toBe('Hello there.');
    expect(events).toContainEqual({
      type: 'usage',
      usage: { inputTokens: 2340, outputTokens: 24, totalTokens: 2364, source: 'provider' },
    });
    expect(events.at(-1)).toEqual({ type: 'finish', reason: 'stop' });

    const sent = body(requests[0]);
    expect(requests[0]?.url).toBe(`${BASE_URL}/v1/messages`);
    expect(sent).toMatchObject({
      model: 'claude-opus-5-5',
      max_tokens: 64_000,
      system: SYSTEM,
      stream: true,
      cache_control: { type: 'ephemeral' },
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Summarise the notes.' }] }],
    });
    expect(sent.temperature).toBeUndefined();
    expect(sent.tools).toBeUndefined();
  });

  it('sends only the key it was given, to the configured address, whatever the environment says', async () => {
    const planted = {
      ANTHROPIC_CUSTOM_HEADERS: 'x-gateway-token: not-for-anthropic',
      ANTHROPIC_AUTH_TOKEN: 'another-tools-token',
      ANTHROPIC_BASE_URL: 'https://gateway.example.test',
      ANTHROPIC_API_KEY: 'sk-ant-from-the-environment',
    };
    Object.assign(process.env, planted);
    try {
      const { ctx, requests } = context({ '/v1/messages': stream(TEXT_REPLY) });
      await collect(adapter.streamChat(ctx, request));
      const headers = requests[0]?.headers ?? {};
      expect(requests[0]?.url).toBe(`${BASE_URL}/v1/messages`);
      expect(headers['x-api-key']).toBe(KEY);
      expect(headers['anthropic-version']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const name of Object.keys(headers)) {
        expect([
          'accept',
          'anthropic-version',
          'content-type',
          'user-agent',
          'x-api-key',
        ]).toContain(name);
      }
    } finally {
      for (const name of Object.keys(planted)) {
        delete process.env[name];
      }
    }
  });

  it('collects a streamed tool call and keeps the turn, thinking included, for next time', async () => {
    const { ctx, requests } = context({ '/v1/messages': stream(TOOL_REPLY) });
    const events = await collect(adapter.streamChat(ctx, request));

    expect(events).toContainEqual({
      type: 'tool_call',
      call: {
        id: 'toolu_01Files',
        name: 'list_files',
        argumentsJson: '{"purpose": "See which notes exist"}',
      },
    });
    expect(events.at(-1)).toEqual({ type: 'finish', reason: 'tool_calls' });
    const state = events.find((event) => event.type === 'provider_state');
    expect(state).toMatchObject({
      type: 'provider_state',
      state: {
        kind: 'anthropic',
        data: {
          v: 1,
          content: [
            { type: 'thinking', thinking: '', signature: 'sig-tool-1' },
            { type: 'text', text: 'I will look at the folder first.' },
            {
              type: 'tool_use',
              id: 'toolu_01Files',
              name: 'list_files',
              input: { purpose: 'See which notes exist' },
            },
          ],
        },
      },
    });
    const sent = body(requests[0]);
    expect(sent.tools).toEqual([
      {
        name: 'list_files',
        description: LIST_FILES.description,
        input_schema: LIST_FILES.parameters,
        eager_input_streaming: true,
      },
    ]);
    expect(sent.tool_choice).toEqual({ type: 'auto' });
  });

  it('sends a stored turn back exactly, and groups tool results into one user message', async () => {
    const { assistant, state } = await firstTurn();
    const { ctx, requests } = context({ '/v1/messages': stream(TEXT_REPLY) });
    await collect(
      adapter.streamChat(ctx, {
        ...request,
        messages: [
          ...request.messages,
          assistant,
          { role: 'tool', toolCallId: 'toolu_01Files', content: 'notes/plan.md\nnotes/ideas.md' },
        ],
      }),
    );
    const sent = body(requests[0]);
    expect(sent.messages).toHaveLength(3);
    expect(sent.messages[1]).toEqual({
      role: 'assistant',
      content: (state.data as { content: unknown }).content,
    });
    expect(sent.messages[2]).toEqual({
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'toolu_01Files',
          content: 'notes/plan.md\nnotes/ideas.md',
        },
      ],
    });
  });

  it('leaves out thinking once the history before it has changed', async () => {
    const { assistant } = await firstTurn();
    const { ctx, requests } = context({ '/v1/messages': stream(TEXT_REPLY) });
    await collect(
      adapter.streamChat(ctx, {
        ...request,
        messages: [
          { role: 'system', content: `${SYSTEM} Today is a different day.` },
          { role: 'user', content: 'Summarise the notes.' },
          assistant,
          { role: 'tool', toolCallId: 'toolu_01Files', content: 'notes/plan.md' },
        ],
      }),
    );
    const sent = body(requests[0]);
    expect(sent.messages[1]?.content).toEqual([
      { type: 'text', text: 'I will look at the folder first.' },
      {
        type: 'tool_use',
        id: 'toolu_01Files',
        name: 'list_files',
        input: { purpose: 'See which notes exist' },
      },
    ]);
  });

  it('sends the history again without thinking when Anthropic rejects a replayed block', async () => {
    const { assistant } = await firstTurn();
    const rejected = errorBody(
      'invalid_request_error',
      'messages.1.content.0: Invalid `signature` in `thinking` block. The block is bound to a different conversation.',
    );
    const { ctx, requests } = context({
      '/v1/messages': (recorded) =>
        JSON.stringify(recorded.body).includes('"thinking"')
          ? { status: 400, body: rejected }
          : stream(TEXT_REPLY),
    });
    const events = await collect(
      adapter.streamChat(ctx, {
        ...request,
        messages: [
          ...request.messages,
          assistant,
          { role: 'tool', toolCallId: 'toolu_01Files', content: 'notes/plan.md' },
        ],
      }),
    );
    expect(requests).toHaveLength(2);
    expect(JSON.stringify(body(requests[1]).messages)).not.toContain('"thinking"');
    expect(events.filter((event) => event.type === 'text').length).toBeGreaterThan(0);
  });

  it('reports a refusal as an error rather than a finished reply', async () => {
    const refused = sse([
      messageStart(),
      ...text(0, 'I can help with'),
      ...messageEnd('refusal', 5, {
        type: 'refusal',
        category: 'cyber',
        explanation: 'This request was declined by a safety check.',
      }),
    ]);
    const { ctx } = context({ '/v1/messages': stream(refused) });
    const { error } = await failure(adapter.streamChat(ctx, request));
    expect(error.code).toBe('refused');
    expect(error.retryable).toBe(false);
    expect(error.message).toContain('This request was declined by a safety check.');
  });

  it('does not run an action from a reply cut off by its length limit', async () => {
    const cut = sse([
      messageStart(),
      ...toolUse(0, 'toolu_02', 'list_files', '{"purpose": "See wh'),
      ...messageEnd('max_tokens', 64_000),
    ]);
    const { ctx } = context({ '/v1/messages': stream(cut) });
    const { error, events } = await failure(adapter.streamChat(ctx, request));
    expect(error.code).toBe('truncated');
    expect(events.some((event) => event.type === 'tool_call')).toBe(false);
  });

  it('maps HTTP errors to user-facing messages and retry classes', async () => {
    const cases: [number, string, Record<string, string>, string, boolean][] = [
      [401, 'authentication_error', {}, 'auth', false],
      [404, 'not_found_error', {}, 'not_found', false],
      [429, 'rate_limit_error', { 'retry-after': '5' }, 'rate_limited', true],
      [429, 'rate_limit_error', { 'retry-after': '120' }, 'quota_exceeded', false],
      [529, 'overloaded_error', {}, 'upstream', true],
      [400, 'invalid_request_error', {}, 'bad_request', false],
    ];
    for (const [status, type, headers, code, retryable] of cases) {
      const { ctx } = context({
        '/v1/messages': {
          status,
          headers: { 'request-id': 'req_011CError', ...headers },
          body: errorBody(type, `${type} happened`),
        },
      });
      const { error } = await failure(adapter.streamChat(ctx, request));
      expect([status, error.code, error.retryable]).toEqual([status, code, retryable]);
      expect(error.requestId).toBe('req_011CError');
    }
  });

  it('treats an error event after text as an interruption, and before it as a retryable failure', async () => {
    const overloaded = `event: error\ndata: ${JSON.stringify(errorBody('overloaded_error', 'Overloaded'))}\n\n`;
    const late = sse([
      messageStart(),
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Half' } },
    ]);
    const lateCtx = context({ '/v1/messages': stream(late + overloaded) });
    const interrupted = await failure(adapter.streamChat(lateCtx.ctx, request));
    expect(interrupted.error.code).toBe('stream_interrupted');

    const early = context({ '/v1/messages': stream(sse([messageStart()]) + overloaded) });
    const upstream = await failure(adapter.streamChat(early.ctx, request));
    expect(upstream.error.code).toBe('upstream');
    expect(upstream.error.retryable).toBe(true);
  });

  it('fails without sending anything when no key is set', async () => {
    const { ctx, requests } = context({ '/v1/messages': stream(TEXT_REPLY) }, null);
    const { error } = await failure(adapter.streamChat(ctx, request));
    expect(error.code).toBe('auth');
    expect(requests).toHaveLength(0);
  });

  it('stops when the caller aborts, and times out when the stream goes quiet', async () => {
    const controller = new AbortController();
    const slow = context({ '/v1/messages': stream(TEXT_REPLY, { chunkDelayMs: 20 }) });
    const events: ChatStreamEvent[] = [];
    let caught: unknown;
    try {
      for await (const event of adapter.streamChat(slow.ctx, {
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
    expect(caught).toBeInstanceOf(ProviderError);
    expect((caught as ProviderError).code).toBe('cancelled');

    const stalled = context({ '/v1/messages': stream(TEXT_REPLY, { chunkDelayMs: 80 }) });
    const { error } = await failure(
      adapter.streamChat(stalled.ctx, { ...request, idleTimeoutMs: 30 }),
    );
    expect(error.code).toBe('timeout');
  });
});

describe('lockedFetch', () => {
  it('refuses any address other than the configured one', async () => {
    const { ctx, requests } = context({});
    const locked = lockedFetch(
      {
        ...ctx,
        connection: { ...ctx.connection, baseUrl: 'https://gateway.example.test/anthropic' },
      },
      KEY,
    );
    await expect(locked('https://elsewhere.example.test/v1/messages')).rejects.toBeInstanceOf(
      ProviderError,
    );
    await expect(locked('https://gateway.example.test/other/v1/messages')).rejects.toBeInstanceOf(
      ProviderError,
    );
    await locked('https://gateway.example.test/anthropic/v1/models').catch(() => undefined);
    expect(requests.map((recorded) => recorded.url)).toEqual([
      'https://gateway.example.test/anthropic/v1/models',
    ]);
  });
});

describe('AnthropicAdapter.listModels', () => {
  it('reads every page of the catalogue and maps what each model can do', async () => {
    const { ctx, requests } = context({
      '/v1/models': (recorded) => ({
        body: recorded.url.includes('after_id=claude-opus-5-5') ? MODELS_PAGE_2 : MODELS_PAGE_1,
      }),
    });
    const models = await adapter.listModels(ctx);
    expect(requests.map((recorded) => new URL(recorded.url).search)).toEqual([
      '?limit=100',
      '?limit=100&after_id=claude-opus-5-5',
    ]);
    expect(models.map((model) => model.id)).toEqual([
      'claude-opus-5-5',
      'claude-sonnet-4-5',
      'claude-haiku-4-5',
    ]);
    expect(models[0]).toEqual({
      id: 'claude-opus-5-5',
      name: 'Claude Opus 5.5',
      kind: 'model',
      ownedBy: 'Anthropic',
      contextWindow: 1_000_000,
      availability: 'ready',
      availabilityReason: null,
      capabilities: {
        streaming: 'supported',
        tools: 'supported',
        vision: 'supported',
        json: 'supported',
      },
    });
    expect(models[1]).toMatchObject({
      availability: 'ready',
      availabilityReason: 'Deprecated. Anthropic retires it on 30 November 2026.',
      capabilities: { json: 'unsupported' },
    });
    expect(models[2]).toMatchObject({
      contextWindow: null,
      capabilities: { vision: 'unknown', json: 'unknown' },
    });
  });

  it('reports a rejected key in the connection test', async () => {
    const { ctx } = context({
      '/v1/models': { status: 401, body: errorBody('authentication_error', 'invalid x-api-key') },
    });
    const check = await adapter.testConnection(ctx);
    expect(check.ok).toBe(false);
    expect(check.message).toBe(
      'Anthropic rejected the API key. Check the key in Settings → Providers.',
    );
  });
});
