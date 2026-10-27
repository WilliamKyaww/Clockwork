import type { MessageDto } from '@clockwork/shared';
import { estimateTokens } from '../providers/token-estimate.ts';
import type { ChatMessage } from '../providers/types.ts';

/** Context budget when the model's window is unknown. */
const DEFAULT_CONTEXT_TOKENS = 32_000;
/** Share of the context window used for history; the rest is left for the reply. */
const HISTORY_SHARE = 0.7;

/** The project a conversation belongs to, as the prompt needs it. */
export interface ChatProject {
  name: string;
  instructions: string;
}

export function chatSystemPrompt(
  now: Date = new Date(),
  project: ChatProject | null = null,
): string {
  const date = now.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const base = [
    'You are a helpful assistant inside Clockwork, a personal AI workspace.',
    `Today's date is ${date}.`,
    'Use Markdown where it helps readability. Say so plainly when you are unsure.',
  ].join(' ');
  if (!project) {
    return base;
  }
  const belongs = `This conversation belongs to the project “${project.name}”.`;
  const instructions = project.instructions.trim();
  return instructions
    ? `${base}\n\n${belongs} The owner’s instructions for it:\n${instructions}`
    : `${base}\n\n${belongs}`;
}

/**
 * Builds the prompt from conversation history, newest messages first, within
 * a token budget. Failed replies and empty messages are left out.
 */
export function buildChatPrompt(
  history: readonly MessageDto[],
  contextWindow: number | null,
  now: Date = new Date(),
  project: ChatProject | null = null,
): { messages: ChatMessage[]; droppedMessages: number } {
  const system = chatSystemPrompt(now, project);
  const budget =
    Math.floor((contextWindow ?? DEFAULT_CONTEXT_TOKENS) * HISTORY_SHARE) - estimateTokens(system);
  const usable = history.filter(
    (message) =>
      message.content.trim().length > 0 &&
      !(message.role === 'assistant' && message.status === 'failed'),
  );

  const selected: ChatMessage[] = [];
  let used = 0;
  for (let index = usable.length - 1; index >= 0; index -= 1) {
    const message = usable[index];
    if (!message) {
      continue;
    }
    const cost = estimateTokens(message.content);
    if (selected.length > 0 && used + cost > budget) {
      break;
    }
    used += cost;
    selected.unshift({ role: message.role, content: message.content });
  }
  // A conversation must not start with an assistant turn.
  while (selected[0]?.role === 'assistant') {
    selected.shift();
  }
  return {
    messages: [{ role: 'system', content: system }, ...selected],
    droppedMessages: usable.length - selected.length,
  };
}

/** A conversation title from the first message: the first line, cut at a word boundary. */
export function deriveTitle(content: string): string {
  const firstLine = content.trim().split(/\r?\n/)[0]?.replace(/\s+/g, ' ') ?? '';
  if (firstLine.length <= 60) {
    return firstLine || 'New conversation';
  }
  const cut = firstLine.slice(0, 60);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 30 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
