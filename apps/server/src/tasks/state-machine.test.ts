import { TASK_STATUSES, type TaskStatus } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import {
  assertTransition,
  canTransition,
  InvalidTransitionError,
  isTerminal,
} from './state-machine.ts';

describe('task state machine', () => {
  it.each<[TaskStatus, TaskStatus]>([
    ['queued', 'running'],
    ['queued', 'cancelled'],
    ['running', 'waiting_approval'],
    ['running', 'completed'],
    ['running', 'failed'],
    ['running', 'cancelled'],
    ['running', 'queued'],
    ['waiting_approval', 'queued'],
    ['waiting_approval', 'cancelled'],
    ['failed', 'queued'],
  ])('allows %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
    expect(() => assertTransition(from, to)).not.toThrow();
  });

  it.each<[TaskStatus, TaskStatus]>([
    ['queued', 'completed'],
    ['queued', 'waiting_approval'],
    ['completed', 'queued'],
    ['completed', 'running'],
    ['cancelled', 'queued'],
    ['waiting_approval', 'running'],
    ['failed', 'completed'],
  ])('refuses %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
    expect(() => assertTransition(from, to)).toThrow(InvalidTransitionError);
  });

  it('treats only completed and cancelled as terminal', () => {
    expect(TASK_STATUSES.filter(isTerminal)).toEqual(['completed', 'cancelled']);
  });
});
