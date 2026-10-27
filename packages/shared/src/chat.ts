import { z } from 'zod';
import type { UsageDto } from './usage.ts';

export type MessageRole = 'user' | 'assistant';

/**
 * - `streaming`: generation in progress.
 * - `complete`: finished normally.
 * - `cancelled`: stopped by the user; partial content kept.
 * - `interrupted`: the server stopped mid-generation; partial content kept.
 * - `failed`: the provider returned an error.
 */
export type MessageStatus = 'streaming' | 'complete' | 'cancelled' | 'interrupted' | 'failed';

export interface MessageErrorDto {
  code: string;
  message: string;
}

export interface MessageDto {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  status: MessageStatus;
  providerId: string | null;
  modelId: string | null;
  /** Upstream that served the response, e.g. `groq/llama-3.3-70b` (FreeLLMAPI `X-Routed-Via`). */
  routedVia: string | null;
  usage: UsageDto | null;
  error: MessageErrorDto | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationDto {
  id: string;
  title: string;
  projectId: string | null;
  providerId: string | null;
  modelId: string | null;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string | null;
}

export interface ConversationDetailDto extends ConversationDto {
  messages: MessageDto[];
}

const modelRef = {
  providerId: z.string().min(1).max(100).optional(),
  modelId: z.string().min(1).max(200).optional(),
};

export const createConversationInput = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  projectId: z.string().min(1).max(100).nullable().optional(),
  ...modelRef,
});
export type CreateConversationInput = z.infer<typeof createConversationInput>;

export const updateConversationInput = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  projectId: z.string().min(1).max(100).nullable().optional(),
  ...modelRef,
});
export type UpdateConversationInput = z.infer<typeof updateConversationInput>;

export const MAX_MESSAGE_LENGTH = 100_000;

export const sendMessageInput = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Write a message first')
    .max(MAX_MESSAGE_LENGTH, 'This message is too long'),
  ...modelRef,
});
export type SendMessageInput = z.infer<typeof sendMessageInput>;

export interface SendMessageResultDto {
  userMessage: MessageDto;
  assistantMessage: MessageDto;
  conversation: ConversationDto;
}
