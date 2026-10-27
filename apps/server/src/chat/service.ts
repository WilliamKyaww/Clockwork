import {
  type ConversationDetailDto,
  type ConversationDto,
  type CreateConversationInput,
  type MessageDto,
  type MessageErrorDto,
  type SendMessageInput,
  type SendMessageResultDto,
  topics,
  type UpdateConversationInput,
  type UsageDto,
} from '@clockwork/shared';
import type { Database } from '../db/database.ts';
import type { EventHub } from '../events/event-hub.ts';
import { AppError, notFound } from '../lib/errors.ts';
import { newId } from '../lib/ids.ts';
import { nowIso } from '../lib/time.ts';
import type { Logger } from '../observability/logger.ts';
import { ProviderError } from '../providers/errors.ts';
import { streamWithRetry } from '../providers/retry.ts';
import type { ProviderService, ResolvedProvider } from '../providers/service.ts';
import { estimateTokens } from '../providers/token-estimate.ts';
import type { ChatMessage, UsageReport } from '../providers/types.ts';
import type { SettingsService } from '../settings/service.ts';
import type { UsageService } from '../usage/service.ts';
import { buildChatPrompt, type ChatProject, deriveTitle } from './prompt.ts';
import { ChatRepository } from './repository.ts';

const DEFAULT_TITLE = 'New conversation';
/** How often streamed content is written to the database. */
const FLUSH_INTERVAL_MS = 500;

export interface ChatServiceDeps {
  db: Database;
  hub: EventHub;
  providers: ProviderService;
  settings: SettingsService;
  usage: UsageService;
  logger: Logger;
  /** The project a conversation belongs to, for its instructions; null if it is gone. */
  project?: (projectId: string) => ChatProject | null;
}

interface ActiveGeneration {
  conversationId: string;
  controller: AbortController;
  done: Promise<void>;
  /** Content streamed so far; newer than the database copy, which is flushed periodically. */
  content: string;
}

function localUsageEstimate(prompt: readonly ChatMessage[], output: string): UsageReport {
  const inputTokens = prompt.reduce(
    (sum, message) => sum + estimateTokens(message.content ?? ''),
    0,
  );
  const outputTokens = estimateTokens(output);
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    source: 'local_estimate',
  };
}

/**
 * Conversations and messages. Replies are generated on the server and
 * streamed to subscribers through the event hub, so a closed browser tab
 * never loses output.
 */
export class ChatService {
  private readonly repo: ChatRepository;
  private readonly deps: ChatServiceDeps;
  private readonly active = new Map<string, ActiveGeneration>();
  private shuttingDown = false;

  constructor(deps: ChatServiceDeps) {
    this.deps = deps;
    this.repo = new ChatRepository(deps.db);
  }

  /** Marks replies left `streaming` by a previous run as interrupted. */
  recoverInterrupted(): number {
    return this.repo.markStreamingAsInterrupted(nowIso());
  }

  private publishConversation(conversation: ConversationDto): void {
    this.deps.hub.publish(topics.conversation(conversation.id), {
      type: 'conversation.updated',
      conversation,
    });
    this.deps.hub.publish(topics.global, { type: 'conversation.updated', conversation });
  }

  private requireConversation(id: string): ConversationDto {
    const conversation = this.repo.getConversation(id);
    if (!conversation) {
      throw notFound('That conversation');
    }
    return conversation;
  }

  listConversations(limit = 100): ConversationDto[] {
    return this.repo.listConversations({ limit });
  }

  getConversation(id: string): ConversationDetailDto {
    const conversation = this.requireConversation(id);
    const messages = this.repo.listMessages(id).map((message) => {
      const live = message.status === 'streaming' ? this.active.get(message.id) : undefined;
      // Serve live content so a client that just subscribed lines up with the next delta.
      return live && live.content.length > message.content.length
        ? { ...message, content: live.content }
        : message;
    });
    return { ...conversation, messages };
  }

