import type { TaskDto, TaskEventDto, ToolCallDto } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { buildTimeline, modelCallFacts, permissionOf, taskNow } from './tasks.ts';

function event(
  seq: number,
  type: TaskEventDto['type'],
  summary: string,
  data: Record<string, unknown> | null = null,
): TaskEventDto {
  return { taskId: 'tsk_1', seq, type, summary, data, createdAt: `2026-10-27T10:00:0${seq}.000Z` };
}

const call: ToolCallDto = {
  id: 'tc_1',
  taskId: 'tsk_1',
  toolName: 'write_file',
  argumentsJson: '{}',
  category: 'workspace.create',
  resources: ['notes/plan.md'],
  purpose: 'Save the plan',
  status: 'succeeded',
  decision: 'ask',
  decisionReason: 'The owner approved this action.',
  result: 'Created notes/plan.md (7 bytes).',
  error: null,
  createdAt: '2026-10-27T10:00:02.000Z',
  finishedAt: '2026-10-27T10:00:06.000Z',
};

describe('buildTimeline', () => {
  it('folds everything about one action into a single step, in order', () => {
    const steps = buildTimeline(
      [
        event(1, 'status', 'Started', { status: 'running' }),
        event(2, 'model_call', 'mock-echo replied and asked for one action'),
        event(3, 'permission', 'Needs approval: Create notes/plan.md', {
          toolCallId: 'tc_1',
          title: 'Create notes/plan.md',
          decision: 'ask',
        }),
        event(4, 'approval_requested', 'Asked you to approve: Create notes/plan.md', {
          toolCallId: 'tc_1',
        }),
        event(5, 'approval_decided', 'You approved: Create notes/plan.md', {
          toolCallId: 'tc_1',
          choice: 'approve_once',
        }),
        event(6, 'tool_result', 'Done: Create notes/plan.md', {
          toolCallId: 'tc_1',
          status: 'succeeded',
        }),
        event(7, 'status', 'Completed', { status: 'completed' }),
      ],
      [call],
    );

    expect(steps.map((step) => step.key)).toEqual(['event-1', 'event-2', 'call-tc_1', 'event-7']);
    const action = steps[2];
    expect(action?.kind).toBe('action');
    if (action?.kind === 'action') {
      expect(action.title).toBe('Create notes/plan.md');
      expect(action.events).toHaveLength(4);
      expect(action.station).toBe('passed');
      expect(action.milestone).toBe(true);
      expect(permissionOf(action)?.data?.decision).toBe('ask');
    }
    expect(steps.filter((step) => step.milestone).map((step) => step.key)).toEqual([
      'event-1',
      'call-tc_1',
      'event-7',
    ]);
  });

  it('marks failures and stops by shape, not only colour', () => {
    const steps = buildTimeline(
      [
        event(1, 'status', 'Failed: The model request failed.', { status: 'failed' }),
        event(2, 'status', 'Cancelled', { status: 'cancelled' }),
        event(3, 'note', 'Resumed after Clockwork restarted.'),
      ],
      [],
    );
    expect(steps.map((step) => step.station)).toEqual(['failed', 'stopped', 'pending']);
  });

  it('keeps events for unknown tool calls as plain steps', () => {
    const steps = buildTimeline(
      [event(1, 'permission', 'Blocked: Read .env', { toolCallId: 'tc_missing' })],
      [],
    );
    expect(steps[0]?.kind).toBe('event');
  });
});

describe('taskNow and modelCallFacts', () => {
  it('describes what a task is doing from recorded state', () => {
    const base = { status: 'running', phase: 'reading', pendingApprovals: 0 } as TaskDto;
    expect(taskNow(base)).toBe('Reading files');
    expect(taskNow({ ...base, status: 'waiting_approval', pendingApprovals: 2 })).toBe(
      'Waiting for 2 approvals',
    );
    expect(taskNow({ ...base, status: 'cancelled' })).toBe('Stopped');
  });

  it('reads model call figures without inventing missing ones', () => {
    const facts = modelCallFacts(
      event(1, 'model_call', 'replied', {
        model: 'auto',
        provider: 'FreeLLMAPI',
        routedVia: 'google/gemini-2.5-flash',
        latencyMs: 812,
        usage: { totalTokens: 1200, source: 'provider_estimate' },
      }),
    );
    expect(facts).toEqual({
      model: 'auto',
      provider: 'FreeLLMAPI',
      routedVia: 'google/gemini-2.5-flash',
      latencyMs: 812,
      tokens: 1200,
      source: 'provider_estimate',
    });
    expect(modelCallFacts(event(2, 'model_call', 'replied')).tokens).toBeNull();
  });
});
