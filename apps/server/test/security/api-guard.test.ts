import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHarness, type TestHarness } from '../helpers/context.ts';

let h: TestHarness;

beforeEach(async () => {
  h = await createHarness();
});

afterEach(async () => {
  await h.close();
});

describe('local API guard', () => {
  it('accepts same-origin requests', async () => {
    const response = await h.app.inject({
      method: 'GET',
      url: '/api/settings',
      headers: {
        host: '127.0.0.1:4545',
        origin: 'http://127.0.0.1:4545',
        'sec-fetch-site': 'same-origin',
      },
    });
    expect(response.statusCode).toBe(200);
  });

  it('rejects unknown Host headers (DNS rebinding)', async () => {
    const response = await h.app.inject({
      method: 'GET',
      url: '/api/settings',
      headers: { host: 'evil.example:4545' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('forbidden');
  });

  it('rejects requests from other origins, even other localhost ports', async () => {
    for (const origin of ['https://evil.example', 'http://localhost:8080', 'null']) {
      const response = await h.app.inject({
        method: 'POST',
        url: '/api/conversations',
        headers: { host: '127.0.0.1:4545', origin, 'content-type': 'application/json' },
        payload: {},
      });
      expect(response.statusCode, origin).toBe(403);
    }
  });

  it('rejects cross-site fetch metadata', async () => {
    const response = await h.app.inject({
      method: 'GET',
      url: '/api/providers',
      headers: { host: '127.0.0.1:4545', 'sec-fetch-site': 'cross-site' },
    });
    expect(response.statusCode).toBe(403);
  });

  it('requires JSON for requests that change data (blocks form posts)', async () => {
    const response = await h.app.inject({
      method: 'POST',
      url: '/api/conversations',
      headers: { host: '127.0.0.1:4545', 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'title=pwned',
    });
    expect(response.statusCode).toBe(415);
  });

  it('never sends CORS headers and always sends security headers', async () => {
    const response = await h.app.inject({
      method: 'GET',
      url: '/api/settings',
      headers: { host: '127.0.0.1:4545', origin: 'http://127.0.0.1:4545' },
    });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.headers['content-security-policy']).toContain("img-src 'self' data:");
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });

  it('does not answer CORS preflights', async () => {
    const response = await h.app.inject({
      method: 'OPTIONS',
      url: '/api/conversations',
      headers: {
        host: '127.0.0.1:4545',
        origin: 'https://evil.example',
        'access-control-request-method': 'POST',
      },
    });
    expect(response.statusCode).toBe(403);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns JSON errors for unknown routes without leaking internals', async () => {
    const response = await h.app.inject({
      method: 'GET',
      url: '/api/nope?secret=1',
      headers: { host: '127.0.0.1:4545' },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.message).toBe('No route for GET /api/nope.');
  });
});
