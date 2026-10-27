import type { ServerEvent } from '@clockwork/shared';

export interface HubEvent {
  /** `<epoch>:<seq>`; the epoch changes on every server start. */
  id: string;
  seq: number;
  topic: string;
  event: ServerEvent;
}

type Listener = (event: HubEvent) => void;

interface Subscription {
  topics: ReadonlySet<string>;
  listener: Listener;
}

/**
 * In-process publish/subscribe for live UI updates, with a bounded replay
 * buffer so reconnecting clients can catch up (`Last-Event-ID`). The database
 * remains the source of truth: when replay is impossible the client is told
 * to resynchronise from the REST API.
 */
export class EventHub {
  readonly epoch: string;
  private seq = 0;
  private readonly capacity: number;
  private readonly buffer: HubEvent[] = [];
  private readonly subscriptions = new Set<Subscription>();

  constructor(capacity = 2000, epoch: string = Date.now().toString(36)) {
    this.capacity = capacity;
    this.epoch = epoch;
  }

  publish(topic: string, event: ServerEvent): HubEvent {
    this.seq += 1;
    const hubEvent: HubEvent = { id: `${this.epoch}:${this.seq}`, seq: this.seq, topic, event };
    this.buffer.push(hubEvent);
    if (this.buffer.length > this.capacity) {
      this.buffer.shift();
    }
    for (const subscription of this.subscriptions) {
      if (subscription.topics.has(topic)) {
        try {
          subscription.listener(hubEvent);
        } catch {
          // A failing subscriber must not affect publishers or other subscribers.
        }
      }
    }
    return hubEvent;
  }

  subscribe(topics: Iterable<string>, listener: Listener): () => void {
    const subscription: Subscription = { topics: new Set(topics), listener };
    this.subscriptions.add(subscription);
    return () => {
      this.subscriptions.delete(subscription);
    };
  }

  /**
   * Events after `lastEventId` for the given topics, or `'resync'` if they can
   * no longer be replayed (different epoch, or evicted from the buffer).
   */
  replaySince(lastEventId: string, topics: Iterable<string>): HubEvent[] | 'resync' {
    const [epoch, seqText] = lastEventId.split(':');
    const lastSeq = Number(seqText);
    if (epoch !== this.epoch || !Number.isInteger(lastSeq) || lastSeq < 0 || lastSeq > this.seq) {
      return 'resync';
    }
    const oldest = this.buffer[0]?.seq ?? this.seq + 1;
    if (lastSeq + 1 < oldest) {
      return 'resync';
    }
    const wanted = new Set(topics);
    return this.buffer.filter((event) => event.seq > lastSeq && wanted.has(event.topic));
  }

  get subscriberCount(): number {
    return this.subscriptions.size;
  }
}
