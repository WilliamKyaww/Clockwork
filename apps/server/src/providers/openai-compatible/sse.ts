import { createParser, type EventSourceMessage } from 'eventsource-parser';

const MAX_BUFFER_CHARS = 1_000_000;

/**
 * Reads a Server-Sent Events body and yields each message. Throws if a single
 * event grows beyond `MAX_BUFFER_CHARS`, protecting memory from malformed or
 * hostile streams. If the consumer stops early, the body is cancelled so the
 * connection is released.
 */
export async function* readSseMessages(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<EventSourceMessage> {
  const queue: EventSourceMessage[] = [];
  const state: { failure: Error | null; finished: boolean } = { failure: null, finished: false };
  const parser = createParser({
    maxBufferSize: MAX_BUFFER_CHARS,
    onEvent: (message) => {
      queue.push(message);
    },
    onError: (error) => {
      if (error.type === 'max-buffer-size-exceeded') {
        state.failure = error;
      }
    },
  });
  const decoder = new TextDecoder();
  const reader = body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        state.finished = true;
        parser.feed(decoder.decode());
        parser.reset({ consume: true });
        yield* queue.splice(0);
        return;
      }
      parser.feed(decoder.decode(value, { stream: true }));
      if (state.failure) {
        throw state.failure;
      }
      yield* queue.splice(0);
    }
  } finally {
    if (!state.finished) {
      await reader.cancel().catch(() => undefined);
    }
    reader.releaseLock();
  }
}
