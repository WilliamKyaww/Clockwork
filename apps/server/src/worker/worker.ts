import type { WorkerStatusDto } from '@clockwork/shared';
import { newId } from '../lib/ids.ts';
import type { AuditLog } from '../observability/audit.ts';
import type { Logger } from '../observability/logger.ts';
import { type AgentRuntime, SHUTDOWN_REASON } from '../runtime/runtime.ts';
import type { TaskService } from '../tasks/service.ts';

export interface WorkerOptions {
  concurrency?: number;
  leaseMs?: number;
  /** How often to look for queued work when nothing has woken the worker. */
  pollMs?: number;
}

export interface WorkerDeps {
  tasks: TaskService;
  runtime: AgentRuntime;
  audit: AuditLog;
  logger: Logger;
}

/**
 * Claims queued tasks and runs them, a few at a time. Tasks are leased in the
 * database so a crash never leaves one claimed forever; on start-up, tasks a
 * previous process left running are resumed from their last checkpoint.
 */
export class TaskWorker {
  readonly owner = newId('wrk');
  private readonly deps: WorkerDeps;
  private readonly concurrency: number;
  private readonly leaseMs: number;
  private readonly pollMs: number;
  private readonly running = new Map<
    string,
    { controller: AbortController; done: Promise<void> }
  >();
  private paused = false;
  private started = false;
  private stopping = false;
  private timer: NodeJS.Timeout | undefined;
  private heartbeat: NodeJS.Timeout | undefined;
  private filling = false;

  constructor(deps: WorkerDeps, options: WorkerOptions = {}) {
    this.deps = deps;
    this.concurrency = options.concurrency ?? 2;
    this.leaseMs = options.leaseMs ?? 60_000;
    this.pollMs = options.pollMs ?? 5_000;
  }

  /** Requeues work interrupted by the last shutdown, then starts claiming tasks. */
  start(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    this.recover();
    this.timer = setInterval(() => this.wake(), this.pollMs);
    this.timer.unref();
    this.heartbeat = setInterval(
      () => this.renewLeases(),
      Math.max(1_000, Math.floor(this.leaseMs / 3)),
    );
    this.heartbeat.unref();
    this.wake();
  }

  /** Marks tasks the previous process left running as interrupted and queues them to resume. */
  recover(): number {
    const orphans = this.deps.tasks.repo.orphanedRunning();
    for (const task of orphans) {
      const interrupted = this.deps.tasks.repo.interruptRunningToolCalls(task.id);
      this.deps.tasks.repo.releaseLease(task.id);
      this.deps.tasks.transition(task.id, 'queued');
      this.deps.tasks.event(
        task.id,
        'note',
        interrupted > 0
          ? `Resumed after Clockwork restarted. ${interrupted === 1 ? 'One action was' : `${interrupted} actions were`} interrupted and will not be repeated automatically.`
          : 'Resumed after Clockwork restarted.',
        { interruptedActions: interrupted },
      );
      this.deps.audit.record(
        'system',
        'task.recovered',
        { type: 'task', id: task.id },
        { interruptedActions: interrupted },
      );
      this.deps.tasks.publish(task.id);
    }
    if (orphans.length > 0) {
      this.deps.logger.info(
        { count: orphans.length },
        'requeued tasks interrupted by the last shutdown',
      );
    }
    return orphans.length;
  }

  wake(): void {
    if (!this.started || this.paused || this.stopping || this.filling) {
      return;
    }
    this.filling = true;
    try {
      while (this.running.size < this.concurrency) {
        const task = this.deps.tasks.repo.claimNext(this.owner, this.leaseMs);
        if (!task) {
          break;
        }
        this.deps.tasks.event(task.id, 'status', task.attempts > 1 ? 'Running again' : 'Started', {
          status: 'running',
        });
        this.deps.tasks.publish(task.id);
        this.launch(task.id);
      }
    } catch (error) {
      this.deps.logger.error({ err: error }, 'worker could not claim a task');
    } finally {
      this.filling = false;
    }
  }

  private launch(taskId: string): void {
    const controller = new AbortController();
    const done = this.deps.runtime
      .run(taskId, controller.signal)
      .then(() => undefined)
      .catch((error: unknown) => {
        this.deps.logger.error({ err: error, taskId }, 'task run rejected');
      })
      .finally(() => {
        this.running.delete(taskId);
        // Look for the next task once this slot is free.
        setImmediate(() => this.wake());
      });
    this.running.set(taskId, { controller, done });
  }

  private renewLeases(): void {
    for (const taskId of this.running.keys()) {
      this.deps.tasks.repo.renewLease(taskId, this.owner, this.leaseMs);
    }
  }

  /** Aborts a task's in-flight work. The runtime records the cancellation. */
  abort(taskId: string): boolean {
    const entry = this.running.get(taskId);
    if (!entry) {
      return false;
    }
    entry.controller.abort();
    return true;
  }

  pause(): void {
    this.paused = true;
    this.deps.audit.record('user', 'worker.paused');
  }

  resume(): void {
    this.paused = false;
    this.deps.audit.record('user', 'worker.resumed');
    this.wake();
  }

  status(): WorkerStatusDto {
    return {
      paused: this.paused,
      running: this.running.size,
      queued: this.deps.tasks.repo.countByStatus('queued'),
      concurrency: this.concurrency,
    };
  }

  /** Resolves when no task is running here (used by tests). */
  async idle(): Promise<void> {
    while (this.running.size > 0) {
      await Promise.all([...this.running.values()].map((entry) => entry.done));
    }
  }

  /**
   * Stops claiming work and aborts running tasks. They stay `running`, so the
   * next start marks unfinished actions interrupted and resumes each task.
   */
  async stop(graceMs = 5_000): Promise<void> {
    this.stopping = true;
    clearInterval(this.timer);
    clearInterval(this.heartbeat);
    for (const entry of this.running.values()) {
      entry.controller.abort(SHUTDOWN_REASON);
    }
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      Promise.allSettled([...this.running.values()].map((entry) => entry.done)),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, graceMs);
        timer.unref();
      }),
    ]);
    clearTimeout(timer);
  }
}
