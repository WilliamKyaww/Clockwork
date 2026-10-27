import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';

/** A folder on disk for the project, with one file the agent will try to change. */
const root = mkdtempSync(path.join(os.tmpdir(), 'clockwork-e2e-ws-'));
const folder = path.join(root, 'e2e-notes');
const plan = path.join(folder, 'plan.md');
const ORIGINAL = '# Plan\nShip the beta.\n';

/** The mock provider turns this into a write_file tool call. */
function writeDirective(content: string): string {
  return `[[tool:write_file ${JSON.stringify({ path: 'plan.md', content, purpose: 'Update the plan' })}]]`;
}

async function startTask(page: Page, objective: string): Promise<void> {
  await page.goto('/agents');
  await page.getByRole('link', { name: 'Careful' }).first().click();
  await page.getByRole('link', { name: 'Give a task' }).click();
  await page.getByLabel('Project').selectOption({ label: 'E2E project (1 folder)' });
  await page.getByLabel('Objective').fill(objective);
  await page.getByRole('button', { name: 'Start task' }).click();
  await expect(page).toHaveURL(/\/tasks\/tsk_/);
}

test.describe
  .serial('agents, tasks and approvals', () => {
    test.beforeAll(() => {
      mkdirSync(folder, { recursive: true });
      writeFileSync(plan, ORIGINAL);
    });

    test.afterAll(() => {
      rmSync(root, { recursive: true, force: true });
    });

    test('creates a project with a writable folder', async ({ page }) => {
      await page.goto('/projects');
      await page.getByRole('button', { name: 'New project' }).click();
      await page.getByLabel('Name', { exact: true }).fill('E2E project');
      await page.getByRole('button', { name: 'Create project' }).click();
      await expect(page.getByRole('heading', { name: 'E2E project' })).toBeVisible();

      await page.getByRole('button', { name: 'Attach a folder' }).click();
      await page.getByLabel('Folder path').fill(folder);
      await page
        .getByRole('radiogroup', { name: 'Agents may' })
        .getByRole('radio', { name: 'Read and write' })
        .click();
      await page.getByRole('button', { name: 'Attach folder' }).click();
      await expect(page.getByRole('rowheader', { name: 'e2e-notes' })).toBeVisible();
    });

    test('creates a Manual agent that may write files', async ({ page }) => {
      await page.goto('/agents/new');
      await page.getByLabel('Name', { exact: true }).fill('Careful');
      await page.getByRole('radio', { name: /^Manual/ }).check();
      await page.getByRole('checkbox', { name: /^Write file/ }).check();
      await page.getByRole('button', { name: 'Create agent' }).click();

      await expect(page.getByRole('heading', { level: 1, name: 'Careful' })).toBeVisible();
      const permissions = page.getByRole('table').filter({ hasText: 'Change existing files' });
      await expect(permissions.getByRole('row', { name: /Change existing files/ })).toContainText(
        'Asks first',
      );
    });

    test('holds a change for approval, then carries it out once approved', async ({ page }) => {
      const updated = '# Plan\nShip the beta on Friday.\n';
      await startTask(page, `Add the release day. ${writeDirective(updated)}`);

      const card = page.getByRole('article', { name: 'Change e2e-notes/plan.md' });
      await expect(card).toBeVisible();
      await expect(card).toContainText('The Manual profile asks before changing existing files.');
      await expect(card).toContainText('Ship the beta on Friday.');
      await expect(
        page.getByRole('link', { name: /Approvals.*1 approval waiting for you/ }),
      ).toBeVisible();
      expect(readFileSync(plan, 'utf8')).toBe(ORIGINAL);

      await card.getByRole('button', { name: 'Approve once' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Completed' })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Result' })).toContainText('e2e-notes/plan.md');
      expect(readFileSync(plan, 'utf8')).toBe(updated);
    });

    test('tells the agent when the owner denies, and changes nothing', async ({ page }) => {
      const before = readFileSync(plan, 'utf8');
      await startTask(page, `Rewrite the plan. ${writeDirective('# Plan\nNothing.\n')}`);

      const card = page.getByRole('article', { name: 'Change e2e-notes/plan.md' });
      await card.getByLabel('Note to the agent').fill('Keep the current plan.');
      await card.getByRole('button', { name: 'Deny' }).click();

      await expect(page.getByRole('status').filter({ hasText: 'Completed' })).toBeVisible();
      await page.getByRole('button', { name: 'Details' }).first().click();
      await expect(page.getByText(/Their note: Keep the current plan\./).first()).toBeVisible();
      expect(readFileSync(plan, 'utf8')).toBe(before);

      await page.goto('/approvals');
      await expect(page.getByRole('region', { name: 'Decided recently' })).toContainText('Denied');
    });
  });
