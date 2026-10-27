import { describe, expect, it } from 'vitest';
import { fakeFetch, type RecordedRequest } from '../../test/helpers/fake-fetch.ts';
import { runSearch, SearchError, searchEndpoint } from './client.ts';

const SEARXNG = { kind: 'searxng' as const, baseUrl: 'http://localhost:8888/', apiKey: null };
const BRAVE = { kind: 'brave' as const, baseUrl: null, apiKey: 'BSA-test-key-0001' };

/** Shaped like SearXNG's JSON output (searx/webutils.py, get_json_response). */
const SEARXNG_BODY = {
  query: 'node sqlite',
  results: [
    {
      url: 'https://nodejs.org/api/sqlite.html',
      title: 'SQLite | Node.js documentation',
      content: 'The node:sqlite module facilitates working with SQLite databases.',
      engine: 'duckduckgo',
      engines: ['duckduckgo', 'brave'],
      score: 4.5,
      category: 'general',
    },
    { url: 'javascript:alert(1)', title: 'Not a page', content: '' },
    { url: 'https://nodejs.org/api/sqlite.html', title: 'Duplicate', content: '' },
    { url: 'https://www.sqlite.org/', title: '', content: 'SQLite home page' },
  ],
  answers: [],
  corrections: [],
  infoboxes: [],
  suggestions: ['node sqlite example'],
  unresponsive_engines: [],
};

/** Shaped like Brave's web search response: results under `web.results`. */
const BRAVE_BODY = {
  type: 'search',
  query: { original: 'node sqlite', more_results_available: true },
  web: {
    type: 'search',
    results: [
      {
        title: 'SQLite | <strong>Node.js</strong> v24 documentation',
        url: 'https://nodejs.org/api/sqlite.html',
        description: 'Working with <strong>SQLite</strong> databases &amp; prepared statements.',
      },
    ],
  },
};

function run(config: Parameters<typeof runSearch>[0], routes: Parameters<typeof fakeFetch>[0]) {
  const fake = fakeFetch(routes);
  return {
    requests: fake.requests,
    result: runSearch(config, 'node sqlite', { fetch: fake.fetch }),
  };
}

describe('searchEndpoint', () => {
  it('is the instance’s /search for SearXNG and Brave’s documented endpoint', () => {
    expect(searchEndpoint(SEARXNG)).toBe('http://localhost:8888/search');
    expect(searchEndpoint(BRAVE)).toBe('https://api.search.brave.com/res/v1/web/search');
  });
});

describe('runSearch with SearXNG', () => {
  it('asks for JSON and returns web addresses only, once each', async () => {
    const { requests, result } = run(SEARXNG, { '/search': { body: SEARXNG_BODY } });
    expect(await result).toEqual([
      {
        title: 'SQLite | Node.js documentation',
        url: 'https://nodejs.org/api/sqlite.html',
        snippet: 'The node:sqlite module facilitates working with SQLite databases.',
      },
      {
        title: 'https://www.sqlite.org/',
        url: 'https://www.sqlite.org/',
        snippet: 'SQLite home page',
      },
    ]);
    const sent = requests[0] as RecordedRequest;
    expect(sent.url).toBe('http://localhost:8888/search?q=node+sqlite&format=json');
    expect(sent.headers.accept).toBe('application/json');
  });

  it('explains the 403 SearXNG gives when JSON is not enabled', async () => {
    const { result } = run(SEARXNG, { '/search': { status: 403, body: 'Forbidden' } });
    await expect(result).rejects.toThrow(/Add json to search.formats in its settings.yml/);
  });

  it('reports an answer that is not JSON', async () => {
    const { result } = run(SEARXNG, {
      '/search': { headers: { 'content-type': 'text/html' }, body: '<html>Search</html>' },
    });
    await expect(result).rejects.toThrow('SearXNG did not answer with JSON.');
  });
});

describe('runSearch with Brave', () => {
  it('sends the key in its own header and returns plain text', async () => {
    const { requests, result } = run(BRAVE, { '/res/v1/web/search': { body: BRAVE_BODY } });
    expect(await result).toEqual([
      {
        title: 'SQLite | Node.js v24 documentation',
        url: 'https://nodejs.org/api/sqlite.html',
        snippet: 'Working with SQLite databases & prepared statements.',
      },
    ]);
    const sent = requests[0] as RecordedRequest;
    expect(sent.url).toBe('https://api.search.brave.com/res/v1/web/search?q=node+sqlite&count=8');
    expect(sent.headers['x-subscription-token']).toBe('BSA-test-key-0001');
    expect(sent.url).not.toContain('BSA-test-key');
  });

  it('treats a response without web results as no results', async () => {
    const { result } = run(BRAVE, { '/res/v1/web/search': { body: { type: 'search' } } });
    expect(await result).toEqual([]);
  });

  it('explains a rejected key and a spent allowance', async () => {
    const rejected = run(BRAVE, { '/res/v1/web/search': { status: 401, body: {} } });
    await expect(rejected.result).rejects.toThrow('Brave Search rejected the API key.');
    const limited = run(BRAVE, { '/res/v1/web/search': { status: 429, body: {} } });
    await expect(limited.result).rejects.toThrow(/monthly allowance/);
  });

  it('refuses to run without a key', async () => {
    const { requests, result } = run(
      { ...BRAVE, apiKey: null },
      { '/res/v1/web/search': { body: BRAVE_BODY } },
    );
    await expect(result).rejects.toBeInstanceOf(SearchError);
    expect(requests).toHaveLength(0);
  });
});

describe('runSearch safety', () => {
  it('never follows a redirect, so a key cannot be carried elsewhere', async () => {
    let redirect: RequestInit['redirect'];
    const fetch: typeof globalThis.fetch = async (_input, init) => {
      redirect = init?.redirect;
      return new Response(JSON.stringify(BRAVE_BODY), {
        headers: { 'content-type': 'application/json' },
      });
    };
    await runSearch(BRAVE, 'node sqlite', { fetch });
    expect(redirect).toBe('error');
  });

  it('stops reading an oversized answer', async () => {
    const huge = JSON.stringify({
      results: [{ url: 'https://a.test', content: 'x'.repeat(2_100_000) }],
    });
    const { result } = run(SEARXNG, { '/search': { body: huge } });
    await expect(result).rejects.toThrow('unexpectedly large');
  });

  it('says where it could not connect', async () => {
    const fetch: typeof globalThis.fetch = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(runSearch(SEARXNG, 'q', { fetch })).rejects.toThrow(
      'Could not reach SearXNG at localhost:8888.',
    );
  });
});
