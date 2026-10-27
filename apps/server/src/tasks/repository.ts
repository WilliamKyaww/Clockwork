import type {
  ActionCategory,
  Decision,
  TaskDto,
  TaskError,
  TaskEventDto,
  TaskEventType,
  TaskPhase,
  TaskResult,
  TaskStatus,
  ToolCallDto,
  ToolCallStatus,
} from '@clockwork/shared';
import type { Database } from '../db/database.ts';
import { parseJson, toJson } from '../lib/json.ts';
import { nowIso } from '../lib/time.ts';
import type { TaskGrant } from '../permissions/engine.ts';
import type { ChatMessage, ProviderState, ToolCall } from '../providers/types.ts';

interface TaskRow {
  id: string;
  agent_id: string | null;
  agent_name: string;
  project_id: string | null;
  title: string;
  objective: string;
  status: TaskStatus;
  phase: TaskPhase;
  provider_id: string | null;
  model_id: string | null;
  run_mode: 'attended' | 'unattended';
  schedule_id: string | null;
  limits: string;
  taint_untrusted: number;
  taint_private: number;
  model_calls: number;
  total_tokens: number;
  active_ms: number;
  cancel_requested: number;
  result: string | null;
  error: string | null;
  lease_owner: string | null;
  lease_expires_at: string | null;
  attempts: number;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  finished_at: string | null;
  pending_approvals?: number;
}

export interface TaskRecord extends TaskDto {
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  attempts: number;
}

export interface ToolCallRecord extends ToolCallDto {
  callId: string;
  messageSeq: number;
  position: number;
  meta: Record<string, unknown> | null;
}

interface ToolCallRow {
  id: string;
  task_id: string;
  call_id: string;
  message_seq: number;
  position: number;
  tool_name: string;
  arguments: string;
  category: ActionCategory | null;
  resources: string | null;
  purpose: string | null;
  status: ToolCallStatus;
  decision: Decision | null;
  decision_reason: string | null;
  result: string | null;
  error: string | null;
  meta: string | null;
  created_at: string;
  finished_at: string | null;
}

interface MessageRow {
  seq: number;
  role: 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls: string | null;
  tool_call_id: string | null;
  provider_state: string | null;
}

const DISPLAY_RESULT_CHARS = 4000;

function toTask(row: TaskRow): TaskRecord {
  return {
    id: row.id,
    agentId: row.agent_id,
    agentName: row.agent_name,
    projectId: row.project_id,
    title: row.title,
    objective: row.objective,
    status: row.status,
    phase: row.phase,
    providerId: row.provider_id,
    modelId: row.model_id,
    modelCalls: row.model_calls,
    totalTokens: row.total_tokens,
    activeMs: row.active_ms,
    limits: parseJson(row.limits, {
      maxModelCalls: 12,
      maxTotalTokens: 200_000,
      maxWallTimeMinutes: 15,
    }),
    taint: { untrustedInput: row.taint_untrusted === 1, privateData: row.taint_private === 1 },
    runMode: row.run_mode,
    scheduleId: row.schedule_id,
    cancelRequested: row.cancel_requested === 1,
    result: parseJson<TaskResult | null>(row.result, null),
    error: parseJson<TaskError | null>(row.error, null),
    pendingApprovals: row.pending_approvals ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    leaseOwner: row.lease_owner,
    leaseExpiresAt: row.lease_expires_at,
    attempts: row.attempts,
  };
}

function toToolCall(row: ToolCallRow): ToolCallRecord {
  return {
    id: row.id,
    taskId: row.task_id,
    callId: row.call_id,
    messageSeq: row.message_seq,
    position: row.position,
    toolName: row.tool_name,
    argumentsJson: row.arguments,
    category: row.category,
    resources: parseJson<string[]>(row.resources, []),
    purpose: row.purpose,
    status: row.status,
    decision: row.decision,
    decisionReason: row.decision_reason,
    result:
      row.result && row.result.length > DISPLAY_RESULT_CHARS
        ? `${row.result.slice(0, DISPLAY_RESULT_CHARS)}…`
        : row.result,
    error: row.error,
    meta: parseJson<Record<string, unknown> | null>(row.meta, null),
    createdAt: row.created_at,
    finishedAt: row.finished_at,
  };
}

