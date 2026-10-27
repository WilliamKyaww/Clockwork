import type { ServerEvent } from '@clockwork/shared';
import { useEffect, useRef } from 'react';

/**
 * Subscribes to server events for the given topics over SSE. The browser's
 * EventSource reconnects on its own and sends `Last-Event-ID`, so the server
 * can replay what was missed (or ask for a resync).
 */
export function useServerEvents(
  topics: readonly string[],
  onEvent: (event: ServerEvent) => void,
): void {
  const handler = useRef(onEvent);
  handler.current = onEvent;
  const key = [...topics].sort().join(',');

  useEffect(() => {
    if (key.length === 0) {
      return undefined;
    }
    const source = new EventSource(`/api/events?topics=${encodeURIComponent(key)}`);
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
  }, [key]);
}
