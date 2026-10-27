import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ServerEvent } from '@clockwork/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHarness, type TestHarness } from '../helpers/context.ts';

let h: TestHarness;
let port: number;

beforeEach(async () => {
  h = await createHarness();
  await h.app.listen({ host: '127.0.0.1', port: 0 });
  port = (h.app.server.address() as AddressInfo).port;
});

afterEach(async () => {
  await h.close();
});

interface SseFrame {
  id?: string;
  data: ServerEvent;
}

/** A minimal SSE client over node:http, which (unlike fetch) lets us set Host. */
function subscribe(
  topics: string,
  options: { lastEventId?: string; until: (frames: SseFrame[]) => boolean },
): Promise<{ status: number; frames: SseFrame[] }> {
  return new Promise((resolve, reject) => {
    const frames: SseFrame[] = [];
    const request = http.get(
      {
        host: '127.0.0.1',
        port,
        path: `/api/events?topics=${encodeURIComponent(topics)}`,
        headers: {
          host: '127.0.0.1:4545',
          accept: 'text/event-stream',
          ...(options.lastEventId ? { 'last-event-id': options.lastEventId } : {}),
        },
      },
      (response) => {
        if (response.statusCode !== 200) {
          response.resume();
          resolve({ status: response.statusCode ?? 0, frames });
          return;
        }
        let buffer = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => {
          buffer += chunk;
          let boundary = buffer.indexOf('\n\n');
          while (boundary !== -1) {
            const block = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            const id = /^id: (.+)$/m.exec(block)?.[1];
            const data = /^data: (.+)$/m.exec(block)?.[1];
            if (data) {
              frames.push({ ...(id ? { id } : {}), data: JSON.parse(data) as ServerEvent });
            }
            boundary = buffer.indexOf('\n\n');
          }
          if (options.until(frames)) {
            request.destroy();
            resolve({ status: 200, frames });
          }
        });
      },
    );
    request.on('error', (error) => {
      if (!(error as NodeJS.ErrnoException).code?.includes('ECONNRESET')) {
        reject(error);
      }
    });
    setTimeout(() => {
      request.destroy();
      resolve({ status: 200, frames });
    }, 3000);
  });
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await h.app.inject({
    method: 'POST',
    url: path,
    headers: h.headers,
    payload: body as object,
  });
  return response.json<T>();
}

describe('GET /api/events', () => {
  it('streams live conversation events', async () => {
    const conversation = await postJson<{ id: string }>('/api/conversations', {});
    const received = subscribe(`conversation:${conversation.id}`, {
      until: (frames) => frames.some((frame) => frame.data.type === 'message.updated'),
    });
    // Give the subscription a moment to register before sending.
    await new Promise((resolve) => setTimeout(resolve, 50));
    await postJson(`/api/conversations/${conversation.id}/messages`, { content: 'Hello SSE' });
    const { status, frames } = await received;
    expect(status).toBe(200);
    const types = frames.map((frame) => frame.data.type);
    expect(types[0]).toBe('message.created');
    expect(types).toContain('message.delta');
    expect(types.at(-1)).toBe('message.updated');
    expect(frames.every((frame) => frame.id?.startsWith(`${h.ctx.hub.epoch}:`))).toBe(true);
  });

  it('replays missed events after Last-Event-ID', async () => {
    const first = h.ctx.hub.publish('global', { type: 'resync' });
    h.ctx.hub.publish('global', { type: 'conversation.deleted', conversationId: 'conv_x' });
    const { frames } = await subscribe('global', {
      lastEventId: first.id,
      until: (seen) => seen.length >= 1,
    });
    expect(frames[0]?.data).toEqual({ type: 'conversation.deleted', conversationId: 'conv_x' });
  });

  it('asks the client to resynchronise when replay is impossible', async () => {
    const { frames } = await subscribe('global', {
      lastEventId: 'old-epoch:5',
      until: (seen) => seen.length >= 1,
    });
    expect(frames[0]?.data).toEqual({ type: 'resync' });
  });

  it('rejects malformed topics', async () => {
    const { status } = await subscribe('conversation:../../etc', { until: () => true });
    expect(status).toBe(400);
  });
});
