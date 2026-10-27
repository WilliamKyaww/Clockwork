import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkUrl, createGuardedFetch, isPrivateAddress } from '../../src/tools/net-guard.ts';

describe('isPrivateAddress', () => {
  it.each([
    '127.0.0.1',
    '127.255.255.254',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    'fe80::1',
    'fd00::1',
    'ff02::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '64:ff9b::10.0.0.1',
    '2002:7f00:0001::1',
    'not-an-ip',
  ])('blocks %s', (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  it.each(['93.184.216.34', '8.8.8.8', '2606:4700:4700::1111', '172.32.0.1', '11.0.0.1'])(
    'allows public %s',
    (address) => {
      expect(isPrivateAddress(address)).toBe(false);
    },
  );
});

describe('checkUrl', () => {
  it.each([
    ['ftp://example.com/file', 'Only http and https'],
    ['file:///etc/passwd', 'Only http and https'],
    ['https://user:pass@example.com/', 'user name or password'],
    ['http://example.com:3001/', 'standard web ports'],
    ['not a url', 'not a valid web address'],
  ])('rejects %s', (url, message) => {
    expect(() => checkUrl(url)).toThrow(message);
  });
});

describe('createGuardedFetch', () => {
  let server: http.Server;
  let port: number;

  beforeAll(async () => {
    server = http.createServer((request, response) => {
      if (request.url === '/page') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end('<html><head><title>Test page</title></head><body><p>Hello</p></body></html>');
      } else if (request.url === '/redirect-internal') {
        response.writeHead(302, { location: 'http://10.0.0.1/admin' });
        response.end();
      } else if (request.url === '/redirect-name') {
        response.writeHead(302, { location: 'http://internal.test/admin' });
        response.end();
      } else if (request.url === '/redirect-same') {
        response.writeHead(301, { location: '/page' });
        response.end();
      } else if (request.url === '/redirect-elsewhere') {
        response.writeHead(302, { location: `http://other.test:${port}/page` });
        response.end();
      } else if (request.url === '/binary') {
        response.writeHead(200, { 'content-type': 'application/octet-stream' });
        response.end(Buffer.from([0, 1, 2]));
      } else if (request.url === '/big') {
        response.writeHead(200, { 'content-type': 'text/plain' });
        response.end('x'.repeat(50_000));
      } else {
        response.writeHead(404);
        response.end();
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('refuses names that resolve to private addresses, even on a standard port', async () => {
    const guarded = createGuardedFetch({ resolve: async () => ['127.0.0.1'] });
    await expect(guarded('http://intranet.example/')).rejects.toThrow('private or local network');
  });

  it('refuses a name that resolves to a mix of public and private addresses', async () => {
    const guarded = createGuardedFetch({ resolve: async () => ['93.184.216.34', '10.0.0.5'] });
    await expect(guarded('http://rebind.example/')).rejects.toThrow('private or local network');
  });

  it('refuses literal private addresses', async () => {
    const guarded = createGuardedFetch();
    await expect(guarded('http://169.254.169.254/latest/meta-data/')).rejects.toThrow(
      'private or local network',
    );
    await expect(guarded('http://[::1]/')).rejects.toThrow('private or local network');
  });

  it('rejects non-standard ports before connecting', async () => {
    const guarded = createGuardedFetch();
    await expect(guarded(`http://example.com:${port}/page`)).rejects.toThrow('standard web ports');
  });

  /**
   * The remaining tests talk to a local test server. The production policy
   * blocks loopback and non-standard ports, so these tests allow exactly
   * 127.0.0.1 on the test port, and nothing else.
   */
  function localGuard() {
    return createGuardedFetch({
      allowAddress: (address) => address === '127.0.0.1',
      allowedPorts: ['80', '443', String(port)],
      resolve: async (host) => (host === 'site.test' ? ['127.0.0.1'] : ['10.0.0.1']),
    });
  }

  it('fetches and decodes a permitted page', async () => {
    const response = await localGuard()(`http://site.test:${port}/page`);
    expect(response.status).toBe(200);
    expect(response.body).toContain('<title>Test page</title>');
    expect(response.truncated).toBe(false);
  });

  it('re-validates the address of every redirect hop (literal and resolved)', async () => {
    await expect(localGuard()(`http://site.test:${port}/redirect-internal`)).rejects.toThrow(
      'private or local network',
    );
    await expect(localGuard()(`http://site.test:${port}/redirect-name`)).rejects.toThrow(
      'private or local network',
    );
  });

  it('can restrict redirects to the approved host, so a redirect cannot bypass the permission check', async () => {
    const guard = createGuardedFetch({
      allowAddress: () => true,
      allowedPorts: ['80', '443', String(port)],
      resolve: async () => ['127.0.0.1'],
    });
    const same = await guard(`http://site.test:${port}/redirect-same`, {
      sameHostRedirectsOnly: true,
    });
    expect(same.url).toBe(`http://site.test:${port}/page`);
    await expect(
      guard(`http://site.test:${port}/redirect-elsewhere`, { sameHostRedirectsOnly: true }),
    ).rejects.toThrow('different site, so it was not followed');
    const followed = await guard(`http://site.test:${port}/redirect-elsewhere`);
    expect(followed.url).toBe(`http://other.test:${port}/page`);
  });

  it('refuses content that is not text', async () => {
    await expect(localGuard()(`http://site.test:${port}/binary`)).rejects.toThrow(
      'not a readable text page',
    );
  });

  it('stops reading at the size limit and says so', async () => {
    const response = await localGuard()(`http://site.test:${port}/big`, { maxBytes: 1000 });
    expect(response.body).toHaveLength(1000);
    expect(response.truncated).toBe(true);
  });

  it('reports HTTP errors plainly', async () => {
    await expect(localGuard()(`http://site.test:${port}/missing`)).rejects.toThrow('HTTP 404');
  });
});
