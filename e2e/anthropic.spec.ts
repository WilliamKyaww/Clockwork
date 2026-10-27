import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import {
  MODELS_PAGE_1,
  STREAM_HEADERS,
  TEXT_REPLY,
} from '../apps/server/test/fixtures/anthropic.ts';

/**
 * A stand-in for Anthropic's API on a local port, so the real SDK and the
 * real network path are exercised without a key or a bill.
 */
let server: Server;
let baseUrl: string;
const received: { path: string; headers: IncomingHttpHeaders }[] = [];

test.beforeAll(async () => {
  server = createServer((request, response) => {
    received.push({ path: request.url ?? '', headers: request.headers });
    if (request.method === 'GET' && request.url?.startsWith('/v1/models')) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ ...MODELS_PAGE_1, has_more: false }));
      return;
    }
    if (request.method === 'POST' && request.url === '/v1/messages') {
      request.resume();
      request.on('end', () => {
        response.writeHead(200, STREAM_HEADERS);
        response.end(TEXT_REPLY);
      });
      return;
    }
    response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('connects Anthropic with a key and chats with a Claude model', async ({ page, request }) => {
  const before = (await (await request.get('/api/settings')).json()) as {
    defaultProviderId: string | null;
    defaultModelId: string | null;
  };
  let providerId: string | null = null;
  try {
    await page.goto('/settings/providers?add=anthropic');
    await page.getByLabel('Base URL', { exact: true }).fill(baseUrl);
    await page.getByLabel('API key', { exact: true }).fill('sk-ant-e2e-0001');
    await expect(page.getByText('What goes to Anthropic')).toBeVisible();
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    // The connection test and the model refresh each report; either may be on screen.
    await expect(page.getByText(/1 model listed./).first()).toBeVisible();

    const providers = (await (await request.get('/api/providers')).json()) as {
      id: string;
      kind: string;
    }[];
    providerId = providers.find((provider) => provider.kind === 'anthropic')?.id ?? null;
    expect(providerId).not.toBeNull();

    await page.goto('/chat');
    await page.getByRole('combobox', { name: 'Model' }).click();
    await page.getByRole('option', { name: /Claude Opus 5\.5/ }).click();
    const input = page.getByLabel('Message', { exact: true });
    await input.fill('Say hello.');
    await input.press('Enter');
    await expect(page.getByText('Hello there.')).toBeVisible();

    const call = received.find((entry) => entry.path === '/v1/messages');
    expect(call?.headers['x-api-key']).toBe('sk-ant-e2e-0001');
    expect(call?.headers.authorization).toBeUndefined();
    expect(Object.keys(call?.headers ?? {}).some((name) => name.startsWith('x-stainless'))).toBe(
      false,
    );
  } finally {
    if (providerId) {
      await request.delete(`/api/providers/${providerId}`);
    }
    await request.patch('/api/settings', {
      data: { defaultProviderId: before.defaultProviderId, defaultModelId: before.defaultModelId },
    });
  }
});
