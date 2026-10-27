import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';

/**
 * An automated WCAG 2.2 AA audit (axe) of every main screen, in the light and
 * dark themes, with enough data that lists, cards and forms are on screen.
 * Automated checks find roughly a third of accessibility problems; they do not
 * replace a screen-reader pass.
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const root = mkdtempSync(path.join(os.tmpdir(), 'clockwork-e2e-a11y-'));
/** Everything the audit creates, so it can all be removed again. */
const created: string[] = [];
let waitingTaskId: string | null = null;
let proposedMemoryId: string | null = null;
let screens: [string, string][] = [];

async function seed(request: APIRequestContext): Promise<void> {
  const folder = path.join(root, 'audit-notes');
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'plan.md'), '# Plan\n');
  const json = async <T>(response: Awaited<ReturnType<APIRequestContext['post']>>) => {
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json()) as T;
  };
  const project = await json<{ id: string }>(
    await request.post('/api/projects', { data: { name: 'Audit project' } }),
  );
  created.push(`/api/projects/${project.id}`);
  await json(
    await request.post(`/api/projects/${project.id}/workspaces`, {
      data: { path: folder, access: 'read_write' },
    }),
  );
  const agent = await json<{ id: string }>(
    await request.post('/api/agents', {
      data: { name: 'Auditor', autonomy: 'manual', tools: ['read_file', 'write_file'] },
    }),
  );
  created.push(`/api/agents/${agent.id}`);
  // Supervised, so its proposal is filed for review without an approval first.
  const filer = await json<{ id: string }>(
    await request.post('/api/agents', {
      data: { name: 'Audit filer', tools: ['propose_memory'] },
    }),
  );
  created.push(`/api/agents/${filer.id}`);
  const write = JSON.stringify({ path: 'plan.md', content: '# Plan\nAudited.\n' });
  const waiting = await json<{ id: string }>(
    await request.post('/api/tasks', {
      data: {
        agentId: agent.id,
        projectId: project.id,
        title: 'Update the plan',
        objective: `[[tool:write_file ${write}]]`,
      },
    }),
  );
  waitingTaskId = waiting.id;
  const proposal = JSON.stringify({ content: 'Plans live in plan.md.', kind: 'fact' });
  await json(
    await request.post('/api/tasks', {
      data: { agentId: filer.id, objective: `[[tool:propose_memory ${proposal}]]` },
    }),
  );
  const schedule = await json<{ id: string }>(
    await request.post('/api/schedules', {
      data: {
        agentId: agent.id,
        title: 'Weekly review',
        objective: 'Review the plan.',
        cadence: { kind: 'weekly', days: [1], time: '09:00' },
        enabled: false,
      },
    }),
  );
  created.push(`/api/schedules/${schedule.id}`);
  const conversation = await json<{ id: string }>(
    await request.post('/api/conversations', { data: { title: 'Audit chat' } }),
  );
  created.push(`/api/conversations/${conversation.id}`);
  await json(
    await request.post(`/api/conversations/${conversation.id}/messages`, {
      data: { content: 'What does Clockwork record about a reply?' },
    }),
  );
  // Wait for the background work to settle: the approval and the memory proposal.
  await expect
    .poll(async () => {
      const memories = (await (
        await request.get('/api/memories?status=pending_review')
      ).json()) as { id: string; content: string }[];
      proposedMemoryId =
        memories.find((memory) => memory.content === 'Plans live in plan.md.')?.id ?? null;
      const task = (await (await request.get(`/api/tasks/${waiting.id}`)).json()) as {
        status: string;
      };
      return proposedMemoryId !== null && task.status === 'waiting_approval';
    })
    .toBe(true);

  screens = [
    ['Overview', '/overview'],
    ['New conversation', '/chat'],
    ['Conversation', `/chat/${conversation.id}`],
    ['Tasks', '/tasks'],
    ['Task waiting for approval', `/tasks/${waiting.id}`],
    ['New task', `/tasks?new=1&agent=${agent.id}`],
    ['Approvals', '/approvals'],
    ['Schedules', '/schedules'],
    ['New schedule', '/schedules?new=1'],
    ['Agents', '/agents'],
    ['Agent editor', `/agents/${agent.id}`],
    ['New agent', '/agents/new'],
    ['Projects', '/projects'],
    ['Memory', '/memory'],
    ['Usage', '/usage'],
    ['Providers', '/settings/providers'],
    ['Add a provider', '/settings/providers?add=freellmapi'],
    ['Appearance', '/settings/appearance'],
    ['Data and privacy', '/settings/data'],
    ['About', '/settings/about'],
  ];
}

async function audit(page: Page, name: string, url: string): Promise<string[]> {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  await page.getByRole('heading', { level: 1 }).first().waitFor();
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return results.violations.map(
    (violation) =>
      `${name} (${url}): ${violation.id} [${violation.impact ?? 'n/a'}] ${violation.help}\n${violation.nodes
        .slice(0, 5)
        .map(
          (node) => `    ${node.target.join(' ')}: ${node.failureSummary?.split('\n').join(' ')}`,
        )
        .join('\n')}`,
  );
}

test.describe
  .serial('accessibility', () => {
    test.beforeAll(async ({ request }) => {
      await seed(request);
    });

    test.afterAll(async ({ request }) => {
      // Leave nothing behind that would change what other specs count. The
      // task is stopped first: an agent with unfinished tasks cannot be deleted.
      if (waitingTaskId) {
        // Mutations must carry a JSON body, even an empty one (the local API guard).
        await request
          .post(`/api/tasks/${waitingTaskId}/cancel`, { data: {} })
          .catch(() => undefined);
      }
      if (proposedMemoryId) {
        await request.delete(`/api/memories/${proposedMemoryId}`).catch(() => undefined);
      }
      for (const url of created.reverse()) {
        await request.delete(url).catch(() => undefined);
      }
      rmSync(root, { recursive: true, force: true });
    });

    for (const scheme of ['light', 'dark'] as const) {
      test(`every main screen passes WCAG 2.2 AA checks in the ${scheme} theme`, async ({
        browser,
      }) => {
        // Twenty screens, each loaded and analysed in full.
        test.setTimeout(180_000);
        const context = await browser.newContext({ colorScheme: scheme });
        const page = await context.newPage();
        const problems: string[] = [];
        for (const [name, url] of screens) {
          problems.push(...(await audit(page, name, url)));
        }
        await context.close();
        expect(problems, problems.join('\n\n')).toEqual([]);
      });
    }
  });
