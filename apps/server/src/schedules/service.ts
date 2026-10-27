import {
  type Cadence,
  type CreateScheduleInput,
  createScheduleInput,
  nextRun,
  type ScheduleDto,
  type ScheduleOutcome,
  type TaskDto,
  topics,
  type UpdateScheduleInput,
  updateScheduleInput,
} from '@clockwork/shared';
import type { AgentService } from '../agents/service.ts';
import type { Database } from '../db/database.ts';
import type { EventHub } from '../events/event-hub.ts';
import { AppError, notFound } from '../lib/errors.ts';
import { newId } from '../lib/ids.ts';
import { parseJson } from '../lib/json.ts';
import { nowIso } from '../lib/time.ts';
import type { AuditLog } from '../observability/audit.ts';
import type { Logger } from '../observability/logger.ts';
import type { ProjectService } from '../projects/service.ts';
import type { TaskService } from '../tasks/service.ts';

interface ScheduleRow {
  id: string;
  agent_id: string;
  project_id: string | null;
  title: string;
  objective: string;
  cadence: string;
  enabled: number;
  next_run_at: string | null;
  last_run_at: string | null;
  last_task_id: string | null;
  last_outcome: ScheduleOutcome | null;
  last_message: string | null;
  created_at: string;
  updated_at: string;
  agent_name: string;
  project_name: string | null;
}

const SELECT = `SELECT s.*, a.name AS agent_name, p.name AS project_name
  FROM schedules s JOIN agents a ON a.id = s.agent_id LEFT JOIN projects p ON p.id = s.project_id`;

