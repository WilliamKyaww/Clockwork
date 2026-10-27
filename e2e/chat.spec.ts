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
    ['/schedules', 'Schedules'],
    ['/approvals', 'Approvals'],
    ['/agents', 'Agents'],
    ['/projects', 'Projects'],
    ['/memory', 'Memory'],
    ['/usage', 'Usage'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(page).toHaveTitle(`${heading} · Clockwork`);
  }
});

test('moves a conversation into a project, which then lists it', async ({ page, request }) => {
  const project = await request.post('/api/projects', { data: { name: 'Chat project' } });
  const { id: projectId } = (await project.json()) as { id: string };
  try {
    await page.goto('/chat');
    const input = page.getByLabel('Message', { exact: true });
    await input.fill('Notes for the chat project');
    await input.press('Enter');
    await expect(page).toHaveURL(/\/chat\/conv_/);
    await page.getByRole('combobox', { name: 'Project' }).selectOption({ label: 'Chat project' });
    await expect(page.getByRole('combobox', { name: 'Project' })).toHaveValue(projectId);

    await page.goto('/projects');
    const section = page.getByRole('region', { name: 'Chat project' });
    await expect(section.getByRole('link', { name: 'Notes for the chat project' })).toBeVisible();
  } finally {
    await request.delete(`/api/projects/${projectId}`);
  }
});
