/**
 * Where a token count came from. Clockwork never presents an estimate as a
 * provider-reported figure.
 * - `provider`: reported by the provider in the response.
 * - `provider_estimate`: reported by the provider but flagged as an estimate
 *   (FreeLLMAPI sets `usage.estimated: true` when the upstream sent none).
 * - `local_estimate`: estimated by Clockwork because no usage was reported.
 */
export type UsageSource = 'provider' | 'provider_estimate' | 'local_estimate';

export const USAGE_SOURCE_LABELS: Record<UsageSource, string> = {
  provider: 'Reported by the provider',
  provider_estimate: 'Estimated by the gateway',
  local_estimate: 'Estimated by Clockwork',
};

export interface UsageDto {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  source: UsageSource;
}

export type UsageOutcome = 'success' | 'error' | 'cancelled';

export interface UsageRecordDto {
  id: string;
  createdAt: string;
  providerId: string;
  providerName: string;
  modelRequested: string;
  modelServed: string | null;
  conversationId: string | null;
  taskId: string | null;
  agentId: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  source: UsageSource;
  /** `null` means the provider does not report cost and no price is configured. */
  costUsd: number | null;
  latencyMs: number | null;
  outcome: UsageOutcome;
}

export interface UsageBreakdownRow {
  key: string;
  label: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  /** Calls whose token counts were estimated rather than reported. */
  estimatedCalls: number;
}

export interface UsageSummaryDto {
  periodDays: number;
  totals: {
    calls: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCalls: number;
    failedCalls: number;
  };
  byProvider: UsageBreakdownRow[];
  byModel: UsageBreakdownRow[];
  byServedModel: UsageBreakdownRow[];
  byAgent: UsageBreakdownRow[];
  /** Agent tasks with the most tokens in the period; `key` is the task ID. */
  byTask: UsageBreakdownRow[];
  byDay: { day: string; totalTokens: number; calls: number }[];
  recent: UsageRecordDto[];
}
