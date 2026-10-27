import type {
  EffectiveDecision,
  TaskDto,
  TaskEventDto,
  TaskPhase,
  TaskStatus,
  ToolCallDto,
  ToolCallStatus,
} from '@clockwork/shared';
import type { StationState } from '../components/Signage.tsx';

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  queued: 'Queued',
  running: 'Running',
  waiting_approval: 'Waiting for you',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Stopped',
};

const TASK_STATIONS: Record<TaskStatus, StationState> = {
  queued: 'pending',
  running: 'current',
  waiting_approval: 'hold',
  completed: 'passed',
  failed: 'failed',
  cancelled: 'stopped',
};

export function taskStation(status: TaskStatus): StationState {
  return TASK_STATIONS[status];
}

export function isActive(task: Pick<TaskDto, 'status'>): boolean {
  return (
    task.status === 'queued' || task.status === 'running' || task.status === 'waiting_approval'
  );
}

export const PHASE_LABELS: Record<Exclude<TaskPhase, null>, string> = {
  thinking: 'Thinking',
  reading: 'Reading files',
  fetching: 'Visiting a page',
  writing: 'Writing files',
};

/** One line on what a task is doing now, from recorded state only. */
export function taskNow(task: TaskDto): string {
  if (task.status === 'running') {
    return task.phase ? PHASE_LABELS[task.phase] : 'Running';
  }
  if (task.status === 'waiting_approval') {
    return task.pendingApprovals === 1
      ? 'Waiting for your approval'
      : `Waiting for ${task.pendingApprovals} approvals`;
  }
  return TASK_STATUS_LABELS[task.status];
}

export const TOOL_LABELS: Record<string, string> = {
  list_files: 'List files',
  read_file: 'Read a file',
  write_file: 'Write a file',
  fetch_url: 'Visit a page',
  search_memory: 'Search memory',
  propose_memory: 'Propose a memory',
};

export function toolLabel(name: string): string {
  return TOOL_LABELS[name] ?? name;
}

export const TOOL_STATUS_LABELS: Record<ToolCallStatus, string> = {
  pending: 'Not started',
  awaiting_approval: 'Waiting for you',
  approved: 'Approved',
  denied: 'Not done',
  running: 'Running',
  succeeded: 'Done',
  failed: 'Failed',
  interrupted: 'Interrupted',
};

const TOOL_STATIONS: Record<ToolCallStatus, StationState> = {
  pending: 'pending',
  awaiting_approval: 'hold',
  approved: 'current',
  denied: 'stopped',
  running: 'current',
  succeeded: 'passed',
  failed: 'failed',
  interrupted: 'stopped',
};

export function toolStation(status: ToolCallStatus): StationState {
  return TOOL_STATIONS[status];
}

export const DECISION_LABELS: Record<EffectiveDecision, string> = {
  allow: 'Allowed',
  ask: 'Asks first',
  deny: 'Never',
  human_only: 'Handed to you',
};

export const DECISION_STATIONS: Record<EffectiveDecision, StationState> = {
  allow: 'passed',
  ask: 'hold',
  deny: 'stopped',
  human_only: 'stopped',
};

/** A step in a task's run line: either one recorded event, or one action with all its events. */
export type TimelineStep =
  | {
      kind: 'event';
      key: string;
      event: TaskEventDto;
      station: StationState;
      /** Shown even at sparse density. */
      milestone: boolean;
    }
  | {
      kind: 'action';
      key: string;
      call: ToolCallDto;
      events: TaskEventDto[];
      /** The action's own title as the tool described it, e.g. "Create notes/plan.md". */
      title: string;
      station: StationState;
      milestone: boolean;
      at: string;
    };

const STATUS_STATIONS: Record<string, StationState> = {
  queued: 'pending',
  running: 'passed',
  waiting_approval: 'hold',
  completed: 'passed',
  failed: 'failed',
  cancelled: 'stopped',
};

function eventStation(event: TaskEventDto): StationState {
  switch (event.type) {
    case 'status': {
      const status = typeof event.data?.status === 'string' ? event.data.status : '';
      return STATUS_STATIONS[status] ?? 'passed';
    }
    case 'error':
      return 'failed';
    case 'note':
      return 'pending';
    default:
      return 'passed';
  }
}

function toolCallIdOf(event: TaskEventDto): string | null {
  const id = event.data?.toolCallId;
  return typeof id === 'string' ? id : null;
}

/**
 * Groups a task's events into run-line steps. Everything about one tool call
 * (the permission decision, an approval, the result) becomes one step, so the
 * line reads as a sequence of actions rather than a log.
 */
export function buildTimeline(
  events: readonly TaskEventDto[],
  toolCalls: readonly ToolCallDto[],
): TimelineStep[] {
  const calls = new Map(toolCalls.map((call) => [call.id, call]));
  const steps: TimelineStep[] = [];
  const actions = new Map<string, Extract<TimelineStep, { kind: 'action' }>>();

  for (const event of events) {
    const callId = toolCallIdOf(event);
    const call = callId ? calls.get(callId) : undefined;
    if (callId && call) {
      let step = actions.get(callId);
      if (!step) {
        step = {
          kind: 'action',
          key: `call-${callId}`,
          call,
          events: [],
          title: toolLabel(call.toolName),
          station: toolStation(call.status),
          milestone: false,
          at: event.createdAt,
        };
        actions.set(callId, step);
        steps.push(step);
      }
      step.events.push(event);
      if (typeof event.data?.title === 'string') {
        step.title = event.data.title;
      }
      if (event.type === 'approval_requested' || event.type === 'approval_decided') {
        step.milestone = true;
      }
      continue;
    }
    steps.push({
      kind: 'event',
      key: `event-${event.seq}`,
      event,
      station: eventStation(event),
      milestone: event.type === 'status' || event.type === 'error',
    });
  }
  return steps;
}

/** The permission decision recorded for an action, if any. */
export function permissionOf(
  step: Extract<TimelineStep, { kind: 'action' }>,
): TaskEventDto | undefined {
  return step.events.find((event) => event.type === 'permission');
}

export interface ModelCallFacts {
  model: string | null;
  provider: string | null;
  routedVia: string | null;
  latencyMs: number | null;
  tokens: number | null;
  source: string | null;
}

/** Reads the figures a `model_call` event carries. */
export function modelCallFacts(event: TaskEventDto): ModelCallFacts {
  const data = event.data ?? {};
  const usage = (data.usage ?? null) as { totalTokens?: number | null; source?: string } | null;
  const text = (value: unknown) => (typeof value === 'string' ? value : null);
  return {
    model: text(data.model),
    provider: text(data.provider),
    routedVia: text(data.routedVia),
    latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : null,
    tokens: typeof usage?.totalTokens === 'number' ? usage.totalTokens : null,
    source: usage?.source ?? null,
  };
}