const TASK_SELECT = `SELECT t.*, (SELECT count(*) FROM approvals a WHERE a.task_id = t.id AND a.status = 'pending')
  AS pending_approvals FROM tasks t`;

export interface NewTask {
  id: string;
  agentId: string;
  agentName: string;
  projectId: string | null;
  title: string;
  objective: string;
  providerId: string | null;
  modelId: string | null;
  runMode: 'attended' | 'unattended';
  scheduleId: string | null;
  limits: TaskDto['limits'];
}

export class TaskRepository {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  insert(task: NewTask): void {
    const now = nowIso();
    this.db.run(
      `INSERT INTO tasks (id, agent_id, agent_name, project_id, title, objective, status, provider_id, model_id,
         run_mode, schedule_id, limits, created_at, updated_at)
       VALUES (:id, :agentId, :agentName, :projectId, :title, :objective, 'queued', :providerId, :modelId,
         :runMode, :scheduleId, :limits, :now, :now)`,
      {
        id: task.id,
        agentId: task.agentId,
        agentName: task.agentName,
        projectId: task.projectId,
        title: task.title,
        objective: task.objective,
        providerId: task.providerId,
        modelId: task.modelId,
        runMode: task.runMode,
        scheduleId: task.scheduleId,
        limits: JSON.stringify(task.limits),
        now,
      },
    );
  }

  get(id: string): TaskRecord | undefined {
    const row = this.db.get<TaskRow>(`${TASK_SELECT} WHERE t.id = :id`, { id });
    return row ? toTask(row) : undefined;
  }

