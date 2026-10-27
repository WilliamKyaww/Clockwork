import type { ConversationDetailDto, SendMessageResultDto, ServerEvent } from '@clockwork/shared';
import { topics } from '@clockwork/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHarness, type TestHarness } from '../helpers/context.ts';

let h: TestHarness;

beforeEach(async () => {
  h = await createHarness();
});

afterEach(async () => {
  await h.close();
});

async function createConversation(): Promise<string> {
  const response = await h.app.inject({
    method: 'POST',
    url: '/api/conversations',
    headers: h.headers,
    payload: {},
  });
  expect(response.statusCode).toBe(201);
  return response.json<{ id: string }>().id;
}

async function send(conversationId: string, content: string): Promise<SendMessageResultDto> {
  const response = await h.app.inject({
    method: 'POST',
    url: `/api/conversations/${conversationId}/messages`,
    headers: h.headers,
    payload: { content },
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<SendMessageResultDto>();
}

async function conversation(id: string): Promise<ConversationDetailDto> {
  const response = await h.app.inject({
    method: 'GET',
    url: `/api/conversations/${id}`,
    headers: h.headers,
  });
  expect(response.statusCode).toBe(200);
  return response.json<ConversationDetailDto>();
}

describe('chat with the mock provider', () => {
  it('starts with the mock provider configured as the default', async () => {
    const settings = (
      await h.app.inject({ method: 'GET', url: '/api/settings', headers: h.headers })
    ).json();
    expect(settings).toEqual({
      defaultProviderId: 'prv_mock',
      defaultModelId: 'mock-echo',
      theme: 'system',
      density: 'balanced',
      startView: 'chat',
      notifications: false,
    });
    const models = (
      await h.app.inject({ method: 'GET', url: '/api/models', headers: h.headers })
    ).json<{ id: string }[]>();
    expect(models.map((model) => model.id)).toEqual(['mock-echo', 'mock-small']);
  });

  it('streams a reply, persists it and records usage', async () => {
    const id = await createConversation();
    const events: ServerEvent[] = [];
    const unsubscribe = h.ctx.hub.subscribe([topics.conversation(id)], (event) =>
      events.push(event.event),
    );

    const result = await send(id, 'What is the capital of France?');
    expect(result.userMessage).toMatchObject({ role: 'user', status: 'complete' });
    expect(result.assistantMessage).toMatchObject({
      role: 'assistant',
      status: 'streaming',
      content: '',
    });
    expect(result.conversation.title).toBe('What is the capital of France?');

    await h.ctx.chat.waitForGeneration(result.assistantMessage.id);
    unsubscribe();

    const detail = await conversation(id);
    const reply = detail.messages[1];
    expect(reply).toMatchObject({
      status: 'complete',
      providerId: 'prv_mock',
      modelId: 'mock-echo',
      routedVia: 'mock/mock-echo',
      error: null,
    });
    expect(reply?.content).toContain('What is the capital of France?');
    expect(reply?.usage?.source).toBe('provider');

    // Deltas reconstruct the stored content exactly, with contiguous offsets.
    const deltas = events.filter((event) => event.type === 'message.delta');
    let rebuilt = '';
    for (const delta of deltas) {
      expect(delta.offset).toBe(rebuilt.length);
      rebuilt += delta.text;
    }
    expect(rebuilt).toBe(reply?.content);
    expect(events.at(-1)?.type).toBe('message.updated');

    const summary = h.ctx.usage.summary(1);
    expect(summary.totals.calls).toBe(1);
    expect(summary.byServedModel[0]?.key).toBe('mock/mock-echo');
  });

  it('labels usage as an estimate when the provider reports none', async () => {
    const id = await createConversation();
    const result = await send(id, 'Hello [[no-usage]]');
    await h.ctx.chat.waitForGeneration(result.assistantMessage.id);
    const reply = (await conversation(id)).messages[1];
    expect(reply?.usage?.source).toBe('local_estimate');
    expect(h.ctx.usage.summary(1).totals.estimatedCalls).toBe(1);
  });

  it('keeps partial content when the user stops a reply', async () => {
    const id = await createConversation();
    const result = await send(id, 'Write slowly please [[slow]]');
    const messageId = result.assistantMessage.id;
    await new Promise<void>((resolve) => {
      const unsubscribe = h.ctx.hub.subscribe([topics.conversation(id)], (event) => {
        if (event.event.type === 'message.delta') {
          unsubscribe();
          resolve();
        }
      });
    });
    const cancel = await h.app.inject({
      method: 'POST',
      url: `/api/messages/${messageId}/cancel`,
      headers: h.headers,
      payload: {},
    });
    expect(cancel.json()).toEqual({ cancelled: true });
    await h.ctx.chat.waitForGeneration(messageId);
    const reply = (await conversation(id)).messages[1];
    expect(reply?.status).toBe('cancelled');
    expect(reply?.content.length).toBeGreaterThan(0);
    expect(reply?.error).toBeNull();
    expect(h.ctx.usage.summary(1).recent[0]?.outcome).toBe('cancelled');
  });

  it('records a readable error when the provider fails', async () => {
    const id = await createConversation();
    const result = await send(id, 'Break please [[error:auth]]');
    await h.ctx.chat.waitForGeneration(result.assistantMessage.id);
    const reply = (await conversation(id)).messages[1];
    expect(reply?.status).toBe('failed');
    expect(reply?.error?.code).toBe('auth');
    expect(h.ctx.usage.summary(1).totals.failedCalls).toBe(1);
  });

  it('marks a reply that failed mid-stream and keeps what arrived', async () => {
    const id = await createConversation();
    const result = await send(id, 'Fail halfway [[error-mid]]');
    await h.ctx.chat.waitForGeneration(result.assistantMessage.id);
    const reply = (await conversation(id)).messages[1];
    expect(reply?.status).toBe('failed');
    expect(reply?.error?.code).toBe('stream_interrupted');
    expect(reply?.content.length).toBeGreaterThan(0);
  });

  it('refuses a second message while a reply is still streaming', async () => {
    const id = await createConversation();
    const first = await send(id, 'Take your time [[slow]]');
    const second = await h.app.inject({
      method: 'POST',
      url: `/api/conversations/${id}/messages`,
      headers: h.headers,
      payload: { content: 'Another one' },
    });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('conflict');
    h.ctx.chat.cancel(first.assistantMessage.id);
    await h.ctx.chat.waitForGeneration(first.assistantMessage.id);
  });

  it('regenerates the last reply', async () => {
    const id = await createConversation();
    const result = await send(id, 'Hello there');
    await h.ctx.chat.waitForGeneration(result.assistantMessage.id);
    const regenerated = await h.app.inject({
      method: 'POST',
      url: `/api/conversations/${id}/regenerate`,
      headers: h.headers,
      payload: { modelId: 'mock-small' },
    });
    expect(regenerated.statusCode).toBe(201);
    const newMessage = regenerated.json<{ id: string }>();
    await h.ctx.chat.waitForGeneration(newMessage.id);
    const detail = await conversation(id);
    expect(detail.messages).toHaveLength(2);
    expect(detail.messages[1]).toMatchObject({
      id: newMessage.id,
      modelId: 'mock-small',
      status: 'complete',
    });
  });

  it('marks replies left streaming by a crash as interrupted on recovery', async () => {
    const id = await createConversation();
    const result = await send(id, 'Long answer [[slow]]');
    // Simulate a crash: the row is still `streaming` when the next run starts.
    h.ctx.db.run("UPDATE messages SET status = 'streaming' WHERE id = :id", {
      id: result.assistantMessage.id,
    });
    h.ctx.chat.cancel(result.assistantMessage.id);
    await h.ctx.chat.waitForGeneration(result.assistantMessage.id);
    h.ctx.db.run("UPDATE messages SET status = 'streaming' WHERE id = :id", {
      id: result.assistantMessage.id,
    });
    expect(h.ctx.chat.recoverInterrupted()).toBe(1);
    expect((await conversation(id)).messages[1]?.status).toBe('interrupted');
  });

  it('deletes a conversation, stopping its reply first', async () => {
    const id = await createConversation();
    await send(id, 'Slow reply [[slow]]');
    const response = await h.app.inject({
      method: 'DELETE',
      url: `/api/conversations/${id}`,
      headers: h.headers,
    });
    expect(response.statusCode).toBe(204);
    const missing = await h.app.inject({
      method: 'GET',
      url: `/api/conversations/${id}`,
      headers: h.headers,
    });
    expect(missing.statusCode).toBe(404);
  });

  it('validates message input', async () => {
    const id = await createConversation();
    const response = await h.app.inject({
      method: 'POST',
      url: `/api/conversations/${id}/messages`,
      headers: h.headers,
      payload: { content: '   ' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toMatchObject({
      code: 'validation_failed',
      message: 'Write a message first',
    });
  });
});
