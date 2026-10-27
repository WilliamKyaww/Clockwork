import type { ServerEvent } from '@clockwork/shared';
import { useEffect, useRef } from 'react';

/**
 * Subscribes to server events for the given topics over SSE. The browser's
 * EventSource reconnects on its own and sends `Last-Event-ID`, so the server
 * can replay what was missed (or ask for a resync).
 *
 * With `catchUp`, the handler also receives a `resync` once the stream is
 * open. A page loads its data before it subscribes, and a fast reply can
 * finish in between; the resync makes the page fetch it again.
 */
export function useServerEvents(
  topics: readonly string[],
  onEvent: (event: ServerEvent) => void,
  options: { catchUp?: boolean } = {},
): void {
  const handler = useRef(onEvent);
  handler.current = onEvent;
  const key = [...topics].sort().join(',');
  const catchUp = options.catchUp ?? false;

  useEffect(() => {
    if (key.length === 0) {
      return undefined;
    }
    const source = new EventSource(`/api/events?topics=${encodeURIComponent(key)}`);
    let opened = false;
    source.onopen = () => {
      // Later opens are reconnections, which the server replays itself.
      if (catchUp && !opened) {
        handler.current({ type: 'resync' });
      }
      opened = true;
    };
    source.onmessage = (message: MessageEvent<string>) => {
      try {
        handler.current(JSON.parse(message.data) as ServerEvent);
      } catch {
        // Ignore malformed frames; the database remains the source of truth.
      }
    };
    return () => {
      source.close();
    };
  }, [key, catchUp]);
}
