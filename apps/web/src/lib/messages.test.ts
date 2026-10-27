import type { ConversationDetailDto, MessageDto } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { applyDelta, isGenerating, upsertMessage } from './messages.ts';

function message(overrides: Partial<MessageDto> = {}): MessageDto {
  return {
    id: 'msg_1',
    conversationId: 'conv_1',
    role: 'assistant',
    content: '',
    status: 'streaming',
    providerId: 'prv_1',
    modelId: 'm',
    routedVia: null,
    usage: null,
    error: null,
    createdAt: '2026-10-26T00:00:00.000Z',
    updatedAt: '2026-10-26T00:00:00.000Z',
    ...overrides,
  };
}

function conversation(messages: MessageDto[]): ConversationDetailDto {
  return {
    id: 'conv_1',
    title: 'Test',
    projectId: null,
    providerId: 'prv_1',
    modelId: 'm',
    createdAt: '2026-10-26T00:00:00.000Z',
    updatedAt: '2026-10-26T00:00:00.000Z',
    lastMessageAt: null,
    messages,
  };
}

describe('applyDelta', () => {
  it('appends contiguous text', () => {
    const start = conversation([message({ content: 'Hel' })]);
    const result = applyDelta(start, 'msg_1', 3, 'lo');
    expect(result.outcome).toBe('applied');
    expect(result.conversation.messages[0]?.content).toBe('Hello');
  });

  it('ignores text it already has (replay after reconnect)', () => {
    const start = conversation([message({ content: 'Hello' })]);
    const result = applyDelta(start, 'msg_1', 0, 'Hel');
    expect(result.outcome).toBe('duplicate');
    expect(result.conversation).toBe(start);
  });

  it('merges a partially overlapping delta', () => {
    const start = conversation([message({ content: 'Hello' })]);
    const result = applyDelta(start, 'msg_1', 3, 'lo, world');
    expect(result.conversation.messages[0]?.content).toBe('Hello, world');
  });

  it('reports a gap so the caller can refetch', () => {
    const start = conversation([message({ content: 'He' })]);
    expect(applyDelta(start, 'msg_1', 5, 'world').outcome).toBe('gap');
  });

  it('reports unknown messages', () => {
    expect(applyDelta(conversation([]), 'missing', 0, 'x').outcome).toBe('unknown_message');
  });
});

describe('upsertMessage', () => {
  it('appends new messages and replaces existing ones', () => {
    const start = conversation([message()]);
    const added = upsertMessage(start, message({ id: 'msg_2', role: 'user', status: 'complete' }));
    expect(added.messages.map((m) => m.id)).toEqual(['msg_1', 'msg_2']);
    const replaced = upsertMessage(added, message({ status: 'complete', content: 'Done' }));
    expect(replaced.messages[0]).toMatchObject({ status: 'complete', content: 'Done' });
  });

  it('keeps streamed text when a stale streaming copy arrives', () => {
    const start = conversation([message({ content: 'Streamed so far' })]);
    const result = upsertMessage(start, message({ content: '' }));
    expect(result.messages[0]?.content).toBe('Streamed so far');
  });
});

describe('isGenerating', () => {
  it('is true while any message streams', () => {
    expect(isGenerating(conversation([message()]))).toBe(true);
    expect(isGenerating(conversation([message({ status: 'complete' })]))).toBe(false);
    expect(isGenerating(undefined)).toBe(false);
  });
});
