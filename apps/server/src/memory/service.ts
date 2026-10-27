import {
  type CreateMemoryInput,
  createMemoryInput,
  type MemoryDto,
  type MemoryKind,
  type MemoryScope,
  type MemoryStatus,
  topics,
  type UpdateMemoryInput,
} from '@clockwork/shared';
import type { Database } from '../db/database.ts';
import type { EventHub } from '../events/event-hub.ts';
import { AppError, notFound } from '../lib/errors.ts';
import { newId } from '../lib/ids.ts';
import { nowIso } from '../lib/time.ts';
import type { AuditLog } from '../observability/audit.ts';
import type { MemoryHit, TaskMemory } from '../tools/types.ts';
import { ftsQuery } from './query.ts';

interface MemoryRow {
  id: string;
  scope: MemoryScope;
  scope_id: string | null;
  kind: MemoryKind;
  content: string;
  reason: string | null;
  source: 'user' | 'agent';
  status: MemoryStatus;
  origin_task_id: string | null;
  origin_agent_id: string | null;
  origin_untrusted: number;
  created_at: string;
  updated_at: string;
  last_used_at: string | null;
  scope_name: string | null;
  origin_task_title: string | null;
  origin_agent_name: string | null;
}

const SELECT = `SELECT m.*,
  CASE m.scope
    WHEN 'project' THEN (SELECT p.name FROM projects p WHERE p.id = m.scope_id)
    WHEN 'agent' THEN (SELECT a.name FROM agents a WHERE a.id = m.scope_id)
  END AS scope_name,
  (SELECT t.title FROM tasks t WHERE t.id = m.origin_task_id) AS origin_task_title,
  coalesce(
    (SELECT a.name FROM agents a WHERE a.id = m.origin_agent_id),
    (SELECT t.agent_name FROM tasks t WHERE t.id = m.origin_task_id)
  ) AS origin_agent_name
  FROM memories m`;

/** The scopes a task may read: the owner's own memories, its project and its agent. Built in SQL from the task, never from tool input. */
const TASK_SCOPE = `m.status = 'active' AND (
  m.scope = 'user'
  OR (m.scope = 'project' AND m.scope_id = :projectId)
  OR (m.scope = 'agent' AND m.scope_id = :agentId)
)`;

/** At most this much memory goes into a task's instructions (docs/PRD/memory-system.md §3). */
const PROMPT_ITEMS = 6;
const PROMPT_CHARS = 2000;

function toDto(row: MemoryRow): MemoryDto {
  return {
    id: row.id,
    scope: row.scope,
    scopeId: row.scope_id,
    scopeName: row.scope_name,
    kind: row.kind,
    content: row.content,
    reason: row.reason,
    source: row.source,
    status: row.status,
    originTaskId: row.origin_task_id,
    originTaskTitle: row.origin_task_title,
    originAgentName: row.origin_agent_name,
    originUntrusted: row.origin_untrusted === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastUsedAt: row.last_used_at,
  };
}

/** How a memory's scope reads to a model, e.g. `project “Field notes”`. */
function scopeLabel(memory: Pick<MemoryDto, 'scope' | 'scopeName'>): string {
  if (memory.scope === 'user') {
    return 'you';
  }
  return `${memory.scope} “${memory.scopeName ?? 'unknown'}”`;
}

export interface TaskMemoryContext {
  taskId: string;
  agentId: string;
  agentName: string;
  projectId: string | null;
  projectName: string | null;
  /** Read when a proposal is filed, so it reflects the task's taint at that moment. */
  untrusted: () => boolean;
}

export interface MemoryServiceDeps {
  db: Database;
  hub: EventHub;
  audit: AuditLog;
}

/**
 * Scoped memories with full-text search. Agents can only propose; nothing an
 * agent proposes is used until the owner approves it (D-014).
 */
export class MemoryService {
  private readonly deps: MemoryServiceDeps;

  constructor(deps: MemoryServiceDeps) {
    this.deps = deps;
  }

  private publish(memory: MemoryDto): void {
    this.deps.hub.publish(topics.global, { type: 'memory.updated', memory });
  }

  private find(id: string): MemoryDto | undefined {
    const row = this.deps.db.get<MemoryRow>(`${SELECT} WHERE m.id = :id`, { id });
    return row ? toDto(row) : undefined;
  }

