import type {
  ConversationDto,
  ProjectDto,
  ProviderDto,
  SendMessageResultDto,
} from '@clockwork/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { chatSystemPrompt } from '../../src/chat/prompt.ts';
import { MODELS_RESPONSE, ROUTED_HEADERS, TEXT_STREAM } from '../fixtures/freellmapi.ts';
import { createHarness, type TestHarness } from '../helpers/context.ts';
import { fakeFetch, type RecordedRequest } from '../helpers/fake-fetch.ts';

let h: TestHarness | null = null;

afterEach(async () => {
  await h?.close();
  h = null;
});

describe('chatSystemPrompt', () => {
  const now = new Date('2026-10-27T12:00:00Z');

  it('adds a project’s instructions when the conversation belongs to one', () => {
    const prompt = chatSystemPrompt(now, {
      name: 'Field notes',
      instructions: 'Write in British English.',
    });
    expect(prompt).toContain(
      'This conversation belongs to the project “Field notes”. The owner’s instructions for it:\nWrite in British English.',
    );
    expect(chatSystemPrompt(now, { name: 'Field notes', instructions: '  ' })).toMatch(
      /belongs to the project “Field notes”\.$/,
    );
    expect(chatSystemPrompt(now)).not.toContain('project');
  });
});

describe('conversations in projects', () => {
  it('sends the project’s instructions with every reply, from the moment it is attached', async () => {
    const fake = fakeFetch({
      '/v1/models': { body: MODELS_RESPONSE },
      '/v1/chat/completions': { headers: ROUTED_HEADERS, body: TEXT_STREAM },
    });
    const harness = await createHarness({ mockProvider: false, fetch: fake.fetch });
    h = harness;
    const call = async <T>(method: 'POST' | 'PATCH', url: string, payload: unknown) => {
      const response = await harness.app.inject({
        method,
        url,
        headers: harness.headers,
        payload: payload as Record<string, unknown>,
      });
      expect(response.statusCode, response.body).toBeLessThan(300);
      return response.json() as T;
    };
    const provider = await call<ProviderDto>('POST', '/api/providers', {
      kind: 'freellmapi',
      name: 'FreeLLMAPI',
      baseUrl: 'http://localhost:3001/v1',
      apiKey: 'freellmapi-test-key-0001',
    });
    await call('POST', `/api/providers/${provider.id}/models/refresh`, {});
    const project = await call<ProjectDto>('POST', '/api/projects', {
      name: 'Field notes',
      instructions: 'Answer in one paragraph.',
    });
    const conversation = await call<ConversationDto>('POST', '/api/conversations', {
      providerId: provider.id,
      modelId: 'gemini-2.5-flash',
    });

    const systemOf = (recorded: RecordedRequest | undefined): string => {
      const body = recorded?.body as { messages?: { content: string }[] } | undefined;
      return body?.messages?.[0]?.content ?? '';
    };
    const send = async (content: string) => {
      const sent = await call<SendMessageResultDto>(
        'POST',
        `/api/conversations/${conversation.id}/messages`,
        { content },
      );
      await harness.ctx.chat.waitForGeneration(sent.assistantMessage.id);
      return fake.requests.filter((recorded) => recorded.url.endsWith('/chat/completions')).at(-1);
    };

    expect(systemOf(await send('Hello'))).not.toContain('Field notes');
    const moved = await call<ConversationDto>('PATCH', `/api/conversations/${conversation.id}`, {
      projectId: project.id,
    });
    expect(moved.projectId).toBe(project.id);
    expect(systemOf(await send('And now?'))).toContain(
      'belongs to the project “Field notes”. The owner’s instructions for it:\nAnswer in one paragraph.',
    );
  });
});
