import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHarness, type TestHarness } from '../helpers/context.ts';

let dist: string;
let h: TestHarness;

beforeEach(async () => {
  dist = mkdtempSync(path.join(tmpdir(), 'clockwork-dist-'));
  mkdirSync(path.join(dist, 'assets'));
  writeFileSync(
    path.join(dist, 'index.html'),
    '<!doctype html><title>Clockwork</title><div id="root"></div>',
  );
  writeFileSync(path.join(dist, 'assets', 'app-1.js'), 'console.log("app")');
  h = await createHarness({ webDist: dist });
});

afterEach(async () => {
  await h.close();
  rmSync(dist, { recursive: true, force: true });
});

const host = { host: '127.0.0.1:4545' };

describe('serving the built web app', () => {
  it('serves the app shell for client-side routes', async () => {
    for (const url of ['/', '/chat', '/chat/conv_123', '/settings/providers']) {
      const response = await h.app.inject({ method: 'GET', url, headers: host });
      expect(response.statusCode, url).toBe(200);
      expect(response.headers['content-type']).toContain('text/html');
      expect(response.body).toContain('<div id="root">');
    }
  });

  it('serves assets with their real content type, including files built after start-up', async () => {
    const js = await h.app.inject({ method: 'GET', url: '/assets/app-1.js', headers: host });
    expect(js.statusCode).toBe(200);
    expect(js.headers['content-type']).toContain('javascript');

    writeFileSync(path.join(dist, 'assets', 'app-2.js'), 'console.log("rebuilt")');
    const rebuilt = await h.app.inject({ method: 'GET', url: '/assets/app-2.js', headers: host });
    expect(rebuilt.statusCode).toBe(200);
    expect(rebuilt.headers['content-type']).toContain('javascript');
  });

  it('returns a real 404 for missing files instead of the app shell', async () => {
    const response = await h.app.inject({
      method: 'GET',
      url: '/assets/missing.css',
      headers: host,
    });
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).not.toContain('text/html');
  });

  it('keeps API routes and API 404s as JSON', async () => {
    const settings = await h.app.inject({ method: 'GET', url: '/api/settings', headers: host });
    expect(settings.headers['content-type']).toContain('application/json');
    const missing = await h.app.inject({ method: 'GET', url: '/api/nope', headers: host });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('not_found');
  });

  it('applies the security headers to the app shell', async () => {
    const response = await h.app.inject({ method: 'GET', url: '/chat', headers: host });
    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(response.headers['x-frame-options']).toBe('DENY');
  });
});
