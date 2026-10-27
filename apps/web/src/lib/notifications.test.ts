import { describe, expect, it } from 'vitest';
import { notificationPermission, taskEnding } from './notifications.ts';

describe('taskEnding', () => {
  it('reports a task that has just finished or failed', () => {
    expect(taskEnding('running', 'completed')).toBe('completed');
    expect(taskEnding('running', 'failed')).toBe('failed');
    expect(taskEnding('waiting_approval', 'failed')).toBe('failed');
  });

  it('ignores tasks seen for the first time, repeats and other changes', () => {
    expect(taskEnding(undefined, 'completed')).toBeNull();
    expect(taskEnding('completed', 'completed')).toBeNull();
    expect(taskEnding('queued', 'running')).toBeNull();
    expect(taskEnding('running', 'cancelled')).toBeNull();
  });
});

describe('notificationPermission', () => {
  it('reports unsupported where there is no Notification API', () => {
    expect(notificationPermission()).toBe('unsupported');
  });
});