  createConversation(input: CreateConversationInput): ConversationDto {
    const now = nowIso();
    const defaults = this.deps.settings.get();
    const conversation: ConversationDto = {
      id: newId('conv'),
      title: input.title ?? DEFAULT_TITLE,
      projectId: input.projectId ?? null,
      providerId: input.providerId ?? defaults.defaultProviderId,
      modelId: input.modelId ?? defaults.defaultModelId,
      createdAt: now,
      updatedAt: now,
      lastMessageAt: null,
    };
    this.repo.insertConversation(conversation);
    this.publishConversation(conversation);
    return conversation;
  }

  updateConversation(id: string, input: UpdateConversationInput): ConversationDto {
    const current = this.requireConversation(id);
    const updated: ConversationDto = {
      ...current,
      title: input.title ?? current.title,
      projectId: input.projectId === undefined ? current.projectId : input.projectId,
      providerId: input.providerId ?? current.providerId,
      modelId: input.modelId ?? current.modelId,
      updatedAt: nowIso(),
    };
    this.repo.updateConversation(updated);
    this.publishConversation(updated);
    return updated;
  }

  async deleteConversation(id: string): Promise<void> {
    this.requireConversation(id);
    for (const [messageId, generation] of this.active) {
      if (generation.conversationId === id) {
        generation.controller.abort();
        await generation.done;
        this.active.delete(messageId);
      }
    }
    this.repo.deleteConversation(id);
    this.deps.hub.publish(topics.global, { type: 'conversation.deleted', conversationId: id });
  }

  private isGenerating(conversationId: string): boolean {
    for (const generation of this.active.values()) {
      if (generation.conversationId === conversationId) {
        return true;
      }
    }
    return false;
  }

  /** Chooses provider and model: explicit choice, then the conversation's, then the defaults. */
  private chooseModel(
    conversation: ConversationDto,
    input: { providerId?: string | undefined; modelId?: string | undefined },
  ): { resolved: ResolvedProvider; modelId: string } {
    const defaults = this.deps.settings.get();
    const providerId = input.providerId ?? conversation.providerId ?? defaults.defaultProviderId;
    if (!providerId) {
      throw new AppError(
        'provider_not_configured',
        'Add a model provider in Settings → Providers first.',
      );
    }
    const resolved = this.deps.providers.resolve(providerId);
    const modelId =
      input.modelId ??
      (input.providerId ? null : conversation.modelId) ??
      resolved.record.defaultModel ??
      (providerId === defaults.defaultProviderId ? defaults.defaultModelId : null);
    if (!modelId) {
      throw new AppError('provider_not_configured', 'Choose a model for this conversation first.');
    }
    return { resolved, modelId };
  }

  sendMessage(conversationId: string, input: SendMessageInput): SendMessageResultDto {
    const conversation = this.requireConversation(conversationId);
    if (this.isGenerating(conversationId)) {
      throw new AppError(
        'conflict',
        'Wait for the current reply to finish, or stop it, before sending another message.',
      );
    }
    const { resolved, modelId } = this.chooseModel(conversation, input);
    const now = nowIso();
    const isFirstMessage = this.repo.lastMessage(conversationId) === undefined;

    const result = this.deps.db.transaction(() => {
      const userMessage = this.repo.insertMessage({
        id: newId('msg'),
        conversationId,
        role: 'user',
        content: input.content,
        status: 'complete',
        providerId: null,
        modelId: null,
        createdAt: now,
      });
      const assistantMessage = this.repo.insertMessage({
        id: newId('msg'),
        conversationId,
        role: 'assistant',
        content: '',
        status: 'streaming',
        providerId: resolved.record.id,
        modelId,
        createdAt: now,
      });
      const updated: ConversationDto = {
        ...conversation,
        title:
          isFirstMessage && conversation.title === DEFAULT_TITLE
            ? deriveTitle(input.content)
            : conversation.title,
        providerId: resolved.record.id,
        modelId,
        updatedAt: now,
        lastMessageAt: now,
      };
      this.repo.updateConversation(updated);
      return { userMessage, assistantMessage, conversation: updated };
    });

    const topic = topics.conversation(conversationId);
    this.deps.hub.publish(topic, {
      type: 'message.created',
      conversationId,
      message: result.userMessage,
    });
    this.deps.hub.publish(topic, {
      type: 'message.created',
      conversationId,
      message: result.assistantMessage,
    });
    this.publishConversation(result.conversation);
    this.startGeneration(conversationId, result.assistantMessage, resolved, modelId);
    return result;
  }

