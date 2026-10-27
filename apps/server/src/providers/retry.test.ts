import { describe, expect, it } from 'vitest';
import { ProviderError } from './errors.ts';
import { streamWithRetry } from './retry.ts';
import type { ChatStreamEvent } from './types.ts';

const fast = { maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 5 };

/** A stream that fails before producing anything. */
function failingStream(error: ProviderError): AsyncIterable<ChatStreamEvent> {
  return {
    [Symbol.asyncIterator]: () => ({
      next: () => Promise.reject(error),
    }),
  };
}

async function drain(iterable: AsyncIterable<ChatStreamEvent>): Promise<ChatStreamEvent[]> {
  const events: ChatStreamEvent[] = [];
  for await (const event of iterable) {
    events.push(event);
  }
  return events;
}

describe('streamWithRetry', () => {
  it('retries once when a retryable error happens before any output', async () => {
    let attempts = 0;
    const retries: number[] = [];
    const events = await drain(
      streamWithRetry(
        async function* () {
          attempts += 1;
          if (attempts === 1) {
            throw new ProviderError('upstream', 'temporary');
          }
          yield { type: 'text', text: 'ok' };
          yield { type: 'finish', reason: 'stop' };
        },
        { policy: fast, onRetry: (_error, attempt) => retries.push(attempt) },
      ),
    );
    expect(attempts).toBe(2);
    expect(retries).toEqual([1]);
    expect(events.map((event) => event.type)).toEqual(['text', 'finish']);
  });

  it('never retries after output has started', async () => {
    let attempts = 0;
    const iterable = streamWithRetry(
      async function* () {
        attempts += 1;
        yield { type: 'text', text: 'partial' };
        throw new ProviderError('network', 'dropped');
      },
      { policy: fast },
    );
    await expect(drain(iterable)).rejects.toMatchObject({ code: 'network' });
    expect(attempts).toBe(1);
  });

  it('does not retry non-retryable errors', async () => {
    let attempts = 0;
    const iterable = streamWithRetry(
      () => {
        attempts += 1;
        return failingStream(new ProviderError('auth', 'bad key'));
      },
      { policy: fast },
    );
    await expect(drain(iterable)).rejects.toMatchObject({ code: 'auth' });
    expect(attempts).toBe(1);
  });

  it('gives up after the maximum number of attempts', async () => {
    let attempts = 0;
    const iterable = streamWithRetry(
      () => {
        attempts += 1;
        return failingStream(new ProviderError('rate_limited', 'slow down', { retryAfterMs: 1 }));
      },
      { policy: fast },
    );
    await expect(drain(iterable)).rejects.toMatchObject({ code: 'rate_limited' });
    expect(attempts).toBe(2);
  });
});
