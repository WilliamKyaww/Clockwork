import { type APIRequestContext, expect, type Page, test } from '@playwright/test';

interface Shown {
  title: string;
  body: string | undefined;
}

/** A stand-in for the browser's notifications, and a window with or without the focus. */
async function stubNotifications(page: Page, focused: boolean): Promise<void> {
  await page.addInitScript((hasFocus) => {
    const shown: Shown[] = [];
    Object.assign(window, { shown });
    class StubNotification {
      static permission = 'granted';
      static requestPermission = async () => 'granted';
      onclick: (() => void) | null = null;
      constructor(title: string, options?: { body?: string }) {
        shown.push({ title, body: options?.body });
      }
      close() {}
    }
    Object.assign(window, { Notification: StubNotification });
    Object.assign(document, { hasFocus: () => hasFocus });
  }, focused);
}

function shownNotifications(page: Page): Promise<Shown[]> {
  return page.evaluate(() => (window as unknown as { shown: Shown[] }).shown);
}

/** Opens the tasks page with notifications on and starts a task from a new agent. */
async function runTask(page: Page, request: APIRequestContext, agentName: string): Promise<string> {
  const agent = await request.post('/api/agents', { data: { name: agentName } });
  const { id: agentId } = (await agent.json()) as { id: string };
  expect((await request.patch('/api/settings', { data: { notifications: true } })).ok()).toBe(true);

  const settings = page.waitForResponse((response) => response.url().endsWith('/api/settings'));
  const events = page.waitForResponse((response) => response.url().includes('/api/events'));
  await page.goto('/tasks');
  await Promise.all([settings, events]);

  const task = await request.post('/api/tasks', {
    data: { agentId, title: 'Say hello', objective: 'Say hello.' },
  });
  expect(task.ok()).toBe(true);
  return ((await task.json()) as { id: string }).id;
}

test('notifies when a task ends while another window has the focus', async ({ page, request }) => {
  await stubNotifications(page, false);
  try {
    await runTask(page, request, 'Herald');
    await expect
      .poll(() => shownNotifications(page))
      .toContainEqual({ title: 'Task completed', body: 'Herald: Say hello' });
  } finally {
    await request.patch('/api/settings', { data: { notifications: false } });
  }
});

test('stays quiet while Clockwork has the focus', async ({ page, request }) => {
  await stubNotifications(page, true);
  try {
    const taskId = await runTask(page, request, 'Quiet');
    await expect
      .poll(async () => {
        const task = await request.get(`/api/tasks/${taskId}`);
        return ((await task.json()) as { status: string }).status;
      })
      .toBe('completed');
    // The page hears about the ending a moment after the server records it.
    await page.waitForTimeout(500);
    expect(await shownNotifications(page)).toEqual([]);
  } finally {
    await request.patch('/api/settings', { data: { notifications: false } });
  }
});
