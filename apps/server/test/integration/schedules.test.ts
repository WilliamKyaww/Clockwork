import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type {
  AgentDetailDto,
  ApprovalDto,
  ProjectDto,
  ScheduleDto,
  TaskDetailDto,
  TaskDto,
} from '@clockwork/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHarness, type TestHarness } from '../helpers/context.ts';

let h: TestHarness;
let root: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'clockwork-schedules-'));
  h = await createHarness();
});

afterEach(async () => {
  await h.close();
  await rm(root, { recursive: true, force: true });
});

async function call<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  payload?: unknown,
) {
  const response = await h.app.inject({
    method,
    url,
    headers: h.headers,
    ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
  });
  return { status: response.statusCode, body: (response.body ? response.json() : null) as T };
}

function tool(name: string, args: Record<string, unknown>): string {
  return `[[tool:${name} ${JSON.stringify(args)}]]`;
}

async function agent(input: Record<string, unknown>): Promise<AgentDetailDto> {
  const response = await call<AgentDetailDto>('POST', '/api/agents', input);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body;
}

async function schedule(input: Record<string, unknown>): Promise<ScheduleDto> {
  const response = await call<ScheduleDto>('POST', '/api/schedules', {
    title: 'Morning digest',
    objective: 'Summarise yesterday.',
    cadence: { kind: 'daily', time: '08:00' },
    ...input,
  });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body;
}

/** Makes a schedule due by moving its next run into the past. */
function makeDue(id: string, minutesAgo = 1): void {
  h.ctx.db.run('UPDATE schedules SET next_run_at = :at WHERE id = :id', {
    id,
    at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  });
}

async function project(withFolder: boolean): Promise<{ project: ProjectDto; folder: string }> {
  const folder = path.join(root, 'notes');
  await mkdir(folder, { recursive: true });
  const created = (await call<ProjectDto>('POST', '/api/projects', { name: 'Notes' })).body;
  if (withFolder) {
    await call('POST', `/api/projects/${created.id}/workspaces`, {
      path: folder,
      access: 'read_write',
    });
  }
  return { project: created, folder };
}

