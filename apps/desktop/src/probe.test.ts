import { describe, expect, it } from 'vitest';
import { probePort, waitForClockwork } from './probe.ts';

const ORIGIN = 'http://127.0.0.1:4545';
const STATUS = { dataDir: 'C:/data', executionLocation: 'local', version: '0.1.0' };

function fetcherFor(respond: () => Response | Promise<Response>): typeof fetch {
  return (async () => respond()) as typeof fetch;
}

function timeoutError(): Error {
  const error = new Error('The operation was aborted due to timeout');
  error.name = 'TimeoutError';
  return error;
}

describe('probePort', () => {
  it('recognises a running Clockwork', async () => {
    expect(
      await probePort(
        ORIGIN,
        fetcherFor(() => Response.json(STATUS)),
      ),
    ).toBe('clockwork');
  });

  it('reports a refused connection as free', async () => {
    const refused = fetcherFor(() => {
      throw new TypeError('fetch failed');
    });
    expect(await probePort(ORIGIN, refused)).toBe('free');
  });

  it('reports a listener that never answers as another program', async () => {
    const silent = fetcherFor(() => {
      throw timeoutError();
    });
    expect(await probePort(ORIGIN, silent)).toBe('other');
  });

  it.each([
    ['an error status', () => new Response('nope', { status: 404 })],
    ['a page that is not JSON', () => new Response('<html></html>')],
    ['JSON from something else', () => Response.json({ status: 'ok' })],
  ])('reports %s as another program', async (_name, respond) => {
    expect(await probePort(ORIGIN, fetcherFor(respond))).toBe('other');
  });
});

describe('waitForClockwork', () => {
  const quick = { timeoutMs: 1_000, intervalMs: 1, isAbandoned: () => false };

  it('waits until the server answers', async () => {
    let calls = 0;
    const fetcher = fetcherFor(() => {
      calls += 1;
      if (calls < 3) {
        throw new TypeError('fetch failed');
      }
      return Response.json(STATUS);
    });
    expect(await waitForClockwork(ORIGIN, { ...quick, fetcher })).toBe(true);
    expect(calls).toBe(3);
  });

  it('gives up at the deadline', async () => {
    const fetcher = fetcherFor(() => {
      throw new TypeError('fetch failed');
    });
    expect(await waitForClockwork(ORIGIN, { ...quick, timeoutMs: 20, fetcher })).toBe(false);
  });

  it('stops as soon as the wait is abandoned', async () => {
    let calls = 0;
    const fetcher = fetcherFor(() => {
      calls += 1;
      throw new TypeError('fetch failed');
    });
    expect(await waitForClockwork(ORIGIN, { ...quick, isAbandoned: () => true, fetcher })).toBe(
      false,
    );
    expect(calls).toBe(0);
  });
});
