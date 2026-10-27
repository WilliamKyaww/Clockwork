import { describe, expect, it } from 'vitest';
import { type Cadence, cadenceSchema, describeCadence, nextRun } from './schedules.ts';

// Local times, so the tests hold in any time zone. 27 October 2026 is a Tuesday.
const tuesdayMorning = new Date(2026, 9, 27, 7, 0);

describe('nextRun', () => {
  it('counts intervals from the given moment', () => {
    expect(nextRun({ kind: 'interval', minutes: 90 }, tuesdayMorning)).toEqual(
      new Date(2026, 9, 27, 8, 30),
    );
  });

  it('runs daily schedules later today, or tomorrow once the time has passed', () => {
    const daily: Cadence = { kind: 'daily', time: '08:30' };
    expect(nextRun(daily, tuesdayMorning)).toEqual(new Date(2026, 9, 27, 8, 30));
    expect(nextRun(daily, new Date(2026, 9, 27, 8, 30))).toEqual(new Date(2026, 9, 28, 8, 30));
    expect(nextRun(daily, new Date(2026, 9, 27, 23, 59))).toEqual(new Date(2026, 9, 28, 8, 30));
  });

  it('runs weekly schedules on the next listed day, wrapping into next week', () => {
    const mondaysAndThursdays: Cadence = { kind: 'weekly', days: [1, 4], time: '09:00' };
    expect(nextRun(mondaysAndThursdays, tuesdayMorning)).toEqual(new Date(2026, 9, 29, 9, 0));
    expect(nextRun(mondaysAndThursdays, new Date(2026, 9, 29, 10, 0))).toEqual(
      new Date(2026, 10, 2, 9, 0),
    );
    const tuesdays: Cadence = { kind: 'weekly', days: [2], time: '06:00' };
    expect(nextRun(tuesdays, tuesdayMorning)).toEqual(new Date(2026, 10, 3, 6, 0));
  });

  it('crosses month and year ends', () => {
    expect(nextRun({ kind: 'daily', time: '00:15' }, new Date(2026, 11, 31, 23, 0))).toEqual(
      new Date(2027, 0, 1, 0, 15),
    );
  });
});

describe('describeCadence', () => {
  it('reads like a timetable', () => {
    expect(describeCadence({ kind: 'interval', minutes: 15 })).toBe('Every 15 minutes');
    expect(describeCadence({ kind: 'interval', minutes: 60 })).toBe('Every hour');
    expect(describeCadence({ kind: 'interval', minutes: 180 })).toBe('Every 3 hours');
    expect(describeCadence({ kind: 'interval', minutes: 2880 })).toBe('Every 2 days');
    expect(describeCadence({ kind: 'daily', time: '08:30' })).toBe('Every day at 08:30');
    expect(describeCadence({ kind: 'weekly', days: [1, 4], time: '09:00' })).toBe(
      'Mondays and Thursdays at 09:00',
    );
    expect(describeCadence({ kind: 'weekly', days: [1, 2, 3, 4, 5], time: '07:45' })).toBe(
      'Weekdays at 07:45',
    );
    expect(describeCadence({ kind: 'weekly', days: [0, 3, 6], time: '12:00' })).toBe(
      'Sundays, Wednesdays and Saturdays at 12:00',
    );
  });
});

describe('cadenceSchema', () => {
  it('refuses timetables that are too frequent or malformed', () => {
    expect(cadenceSchema.safeParse({ kind: 'interval', minutes: 10 }).success).toBe(false);
    expect(cadenceSchema.safeParse({ kind: 'daily', time: '24:00' }).success).toBe(false);
    expect(cadenceSchema.safeParse({ kind: 'daily', time: '8:30' }).success).toBe(false);
    expect(cadenceSchema.safeParse({ kind: 'weekly', days: [], time: '08:00' }).success).toBe(
      false,
    );
    expect(cadenceSchema.safeParse({ kind: 'weekly', days: [7], time: '08:00' }).success).toBe(
      false,
    );
  });

  it('tidies the days of a weekly timetable', () => {
    expect(cadenceSchema.parse({ kind: 'weekly', days: [4, 1, 4], time: '08:00' })).toEqual({
      kind: 'weekly',
      days: [1, 4],
      time: '08:00',
    });
  });
});
