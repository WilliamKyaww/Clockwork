/**
 * Builds `fetch` doubles for provider tests. Streamed bodies are split into
 * small, irregular chunks so SSE parsing is exercised across boundaries.
 */

export interface FakeRoute {
  status?: number;
  headers?: Record<string, string>;
  body?: string | object;
  /** Delay before each streamed chunk, in milliseconds. */
  chunkDelayMs?: number;
  /** Throw this instead of responding (e.g. a connection error). */
  error?: unknown;
}

export interface RecordedRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

function chunk(text: string): string[] {
  const pieces: string[] = [];
  let index = 0;
  let size = 3;
  while (index < text.length) {
    pieces.push(text.slice(index, index + size));
    index += size;
    size = (size % 17) + 5;
  }
  return pieces;
}

function streamBody(
  text: string,
  delayMs: number,
  signal?: AbortSignal | null,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const pieces = chunk(text);
  return new ReadableStream({
    async pull(controller) {
      if (signal?.aborted) {
        controller.error(signal.reason ?? new DOMException('Aborted', 'AbortError'));
        return;
      }
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
      const next = pieces.shift();
      if (next === undefined) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(next));
    },
  });
}

export function fakeFetch(
  routes: Record<string, FakeRoute | ((request: RecordedRequest) => FakeRoute)>,
): {
  fetch: typeof globalThis.fetch;
  requests: RecordedRequest[];
} {
  const requests: RecordedRequest[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => {
      headers[key] = value;
    });
    const recorded: RecordedRequest = {
      url,
      method: init?.method ?? 'GET',
      headers,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
    };
    requests.push(recorded);
    const pathname = new URL(url).pathname;
    const routeOrFactory = routes[pathname];
    if (!routeOrFactory) {
      return new Response('not found', { status: 404 });
    }
    const route = typeof routeOrFactory === 'function' ? routeOrFactory(recorded) : routeOrFactory;
    if (route.error) {
      throw route.error;
    }
    if (init?.signal?.aborted) {
      throw init.signal.reason;
    }
    const isStream = (route.headers?.['content-type'] ?? '').includes('text/event-stream');
    const bodyText = typeof route.body === 'string' ? route.body : JSON.stringify(route.body ?? {});
    const body = isStream ? streamBody(bodyText, route.chunkDelayMs ?? 0, init?.signal) : bodyText;
    return new Response(body, {
      status: route.status ?? 200,
      headers: { 'content-type': 'application/json', ...route.headers },
    });
  };
  return { fetch, requests };
}

/** A `fetch` failure shaped like Node's undici connection-refused error. */
export function connectionRefused(): Error {
  return Object.assign(new TypeError('fetch failed'), {
    cause: Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:3001'), {
      code: 'ECONNREFUSED',
    }),
  });
}
