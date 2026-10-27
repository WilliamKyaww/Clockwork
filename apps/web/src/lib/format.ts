import type { UsageSource } from '@clockwork/shared';

const integer = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

/**
 * Who produced a token count, naming the estimator so "provider" never means
 * two things: reported by the provider, estimated by the provider's gateway,
 * or estimated by Clockwork.
 */
export function usageSourceLabel(source: UsageSource, providerName?: string | null): string {
  switch (source) {
    case 'provider':
      return providerName ? `Reported by ${providerName}` : 'Reported by the provider';
    case 'provider_estimate':
      return providerName ? `Estimated by ${providerName}` : 'Estimated by the gateway';
    case 'local_estimate':
      return 'Estimated by Clockwork';
  }
}

export function formatCount(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : integer.format(value);
}

/**
 * Large counts as 12.5K or 1.3M. Formatted by hand rather than with Intl's
 * compact notation, whose casing differs between browsers and ICU versions.
 */
export function formatCompact(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (value < 10_000) {
    return integer.format(value);
  }
  const [scaled, unit] = value >= 1_000_000 ? [value / 1_000_000, 'M'] : [value / 1000, 'K'];
  return `${scaled >= 100 ? Math.round(scaled) : scaled.toFixed(1).replace(/\.0$/, '')}${unit}`;
}

function trimDecimal(value: number): string {
  return value >= 100 || Number.isInteger(value)
    ? String(Math.round(value))
    : value.toFixed(1).replace(/\.0$/, '');
}

/** Context windows as people quote them: 8K, 128K, 1M (binary units when the size is a power-of-two multiple). */
export function formatContext(tokens: number | null | undefined): string {
  if (tokens === null || tokens === undefined) {
    return '—';
  }
  if (tokens >= 1_000_000) {
    return `${trimDecimal(tokens % 1_048_576 === 0 ? tokens / 1_048_576 : tokens / 1_000_000)}M`;
  }
  if (tokens >= 1000) {
    return `${trimDecimal(tokens % 1024 === 0 ? tokens / 1024 : tokens / 1000)}K`;
  }
  return String(tokens);
}

/** "1 call", "2 calls". */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || ms < 0) {
    return '—';
  }
  if (ms < 1000) {
    return `${Math.round(ms)} ms`;
  }
  const seconds = ms / 1000;
  if (seconds < 60) {
    return `${seconds.toFixed(seconds < 10 ? 1 : 0)} s`;
  }
  const minutes = Math.floor(seconds / 60);
  return `${minutes} min ${Math.round(seconds % 60)} s`;
}

const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayMonth = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const full = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** "14:05" today, "Yesterday", or "3 Oct" — for lists. */
export function formatWhen(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (date >= startOfToday) {
    return time.format(date);
  }
  const startOfYesterday = new Date(startOfToday.getTime() - 86_400_000);
  if (date >= startOfYesterday) {
    return 'Yesterday';
  }
  return dayMonth.format(date);
}

const dayTime = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** A time still to come: "today at 08:00", "tomorrow at 08:00", or "Thu 29 Oct, 09:00". */
export function formatUpcoming(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  // Rounded, because a day across a clock change is 23 or 25 hours long.
  const days = Math.round((startOfDay.getTime() - startOfToday.getTime()) / 86_400_000);
  if (days === 0) {
    return `today at ${time.format(date)}`;
  }
  if (days === 1) {
    return `tomorrow at ${time.format(date)}`;
  }
  return dayTime.format(date);
}

const oneDecimal = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });

/** A file size: "820 bytes", "14.2 KB", "3.1 MB" (powers of 1,024). */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${integer.format(bytes)} bytes`;
  }
  if (bytes < 1024 * 1024) {
    return `${oneDecimal.format(bytes / 1024)} KB`;
  }
  return `${oneDecimal.format(bytes / (1024 * 1024))} MB`;
}

export function formatDateTime(iso: string | null | undefined): string {
  return iso ? full.format(new Date(iso)) : '—';
}

/** The time between two ISO timestamps in milliseconds, or null. */
export function elapsedMs(
  from: string | null | undefined,
  to: string | null | undefined,
): number | null {
  if (!from || !to) {
    return null;
  }
  const value = new Date(to).getTime() - new Date(from).getTime();
  return Number.isFinite(value) && value >= 0 ? value : null;
}
