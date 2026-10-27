import { z } from 'zod';
import type { ActionCategory, Decision, RiskLevel } from './permissions.ts';

export const TASK_STATUSES = [
  'queued',
  'running',
  'waiting_approval',
  'completed',
  'failed',
  'cancelled',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TERMINAL_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set([
  'completed',
  'failed',
  'cancelled',
]);

/** What a running task is doing right now. Set only from real events. */
export type TaskPhase = 'thinking' | 'reading' | 'fetching' | 'writing' | null;

export interface TaskSource {
  url: string;
  title: string | null;
}

export interface TaskResult {
  summary: string;
  sources: TaskSource[];
  files: string[];
}

export interface TaskError {
  code: string;
  message: string;
  /** Plain statement of what was left undone. */
  unfinished: string | null;
}

export interface TaskDto {
  id: string;
  agentId: string | null;
  agentName: string;
  projectId: string | null;
  title: string;
  objective: string;
  status: TaskStatus;
  phase: TaskPhase;
  providerId: string | null;
  modelId: string | null;
  modelCalls: number;
  totalTokens: number;
  activeMs: number;
  limits: { maxModelCalls: number; maxTotalTokens: number; maxWallTimeMinutes: number };
  taint: { untrustedInput: boolean; privateData: boolean };
  /** `unattended`: started by a schedule, with nobody watching; anything risky waits for approval. */
  runMode: 'attended' | 'unattended';
  /** The schedule that started this task, if any. */
  scheduleId: string | null;
  cancelRequested: boolean;
  result: TaskResult | null;
  error: TaskError | null;
  pendingApprovals: number;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export type TaskEventType =
  | 'status'
  | 'model_call'
  | 'assistant_message'
  | 'tool_call'
  | 'permission'
  | 'approval_requested'
  | 'approval_decided'
  | 'tool_result'
  | 'error'
  | 'note';

export interface TaskEventDto {
  taskId: string;
  seq: number;
  type: TaskEventType;
  summary: string;
  data: Record<string, unknown> | null;
  createdAt: string;
}

export type ToolCallStatus =
  | 'pending'
  | 'awaiting_approval'
  | 'approved'
  | 'denied'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'interrupted';

export interface ToolCallDto {
  id: string;
  taskId: string;
  toolName: string;
  argumentsJson: string;
  category: ActionCategory | null;
  resources: string[];
  purpose: string | null;
  status: ToolCallStatus;
  decision: Decision | null;
  decisionReason: string | null;
  /** What the tool returned to the model, truncated for display. */
  result: string | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface TaskDetailDto extends TaskDto {
  events: TaskEventDto[];
  toolCalls: ToolCallDto[];
}

export const createTaskInput = z.object({
  agentId: z.string().min(1).max(100),
  objective: z.string().trim().min(1, 'Describe what the agent should do').max(20_000),
  title: z.string().trim().min(1).max(120).optional(),
  projectId: z.string().min(1).max(100).nullable().optional(),
  providerId: z.string().min(1).max(100).optional(),
  modelId: z.string().min(1).max(200).optional(),
});
export type CreateTaskInput = z.input<typeof createTaskInput>;

export type ApprovalStatus = 'pending' | 'approved' | 'denied' | 'expired' | 'cancelled';
export type ApprovalChoice =
  | 'approve_once'
  | 'approve_task'
  | 'approve_scope'
  | 'deny'
  | 'cancel_task';

export interface ApprovalScopeOption {
  /** e.g. "files under docs/" or "pages on example.com". */
  description: string;
  pathPrefix: string | null;
  domain: string | null;
}

export interface ApprovalDto {
  id: string;
  taskId: string;
  taskTitle: string;
  agentId: string | null;
  agentName: string;
  toolCallId: string;
  toolName: string;
  category: ActionCategory;
  risk: RiskLevel;
  /** The proposed action, e.g. "Change docs/notes.md". */
  title: string;
  /** Why the policy asked, in plain language. */
  reason: string;
  /** The agent's own stated purpose — unverified. */
  purpose: string | null;
  resources: string[];
  operation: {
    summary: string;
    arguments: string;
    preview: {
      kind: 'diff' | 'text' | 'url' | 'query';
      content: string;
      truncated: boolean;
    } | null;
  };
  sideEffects: string;
  choices: {
    task: ApprovalScopeOption | null;
    scope: ApprovalScopeOption | null;
  };
  status: ApprovalStatus;
  decision: ApprovalChoice | null;
  note: string | null;
  /** Requested by a scheduled run with nobody watching. */
  unattended: boolean;
  createdAt: string;
  decidedAt: string | null;
  /** When an unattended request lapses if nobody decides; null for attended runs. */
  expiresAt: string | null;
}

export const decideApprovalInput = z.object({
  choice: z.enum(['approve_once', 'approve_task', 'approve_scope', 'deny', 'cancel_task']),
  note: z.string().trim().max(1000).optional(),
});
export type DecideApprovalInput = z.input<typeof decideApprovalInput>;

export interface WorkerStatusDto {
  paused: boolean;
  running: number;
  queued: number;
  concurrency: number;
}

export interface AuditEntryDto {
  id: number;
  at: string;
  /** `user`, `system`, or `agent:<id>`. */
  actor: string;
  action: string;
  subjectType: string | null;
  subjectId: string | null;
  details: Record<string, unknown> | null;
}