describe('schedules API', () => {
  it('creates, pauses, resumes and deletes a schedule', async () => {
    const scribe = await agent({ name: 'Scribe' });
    const created = await schedule({
      agentId: scribe.id,
      cadence: { kind: 'weekly', days: [1, 4], time: '09:00' },
    });
    expect(created).toMatchObject({ agentName: 'Scribe', enabled: true, lastOutcome: null });
    expect(new Date(created.nextRunAt ?? 0).getTime()).toBeGreaterThan(Date.now());

    const paused = await call<ScheduleDto>('PATCH', `/api/schedules/${created.id}`, {
      enabled: false,
    });
    expect(paused.body).toMatchObject({ enabled: false, nextRunAt: null });
    const resumed = await call<ScheduleDto>('PATCH', `/api/schedules/${created.id}`, {
      enabled: true,
    });
    expect(resumed.body.nextRunAt).not.toBeNull();

    expect((await call<ScheduleDto[]>('GET', '/api/schedules')).body).toHaveLength(1);
    expect((await call('DELETE', `/api/schedules/${created.id}`)).status).toBe(204);
    expect((await call<ScheduleDto[]>('GET', '/api/schedules')).body).toEqual([]);
  });

  it('validates the agent, project and timetable', async () => {
    const scribe = await agent({ name: 'Scribe' });
    const base = { title: 'X', objective: 'Y' };
    expect(
      (
        await call('POST', '/api/schedules', {
          ...base,
          agentId: 'agt_missing',
          cadence: { kind: 'daily', time: '08:00' },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call('POST', '/api/schedules', {
          ...base,
          agentId: scribe.id,
          projectId: 'prj_missing',
          cadence: { kind: 'daily', time: '08:00' },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call('POST', '/api/schedules', {
          ...base,
          agentId: scribe.id,
          cadence: { kind: 'interval', minutes: 5 },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call('POST', '/api/schedules', {
          ...base,
          agentId: scribe.id,
          cadence: { kind: 'weekly', days: [], time: '08:00' },
        })
      ).status,
    ).toBe(400);
  });

  it('goes with its agent', async () => {
    const temp = await agent({ name: 'Temp' });
    const created = await schedule({ agentId: temp.id });
    expect((await call('DELETE', `/api/agents/${temp.id}`)).status).toBe(204);
    expect((await call('GET', `/api/schedules/${created.id}`)).status).toBe(404);
  });
});

describe('running on a timetable', () => {
  it('starts an unattended task when due, then waits for the next time', async () => {
    const scribe = await agent({ name: 'Scribe' });
    const created = await schedule({ agentId: scribe.id });
    makeDue(created.id);

    expect(h.ctx.schedules.tick()).toBe(1);
    const after = h.ctx.schedules.get(created.id);
    expect(after).toMatchObject({ lastOutcome: 'started', lastMessage: null });
    expect(new Date(after.nextRunAt ?? 0).getTime()).toBeGreaterThan(Date.now());

    await h.ctx.worker.idle();
    const task = (await call<TaskDetailDto>('GET', `/api/tasks/${after.lastTaskId}`)).body;
    expect(task).toMatchObject({
      status: 'completed',
      runMode: 'unattended',
      scheduleId: created.id,
    });
    expect(task.title).toMatch(/^Morning digest · /);
    expect(h.ctx.schedules.tick()).toBe(0);
  });

  it('runs a missed occurrence once, however many were missed', async () => {
    const scribe = await agent({ name: 'Scribe' });
    const created = await schedule({
      agentId: scribe.id,
      cadence: { kind: 'interval', minutes: 60 },
    });
    makeDue(created.id, 60 * 24 * 3);
    h.ctx.schedules.tick();
    h.ctx.schedules.tick();
    await h.ctx.worker.idle();
    const tasks = (await call<TaskDto[]>('GET', '/api/tasks')).body.filter(
      (task) => task.scheduleId === created.id,
    );
    expect(tasks).toHaveLength(1);
  });

  it('skips an occurrence while the previous run is still going', async () => {
    const scribe = await agent({ name: 'Scribe' });
    const created = await schedule({ agentId: scribe.id, objective: 'A long one [[slow]]' });
    makeDue(created.id);
    h.ctx.schedules.tick();
    makeDue(created.id);
    h.ctx.schedules.tick();
    expect(h.ctx.schedules.get(created.id)).toMatchObject({
      lastOutcome: 'skipped_overlap',
      lastMessage: 'The previous run had not finished, so this run was skipped.',
    });
    await call('POST', `/api/tasks/${h.ctx.schedules.get(created.id).lastTaskId}/cancel`);
    await h.ctx.worker.idle();
  });

  it('skips a run while its agent is turned off, and says so', async () => {
    const scribe = await agent({ name: 'Scribe' });
    const created = await schedule({ agentId: scribe.id });
    await call('PATCH', `/api/agents/${scribe.id}`, { enabled: false });
    makeDue(created.id);
    h.ctx.schedules.tick();
    expect(h.ctx.schedules.get(created.id)).toMatchObject({
      lastOutcome: 'skipped_agent_off',
      lastTaskId: null,
    });
    expect((await call('POST', `/api/schedules/${created.id}/run`)).status).toBe(409);
  });

  it('can run now, leaving the timetable as it was', async () => {
    const scribe = await agent({ name: 'Scribe' });
    const created = await schedule({ agentId: scribe.id });
    const response = await call<{ schedule: ScheduleDto; task: TaskDto }>(
      'POST',
      `/api/schedules/${created.id}/run`,
    );
    expect(response.status).toBe(201);
    expect(response.body.task).toMatchObject({ runMode: 'unattended', scheduleId: created.id });
    expect(response.body.schedule.nextRunAt).toBe(created.nextRunAt);
    await h.ctx.worker.idle();
  });
});

describe('unattended permissions', () => {
  it('holds changes for approval, and lets the request lapse after 24 hours', async () => {
    const { project: notes, folder } = await project(true);
    const writer = await agent({ name: 'Writer', autonomy: 'autonomous', tools: ['write_file'] });
    const created = await schedule({
      agentId: writer.id,
      projectId: notes.id,
      objective: tool('write_file', { path: 'digest.md', content: 'Today' }),
    });
    makeDue(created.id);
    h.ctx.schedules.tick();
    await h.ctx.worker.idle();

    const taskId = h.ctx.schedules.get(created.id).lastTaskId as string;
    const waiting = (await call<TaskDetailDto>('GET', `/api/tasks/${taskId}`)).body;
    expect(waiting.status).toBe('waiting_approval');
    const [approval] = (await call<ApprovalDto[]>('GET', `/api/tasks/${taskId}/approvals`)).body;
    expect(approval).toMatchObject({ unattended: true, status: 'pending' });
    expect(approval?.reason).toContain('running on a schedule');
    const lapse = new Date(approval?.expiresAt ?? 0).getTime() - Date.now();
    expect(lapse).toBeGreaterThan(23.9 * 3_600_000);
    expect(lapse).toBeLessThanOrEqual(24 * 3_600_000);

    expect(h.ctx.approvals.expireDue(new Date(Date.now() + 23 * 3_600_000))).toBe(0);
    expect(h.ctx.approvals.expireDue(new Date(Date.now() + 25 * 3_600_000))).toBe(1);
    await h.ctx.worker.idle();
    const done = (await call<TaskDetailDto>('GET', `/api/tasks/${taskId}`)).body;
    expect(done.status).toBe('completed');
    expect(done.toolCalls[0]).toMatchObject({ status: 'denied' });
    expect(done.toolCalls[0]?.result).toContain('Nobody approved this within 24 hours');
    expect(done.events.some((event) => event.summary === 'Expired: Create notes/digest.md')).toBe(
      true,
    );
    expect(existsSync(path.join(folder, 'digest.md'))).toBe(false);
  });

  it('runs what a folder rule allows in advance, without asking (D-018)', async () => {
    const { project: notes, folder } = await project(true);
    const writer = await agent({ name: 'Writer', autonomy: 'autonomous', tools: ['write_file'] });
    await call('POST', `/api/agents/${writer.id}/rules`, {
      category: 'workspace.create',
      decision: 'allow',
      pathPrefix: 'notes/digests/',
    });
    const created = await schedule({
      agentId: writer.id,
      projectId: notes.id,
      objective: tool('write_file', { path: 'digests/today.md', content: 'Today' }),
    });
    const { body } = await call<{ task: TaskDto }>('POST', `/api/schedules/${created.id}/run`);
    await h.ctx.worker.idle();
    const done = (await call<TaskDetailDto>('GET', `/api/tasks/${body.task.id}`)).body;
    expect(done.status).toBe('completed');
    expect(done.toolCalls[0]).toMatchObject({ status: 'succeeded', decision: 'allow' });
    expect(existsSync(path.join(folder, 'digests', 'today.md'))).toBe(true);
  });

  it('offers to always allow the folder, so later runs go ahead without asking', async () => {
    const { project: notes, folder } = await project(true);
    const writer = await agent({ name: 'Writer', tools: ['write_file'] });
    const created = await schedule({
      agentId: writer.id,
      projectId: notes.id,
      objective: tool('write_file', { path: 'digests/monday.md', content: 'Monday' }),
    });
    const run = async () => {
      const { body } = await call<{ task: TaskDto }>('POST', `/api/schedules/${created.id}/run`);
      await h.ctx.worker.idle();
      return body.task.id;
    };

    const first = await run();
    const [approval] = (await call<ApprovalDto[]>('GET', `/api/tasks/${first}/approvals`)).body;
    expect(approval?.choices.scope?.description).toBe(
      'Always allow creating files under notes/digests/',
    );
    const decided = await call('POST', `/api/approvals/${approval?.id}/decision`, {
      choice: 'approve_scope',
    });
    expect(decided.status).toBe(200);
    await h.ctx.worker.idle();
    expect(existsSync(path.join(folder, 'digests', 'monday.md'))).toBe(true);

    await call('PATCH', `/api/schedules/${created.id}`, {
      objective: tool('write_file', { path: 'digests/tuesday.md', content: 'Tuesday' }),
    });
    const second = (await call<TaskDetailDto>('GET', `/api/tasks/${await run()}`)).body;
    expect(second.status).toBe('completed');
    expect(second.toolCalls[0]).toMatchObject({ status: 'succeeded', decision: 'allow' });
    expect(existsSync(path.join(folder, 'digests', 'tuesday.md'))).toBe(true);
  });
});

describe('daily limits', () => {
  it('stops an agent’s tasks once it has used its tokens for the day', async () => {
    const frugal = await agent({
      name: 'Frugal',
      limits: {
        maxModelCalls: 12,
        maxTotalTokens: 200_000,
        maxWallTimeMinutes: 15,
        maxTokensPerDay: 1000,
      },
    });
    const statuses: TaskDetailDto[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const created = await call<TaskDto>('POST', '/api/tasks', {
        agentId: frugal.id,
        objective: 'Say hello.',
      });
      await h.ctx.worker.idle();
      const task = (await call<TaskDetailDto>('GET', `/api/tasks/${created.body.id}`)).body;
      statuses.push(task);
      if (task.status === 'failed') {
        break;
      }
    }
    expect(statuses[0]?.status).toBe('completed');
    const stopped = statuses.at(-1);
    expect(stopped?.status).toBe('failed');
    expect(stopped?.error).toMatchObject({
      code: 'daily_budget_exceeded',
      message: expect.stringContaining('has used its daily limit of 1,000 tokens'),
    });
    expect(stopped?.modelCalls).toBe(0);
  });
});
