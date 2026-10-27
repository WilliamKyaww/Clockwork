import type { ConversationDetailDto, MessageDto } from '@clockwork/shared';

export type DeltaOutcome = 'applied' | 'duplicate' | 'gap' | 'unknown_message';

/**
 * Applies a streamed text delta to a cached conversation. Deltas carry the
 * character offset they start at, so a reconnecting client can skip text it
 * already has and detect gaps (which call for a refetch).
 */
export function applyDelta(
  conversation: ConversationDetailDto,
  messageId: string,
  offset: number,
  text: string,
): { conversation: ConversationDetailDto; outcome: DeltaOutcome } {
  const index = conversation.messages.findIndex((message) => message.id === messageId);
  const message = conversation.messages[index];
  if (index === -1 || !message) {
    return { conversation, outcome: 'unknown_message' };
  }
  const current = message.content.length;
  if (offset + text.length <= current) {
    return { conversation, outcome: 'duplicate' };
  }
  if (offset > current) {
    return { conversation, outcome: 'gap' };
  }
  const content = message.content.slice(0, offset) + text;
  const messages = conversation.messages.slice();
  messages[index] = { ...message, content };
  return { conversation: { ...conversation, messages }, outcome: 'applied' };
}

/** Inserts or replaces a message, keeping the conversation order stable. */
export function upsertMessage(
  conversation: ConversationDetailDto,
  message: MessageDto,
): ConversationDetailDto {
  const index = conversation.messages.findIndex((existing) => existing.id === message.id);
  if (index === -1) {
    return { ...conversation, messages: [...conversation.messages, message] };
  }
  const existing = conversation.messages[index];
  // A late "created" event must not wipe content that streamed in already.
  const merged =
    existing && message.status === 'streaming' && existing.content.length > message.content.length
      ? { ...message, content: existing.content }
      : message;
  const messages = conversation.messages.slice();
  messages[index] = merged;
  return { ...conversation, messages };
}

export function isGenerating(conversation: ConversationDetailDto | undefined): boolean {
  return conversation?.messages.some((message) => message.status === 'streaming') ?? false;
}
