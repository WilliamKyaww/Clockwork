import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { AgentDetailDto, ProjectDto, ProviderDto, TaskDetailDto } from '@clockwork/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MODELS_PAGE_1,
  messageEnd,
  messageStart,
  STREAM_HEADERS,
  sse,
  text,
  thinking,
  toolUse,
} from '../fixtures/anthropic.ts';
import { createHarness, type TestHarness } from '../helpers/context.ts';
import { fakeFetch, type RecordedRequest } from '../helpers/fake-fetch.ts';

let h: TestHarness;
let root: string;
let requests: RecordedRequest[];

/** Anthropic as a task sees it: a tool call after thinking, then the answer. */
const REPLIES = [
  sse([
    messageStart(),
    ...thinking(0, 'sig-turn-1'),
    ...toolUse(1, 'toolu_01List', 'list_files', '{"purpose": "See which notes exist"}'),
    ...messageEnd('tool_use', 30),
  ]),
  sse([
    messageStart(),
    ...thinking(0, 'sig-turn-2'),
    ...text(1, 'There are two notes: plan.md and ideas.md.'),
    ...messageEnd('end_turn', 20),
  ]),
];

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'clockwork-anthropic-'));
  let call = 0;
  const fake = fakeFetch({
    '/v1/models': { body: { ...MODELS_PAGE_1, has_more: false } },
    '/v1/messages': () => ({ headers: STREAM_HEADERS, body: REPLIES[call++] ?? REPLIES[1] }),
  });
  requests = fake.requests;
  h = await createHarness({ mockProvider: false, fetch: fake.fetch });
});

afterEach(async () => {
  await h.close();
  await rm(root, { recursive: true, force: true });
});

async function call<T>(method: 'GET' | 'POST', url: string, payload?: unknown) {
  const response = await h.app.inject({
    method,
    url,
    headers: h.headers,
    ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
  });
  return { status: response.statusCode, body: response.json() as T };
}

async function setUp() {
  const provider = await call<ProviderDto>('POST', '/api/providers', {
    kind: 'anthropic',
    name: 'Anthropic',
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'sk-ant-integration-0001',
  });
  expect(provider.status).toBe(201);
  const refreshed = await call('POST', `/api/providers/${provider.body.id}/models/refresh`);
  expect(refreshed.status).toBe(200);

  const folder = path.join(root, 'notes');
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'plan.md'), '# Plan\n');
  await writeFile(path.join(folder, 'ideas.md'), '# Ideas\n');
  const project = await call<ProjectDto>('POST', '/api/projects', { name: 'Notes' });
  await call('POST', `/api/projects/${project.body.id}/workspaces`, {
    path: folder,
    access: 'read',
  });
  const agent = await call<AgentDetailDto>('POST', '/api/agents', {
    name: 'Reader',
    providerId: provider.body.id,
    modelId: 'claude-opus-5-5',
    tools: ['list_files'],
  });
  expect(agent.status).toBe(201);
  return { provider: provider.body, project: project.body, agent: agent.body };
}

describe('tasks on Anthropic', () => {
  it('sends each turn back with its thinking, and the tool results after it', async () => {
    const { project, agent } = await setUp();
    const created = await call<{ id: string }>('POST', '/api/tasks', {
      agentId: agent.id,
      projectId: project.id,
      objective: 'How many notes are there?',
    });
    expect(created.status).toBe(201);
    await h.ctx.worker.idle();

    const task = (await call<TaskDetailDto>('GET', `/api/tasks/${created.body.id}`)).body;
    expect(task.status).toBe('completed');
    expect(task.result?.summary).toBe('There are two notes: plan.md and ideas.md.');
    expect(task.toolCalls[0]).toMatchObject({ toolName: 'list_files', status: 'succeeded' });
    // Usage as Anthropic reported it: 412 input and 30 or 20 output tokens per call.
    expect(task.totalTokens).toBe(412 + 30 + 412 + 20);

    const messages = requests.filter((recorded) => recorded.url.endsWith('/v1/messages'));
    expect(messages).toHaveLength(2);
    const second = messages[1]?.body as {
      messages: { role: string; content: { type: string; [key: string]: unknown }[] }[];
    };
    expect(second.messages[1]).toEqual({
      role: 'assistant',
      content: [
        { type: 'thinking', thinking: '', signature: 'sig-turn-1' },
        {
          type: 'tool_use',
          id: 'toolu_01List',
          name: 'list_files',
          input: { purpose: 'See which notes exist' },
        },
      ],
    });
    expect(second.messages[2]?.role).toBe('user');
    expect(second.messages[2]?.content[0]).toMatchObject({
      type: 'tool_result',
      tool_use_id: 'toolu_01List',
    });
    expect(String(second.messages[2]?.content[0]?.content)).toContain('plan.md');
  });

  it('keeps the key out of requests other than its own header', async () => {
    const { project, agent } = await setUp();
    await call('POST', '/api/tasks', {
      agentId: agent.id,
      projectId: project.id,
      objective: 'How many notes are there?',
    });
    await h.ctx.worker.idle();
    for (const recorded of requests) {
      expect(recorded.headers['x-api-key']).toBe('sk-ant-integration-0001');
      expect(recorded.url).not.toContain('sk-ant');
      expect(JSON.stringify(recorded.body ?? '')).not.toContain('sk-ant');
    }
  });
});
