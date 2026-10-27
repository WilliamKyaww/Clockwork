import {
  type ActionCategory,
  type ApprovalChoice,
  type ApprovalDto,
  type ApprovalScopeOption,
  type ApprovalStatus,
  CATEGORY_INFO,
  type DecideApprovalInput,
  type RiskLevel,
  type TaskEventDto,
  topics,
  UNATTENDED_APPROVAL_HOURS,
} from '@clockwork/shared';
import type { AgentService } from '../agents/service.ts';
import type { Database } from '../db/database.ts';
import type { EventHub } from '../events/event-hub.ts';
import { AppError, notFound } from '../lib/errors.ts';
import { newId } from '../lib/ids.ts';
import { parseJson } from '../lib/json.ts';
import { nowIso } from '../lib/time.ts';
import type { AuditLog } from '../observability/audit.ts';
import type { PolicyDecision, Resource } from '../permissions/engine.ts';
import type { TaskRepository } from '../tasks/repository.ts';
import type { PreparedCall } from '../tools/types.ts';

interface ApprovalRow {
  id: string;
  task_id: string;
  tool_call_id: string;
  agent_id: string | null;
  category: ActionCategory;
  risk: RiskLevel;
  title: string;
  reason: string;
  request: string;
  status: ApprovalStatus;
  decision: ApprovalChoice | null;
  note: string | null;
  created_at: string;
  decided_at: string | null;
  expires_at: string | null;
  task_title: string;
  agent_name: string;
  run_mode: 'attended' | 'unattended';
}

interface StoredRequest {
  toolName: string;
  purpose: string | null;
  resources: string[];
  operation: ApprovalDto['operation'];
  sideEffects: string;
  choices: ApprovalDto['choices'];
}

const SELECT = `SELECT a.*, t.title AS task_title, t.agent_name AS agent_name, t.run_mode AS run_mode
  FROM approvals a JOIN tasks t ON t.id = a.task_id`;

function toDto(row: ApprovalRow): ApprovalDto {
  const request = parseJson<StoredRequest>(row.request, {
    toolName: '',
    purpose: null,
    resources: [],
    operation: { summary: '', arguments: '{}', preview: null },
    sideEffects: '',
    choices: { task: null, scope: null },
  });
  return {
    id: row.id,
    taskId: row.task_id,
    taskTitle: row.task_title,
    agentId: row.agent_id,
    agentName: row.agent_name,
    toolCallId: row.tool_call_id,
    toolName: request.toolName,
    category: row.category,
    risk: row.risk,
    title: row.title,
    reason: row.reason,
    purpose: request.purpose,
    resources: request.resources,
    operation: request.operation,
    sideEffects: request.sideEffects,
    choices: request.choices,
    status: row.status,
    decision: row.decision,
    note: row.note,
    unattended: row.run_mode === 'unattended',
    createdAt: row.created_at,
    decidedAt: row.decided_at,
    expiresAt: row.expires_at,
  };
}

/** The scope a grant would cover: the file's folder, or the site's host. */
export function suggestScope(
  category: ActionCategory,
  resources: readonly Resource[],
  persistent: boolean,
): ApprovalScopeOption | null {
  if (resources.length === 0) {
    return null;
  }
  const action = CATEGORY_INFO[category].gerund;
  const lead = persistent ? 'Always allow' : 'For the rest of this task, allow';
  if (resources.every((resource) => resource.kind === 'path')) {
    const folders = new Set(
      resources.map((resource) => {
        const parts = (resource as { path: string }).path.split('/');
        return `${parts.slice(0, -1).join('/')}/`;
      }),
    );
    if (folders.size !== 1) {
      return null;
    }
    const prefix = [...folders][0] as string;
    return { description: `${lead} ${action} under ${prefix}`, pathPrefix: prefix, domain: null };
  }
  if (resources.every((resource) => resource.kind === 'url')) {
    const hosts = new Set(resources.map((resource) => (resource as { host: string }).host));
    if (hosts.size !== 1) {
      return null;
    }
    const host = [...hosts][0] as string;
    return { description: `${lead} ${action} on ${host}`, pathPrefix: null, domain: host };
  }
  if (resources.every((resource) => resource.kind === 'memory')) {
    // Memory has no folder or site to scope by; the grant covers the category within the task.
    return { description: `${lead} ${action}`, pathPrefix: null, domain: null };
  }
  return null;
}

export interface ApprovalServiceDeps {
  db: Database;
  hub: EventHub;
  audit: AuditLog;
  tasks: TaskRepository;
  agents: AgentService;
  /** Called after a decision so the worker picks the task up again promptly. */
  onTaskRequeued: () => void;
  /** Cancels a task (used for the "cancel task" choice). */
  cancelTask: (taskId: string, reason: string) => void;
  /** Publishes a task's current state. */
  publishTask: (taskId: string) => void;
  /** Streams a recorded timeline event to the task's subscribers. */
  publishEvent: (event: TaskEventDto) => void;
}

export class ApprovalService {
  private readonly deps: ApprovalServiceDeps;

