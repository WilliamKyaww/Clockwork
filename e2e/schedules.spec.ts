import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const root = mkdtempSync(path.join(os.tmpdir(), 'clockwork-e2e-schedules-'));
const folder = path.join(root, 'digest-notes');

test.beforeAll(() => {
  mkdirSync(folder, { recursive: true });
});

test.afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

test('schedules a task, runs it now, and approves its write for good', async ({
  page,
  request,
}) => {
  const agent = await request.post('/api/agents', {
    data: { name: 'Digest writer', tools: ['write_file'] },
  });
  expect(agent.ok()).toBe(true);
  const project = await request.post('/api/projects', { data: { name: 'Digests' } });
  const { id: projectId } = (await project.json()) as { id: string };
  const workspace = await request.post(`/api/projects/${projectId}/workspaces`, {
    data: { path: folder, access: 'read_write' },
  });
  expect(workspace.ok()).toBe(true);

  await page.goto('/schedules');
  await page.getByRole('button', { name: 'New schedule' }).click();
  const form = page.getByRole('form', { name: 'New schedule' });
  await form.getByLabel('Name', { exact: true }).fill('Evening digest');
  await form.getByLabel('Agent', { exact: true }).selectOption({ label: 'Digest writer' });
  await form.getByLabel('Project', { exact: true }).selectOption({ label: 'Digests' });
  await form
    .getByLabel('Each time, the agent should')
    .fill(
      `Write the digest. [[tool:write_file ${JSON.stringify({ path: 'digest.md', content: '# Digest\n' })}]]`,
    );
  await form.getByRole('radio', { name: 'On certain days' }).click();
  for (const day of ['Tuesday', 'Wednesday', 'Thursday']) {
    await form.getByRole('checkbox', { name: day }).uncheck();
  }
  await form.getByLabel('Time', { exact: true }).fill('18:30');
  await expect(form.getByRole('status')).toContainText('Mondays and Fridays at 18:30. Next run:');
  await form.getByRole('button', { name: 'Create schedule' }).click();

  const row = page.getByRole('listitem').filter({ hasText: 'Evening digest' });
  await expect(row).toContainText('Mondays and Fridays at 18:30');
  await expect(row).toContainText('Not run yet');

  // With nobody watching, a write waits for approval even under Supervised.
  await row.getByRole('button', { name: 'Run now' }).click();
  await row.getByRole('link', { name: 'Waiting for you' }).click();
  await expect(page.getByRole('link', { name: 'On a schedule' })).toBeVisible();
  const card = page.getByRole('article', { name: 'Create digest-notes/digest.md' });
  await expect(card).toContainText('If nobody decides');
  await expect(card).toContainText('Always allow creating files under digest-notes/');
  await card.getByRole('button', { name: 'Always allow' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Completed' })).toBeVisible();
  expect(existsSync(path.join(folder, 'digest.md'))).toBe(true);
  expect(readFileSync(path.join(folder, 'digest.md'), 'utf8')).toBe('# Digest\n');

  await page.goto('/schedules');
  await expect(row.getByRole('link', { name: 'Completed' })).toBeVisible();
  await row.getByRole('button', { name: 'Pause' }).click();
  await expect(row).toContainText('None while paused');
  await expect(row.getByRole('button', { name: 'Resume' })).toBeVisible();
});
