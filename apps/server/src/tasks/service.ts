import {
  type CreateTaskInput,
  type TaskDetailDto,
  type TaskDto,
  type TaskEventDto,
  type TaskEventType,
  type TaskStatus,
  topics,
} from '@clockwork/shared';
import type { AgentService } from '../agents/service.ts';
import type { Database } from '../db/database.ts';
import type { EventHub } from '../events/event-hub.ts';
import { AppError, notFound } from '../lib/errors.ts';
import { newId } from '../lib/ids.ts';
import type { AuditLog } from '../observability/audit.ts';
import type { ProjectService } from '../projects/service.ts';
import { type TaskRecord, TaskRepository } from './repository.ts';
import { assertTransition } from './state-machine.ts';

export interface TaskServiceDeps {
  db: Database;
  hub: EventHub;
  audit: AuditLog;
  agents: AgentService;
  projects: ProjectService;
}

interface WorkerHooks {
  /** Ask the worker to look for work now. */
  wake(): void;
  /** Abort a running task's in-flight work. Returns false if it was not running here. */
  abort(taskId: string): boolean;
}

function deriveTitle(objective: string): string {
  const firstLine = objective.trim().split(/\r?\n/)[0]?.replace(/\s+/g, ' ') ?? 'Task';
  if (firstLine.length <= 80) {
    return firstLine || 'Task';
  }
  const cut = firstLine.slice(0, 80);
  const space = cut.lastIndexOf(' ');
  return `${(space > 40 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export function toTaskDto(record: TaskRecord): TaskDto {
  const {
    leaseOwner: _leaseOwner,
    leaseExpiresAt: _leaseExpiresAt,
    attempts: _attempts,
    ...dto
  } = record;
  return dto;
}

export interface CreateTaskOptions {
  runMode?: 'attended' | 'unattended';
  /** Set when a schedule starts the task. */
  scheduleId?: string | null;
  /** Who started it, for the audit log. */
  actor?: string;
}

/** Task lifecycle, persistence and live updates. The runtime does the work; this service tracks it. */
export class TaskService {
  readonly repo: TaskRepository;
  private readonly deps: TaskServiceDeps;
  private worker: WorkerHooks = { wake: () => undefined, abort: () => false };
  private cancelPendingApprovals: (taskId: string) => void = () => undefined;

  constructor(deps: TaskServiceDeps) {
    this.deps = deps;
    this.repo = new TaskRepository(deps.db);
  }

  bindWorker(hooks: WorkerHooks): void {
    this.worker = hooks;
  }

  bindApprovals(cancelPending: (taskId: string) => void): void {
    this.cancelPendingApprovals = cancelPending;
  }

  wakeWorker(): void {
    this.worker.wake();
  }

  private require(id: string): TaskRecord {
    const task = this.repo.get(id);
    if (!task) {
      throw notFound('That task');
    }
    return task;
  }

  publish(taskId: string): void {
    const task = this.repo.get(taskId);
    if (!task) {
      return;
    }
    const dto = toTaskDto(task);
    this.deps.hub.publish(topics.task(taskId), { type: 'task.updated', task: dto });
    this.deps.hub.publish(topics.global, { type: 'task.updated', task: dto });
  }

  event(
    taskId: string,
    type: TaskEventType,
    summary: string,
    data: Record<string, unknown> | null = null,
  ): TaskEventDto {
    const event = this.repo.appendEvent(taskId, type, summary, data);
    this.publishEvent(event);
    return event;
  }

  /** Streams an already-recorded timeline event to the task's subscribers. */
  publishEvent(event: TaskEventDto): void {
    this.deps.hub.publish(topics.task(event.taskId), {
      type: 'task.event',
      taskId: event.taskId,
      event,
    });
  }

  /** Moves a task to a new status, enforcing the state machine. */
  transition(
    taskId: string,
    to: TaskStatus,
    fields: Parameters<TaskRepository['setStatus']>[2] = {},
  ): void {
    const task = this.require(taskId);
    assertTransition(task.status, to);
    this.repo.setStatus(taskId, to, fields);
  }

  list(
    filter: { status?: TaskStatus; agentId?: string; projectId?: string; limit?: number } = {},
  ): TaskDto[] {
    return this.repo.list({ ...filter, limit: filter.limit ?? 100 }).map(toTaskDto);
  }

  get(id: string): TaskDto {
    return toTaskDto(this.require(id));
  }

  detail(id: string): TaskDetailDto {
    const task = this.require(id);
    return { ...toTaskDto(task), events: this.repo.events(id), toolCalls: this.repo.toolCalls(id) };
  }

  create(input: CreateTaskInput, options: CreateTaskOptions = {}): TaskDto {
    const runMode = options.runMode ?? 'attended';
    const agent = this.deps.agents.get(input.agentId);
    if (!agent.enabled) {
      throw new AppError(
        'conflict',
        `${agent.name} is turned off. Turn it on before giving it a task.`,
      );
    }
    const projectId = input.projectId ?? null;
    if (projectId && !this.deps.projects.exists(projectId)) {
      throw notFound('That project');
    }
    const id = newId('tsk');
    this.deps.db.transaction(() => {
      this.repo.insert({
        id,
        agentId: agent.id,
        agentName: agent.name,
        projectId,
        title: input.title ?? deriveTitle(input.objective),
        objective: input.objective,
        providerId: input.providerId ?? null,
        modelId: input.modelId ?? null,
        runMode,
        scheduleId: options.scheduleId ?? null,
        limits: agent.limits,
      });
      this.repo.appendMessage(id, { role: 'user', content: input.objective });
      this.repo.appendEvent(id, 'status', 'Queued', {
        status: 'queued',
        agent: agent.name,
        ...(options.scheduleId ? { scheduleId: options.scheduleId } : {}),
      });
    });
    this.deps.audit.record(
      options.actor ?? 'user',
      'task.created',
      { type: 'task', id },
      { agentId: agent.id, projectId, runMode, scheduleId: options.scheduleId ?? null },
    );
    this.publish(id);
    this.worker.wake();
    return this.get(id);
  }

  cancel(id: string, reason = 'You stopped the task.'): TaskDto {
    const task = this.require(id);
    if (task.status === 'completed' || task.status === 'cancelled' || task.status === 'failed') {
      throw new AppError('conflict', 'This task has already finished.');
    }
    this.repo.requestCancel(id);
    if (task.status === 'running' && this.worker.abort(id)) {
      // The runtime notices the abort and records the cancellation itself.
      this.event(id, 'note', 'Stopping…');
    } else {
      this.transition(id, 'cancelled', {
        error: {
          code: 'cancelled',
          message: reason,
          unfinished: 'The task was stopped before it finished.',
        },
      });
      this.cancelPendingApprovals(id);
      this.event(id, 'status', 'Cancelled', { status: 'cancelled', reason });
    }
    this.deps.audit.record(
      'user',
      'task.cancelled',
      { type: 'task', id },
      { previousStatus: task.status },
    );
    this.publish(id);
    return this.get(id);
  }

  retry(id: string): TaskDto {
    const task = this.require(id);
    if (task.status !== 'failed') {
      throw new AppError('conflict', 'Only a failed task can be retried.');
    }
    this.repo.clearForRetry(id);
    this.transition(id, 'queued', { error: null });
    this.event(id, 'status', 'Retrying from where it stopped', { status: 'queued' });
    this.deps.audit.record('user', 'task.retried', { type: 'task', id });
    this.publish(id);
    this.worker.wake();
    return this.get(id);
  }
}
