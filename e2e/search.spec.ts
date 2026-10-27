import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';

/** A stand-in for a SearXNG instance with JSON output enabled. */
let server: Server;
let baseUrl: string;
const queries: string[] = [];

test.beforeAll(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname !== '/search' || url.searchParams.get('format') !== 'json') {
      response.writeHead(403).end();
      return;
    }
    queries.push(url.searchParams.get('q') ?? '');
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(
      JSON.stringify({
        query: url.searchParams.get('q'),
        results: [
          {
            url: 'https://docs.python.org/3/whatsnew/',
            title: 'What’s New in Python',
            content: 'The changes in each release.',
            engine: 'duckduckgo',
          },
        ],
        answers: [],
        suggestions: [],
        unresponsive_engines: [],
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('sets up SearXNG, checks it, and lets an agent search', async ({ page, request }) => {
  try {
    await page.goto('/settings/providers');
    const form = page.getByRole('form', { name: 'Web search' });
    await form.getByRole('radio', { name: 'SearXNG' }).click();
    await form.getByLabel('SearXNG address').fill(baseUrl);
    await expect(form.getByText('What goes to SearXNG')).toBeVisible();
    await form.getByRole('button', { name: 'Save' }).click();
    await form.getByRole('button', { name: 'Check' }).click();
    await expect(form.getByText('SearXNG answered with 1 result.')).toBeVisible();

    const agent = await request.post('/api/agents', {
      data: { name: 'Looker', tools: ['web_search'], network: { mode: 'public', domains: [] } },
    });
    const { id: agentId } = (await agent.json()) as { id: string };
    const task = await request.post('/api/tasks', {
      data: {
        agentId,
        title: 'Find the Python release notes',
        objective: `[[tool:web_search ${JSON.stringify({ query: 'python whats new', purpose: 'Find the notes' })}]]`,
      },
    });
    const { id: taskId } = (await task.json()) as { id: string };

    await page.goto(`/tasks/${taskId}`);
    await expect(page.getByRole('status').filter({ hasText: 'Completed' })).toBeVisible();
    await expect(page.getByText('Search the web for “python whats new”').first()).toBeVisible();
    expect(queries).toContain('python whats new');
  } finally {
    await request.put('/api/search', { data: { kind: null } });
  }
});