  constructor(deps: ApprovalServiceDeps) {
    this.deps = deps;
  }

  private publish(approval: ApprovalDto): void {
    this.deps.hub.publish(topics.global, { type: 'approval.updated', approval });
    this.deps.hub.publish(topics.task(approval.taskId), { type: 'approval.updated', approval });
  }

  list(status: ApprovalStatus | 'all' = 'pending', limit = 100): ApprovalDto[] {
    const rows =
      status === 'all'
        ? this.deps.db.all<ApprovalRow>(`${SELECT} ORDER BY a.created_at DESC LIMIT :limit`, {
            limit,
          })
        : this.deps.db.all<ApprovalRow>(
            `${SELECT} WHERE a.status = :status ORDER BY a.created_at DESC LIMIT :limit`,
            {
              status,
              limit,
            },
          );
    return rows.map(toDto);
  }

  forTask(taskId: string): ApprovalDto[] {
    return this.deps.db
      .all<ApprovalRow>(`${SELECT} WHERE a.task_id = :taskId ORDER BY a.created_at`, { taskId })
      .map(toDto);
  }

  get(id: string): ApprovalDto {
    const row = this.deps.db.get<ApprovalRow>(`${SELECT} WHERE a.id = :id`, { id });
    if (!row) {
      throw notFound('That approval');
    }
    return toDto(row);
  }

  countPending(): number {
    return (
      this.deps.db.get<{ n: number }>(
        "SELECT count(*) AS n FROM approvals WHERE status = 'pending'",
      )?.n ?? 0
    );
  }

  /** Records a request for the user to decide on a tool call. */
  request(input: {
    taskId: string;
    agentId: string | null;
    toolCallId: string;
    toolName: string;
    argumentsJson: string;
    purpose: string | null;
    prepared: PreparedCall;
    decision: PolicyDecision;
    /** For tests: the time the request is made. */
    now?: Date;
  }): ApprovalDto {
    const { prepared, decision } = input;
    const existing = this.deps.db.get<{ id: string }>(
      'SELECT id FROM approvals WHERE tool_call_id = :id',
      { id: input.toolCallId },
    );
    if (existing) {
      return this.get(existing.id);
    }
    const resources = prepared.resources.map((resource) =>
      resource.kind === 'path'
        ? resource.path
        : resource.kind === 'url'
          ? resource.url
          : resource.scope,
    );
    const request: StoredRequest = {
      toolName: input.toolName,
      purpose: input.purpose,
      resources,
      operation: {
        summary: prepared.summary,
        arguments: input.argumentsJson,
        preview: prepared.preview,
      },
      sideEffects: prepared.sideEffects,
      choices: {
        task: decision.grantable.task
          ? suggestScope(prepared.category, prepared.resources, false)
          : null,
        scope: decision.grantable.scope
          ? suggestScope(prepared.category, prepared.resources, true)
          : null,
      },
    };
    const id = newId('apr');
    const now = input.now ?? new Date();
    // Nobody is watching an unattended run, so its requests lapse rather than wait for ever.
    const unattended = this.deps.tasks.get(input.taskId)?.runMode === 'unattended';
    const expiresAt = unattended
      ? new Date(now.getTime() + UNATTENDED_APPROVAL_HOURS * 3_600_000).toISOString()
      : null;
    this.deps.db.run(
      `INSERT INTO approvals (id, task_id, tool_call_id, agent_id, category, risk, title, reason, request, status,
         created_at, expires_at)
       VALUES (:id, :taskId, :toolCallId, :agentId, :category, :risk, :title, :reason, :request, 'pending',
         :now, :expiresAt)`,
      {
        id,
        taskId: input.taskId,
        toolCallId: input.toolCallId,
        agentId: input.agentId,
        category: prepared.category,
        risk: decision.risk,
        title: prepared.title,
        reason: decision.reason,
        request: JSON.stringify(request),
        now: now.toISOString(),
        expiresAt,
      },
    );
    const approval = this.get(id);
    this.deps.audit.record(
      input.agentId ? `agent:${input.agentId}` : 'system',
      'approval.requested',
      { type: 'task', id: input.taskId },
      {
        approvalId: id,
        category: prepared.category,
        code: decision.code,
        resources,
      },
    );
    this.publish(approval);
    return approval;
  }

