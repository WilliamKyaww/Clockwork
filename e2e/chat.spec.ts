import { expect, test } from '@playwright/test';

test('chats with the mock provider and shows where the reply came from', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });

  await page.goto('/chat');
  const input = page.getByLabel('Message', { exact: true });
  await input.fill('What does Clockwork record about each reply?');
  await input.press('Enter');

  await expect(page).toHaveURL(/\/chat\/conv_/);
  await expect(page.getByText('No real model was called')).toBeVisible();
  await expect(page.getByRole('img', { name: /^Route: Clockwork/ }).last()).toBeVisible();
  // The conversation appears in the rail.
  await expect(
    page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: /What does Clockwork record/ }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('every main screen has its own title and heading', async ({ page }) => {
  for (const [path, heading] of [
    ['/overview', 'Overview'],
    ['/tasks', 'Tasks'],
    ['/approvals', 'Approvals'],
    ['/agents', 'Agents'],
    ['/projects', 'Projects'],
    ['/usage', 'Usage'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(page).toHaveTitle(`${heading} · Clockwork`);
  }
});
