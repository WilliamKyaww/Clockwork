import { TOPIC_PATTERN } from '@clockwork/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { EventHub, HubEvent } from '../events/event-hub.ts';
import { AppError } from '../lib/errors.ts';

const HEARTBEAT_MS = 15_000;
const MAX_TOPICS = 10;

const querySchema = z.object({
  topics: z.string().min(1).max(1000),
});

function format(event: HubEvent): string {
  return `id: ${event.id}\ndata: ${JSON.stringify(event.event)}\n\n`;
}

/**
 * `GET /api/events?topics=global,conversation:<id>` — Server-Sent Events.
 * Supports `Last-Event-ID` replay; sends `resync` when replay is impossible.
 */
export function registerEventRoutes(app: FastifyInstance, hub: EventHub): void {
  app.get('/api/events', async (request, reply) => {
    const { topics: topicList } = querySchema.parse(request.query);
    const topics = [...new Set(topicList.split(',').map((topic) => topic.trim()))];
    if (topics.length > MAX_TOPICS || topics.some((topic) => !TOPIC_PATTERN.test(topic))) {
      throw new AppError('bad_request', 'The topics parameter is not valid.');
    }

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
      'x-content-type-options': 'nosniff',
    });
    raw.write('retry: 3000\n\n');

    const lastEventId = request.headers['last-event-id'];
    if (typeof lastEventId === 'string' && lastEventId.length > 0) {
      const replay = hub.replaySince(lastEventId, topics);
      if (replay === 'resync') {
        raw.write(`data: ${JSON.stringify({ type: 'resync' })}\n\n`);
      } else {
        for (const event of replay) {
          raw.write(format(event));
        }
      }
    }

    const unsubscribe = hub.subscribe(topics, (event) => {
      raw.write(format(event));
    });
    const heartbeat = setInterval(() => {
      raw.write(': ping\n\n');
    }, HEARTBEAT_MS);
    heartbeat.unref();

    request.raw.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });
}
