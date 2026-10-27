import type { ConversationDto, MessageDto } from './chat.ts';
import type { MemoryDto } from './memory.ts';
import type { ScheduleDto } from './schedules.ts';
import type { ApprovalDto, TaskDto, TaskEventDto } from './tasks.ts';

/**
 * Live events streamed to the UI over SSE (`GET /api/events?topics=…`).
 * The database is always the source of truth; events only tell the UI that
 * something changed, plus small payloads for smooth streaming.
 */
export type ServerEvent =
  | { type: 'message.created'; conversationId: string; message: MessageDto }
  | {
      type: 'message.delta';
      conversationId: string;
      messageId: string;
      /** Character offset of `text` within the message content. */
      offset: number;
      text: string;
    }
  | { type: 'message.updated'; conversationId: string; message: MessageDto }
  | { type: 'conversation.updated'; conversation: ConversationDto }
  | { type: 'conversation.deleted'; conversationId: string }
  | { type: 'task.updated'; task: TaskDto }
  | { type: 'task.event'; taskId: string; event: TaskEventDto }
  | { type: 'approval.updated'; approval: ApprovalDto }
  | { type: 'memory.updated'; memory: MemoryDto }
  | { type: 'memory.deleted'; memoryId: string }
  | { type: 'schedule.updated'; schedule: ScheduleDto }
  | { type: 'schedule.deleted'; scheduleId: string }
  /** The server can no longer replay missed events; the client should refetch. */
  | { type: 'resync' };

export type ServerEventType = ServerEvent['type'];

/** Topic names used to subscribe to events. */
export const topics = {
  global: 'global',
  conversation: (id: string) => `conversation:${id}`,
  task: (id: string) => `task:${id}`,
} as const;

/** A topic is `global` or `<kind>:<id>` with a constrained id alphabet. */
export const TOPIC_PATTERN = /^(global|(conversation|task):[A-Za-z0-9_-]{1,64})$/;