  list(filter: {
    status?: TaskStatus;
    agentId?: string;
    projectId?: string;
    limit: number;
  }): TaskRecord[] {
    const clauses: string[] = [];
    const params: Record<string, string | number> = { limit: filter.limit };
    if (filter.status) {
      clauses.push('t.status = :status');
      params.status = filter.status;
    }
    if (filter.agentId) {
      clauses.push('t.agent_id = :agentId');
      params.agentId = filter.agentId;
    }
    if (filter.projectId) {
      clauses.push('t.project_id = :projectId');
      params.projectId = filter.projectId;
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    return this.db
      .all<TaskRow>(`${TASK_SELECT} ${where} ORDER BY t.created_at DESC LIMIT :limit`, params)
      .map(toTask);
  }

  setStatus(
    id: string,
    status: TaskStatus,
    fields: { phase?: TaskPhase; error?: TaskError | null; result?: TaskResult | null } = {},
  ): void {
    const now = nowIso();
    const finished = status === 'completed' || status === 'failed' || status === 'cancelled';
    this.db.run(
      `UPDATE tasks SET status = :status, phase = :phase, updated_at = :now,
         started_at = CASE WHEN :status = 'running' AND started_at IS NULL THEN :now ELSE started_at END,
         finished_at = CASE WHEN :finished = 1 THEN :now ELSE NULL END,
         error = CASE WHEN :setError = 1 THEN :error ELSE error END,
         result = CASE WHEN :setResult = 1 THEN :result ELSE result END
       WHERE id = :id`,
      {
        id,
        status,
        phase: fields.phase ?? null,
        now,
        finished: finished ? 1 : 0,
        setError: fields.error === undefined ? 0 : 1,
        error: toJson(fields.error ?? null),
        setResult: fields.result === undefined ? 0 : 1,
        result: toJson(fields.result ?? null),
      },
    );
  }

  setPhase(id: string, phase: TaskPhase): void {
    this.db.run('UPDATE tasks SET phase = :phase, updated_at = :now WHERE id = :id', {
      id,
      phase,
      now: nowIso(),
    });
  }

  requestCancel(id: string): void {
    this.db.run('UPDATE tasks SET cancel_requested = 1, updated_at = :now WHERE id = :id', {
      id,
      now: nowIso(),
    });
  }

  clearForRetry(id: string): void {
    this.db.run(
      `UPDATE tasks SET cancel_requested = 0, model_calls = 0, total_tokens = 0, active_ms = 0, error = NULL,
         updated_at = :now WHERE id = :id`,
      { id, now: nowIso() },
    );
  }

  addUsage(id: string, tokens: number): void {
    this.db.run(
      'UPDATE tasks SET model_calls = model_calls + 1, total_tokens = total_tokens + :tokens, updated_at = :now WHERE id = :id',
      { id, tokens, now: nowIso() },
    );
  }

  addActiveTime(id: string, ms: number): void {
    this.db.run('UPDATE tasks SET active_ms = active_ms + :ms WHERE id = :id', {
      id,
      ms: Math.max(0, Math.round(ms)),
    });
  }

  markTaint(id: string, taint: { untrusted?: boolean; private?: boolean }): void {
    this.db.run(
      `UPDATE tasks SET taint_untrusted = max(taint_untrusted, :untrusted), taint_private = max(taint_private, :private)
       WHERE id = :id`,
      { id, untrusted: taint.untrusted ? 1 : 0, private: taint.private ? 1 : 0 },
    );
  }

  // ── Leasing ──────────────────────────────────────────────────────────

  /** Atomically claims the oldest queued task. */
  claimNext(owner: string, leaseMs: number): TaskRecord | undefined {
    return this.db.transaction(() => {
      const row = this.db.get<{ id: string }>(
        `SELECT id FROM tasks WHERE status = 'queued' AND cancel_requested = 0 ORDER BY created_at LIMIT 1`,
      );
      if (!row) {
        return undefined;
      }
      const now = new Date();
      this.db.run(
        `UPDATE tasks SET status = 'running', lease_owner = :owner, lease_expires_at = :expires, attempts = attempts + 1,
           started_at = coalesce(started_at, :now), updated_at = :now
         WHERE id = :id AND status = 'queued'`,
        {
          id: row.id,
          owner,
          expires: new Date(now.getTime() + leaseMs).toISOString(),
          now: now.toISOString(),
        },
      );
      return this.get(row.id);
    });
  }

  renewLease(id: string, owner: string, leaseMs: number): void {
    this.db.run(
      'UPDATE tasks SET lease_expires_at = :expires WHERE id = :id AND lease_owner = :owner',
      { id, owner, expires: new Date(Date.now() + leaseMs).toISOString() },
    );
  }

  releaseLease(id: string): void {
    this.db.run('UPDATE tasks SET lease_owner = NULL, lease_expires_at = NULL WHERE id = :id', {
      id,
    });
  }

  /** Tasks left `running` by a previous process; they are requeued on start-up. */
  orphanedRunning(): TaskRecord[] {
    return this.db.all<TaskRow>(`${TASK_SELECT} WHERE t.status = 'running'`).map(toTask);
  }

  countByStatus(status: TaskStatus): number {
    return (
      this.db.get<{ n: number }>('SELECT count(*) AS n FROM tasks WHERE status = :status', {
        status,
      })?.n ?? 0
    );
  }

  /** Tasks that have not finished yet for an agent or project. */
  countActive(filter: { agentId?: string; projectId?: string }): number {
    const column = filter.agentId ? 'agent_id' : 'project_id';
    const value = filter.agentId ?? filter.projectId ?? '';
    return (
      this.db.get<{ n: number }>(
        `SELECT count(*) AS n FROM tasks WHERE ${column} = :value AND status IN ('queued', 'running', 'waiting_approval')`,
        { value },
      )?.n ?? 0
    );
  }

  // ── Task conversation (the checkpoint) ───────────────────────────────

  appendMessage(taskId: string, message: ChatMessage): number {
    const next = this.db.get<{ seq: number }>(
      'SELECT coalesce(max(seq), 0) + 1 AS seq FROM task_messages WHERE task_id = :taskId',
      {
        taskId,
      },
    );
    const seq = next?.seq ?? 1;
    this.db.run(
      `INSERT INTO task_messages
         (task_id, seq, role, content, tool_calls, tool_call_id, provider_state, created_at)
       VALUES (:taskId, :seq, :role, :content, :toolCalls, :toolCallId, :providerState, :now)`,
      {
        taskId,
        seq,
        role: message.role === 'system' ? 'user' : message.role,
        content: message.content ?? null,
        toolCalls:
          message.role === 'assistant' && message.toolCalls?.length
            ? JSON.stringify(message.toolCalls)
            : null,
        toolCallId: message.role === 'tool' ? message.toolCallId : null,
        providerState:
          message.role === 'assistant' && message.providerState
            ? JSON.stringify(message.providerState)
            : null,
        now: nowIso(),
      },
    );
    return seq;
  }

  messages(taskId: string): ChatMessage[] {
    return this.db
      .all<MessageRow>('SELECT * FROM task_messages WHERE task_id = :taskId ORDER BY seq', {
        taskId,
      })
      .map((row): ChatMessage => {
        if (row.role === 'assistant') {
          const toolCalls = parseJson<ToolCall[]>(row.tool_calls, []);
          const providerState = parseJson<ProviderState | null>(row.provider_state, null);
          return {
            role: 'assistant',
            content: row.content,
            ...(toolCalls.length > 0 ? { toolCalls } : {}),
            ...(providerState ? { providerState } : {}),
          };
        }
        if (row.role === 'tool') {
          return { role: 'tool', toolCallId: row.tool_call_id ?? '', content: row.content ?? '' };
        }
        return { role: 'user', content: row.content ?? '' };
      });
  }

  // ── Tool calls ───────────────────────────────────────────────────────

  insertToolCall(call: {
    id: string;
    taskId: string;
    callId: string;
    messageSeq: number;
    position: number;
    toolName: string;
    argumentsJson: string;
  }): void {
    this.db.run(
      `INSERT INTO tool_calls (id, task_id, call_id, message_seq, position, tool_name, arguments, status, created_at)
       VALUES (:id, :taskId, :callId, :messageSeq, :position, :toolName, :arguments, 'pending', :now)`,
      {
        id: call.id,
        taskId: call.taskId,
        callId: call.callId,
        messageSeq: call.messageSeq,
        position: call.position,
        toolName: call.toolName,
        arguments: call.argumentsJson,
        now: nowIso(),
      },
    );
  }

  getToolCall(id: string): ToolCallRecord | undefined {
    const row = this.db.get<ToolCallRow>('SELECT * FROM tool_calls WHERE id = :id', { id });
    return row ? toToolCall(row) : undefined;
  }

  toolCalls(taskId: string): ToolCallRecord[] {
    return this.db
      .all<ToolCallRow>(
        'SELECT * FROM tool_calls WHERE task_id = :taskId ORDER BY message_seq, position',
        { taskId },
      )
      .map(toToolCall);
  }

  /** Calls that still need work: not yet decided, approved, or decided without their result recorded. */
  unresolvedToolCalls(taskId: string): ToolCallRecord[] {
    return this.db
      .all<ToolCallRow>(
        `SELECT * FROM tool_calls WHERE task_id = :taskId
           AND (status IN ('pending', 'approved') OR (status IN ('denied', 'interrupted') AND result IS NULL))
         ORDER BY message_seq, position`,
        { taskId },
      )
      .map(toToolCall);
  }

  updateToolCall(
    id: string,
    fields: Partial<{
      status: ToolCallStatus;
      category: ActionCategory | null;
      resources: string[];
      purpose: string | null;
      decision: Decision | null;
      decisionReason: string | null;
      result: string | null;
      error: string | null;
      meta: Record<string, unknown> | null;
      finished: boolean;
    }>,
  ): void {
    const current = this.getToolCall(id);
    if (!current) {
      return;
    }
    const raw = this.db.get<{ result: string | null }>(
      'SELECT result FROM tool_calls WHERE id = :id',
      { id },
    );
    this.db.run(
      `UPDATE tool_calls SET status = :status, category = :category, resources = :resources, purpose = :purpose,
         decision = :decision, decision_reason = :decisionReason, result = :result, error = :error, meta = :meta,
         finished_at = CASE WHEN :finished = 1 THEN :now ELSE finished_at END
       WHERE id = :id`,
      {
        id,
        status: fields.status ?? current.status,
        category: fields.category === undefined ? current.category : fields.category,
        resources: JSON.stringify(fields.resources ?? current.resources),
        purpose: fields.purpose === undefined ? current.purpose : fields.purpose,
        decision: fields.decision === undefined ? current.decision : fields.decision,
        decisionReason:
          fields.decisionReason === undefined ? current.decisionReason : fields.decisionReason,
        result: fields.result === undefined ? (raw?.result ?? null) : fields.result,
        error: fields.error === undefined ? current.error : fields.error,
        meta: toJson(fields.meta === undefined ? current.meta : fields.meta),
        finished: fields.finished ? 1 : 0,
        now: nowIso(),
      },
    );
  }

  /** Marks calls left `running` by a crash as interrupted. Returns how many. */
  interruptRunningToolCalls(taskId: string): number {
    return this.db.run(
      `UPDATE tool_calls SET status = 'interrupted', finished_at = :now WHERE task_id = :taskId AND status = 'running'`,
      { taskId, now: nowIso() },
    ).changes;
  }

  // ── Events ───────────────────────────────────────────────────────────

  appendEvent(
    taskId: string,
    type: TaskEventType,
    summary: string,
    data: Record<string, unknown> | null = null,
  ): TaskEventDto {
    const next = this.db.get<{ seq: number }>(
      'SELECT coalesce(max(seq), 0) + 1 AS seq FROM task_events WHERE task_id = :taskId',
      {
        taskId,
      },
    );
    const event: TaskEventDto = {
      taskId,
      seq: next?.seq ?? 1,
      type,
      summary,
      data,
      createdAt: nowIso(),
    };
    this.db.run(
      `INSERT INTO task_events (task_id, seq, type, summary, data, created_at)
       VALUES (:taskId, :seq, :type, :summary, :data, :createdAt)`,
      { taskId, seq: event.seq, type, summary, data: toJson(data), createdAt: event.createdAt },
    );
    return event;
  }

  events(taskId: string): TaskEventDto[] {
    return this.db
      .all<{
        task_id: string;
        seq: number;
        type: TaskEventType;
        summary: string;
        data: string | null;
        created_at: string;
      }>('SELECT * FROM task_events WHERE task_id = :taskId ORDER BY seq', { taskId })
      .map((row) => ({
        taskId: row.task_id,
        seq: row.seq,
        type: row.type,
        summary: row.summary,
        data: parseJson<Record<string, unknown> | null>(row.data, null),
        createdAt: row.created_at,
      }));
  }

  // ── Grants ───────────────────────────────────────────────────────────

  addGrant(taskId: string, grant: TaskGrant & { id: string; approvalId: string | null }): void {
    this.db.run(
      `INSERT INTO permission_grants (id, task_id, category, path_prefix, domain, approval_id, created_at)
       VALUES (:id, :taskId, :category, :pathPrefix, :domain, :approvalId, :now)`,
      {
        id: grant.id,
        taskId,
        category: grant.category,
        pathPrefix: grant.pathPrefix,
        domain: grant.domain,
        approvalId: grant.approvalId,
        now: nowIso(),
      },
    );
  }

  grants(taskId: string): TaskGrant[] {
    return this.db
      .all<{ category: ActionCategory; path_prefix: string | null; domain: string | null }>(
        'SELECT category, path_prefix, domain FROM permission_grants WHERE task_id = :taskId',
        { taskId },
      )
      .map((row) => ({ category: row.category, pathPrefix: row.path_prefix, domain: row.domain }));
  }
}