const runLabel = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function toDto(row: ScheduleRow): ScheduleDto {
  return {
    id: row.id,
    agentId: row.agent_id,
    agentName: row.agent_name,
    projectId: row.project_id,
    projectName: row.project_name,
    title: row.title,
    objective: row.objective,
    cadence: parseJson<Cadence>(row.cadence, { kind: 'daily', time: '09:00' }),
    enabled: row.enabled === 1,
    nextRunAt: row.next_run_at,
    lastRunAt: row.last_run_at,
    lastTaskId: row.last_task_id,
    lastOutcome: row.last_outcome,
    lastMessage: row.last_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface ScheduleServiceDeps {
  db: Database;
  hub: EventHub;
  audit: AuditLog;
  tasks: TaskService;
  agents: AgentService;
  projects: ProjectService;
  logger: Logger;
}

/**
 * Schedules start an agent's task on a timetable. Scheduled tasks run
 * unattended: anything beyond reading waits for approval unless a folder or
 * site rule already allows it (D-018).
 */
export class ScheduleService {
  private readonly deps: ScheduleServiceDeps;

  constructor(deps: ScheduleServiceDeps) {
    this.deps = deps;
  }

  private publish(id: string): ScheduleDto {
    const schedule = this.get(id);
    this.deps.hub.publish(topics.global, { type: 'schedule.updated', schedule });
    return schedule;
  }

  list(): ScheduleDto[] {
    return this.deps.db
      .all<ScheduleRow>(`${SELECT} ORDER BY s.enabled DESC, s.next_run_at, s.title COLLATE NOCASE`)
      .map(toDto);
  }

  get(id: string): ScheduleDto {
    const row = this.deps.db.get<ScheduleRow>(`${SELECT} WHERE s.id = :id`, { id });
    if (!row) {
      throw notFound('That schedule');
    }
    return toDto(row);
  }

  create(raw: CreateScheduleInput, now = new Date()): ScheduleDto {
    const input = createScheduleInput.parse(raw);
    this.deps.agents.get(input.agentId);
    const projectId = input.projectId ?? null;
    if (projectId && !this.deps.projects.exists(projectId)) {
      throw notFound('That project');
    }
    const id = newId('sch');
    const at = nowIso();
    this.deps.db.run(
      `INSERT INTO schedules (id, agent_id, project_id, title, objective, cadence, enabled, next_run_at,
         created_at, updated_at)
       VALUES (:id, :agentId, :projectId, :title, :objective, :cadence, :enabled, :nextRunAt, :at, :at)`,
      {
        id,
        agentId: input.agentId,
        projectId,
        title: input.title,
        objective: input.objective,
        cadence: JSON.stringify(input.cadence),
        enabled: input.enabled ? 1 : 0,
        nextRunAt: input.enabled ? nextRun(input.cadence, now).toISOString() : null,
        at,
      },
    );
    this.deps.audit.record(
      'user',
      'schedule.created',
      { type: 'schedule', id },
      {
        agentId: input.agentId,
        projectId,
        cadence: input.cadence.kind,
      },
    );
    return this.publish(id);
  }

  update(id: string, raw: UpdateScheduleInput, now = new Date()): ScheduleDto {
    const input = updateScheduleInput.parse(raw);
    const current = this.get(id);
    const projectId = input.projectId === undefined ? current.projectId : input.projectId;
    if (projectId && !this.deps.projects.exists(projectId)) {
      throw notFound('That project');
    }
    const cadence = input.cadence ?? current.cadence;
    const enabled = input.enabled ?? current.enabled;
    // A new timetable, or resuming, starts counting from now; pausing clears the next run.
    const retime = input.cadence !== undefined || enabled !== current.enabled;
    const nextRunAt = !enabled
      ? null
      : retime
        ? nextRun(cadence, now).toISOString()
        : current.nextRunAt;
    this.deps.db.run(
      `UPDATE schedules SET project_id = :projectId, title = :title, objective = :objective, cadence = :cadence,
         enabled = :enabled, next_run_at = :nextRunAt, updated_at = :at WHERE id = :id`,
      {
        id,
        projectId,
        title: input.title ?? current.title,
        objective: input.objective ?? current.objective,
        cadence: JSON.stringify(cadence),
        enabled: enabled ? 1 : 0,
        nextRunAt,
        at: nowIso(),
      },
    );
    this.deps.audit.record(
      'user',
      'schedule.updated',
      { type: 'schedule', id },
      {
        fields: Object.keys(input),
      },
    );
    return this.publish(id);
  }

  delete(id: string): void {
    this.get(id);
    this.deps.db.run('DELETE FROM schedules WHERE id = :id', { id });
    this.deps.audit.record('user', 'schedule.deleted', { type: 'schedule', id });
    this.deps.hub.publish(topics.global, { type: 'schedule.deleted', scheduleId: id });
  }

  /** Starts a run now, exactly as the timetable would (unattended). The next scheduled run is unchanged. */
  runNow(id: string, now = new Date()): { schedule: ScheduleDto; task: TaskDto } {
    const schedule = this.get(id);
    // Asked for in person, so explain instead of skipping quietly.
    if (!this.deps.agents.find(schedule.agentId)?.enabled) {
      throw new AppError('conflict', `${schedule.agentName} is turned off. Turn it on first.`);
    }
    if (this.isBusy(schedule.id)) {
      throw new AppError('conflict', 'The previous run has not finished yet.');
    }
    const task = this.start(schedule, now, false);
    if (!task) {
      throw new AppError('conflict', this.get(id).lastMessage ?? 'The run could not start.');
    }
    return { schedule: this.get(id), task };
  }

  private isBusy(scheduleId: string): boolean {
    return (
      this.deps.db.get(
        `SELECT 1 FROM tasks WHERE schedule_id = :id AND status IN ('queued', 'running', 'waiting_approval') LIMIT 1`,
        { id: scheduleId },
      ) !== undefined
    );
  }

  /** Starts every schedule that has come due. A run missed while Clockwork was stopped happens once. */
  tick(now = new Date()): number {
    const due = this.deps.db
      .all<ScheduleRow>(
        `${SELECT} WHERE s.enabled = 1 AND s.next_run_at IS NOT NULL AND s.next_run_at <= :now
         ORDER BY s.next_run_at`,
        { now: now.toISOString() },
      )
      .map(toDto);
    for (const schedule of due) {
      try {
        this.start(schedule, now, true);
      } catch (error) {
        this.deps.logger.error({ err: error, scheduleId: schedule.id }, 'schedule tick failed');
      }
    }
    return due.length;
  }

  private start(schedule: ScheduleDto, now: Date, advance: boolean): TaskDto | null {
    let outcome: ScheduleOutcome = 'started';
    let message: string | null = null;
    let task: TaskDto | null = null;

    const agent = this.deps.agents.find(schedule.agentId);
    if (!agent?.enabled) {
      outcome = 'skipped_agent_off';
      message = `${schedule.agentName} is turned off, so this run was skipped.`;
    } else if (this.isBusy(schedule.id)) {
      outcome = 'skipped_overlap';
      message = 'The previous run had not finished, so this run was skipped.';
    } else {
      try {
        task = this.deps.tasks.create(
          {
            agentId: schedule.agentId,
            objective: schedule.objective,
            title: `${schedule.title} · ${runLabel.format(now)}`,
            ...(schedule.projectId ? { projectId: schedule.projectId } : {}),
          },
          { runMode: 'unattended', scheduleId: schedule.id, actor: `schedule:${schedule.id}` },
        );
      } catch (error) {
        outcome = 'failed_to_start';
        message = error instanceof AppError ? error.message : 'The task could not be created.';
        if (!(error instanceof AppError)) {
          this.deps.logger.error(
            { err: error, scheduleId: schedule.id },
            'scheduled task failed to start',
          );
        }
      }
    }

    this.deps.db.run(
      `UPDATE schedules SET last_run_at = :at, last_task_id = coalesce(:taskId, last_task_id),
         last_outcome = :outcome, last_message = :message, updated_at = :at
         ${advance ? ', next_run_at = :nextRunAt' : ''}
       WHERE id = :id`,
      {
        id: schedule.id,
        at: now.toISOString(),
        taskId: task?.id ?? null,
        outcome,
        message,
        ...(advance ? { nextRunAt: nextRun(schedule.cadence, now).toISOString() } : {}),
      },
    );
    this.deps.audit.record(
      `schedule:${schedule.id}`,
      'schedule.ran',
      { type: 'schedule', id: schedule.id },
      { outcome, taskId: task?.id ?? null },
    );
    this.publish(schedule.id);
    return task;
  }
}
