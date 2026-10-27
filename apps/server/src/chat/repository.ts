import type {
  ConversationDto,
  MessageDto,
  MessageErrorDto,
  MessageRole,
  MessageStatus,
  UsageDto,
} from '@clockwork/shared';
import type { Database } from '../db/database.ts';
import { parseJson, toJson } from '../lib/json.ts';

interface ConversationRow {
  id: string;
  title: string;
  project_id: string | null;
  provider_id: string | null;
  model_id: string | null;
  created_at: string;
  updated_at: string;
  last_message_at: string | null;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  seq: number;
  role: MessageRole;
  content: string;
  status: MessageStatus;
  provider_id: string | null;
  model_id: string | null;
  routed_via: string | null;
  usage: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

function toConversation(row: ConversationRow): ConversationDto {
  return {
    id: row.id,
    title: row.title,
    projectId: row.project_id,
    providerId: row.provider_id,
    modelId: row.model_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastMessageAt: row.last_message_at,
  };
}

function toMessage(row: MessageRow): MessageDto {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content,
    status: row.status,
    providerId: row.provider_id,
    modelId: row.model_id,
    routedVia: row.routed_via,
    usage: parseJson<UsageDto | null>(row.usage, null),
    error: parseJson<MessageErrorDto | null>(row.error, null),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface NewMessage {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  status: MessageStatus;
  providerId: string | null;
  modelId: string | null;
  createdAt: string;
}

export interface MessageOutcome {
  content: string;
  status: MessageStatus;
  routedVia: string | null;
  usage: UsageDto | null;
  error: MessageErrorDto | null;
  updatedAt: string;
}

export class ChatRepository {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  insertConversation(conversation: ConversationDto): void {
    this.db.run(
      `INSERT INTO conversations (id, title, project_id, provider_id, model_id, created_at, updated_at, last_message_at)
       VALUES (:id, :title, :projectId, :providerId, :modelId, :createdAt, :updatedAt, :lastMessageAt)`,
      {
        id: conversation.id,
        title: conversation.title,
        projectId: conversation.projectId,
        providerId: conversation.providerId,
        modelId: conversation.modelId,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
        lastMessageAt: conversation.lastMessageAt,
      },
    );
  }

  getConversation(id: string): ConversationDto | undefined {
    const row = this.db.get<ConversationRow>('SELECT * FROM conversations WHERE id = :id', { id });
    return row ? toConversation(row) : undefined;
  }

  listConversations(options: { limit: number; projectId?: string | null }): ConversationDto[] {
    const filter = options.projectId === undefined ? '' : 'WHERE project_id IS :projectId';
    return this.db
      .all<ConversationRow>(
        `SELECT * FROM conversations ${filter}
         ORDER BY coalesce(last_message_at, created_at) DESC LIMIT :limit`,
        options.projectId === undefined
          ? { limit: options.limit }
          : { limit: options.limit, projectId: options.projectId },
      )
      .map(toConversation);
  }

  updateConversation(conversation: ConversationDto): void {
    this.db.run(
      `UPDATE conversations SET title = :title, project_id = :projectId, provider_id = :providerId,
         model_id = :modelId, updated_at = :updatedAt, last_message_at = :lastMessageAt WHERE id = :id`,
      {
        id: conversation.id,
        title: conversation.title,
        projectId: conversation.projectId,
        providerId: conversation.providerId,
        modelId: conversation.modelId,
        updatedAt: conversation.updatedAt,
        lastMessageAt: conversation.lastMessageAt,
      },
    );
  }

  deleteConversation(id: string): boolean {
    return this.db.run('DELETE FROM conversations WHERE id = :id', { id }).changes > 0;
  }

  insertMessage(message: NewMessage): MessageDto {
    const next = this.db.get<{ seq: number }>(
      'SELECT coalesce(max(seq), 0) + 1 AS seq FROM messages WHERE conversation_id = :conversationId',
      { conversationId: message.conversationId },
    );
    this.db.run(
      `INSERT INTO messages (id, conversation_id, seq, role, content, status, provider_id, model_id,
         created_at, updated_at)
       VALUES (:id, :conversationId, :seq, :role, :content, :status, :providerId, :modelId, :createdAt, :createdAt)`,
      {
        id: message.id,
        conversationId: message.conversationId,
        seq: next?.seq ?? 1,
        role: message.role,
        content: message.content,
        status: message.status,
        providerId: message.providerId,
        modelId: message.modelId,
        createdAt: message.createdAt,
      },
    );
    const inserted = this.getMessage(message.id);
    if (!inserted) {
      throw new Error('Message insert failed');
    }
    return inserted;
  }

  getMessage(id: string): MessageDto | undefined {
    const row = this.db.get<MessageRow>('SELECT * FROM messages WHERE id = :id', { id });
    return row ? toMessage(row) : undefined;
  }

  listMessages(conversationId: string): MessageDto[] {
    return this.db
      .all<MessageRow>(
        'SELECT * FROM messages WHERE conversation_id = :conversationId ORDER BY seq',
        {
          conversationId,
        },
      )
      .map(toMessage);
  }

  lastMessage(conversationId: string): MessageDto | undefined {
    const row = this.db.get<MessageRow>(
      'SELECT * FROM messages WHERE conversation_id = :conversationId ORDER BY seq DESC LIMIT 1',
      { conversationId },
    );
    return row ? toMessage(row) : undefined;
  }

  /** Persists streamed content without changing the status. */
  updateContent(id: string, content: string, updatedAt: string): void {
    this.db.run('UPDATE messages SET content = :content, updated_at = :updatedAt WHERE id = :id', {
      id,
      content,
      updatedAt,
    });
  }

  finishMessage(id: string, outcome: MessageOutcome): void {
    this.db.run(
      `UPDATE messages SET content = :content, status = :status, routed_via = :routedVia, usage = :usage,
         error = :error, updated_at = :updatedAt WHERE id = :id`,
      {
        id,
        content: outcome.content,
        status: outcome.status,
        routedVia: outcome.routedVia,
        usage: toJson(outcome.usage),
        error: toJson(outcome.error),
        updatedAt: outcome.updatedAt,
      },
    );
  }

  deleteMessage(id: string): void {
    this.db.run('DELETE FROM messages WHERE id = :id', { id });
  }

  /** Marks generations cut short by a server stop. Returns how many were affected. */
  markStreamingAsInterrupted(updatedAt: string): number {
    return this.db.run(
      `UPDATE messages SET status = 'interrupted', updated_at = :updatedAt WHERE status = 'streaming'`,
      { updatedAt },
    ).changes;
  }
}