  decide(id: string, input: DecideApprovalInput): ApprovalDto {
    const approval = this.get(id);
    if (approval.status !== 'pending') {
      throw new AppError('conflict', 'This approval has already been answered.');
    }
    const { choice } = input;
    if (choice === 'approve_task' && !approval.choices.task) {
      throw new AppError(
        'bad_request',
        'Approving for the whole task is not available for this action.',
      );
    }
    if (choice === 'approve_scope' && !approval.choices.scope) {
      throw new AppError('bad_request', 'A standing approval is not available for this action.');
    }
    const approved =
      choice === 'approve_once' || choice === 'approve_task' || choice === 'approve_scope';
    const status: ApprovalStatus = approved
      ? 'approved'
      : choice === 'deny'
        ? 'denied'
        : 'cancelled';

    let decidedEvent: TaskEventDto | undefined;
    this.deps.db.transaction(() => {
      this.deps.db.run(
        `UPDATE approvals SET status = :status, decision = :decision, note = :note, decided_at = :now WHERE id = :id`,
        { id, status, decision: choice, note: input.note ?? null, now: nowIso() },
      );
      // On a denial the reason (with the owner's note) is what the agent is told.
      const verdict = approved
        ? 'The owner approved this action.'
        : 'The owner denied this action.';
      this.deps.tasks.updateToolCall(approval.toolCallId, {
        status: approved ? 'approved' : 'denied',
        decisionReason: input.note ? `${verdict} Their note: ${input.note}` : verdict,
      });
      if (choice === 'approve_task' && approval.choices.task) {
        this.deps.tasks.addGrant(approval.taskId, {
          id: newId('grt'),
          approvalId: id,
          category: approval.category,
          pathPrefix: approval.choices.task.pathPrefix,
          domain: approval.choices.task.domain,
        });
      }
      if (choice === 'approve_scope' && approval.choices.scope && approval.agentId) {
        this.deps.agents.addRule(
          approval.agentId,
          {
            category: approval.category,
            decision: 'allow',
            pathPrefix: approval.choices.scope.pathPrefix,
            domain: approval.choices.scope.domain,
          },
          'approval',
        );
      }
      decidedEvent = this.deps.tasks.appendEvent(
        approval.taskId,
        'approval_decided',
        approved
          ? `You approved: ${approval.title}${choice === 'approve_task' ? ' (for the rest of this task)' : choice === 'approve_scope' ? ' (from now on)' : ''}`
          : choice === 'deny'
            ? `You denied: ${approval.title}`
            : `You cancelled the task at: ${approval.title}`,
        {
          approvalId: id,
          toolCallId: approval.toolCallId,
          choice,
          ...(input.note ? { note: input.note } : {}),
        },
      );
    });
    if (decidedEvent) {
      this.deps.publishEvent(decidedEvent);
    }

    this.deps.audit.record(
      'user',
      'approval.decided',
      { type: 'task', id: approval.taskId },
      { approvalId: id, choice },
    );
    const decided = this.get(id);
    this.publish(decided);

    if (choice === 'cancel_task') {
      this.deps.cancelTask(
        approval.taskId,
        'You cancelled the task while it was waiting for approval.',
      );
    } else {
      this.requeueIfReady(approval.taskId);
    }
    return decided;
  }

  /** Puts a waiting task back in the queue once nothing it asked for is still pending. */
  private requeueIfReady(taskId: string): void {
    const task = this.deps.tasks.get(taskId);
    const stillPending = this.list('pending').some((item) => item.taskId === taskId);
    if (task && task.status === 'waiting_approval' && !stillPending) {
      this.deps.tasks.setStatus(task.id, 'queued');
      this.deps.publishEvent(
        this.deps.tasks.appendEvent(task.id, 'status', 'Queued to continue', { status: 'queued' }),
      );
      this.deps.publishTask(task.id);
      this.deps.onTaskRequeued();
    }
  }

  /**
   * Lapses unattended requests nobody decided in time. The action is treated
   * as denied: the agent is told and the task carries on without it.
   */
  expireDue(now = new Date()): number {
    const due = this.deps.db.all<{ id: string }>(
      `SELECT id FROM approvals WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= :now`,
      { now: now.toISOString() },
    );
    for (const { id } of due) {
      const approval = this.get(id);
      let event: TaskEventDto | undefined;
      this.deps.db.transaction(() => {
        this.deps.db.run(
          `UPDATE approvals SET status = 'expired', decided_at = :now WHERE id = :id AND status = 'pending'`,
          { id, now: now.toISOString() },
        );
        this.deps.tasks.updateToolCall(approval.toolCallId, {
          status: 'denied',
          decisionReason: `Nobody approved this within ${UNATTENDED_APPROVAL_HOURS} hours, so it was not done.`,
        });
        event = this.deps.tasks.appendEvent(
          approval.taskId,
          'approval_decided',
          `Expired: ${approval.title}`,
          {
            approvalId: id,
            toolCallId: approval.toolCallId,
            expired: true,
          },
        );
      });
      if (event) {
        this.deps.publishEvent(event);
      }
      this.deps.audit.record(
        'system',
        'approval.expired',
        { type: 'task', id: approval.taskId },
        {
          approvalId: id,
        },
      );
      this.publish(this.get(id));
      this.requeueIfReady(approval.taskId);
    }
    return due.length;
  }

  /** Cancels any pending approvals for a task (when the task stops). */
  cancelPendingForTask(taskId: string): void {
    const pending = this.forTask(taskId).filter((approval) => approval.status === 'pending');
    for (const approval of pending) {
      this.deps.db.run(
        `UPDATE approvals SET status = 'cancelled', decided_at = :now WHERE id = :id`,
        {
          id: approval.id,
          now: nowIso(),
        },
      );
      this.publish(this.get(approval.id));
    }
  }
}
