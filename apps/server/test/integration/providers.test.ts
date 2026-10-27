import type { ConversationDetailDto, ProviderDto, SendMessageResultDto } from '@clockwork/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { MODELS_RESPONSE, ROUTED_HEADERS, TEXT_STREAM } from '../fixtures/freellmapi.ts';
import { createHarness, type TestHarness } from '../helpers/context.ts';
import { fakeFetch } from '../helpers/fake-fetch.ts';

const KEY = 'freellmapi-integration-key-7777';
let h: TestHarness | undefined;

afterEach(async () => {
  await h?.close();
  h = undefined;
});

function freellmapiFetch() {
  return fakeFetch({
    '/v1/models': { body: MODELS_RESPONSE },
    '/v1/chat/completions': { headers: ROUTED_HEADERS, body: TEXT_STREAM },
  });
}

async function addFreeLLMAPI(
  harness: TestHarness,
  apiKey: string | null = KEY,
): Promise<ProviderDto> {
  const response = await harness.app.inject({
    method: 'POST',
    url: '/api/providers',
    headers: harness.headers,
    payload: {
      kind: 'freellmapi',
      name: 'FreeLLMAPI',
      baseUrl: 'http://localhost:3001/v1',
      ...(apiKey ? { apiKey } : {}),
    },
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<ProviderDto>();
}

describe('provider configuration', () => {
  it('stores the key in the secret store and only ever returns a hint', async () => {
    const fake = freellmapiFetch();
    h = await createHarness({ mockProvider: false, fetch: fake.fetch });
    const provider = await addFreeLLMAPI(h);
    expect(provider.secret).toEqual({
      configured: true,
      hint: 'freellmapi-…7777',
      source: 'memory',
    });
    expect(h.secretStore.get(`provider:${provider.id}`)).toBe(KEY);

    // The first provider becomes the default.
    const settings = (
      await h.app.inject({ method: 'GET', url: '/api/settings', headers: h.headers })
    ).json();
    expect(settings.defaultProviderId).toBe(provider.id);

    for (const url of [
      '/api/providers',
      `/api/providers/${provider.id}`,
      '/api/system/status',
      '/api/settings',
    ]) {
      const body = (await h.app.inject({ method: 'GET', url, headers: h.headers })).body;
      expect(body).not.toContain('integration-key');
    }
  });

  it('tests the connection and caches the model catalogue', async () => {
    const fake = freellmapiFetch();
    h = await createHarness({ mockProvider: false, fetch: fake.fetch });
    const provider = await addFreeLLMAPI(h);

    const test = await h.app.inject({
      method: 'POST',
      url: `/api/providers/${provider.id}/test`,
      headers: h.headers,
      payload: {},
    });
    expect(test.json()).toMatchObject({ ok: true, modelCount: 5, readyModelCount: 1 });
    expect(fake.requests[0]?.headers.authorization).toBe(`Bearer ${KEY}`);

    const refreshed = await h.app.inject({
      method: 'POST',
      url: `/api/providers/${provider.id}/models/refresh`,
      headers: h.headers,
      payload: {},
    });
    expect(refreshed.statusCode).toBe(200);
    const models = (
      await h.app.inject({ method: 'GET', url: '/api/models', headers: h.headers })
    ).json<{ id: string }[]>();
    expect(models.map((model) => model.id)).toContain('gemini-2.5-flash');

    const after = (
      await h.app.inject({
        method: 'GET',
        url: `/api/providers/${provider.id}`,
        headers: h.headers,
      })
    ).json<ProviderDto>();
    expect(after.health.state).toBe('ok');
  });

  it('chats through FreeLLMAPI and records the upstream that served the reply', async () => {
    const fake = freellmapiFetch();
    h = await createHarness({ mockProvider: false, fetch: fake.fetch });
    const provider = await addFreeLLMAPI(h);
    const conversation = (
      await h.app.inject({
        method: 'POST',
        url: '/api/conversations',
        headers: h.headers,
        payload: { providerId: provider.id, modelId: 'gemini-2.5-flash' },
      })
    ).json<{ id: string }>();
    const sent = (
      await h.app.inject({
        method: 'POST',
        url: `/api/conversations/${conversation.id}/messages`,
        headers: h.headers,
        payload: { content: 'Say hello' },
      })
    ).json<SendMessageResultDto>();
    await h.ctx.chat.waitForGeneration(sent.assistantMessage.id);

    const detail = (
      await h.app.inject({
        method: 'GET',
        url: `/api/conversations/${conversation.id}`,
        headers: h.headers,
      })
    ).json<ConversationDetailDto>();
    expect(detail.messages[1]).toMatchObject({
      content: 'Hello, world',
      status: 'complete',
      routedVia: 'google/gemini-2.5-flash',
      usage: { inputTokens: 12, outputTokens: 4, totalTokens: 16, source: 'provider' },
    });
    const chatRequest = fake.requests.find((request) => request.url.endsWith('/chat/completions'));
    expect(chatRequest?.headers['x-session-id']).toBe(conversation.id);
    expect(chatRequest?.body).toMatchObject({ model: 'gemini-2.5-flash' });
  });

  it('asks for the key before chatting with FreeLLMAPI', async () => {
    h = await createHarness({ mockProvider: false, fetch: freellmapiFetch().fetch });
    const provider = await addFreeLLMAPI(h, null);
    const conversation = (
      await h.app.inject({
        method: 'POST',
        url: '/api/conversations',
        headers: h.headers,
        payload: { providerId: provider.id, modelId: 'auto' },
      })
    ).json<{ id: string }>();
    const response = await h.app.inject({
      method: 'POST',
      url: `/api/conversations/${conversation.id}/messages`,
      headers: h.headers,
      payload: { content: 'Hello' },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error).toMatchObject({ code: 'provider_not_configured' });
    expect(response.json().error.message).toContain('API key');
  });

  it('uses an environment key without storing it', async () => {
    const fake = freellmapiFetch();
    h = await createHarness({ mockProvider: false, fetch: fake.fetch });
    const provider = await addFreeLLMAPI(h, null);
    // Recreate the harness environment overlay for this provider id.
    await h.close();
    h = await createHarness({
      mockProvider: false,
      fetch: fake.fetch,
      env: {
        [`CLOCKWORK_SECRET_${provider.id.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`]:
          'freellmapi-env-key-1234',
      },
    });
    // A new in-memory database: insert the same provider id directly.
    h.ctx.db.run(
      `INSERT INTO providers (id, kind, name, base_url, enabled, created_at, updated_at)
       VALUES (:id, 'freellmapi', 'FreeLLMAPI', 'http://localhost:3001/v1', 1, 'now', 'now')`,
      { id: provider.id },
    );
    const dto = (
      await h.app.inject({
        method: 'GET',
        url: `/api/providers/${provider.id}`,
        headers: h.headers,
      })
    ).json<ProviderDto>();
    expect(dto.secret).toEqual({
      configured: true,
      hint: 'freellmapi-…1234',
      source: 'environment',
    });
  });

  it('removes and replaces keys, and forgets them when the provider is deleted', async () => {
    h = await createHarness({ mockProvider: false, fetch: freellmapiFetch().fetch });
    const provider = await addFreeLLMAPI(h);
    const removed = await h.app.inject({
      method: 'PATCH',
      url: `/api/providers/${provider.id}`,
      headers: h.headers,
      payload: { apiKey: null },
    });
    expect(removed.json<ProviderDto>().secret.configured).toBe(false);

    await h.app.inject({
      method: 'PATCH',
      url: `/api/providers/${provider.id}`,
      headers: h.headers,
      payload: { apiKey: 'freellmapi-replacement-5555' },
    });
    expect(h.secretStore.get(`provider:${provider.id}`)).toBe('freellmapi-replacement-5555');

    const deleted = await h.app.inject({
      method: 'DELETE',
      url: `/api/providers/${provider.id}`,
      headers: h.headers,
    });
    expect(deleted.statusCode).toBe(204);
    expect(h.secretStore.get(`provider:${provider.id}`)).toBeNull();
    const settings = (
      await h.app.inject({ method: 'GET', url: '/api/settings', headers: h.headers })
    ).json();
    expect(settings.defaultProviderId).toBeNull();
  });

  it('rejects invalid provider input', async () => {
    h = await createHarness({ mockProvider: false });
    const response = await h.app.inject({
      method: 'POST',
      url: '/api/providers',
      headers: h.headers,
      payload: { kind: 'freellmapi', name: 'X', baseUrl: 'ftp://example.com' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('validation_failed');
  });

  it('hides and refuses the mock provider outside development mode', async () => {
    h = await createHarness({ mockProvider: false });
    const providers = (
      await h.app.inject({ method: 'GET', url: '/api/providers', headers: h.headers })
    ).json<ProviderDto[]>();
    expect(providers).toEqual([]);
    const response = await h.app.inject({
      method: 'POST',
      url: '/api/providers',
      headers: h.headers,
      payload: { kind: 'mock', name: 'Mock', baseUrl: 'http://localhost/mock' },
    });
    expect(response.statusCode).toBe(403);
  });
});
