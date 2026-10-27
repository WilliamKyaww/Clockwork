import type { ApprovalService } from '../approvals/service.ts';
import type { Logger } from '../observability/logger.ts';
import type { ScheduleService } from './service.ts';

export interface SchedulerDeps {
  schedules: ScheduleService;
  approvals: ApprovalService;
  logger: Logger;
}

/**
 * The clock: every half minute it starts schedules that have come due and
 * lapses unattended approval requests nobody decided in time.
 */
export class Scheduler {
  private readonly deps: SchedulerDeps;
  private readonly intervalMs: number;
  private timer: NodeJS.Timeout | undefined;

  constructor(deps: SchedulerDeps, intervalMs = 30_000) {
    this.deps = deps;
    this.intervalMs = intervalMs;
  }

  start(): void {
    if (this.timer) {
      return;
    }
    this.tick();
    this.timer = setInterval(() => this.tick(), this.intervalMs);
    this.timer.unref();
  }

  tick(now = new Date()): void {
    try {
      this.deps.approvals.expireDue(now);
      this.deps.schedules.tick(now);
    } catch (error) {
      this.deps.logger.error({ err: error }, 'scheduler tick failed');
    }
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }
}
