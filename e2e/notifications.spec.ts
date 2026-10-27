import { expect, test } from '@playwright/test';

interface Shown {
  title: string;
  body: string | undefined;
}

test('notifies when a task ends while Clockwork is in the background', async ({
  page,
  request,
}) => {
  // A stand-in for the browser's notifications, and a tab in the background.
  await page.addInitScript(() => {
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
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  });
  const agent = await request.post('/api/agents', { data: { name: 'Herald' } });
  const { id: agentId } = (await agent.json()) as { id: string };
  expect((await request.patch('/api/settings', { data: { notifications: true } })).ok()).toBe(true);

  try {
    const settings = page.waitForResponse((response) => response.url().endsWith('/api/settings'));
    const events = page.waitForResponse((response) => response.url().includes('/api/events'));
    await page.goto('/tasks');
    await Promise.all([settings, events]);

    const task = await request.post('/api/tasks', {
      data: { agentId, title: 'Say hello', objective: 'Say hello.' },
    });
    expect(task.ok()).toBe(true);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { shown: Shown[] }).shown))
      .toContainEqual({ title: 'Task completed', body: 'Herald: Say hello' });
  } finally {
    await request.patch('/api/settings', { data: { notifications: false } });
  }
});
