import { z } from 'zod';

/**
 * When a schedule runs, in the server's local time:
 * - `interval`: every N minutes (at least 15), counted from the last run;
 * - `daily`: every day at a time;
 * - `weekly`: on chosen days (0 = Sunday … 6 = Saturday) at a time.
 */
export type Cadence =
  | { kind: 'interval'; minutes: number }
  | { kind: 'daily'; time: string }
  | { kind: 'weekly'; days: number[]; time: string };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const cadenceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('interval'),
    minutes: z
      .number()
      .int()
      .min(15, 'Run at most every 15 minutes')
      .max(7 * 24 * 60, 'Run at least once a week'),
  }),
  z.object({ kind: z.literal('daily'), time: z.string().regex(TIME, 'Use a time such as 08:30') }),
  z.object({
    kind: z.literal('weekly'),
    days: z
      .array(z.number().int().min(0).max(6))
      .min(1, 'Choose at least one day')
      .max(7)
      .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
    time: z.string().regex(TIME, 'Use a time such as 08:30'),
  }),
]);

/** What happened the last time a schedule came due. */
export type ScheduleOutcome =
  | 'started'
  | 'skipped_overlap'
  | 'skipped_agent_off'
  | 'failed_to_start';

export interface ScheduleDto {
  id: string;
  agentId: string;
  agentName: string;
  projectId: string | null;
  projectName: string | null;
  title: string;
  objective: string;
  cadence: Cadence;
  enabled: boolean;
  /** Null while paused. */
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastTaskId: string | null;
  lastOutcome: ScheduleOutcome | null;
  /** Why the last run did not start, in plain words. */
  lastMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export const createScheduleInput = z.object({
  agentId: z.string().min(1).max(100),
  projectId: z.string().min(1).max(100).nullable().optional(),
  title: z.string().trim().min(1, 'Give the schedule a name').max(120),
  objective: z.string().trim().min(1, 'Describe what the agent should do each time').max(20_000),
  cadence: cadenceSchema,
  enabled: z.boolean().default(true),
});
export type CreateScheduleInput = z.input<typeof createScheduleInput>;

export const updateScheduleInput = z.object({
  projectId: z.string().min(1).max(100).nullable().optional(),
  title: z.string().trim().min(1).max(120).optional(),
  objective: z.string().trim().min(1).max(20_000).optional(),
  cadence: cadenceSchema.optional(),
  enabled: z.boolean().optional(),
});
export type UpdateScheduleInput = z.input<typeof updateScheduleInput>;

/** How long a request for approval from an unattended run waits before it expires. */
export const UNATTENDED_APPROVAL_HOURS = 24;

const DAY_NAMES = [
  'Sundays',
  'Mondays',
  'Tuesdays',
  'Wednesdays',
  'Thursdays',
  'Fridays',
  'Saturdays',
];

function joinNames(names: string[]): string {
  if (names.length <= 1) {
    return names.join('');
  }
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** "Every day at 08:30", "Mondays and Thursdays at 09:00", "Every 2 hours". */
export function describeCadence(cadence: Cadence): string {
  switch (cadence.kind) {
    case 'interval': {
      const { minutes } = cadence;
      if (minutes % 1440 === 0) {
        return minutes === 1440 ? 'Every 24 hours' : `Every ${minutes / 1440} days`;
      }
      if (minutes % 60 === 0) {
        return minutes === 60 ? 'Every hour' : `Every ${minutes / 60} hours`;
      }
      return `Every ${minutes} minutes`;
    }
    case 'daily':
      return `Every day at ${cadence.time}`;
    case 'weekly': {
      if (cadence.days.length === 7) {
        return `Every day at ${cadence.time}`;
      }
      const weekdays = [1, 2, 3, 4, 5];
      if (cadence.days.length === 5 && weekdays.every((day) => cadence.days.includes(day))) {
        return `Weekdays at ${cadence.time}`;
      }
      return `${joinNames(cadence.days.map((day) => DAY_NAMES[day] ?? ''))} at ${cadence.time}`;
    }
  }
}

/**
 * The first time after `from` that the cadence comes due, in local time.
 * Intervals count from `from`; daily and weekly runs fall on the given time.
 */
export function nextRun(cadence: Cadence, from: Date): Date {
  if (cadence.kind === 'interval') {
    return new Date(from.getTime() + cadence.minutes * 60_000);
  }
  const [hours, minutes] = cadence.time.split(':').map(Number) as [number, number];
  const days = cadence.kind === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : cadence.days;
  for (let offset = 0; offset <= 7; offset += 1) {
    const candidate = new Date(
      from.getFullYear(),
      from.getMonth(),
      from.getDate() + offset,
      hours,
      minutes,
      0,
      0,
    );
    if (candidate > from && days.includes(candidate.getDay())) {
      return candidate;
    }
  }
  // Unreachable for a valid cadence: some listed day falls within eight days.
  return new Date(from.getTime() + 7 * 24 * 60 * 60_000);
}
