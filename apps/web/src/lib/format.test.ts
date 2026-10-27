import { describe, expect, it } from 'vitest';
import {
  elapsedMs,
  formatBytes,
  formatCompact,
  formatContext,
  formatCount,
  formatDuration,
  formatUpcoming,
  formatWhen,
  plural,
  usageSourceLabel,
} from './format.ts';

describe('formatting', () => {
  it('formats counts in en-GB with grouping', () => {
    expect(formatCount(1284)).toBe('1,284');
    expect(formatCount(null)).toBe('—');
    expect(formatCompact(9999)).toBe('9,999');
    expect(formatCompact(1_250_000)).toBe('1.3M');
    expect(formatCompact(12_500)).toBe('12.5K');
    expect(formatCompact(250_000)).toBe('250K');
    expect(formatCompact(20_000)).toBe('20K');
  });

  it('formats durations', () => {
    expect(formatDuration(450)).toBe('450 ms');
    expect(formatDuration(2400)).toBe('2.4 s');
    expect(formatDuration(42_000)).toBe('42 s');
    expect(formatDuration(125_000)).toBe('2 min 5 s');
  });

  it('describes recent times relative to today', () => {
    const now = new Date(2026, 9, 26, 21, 0);
    expect(formatWhen(new Date(2026, 9, 26, 14, 5).toISOString(), now)).toBe('14:05');
    expect(formatWhen(new Date(2026, 9, 25, 9, 0).toISOString(), now)).toBe('Yesterday');
    expect(formatWhen(new Date(2026, 9, 3, 9, 0).toISOString(), now)).toBe('3 Oct');
  });

  it('formats file sizes in powers of 1,024', () => {
    expect(formatBytes(820)).toBe('820 bytes');
    expect(formatBytes(14_540)).toBe('14.2 KB');
    expect(formatBytes(3_250_586)).toBe('3.1 MB');
  });

  it('describes times still to come relative to today', () => {
    const now = new Date(2026, 9, 26, 21, 0);
    expect(formatUpcoming(new Date(2026, 9, 26, 23, 30).toISOString(), now)).toBe('today at 23:30');
    expect(formatUpcoming(new Date(2026, 9, 27, 8, 0).toISOString(), now)).toBe(
      'tomorrow at 08:00',
    );
    expect(formatUpcoming(new Date(2026, 9, 29, 9, 0).toISOString(), now)).toBe(
      'Thu 29 Oct, 09:00',
    );
  });

  it('formats context windows the way models are described', () => {
    expect(formatContext(8192)).toBe('8K');
    expect(formatContext(32_768)).toBe('32K');
    expect(formatContext(131_072)).toBe('128K');
    expect(formatContext(200_000)).toBe('200K');
    expect(formatContext(1_048_576)).toBe('1M');
    expect(formatContext(2_000_000)).toBe('2M');
    expect(formatContext(512)).toBe('512');
    expect(formatContext(null)).toBe('—');
  });

  it('names who produced a token count', () => {
    expect(usageSourceLabel('provider', 'FreeLLMAPI')).toBe('Reported by FreeLLMAPI');
    expect(usageSourceLabel('provider_estimate', 'FreeLLMAPI')).toBe('Estimated by FreeLLMAPI');
    expect(usageSourceLabel('provider_estimate')).toBe('Estimated by the gateway');
    expect(usageSourceLabel('local_estimate', 'FreeLLMAPI')).toBe('Estimated by Clockwork');
  });

  it('pluralises counts', () => {
    expect(plural(1, 'call')).toBe('1 call');
    expect(plural(2, 'call')).toBe('2 calls');
    expect(plural(1200, 'call')).toBe('1,200 calls');
  });

  it('measures elapsed time defensively', () => {
    expect(elapsedMs('2026-10-26T00:00:00.000Z', '2026-10-26T00:00:02.400Z')).toBe(2400);
    expect(elapsedMs(null, '2026-10-26T00:00:00.000Z')).toBeNull();
    expect(elapsedMs('2026-10-26T00:00:02.000Z', '2026-10-26T00:00:00.000Z')).toBeNull();
  });
});