  /** Replaces the last assistant reply with a new one. */
  regenerate(
    conversationId: string,
    input: { providerId?: string; modelId?: string } = {},
  ): MessageDto {
    const conversation = this.requireConversation(conversationId);
    if (this.isGenerating(conversationId)) {
      throw new AppError('conflict', 'Wait for the current reply to finish, or stop it, first.');
    }
    const last = this.repo.lastMessage(conversationId);
    if (last?.role !== 'assistant') {
      throw new AppError('bad_request', 'There is no reply to regenerate.');
    }
    const { resolved, modelId } = this.chooseModel(conversation, input);
    const now = nowIso();
    const assistantMessage = this.deps.db.transaction(() => {
      this.repo.deleteMessage(last.id);
      const created = this.repo.insertMessage({
        id: newId('msg'),
        conversationId,
        role: 'assistant',
        content: '',
        status: 'streaming',
        providerId: resolved.record.id,
        modelId,
        createdAt: now,
      });
      this.repo.updateConversation({
        ...conversation,
        providerId: resolved.record.id,
        modelId,
        updatedAt: now,
        lastMessageAt: now,
      });
      return created;
    });
    const topic = topics.conversation(conversationId);
    this.deps.hub.publish(topic, {
      type: 'message.created',
      conversationId,
      message: assistantMessage,
    });
    this.startGeneration(conversationId, assistantMessage, resolved, modelId);
    return assistantMessage;
  }

  /** Stops a reply that is being generated. Returns false if it was not running. */
  cancel(messageId: string): boolean {
    const generation = this.active.get(messageId);
    if (!generation) {
      const message = this.repo.getMessage(messageId);
      if (!message) {
        throw notFound('That message');
      }
      return false;
    }
    generation.controller.abort();
    return true;
  }

  /** Resolves when the given reply has finished (used by tests and shutdown). */
  async waitForGeneration(messageId: string): Promise<void> {
    await this.active.get(messageId)?.done;
  }

