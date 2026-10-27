import { expect, test } from '@playwright/test';

test('reviews a memory an agent proposed, and only then uses it', async ({ page, request }) => {
  const created = await request.post('/api/agents', {
    data: { name: 'Filer', tools: ['propose_memory'] },
  });
  expect(created.ok()).toBe(true);
  const agent = (await created.json()) as { id: string };
  const proposal = JSON.stringify({
    content: 'Invoices are filed by month.',
    kind: 'fact',
    purpose: 'Seen in the folder layout',
  });
  const task = await request.post('/api/tasks', {
    data: { agentId: agent.id, objective: `[[tool:propose_memory ${proposal}]]` },
  });
  expect(task.ok()).toBe(true);

  await page.goto('/memory');
  const review = page.getByRole('region', { name: 'Waiting for your review' });
  await expect(review).toContainText('Invoices are filed by month.');
  await expect(review).toContainText('Proposed by Filer');
  await expect(review).toContainText('Seen in the folder layout');
  await expect(
    page.getByRole('link', { name: /Memory.*1 proposed memory to review/ }),
  ).toBeVisible();

  await review.getByRole('button', { name: 'Remember this' }).click();
  await expect(page.getByRole('region', { name: 'Memories' })).toContainText(
    'Invoices are filed by month.',
  );
  await expect(page.getByRole('region', { name: 'Waiting for your review' })).toHaveCount(0);
});

test('adds, finds and deletes a memory', async ({ page }) => {
  await page.goto('/memory');
  await page.getByRole('button', { name: 'Remember something' }).click();
  await page.getByLabel('Memory', { exact: true }).fill('Use metric units in reports.');
  await page.getByRole('button', { name: 'Remember', exact: true }).click();

  const list = page.getByRole('region', { name: 'Memories' });
  const item = list.getByRole('listitem').filter({ hasText: 'Use metric units in reports.' });
  await expect(item).toBeVisible();
  await expect(item).toContainText('Added by you');

  await page.getByLabel('Search memories').fill('metric');
  await expect(item).toBeVisible();
  await page.getByLabel('Search memories').fill('nonexistentword');
  await expect(list).toContainText('No memories match');
  await page.getByLabel('Search memories').fill('');

  await item.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete memory' }).click();
  await expect(item).toHaveCount(0);
});
