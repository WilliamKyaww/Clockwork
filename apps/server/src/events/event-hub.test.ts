import { describe, expect, it } from 'vitest';
import { EventHub } from './event-hub.ts';

const resync = { type: 'resync' } as const;

describe('EventHub', () => {
  it('delivers events only to subscribers of the topic', () => {
    const hub = new EventHub(10, 'e1');
    const received: string[] = [];
    const unsubscribe = hub.subscribe(['conversation:a'], (event) => received.push(event.topic));
    hub.publish('conversation:a', resync);
    hub.publish('conversation:b', resync);
    unsubscribe();
    hub.publish('conversation:a', resync);
    expect(received).toEqual(['conversation:a']);
    expect(hub.subscriberCount).toBe(0);
  });

  it('replays missed events for the requested topics', () => {
    const hub = new EventHub(10, 'e1');
    const first = hub.publish('global', resync);
    hub.publish('global', resync);
    hub.publish('task:x', resync);
    const replay = hub.replaySince(first.id, ['global']);
    expect(replay).not.toBe('resync');
    expect((replay as { seq: number }[]).map((event) => event.seq)).toEqual([2]);
  });

  it('asks for a resync after a restart or buffer eviction', () => {
    const hub = new EventHub(2, 'e2');
    hub.publish('global', resync);
    hub.publish('global', resync);
    hub.publish('global', resync);
    expect(hub.replaySince('e1:1', ['global'])).toBe('resync');
    expect(hub.replaySince('e2:0', ['global'])).toBe('resync');
    expect(hub.replaySince('e2:99', ['global'])).toBe('resync');
    expect(hub.replaySince('garbage', ['global'])).toBe('resync');
    expect(hub.replaySince('e2:1', ['global'])).toHaveLength(2);
  });

  it('isolates failing subscribers', () => {
    const hub = new EventHub();
    let delivered = 0;
    hub.subscribe(['global'], () => {
      throw new Error('broken subscriber');
    });
    hub.subscribe(['global'], () => {
      delivered += 1;
    });
    expect(() => hub.publish('global', resync)).not.toThrow();
    expect(delivered).toBe(1);
  });
});