  get(id: string): MemoryDto {
    const memory = this.find(id);
    if (!memory) {
      throw notFound('That memory');
    }
    return memory;
  }

  list(
    filter: {
      status?: MemoryStatus | 'all';
      scope?: MemoryScope;
      scopeId?: string;
      query?: string;
      limit?: number;
    } = {},
  ): MemoryDto[] {
    const clauses: string[] = [];
    const params: Record<string, string | number> = { limit: filter.limit ?? 200 };
    if (filter.status && filter.status !== 'all') {
      clauses.push('m.status = :status');
      params.status = filter.status;
    }
    if (filter.scope) {
      clauses.push('m.scope = :scope');
      params.scope = filter.scope;
    }
    if (filter.scopeId) {
      clauses.push('m.scope_id = :scopeId');
      params.scopeId = filter.scopeId;
    }
    const match = filter.query ? ftsQuery(filter.query) : null;
    if (filter.query && !match) {
      return [];
    }
    if (match) {
      clauses.push('m.rowid IN (SELECT rowid FROM memories_fts WHERE memories_fts MATCH :match)');
      params.match = match;
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    return this.deps.db
      .all<MemoryRow>(`${SELECT} ${where} ORDER BY m.updated_at DESC LIMIT :limit`, params)
      .map(toDto);
  }

  countPending(): number {
    return (
      this.deps.db.get<{ n: number }>(
        "SELECT count(*) AS n FROM memories WHERE status = 'pending_review'",
      )?.n ?? 0
    );
  }

  private assertTarget(scope: MemoryScope, scopeId: string | null): void {
    if (
      scope === 'project' &&
      !this.deps.db.get('SELECT 1 FROM projects WHERE id = :id', { id: scopeId })
    ) {
      throw notFound('That project');
    }
    if (
      scope === 'agent' &&
      !this.deps.db.get('SELECT 1 FROM agents WHERE id = :id', { id: scopeId })
    ) {
      throw notFound('That agent');
    }
  }

  /** A memory written by the owner: active at once. */
  create(raw: CreateMemoryInput): MemoryDto {
    const input = createMemoryInput.parse(raw);
    const scopeId = input.scope === 'user' ? null : (input.scopeId ?? null);
    this.assertTarget(input.scope, scopeId);
    const id = newId('mem');
    const now = nowIso();
    this.deps.db.run(
      `INSERT INTO memories (id, scope, scope_id, kind, content, source, status, created_at, updated_at)
       VALUES (:id, :scope, :scopeId, :kind, :content, 'user', 'active', :now, :now)`,
      { id, scope: input.scope, scopeId, kind: input.kind, content: input.content, now },
    );
    // Audit details never include memory content.
    this.deps.audit.record(
      'user',
      'memory.created',
      { type: 'memory', id },
      { scope: input.scope, kind: input.kind },
    );
    const memory = this.get(id);
    this.publish(memory);
    return memory;
  }

  /** Edits, approves (pending → active), archives or restores a memory. */
  update(id: string, input: UpdateMemoryInput): MemoryDto {
    const current = this.get(id);
    const status = input.status ?? current.status;
    if (status === 'pending_review' && current.status !== 'pending_review') {
      throw new AppError('bad_request', 'Only an agent’s proposal can be waiting for review.');
    }
    this.deps.db.run(
      `UPDATE memories SET kind = :kind, content = :content, status = :status, updated_at = :now WHERE id = :id`,
      {
        id,
        kind: input.kind ?? current.kind,
        content: input.content ?? current.content,
        status,
        now: nowIso(),
      },
    );
    const action =
      current.status === 'pending_review' && status === 'active'
        ? 'memory.approved'
        : status !== current.status
          ? status === 'archived'
            ? 'memory.archived'
            : 'memory.restored'
          : 'memory.edited';
    this.deps.audit.record('user', action, { type: 'memory', id }, { fields: Object.keys(input) });
    const memory = this.get(id);
    this.publish(memory);
    return memory;
  }

  /** Deletes the memory and its search index entries. */
  delete(id: string): void {
    this.get(id);
    this.deps.db.run('DELETE FROM memories WHERE id = :id', { id });
    this.deps.audit.record('user', 'memory.deleted', { type: 'memory', id });
    this.deps.hub.publish(topics.global, { type: 'memory.deleted', memoryId: id });
  }

  private searchActive(
    match: string,
    scope: { projectId: string | null; agentId: string },
    limit: number,
  ): MemoryDto[] {
    return this.deps.db
      .all<MemoryRow>(
        `${SELECT} JOIN memories_fts ON memories_fts.rowid = m.rowid
         WHERE memories_fts MATCH :match AND ${TASK_SCOPE}
         ORDER BY bm25(memories_fts) LIMIT :limit`,
        { match, projectId: scope.projectId, agentId: scope.agentId, limit },
      )
      .map(toDto);
  }

  private markUsed(ids: readonly string[]): void {
    const now = nowIso();
    for (const id of ids) {
      this.deps.db.run('UPDATE memories SET last_used_at = :now WHERE id = :id', { id, now });
    }
  }

  /**
   * The memories to put in a task's instructions: up to two of the owner's
   * preferences (they apply broadly), then the best full-text matches for the
   * objective, within the task's scopes and the size limits.
   */
  relevantForTask(task: { projectId: string | null; agentId: string }, text: string): MemoryDto[] {
    const preferences = this.deps.db
      .all<MemoryRow>(
        `${SELECT} WHERE ${TASK_SCOPE} AND m.kind = 'preference' AND m.scope = 'user'
         ORDER BY m.updated_at DESC LIMIT 2`,
        { projectId: task.projectId, agentId: task.agentId },
      )
      .map(toDto);
    const match = ftsQuery(text);
    const matches = match ? this.searchActive(match, task, PROMPT_ITEMS * 2) : [];

    const chosen: MemoryDto[] = [];
    let chars = 0;
    for (const memory of [...preferences, ...matches]) {
      if (chosen.length >= PROMPT_ITEMS || chosen.some((item) => item.id === memory.id)) {
        continue;
      }
      if (chars + memory.content.length > PROMPT_CHARS) {
        continue;
      }
      chosen.push(memory);
      chars += memory.content.length;
    }
    this.markUsed(chosen.map((memory) => memory.id));
    return chosen;
  }

  /** Memory access for one task's tools, confined to that task's scopes. */
  forTask(context: TaskMemoryContext): TaskMemory {
    const project = context.projectId ? `project “${context.projectName ?? 'unknown'}”` : null;
    const agent = `agent “${context.agentName}”`;
    const scope = { projectId: context.projectId, agentId: context.agentId };
    return {
      searchScope: project
        ? `your memories, ${project} and ${agent}`
        : `your memories and ${agent}`,
      proposalScope: project ?? agent,
      search: (query, limit) => {
        const match = ftsQuery(query);
        if (!match) {
          return [];
        }
        const found = this.searchActive(match, scope, Math.min(Math.max(limit, 1), 20));
        this.markUsed(found.map((memory) => memory.id));
        return found.map(
          (memory): MemoryHit => ({
            id: memory.id,
            kind: memory.kind,
            scopeLabel: scopeLabel(memory),
            content: memory.content,
          }),
        );
      },
      propose: ({ kind, content, reason }) => {
        const id = newId('mem');
        const now = nowIso();
        this.deps.db.run(
          `INSERT INTO memories (id, scope, scope_id, kind, content, reason, source, status, origin_task_id,
             origin_agent_id, origin_untrusted, created_at, updated_at)
           VALUES (:id, :scope, :scopeId, :kind, :content, :reason, 'agent', 'pending_review', :taskId,
             :agentId, :untrusted, :now, :now)`,
          {
            id,
            scope: context.projectId ? 'project' : 'agent',
            scopeId: context.projectId ?? context.agentId,
            kind,
            content,
            reason,
            taskId: context.taskId,
            agentId: context.agentId,
            untrusted: context.untrusted() ? 1 : 0,
            now,
          },
        );
        this.deps.audit.record(
          `agent:${context.agentId}`,
          'memory.proposed',
          { type: 'memory', id },
          { taskId: context.taskId, kind },
        );
        this.publish(this.get(id));
        return { id };
      },
    };
  }
}

/** For the task prompt: `[preference, you] Write in British English.` */
export function memoryLine(memory: MemoryDto): string {
  return `- [${memory.kind}, ${scopeLabel(memory)}] ${memory.content.replace(/\s+/g, ' ').trim()}`;
}