  /** Stops all generation; replies are marked interrupted, not cancelled. */
  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    const pending = [...this.active.values()];
    for (const generation of pending) {
      generation.controller.abort();
    }
    await Promise.all(pending.map((generation) => generation.done));
  }

  private startGeneration(
    conversationId: string,
    assistantMessage: MessageDto,
    resolved: ResolvedProvider,
    modelId: string,
  ): void {
    const controller = new AbortController();
    const entry: ActiveGeneration = {
      conversationId,
      controller,
      done: Promise.resolve(),
      content: '',
    };
    this.active.set(assistantMessage.id, entry);
    entry.done = this.generate(
      conversationId,
      assistantMessage.id,
      resolved,
      modelId,
      controller,
      entry,
    )
      .catch((error: unknown) => {
        this.deps.logger.error(
          { err: error, messageId: assistantMessage.id },
          'reply generation failed unexpectedly',
        );
      })
      .finally(() => {
        this.active.delete(assistantMessage.id);
      });
  }

  private async generate(
    conversationId: string,
    messageId: string,
    resolved: ResolvedProvider,
    modelId: string,
    controller: AbortController,
    live: ActiveGeneration,
  ): Promise<void> {
    const topic = topics.conversation(conversationId);
    const { record, adapter, context } = resolved;
    const model = this.deps.providers.getModel(record.id, modelId);
    const history = this.repo
      .listMessages(conversationId)
      .filter((message) => message.id !== messageId);
    const projectId = this.repo.getConversation(conversationId)?.projectId ?? null;
    const project = projectId ? (this.deps.project?.(projectId) ?? null) : null;
    const prompt = buildChatPrompt(history, model?.contextWindow ?? null, new Date(), project);

    let content = '';
    let routedVia: string | null = null;
    let requestId: string | null = null;
    let usage: UsageReport | null = null;
    let lastFlush = Date.now();
    const started = performance.now();

    const finish = (
      status: MessageDto['status'],
      error: MessageErrorDto | null,
      usageDto: UsageDto | null,
    ) => {
      const updatedAt = nowIso();
      this.repo.finishMessage(messageId, {
        content,
        status,
        routedVia,
        usage: usageDto,
        error,
        updatedAt,
      });
      const message = this.repo.getMessage(messageId);
      if (message) {
        this.deps.hub.publish(topic, { type: 'message.updated', conversationId, message });
      }
    };

    try {
      const stream = streamWithRetry(
        () =>
          adapter.streamChat(context, {
            model: modelId,
            messages: prompt.messages,
            signal: controller.signal,
            requestId: newId('req'),
            sessionId: conversationId,
          }),
        {
          signal: controller.signal,
          onRetry: (error, attempt, delayMs) =>
            this.deps.logger.info(
              { code: error.code, attempt, delayMs, messageId },
              'retrying provider request',
            ),
        },
      );
      for await (const event of stream) {
        if (event.type === 'response') {
          routedVia = event.meta.routedVia ?? routedVia;
          requestId = event.meta.requestId ?? requestId;
        } else if (event.type === 'text') {
          const offset = content.length;
          content += event.text;
          live.content = content;
          this.deps.hub.publish(topic, {
            type: 'message.delta',
            conversationId,
            messageId,
            offset,
            text: event.text,
          });
          if (Date.now() - lastFlush >= FLUSH_INTERVAL_MS) {
            this.repo.updateContent(messageId, content, nowIso());
            lastFlush = Date.now();
          }
        } else if (event.type === 'usage') {
          usage = event.usage;
        }
      }
      const finalUsage = usage ?? localUsageEstimate(prompt.messages, content);
      finish('complete', null, finalUsage);
      this.deps.usage.record({
        providerId: record.id,
        providerName: record.name,
        modelRequested: modelId,
        modelServed: routedVia,
        conversationId,
        usage: finalUsage,
        latencyMs: Math.round(performance.now() - started),
        outcome: 'success',
        requestId,
      });
    } catch (error) {
      const providerError = error instanceof ProviderError ? error : null;
      const stopped = controller.signal.aborted || providerError?.code === 'cancelled';
      const status = stopped ? (this.shuttingDown ? 'interrupted' : 'cancelled') : 'failed';
      const errorDto: MessageErrorDto | null = stopped
        ? null
        : {
            code: providerError?.code ?? 'internal_error',
            message: providerError?.message ?? 'Something went wrong while generating the reply.',
          };
      if (!providerError) {
        this.deps.logger.error({ err: error, messageId }, 'unexpected error during generation');
      } else if (!stopped) {
        this.deps.logger.warn(
          {
            code: providerError.code,
            status: providerError.status,
            detail: providerError.providerMessage,
            messageId,
          },
          'provider request failed',
        );
      }
      const usageDto =
        usage ?? (content.length > 0 ? localUsageEstimate(prompt.messages, content) : null);
      finish(status, errorDto, usageDto);
      this.deps.usage.record({
        providerId: record.id,
        providerName: record.name,
        modelRequested: modelId,
        modelServed: routedVia,
        conversationId,
        usage: usageDto,
        latencyMs: Math.round(performance.now() - started),
        outcome: stopped ? 'cancelled' : 'error',
        requestId: providerError?.requestId ?? requestId,
      });
    }
  }
}
