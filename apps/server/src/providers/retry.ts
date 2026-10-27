import { sleep } from '../lib/time.ts';
import { ProviderError } from './errors.ts';
import type { ChatStreamEvent } from './types.ts';

export interface RetryPolicy {
  /** Total attempts, including the first. */
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

/**
 * At most one retry. FreeLLMAPI already fails over between upstream providers
 * internally, so further client retries would multiply load for little gain.
 */
export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxAttempts: 2,
  baseDelayMs: 750,
  maxDelayMs: 8000,
};

export interface StreamRetryOptions {
  policy?: RetryPolicy;
  signal?: AbortSignal;
  onRetry?: (error: ProviderError, attempt: number, delayMs: number) => void;
}

/**
 * Restarts a stream after a retryable failure, but only if no output has been
 * produced yet: once text or a tool call has been emitted, retrying could
 * duplicate content, so the error is surfaced instead.
 */
export async function* streamWithRetry(
  start: () => AsyncIterable<ChatStreamEvent>,
  options: StreamRetryOptions = {},
): AsyncGenerator<ChatStreamEvent> {
  const policy = options.policy ?? DEFAULT_RETRY_POLICY;
  for (let attempt = 1; ; attempt += 1) {
    let outputStarted = false;
    try {
      for await (const event of start()) {
        if (event.type === 'text' || event.type === 'tool_call') {
          outputStarted = true;
        }
        yield event;
      }
      return;
    } catch (error) {
      const retry =
        error instanceof ProviderError &&
        error.retryable &&
        !outputStarted &&
        attempt < policy.maxAttempts &&
        !options.signal?.aborted;
      if (!retry) {
        throw error;
      }
      const delayMs = Math.min(
        policy.maxDelayMs,
        error.retryAfterMs ?? policy.baseDelayMs * 2 ** (attempt - 1),
      );
      options.onRetry?.(error, attempt, delayMs);
      try {
        await sleep(delayMs, options.signal);
      } catch {
        throw new ProviderError('cancelled', 'Stopped.');
      }
    }
  }
}
