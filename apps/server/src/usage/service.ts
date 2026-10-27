import type {
  UsageBreakdownRow,
  UsageOutcome,
  UsageRecordDto,
  UsageSource,
  UsageSummaryDto,
} from '@clockwork/shared';
import type { Database } from '../db/database.ts';
import { newId } from '../lib/ids.ts';
import { nowIso } from '../lib/time.ts';
import type { UsageReport } from '../providers/types.ts';

export interface RecordUsageInput {
  providerId: string;
  providerName: string;
  modelRequested: string;
  modelServed: string | null;
  conversationId?: string | null;
  taskId?: string | null;
  agentId?: string | null;
  usage: UsageReport | null;
  latencyMs: number | null;
  outcome: UsageOutcome;
  requestId: string | null;
}

interface UsageRow {
  id: string;
  created_at: string;
  provider_id: string;
  provider_name: string;
  model_requested: string;
  model_served: string | null;
  conversation_id: string | null;
  task_id: string | null;
  agent_id: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
  source: UsageSource;
  cost_usd: number | null;
  latency_ms: number | null;
  outcome: UsageOutcome;
}

interface BreakdownRow {
  key: string | null;
  label: string | null;
  calls: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  estimated_calls: number;
}

const AGGREGATES = `count(*) AS calls,
  coalesce(sum(input_tokens), 0) AS input_tokens,
  coalesce(sum(output_tokens), 0) AS output_tokens,
  coalesce(sum(total_tokens), 0) AS total_tokens,
  coalesce(sum(CASE WHEN source <> 'provider' AND total_tokens IS NOT NULL THEN 1 ELSE 0 END), 0)
    AS estimated_calls`;

function toBreakdown(row: BreakdownRow): UsageBreakdownRow {
  return {
    key: row.key ?? 'unknown',
    label: row.label ?? row.key ?? 'Unknown',
    calls: row.calls,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    totalTokens: row.total_tokens,
    estimatedCalls: row.estimated_calls,
  };
}

function toRecordDto(row: UsageRow): UsageRecordDto {
  return {
    id: row.id,
    createdAt: row.created_at,
    providerId: row.provider_id,
    providerName: row.provider_name,
    modelRequested: row.model_requested,
    modelServed: row.model_served,
    conversationId: row.conversation_id,
    taskId: row.task_id,
    agentId: row.agent_id,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    totalTokens: row.total_tokens,
    source: row.source,
    costUsd: row.cost_usd,
    latencyMs: row.latency_ms,
    outcome: row.outcome,
  };
}

/**
 * Records one row per provider call and aggregates them for the Usage page.
 * Cost stays NULL unless a price is configured — Clockwork never invents it.
 */
export class UsageService {
  private readonly db: Database;
  private readonly agentLabelSql: string;
  private readonly taskLabelSql: string;

  constructor(db: Database) {
    this.db = db;
    const hasTasks =
      db.get("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'tasks'") !== undefined;
    // A deleted agent's name survives on its tasks.
    this.agentLabelSql = hasTasks
      ? `coalesce((SELECT name FROM agents WHERE agents.id = usage_records.agent_id),
           (SELECT agent_name FROM tasks WHERE tasks.id = usage_records.task_id))`
      : 'usage_records.agent_id';
    this.taskLabelSql = hasTasks
      ? '(SELECT title FROM tasks WHERE tasks.id = usage_records.task_id)'
      : 'usage_records.task_id';
  }

  record(input: RecordUsageInput): string {
    const id = newId('use');
    this.db.run(
      `INSERT INTO usage_records (id, created_at, provider_id, provider_name, model_requested, model_served,
         conversation_id, task_id, agent_id, input_tokens, output_tokens, total_tokens, source, cost_usd,
         latency_ms, outcome, request_id)
       VALUES (:id, :createdAt, :providerId, :providerName, :modelRequested, :modelServed, :conversationId,
         :taskId, :agentId, :inputTokens, :outputTokens, :totalTokens, :source, NULL, :latencyMs, :outcome,
         :requestId)`,
      {
        id,
        createdAt: nowIso(),
        providerId: input.providerId,
        providerName: input.providerName,
        modelRequested: input.modelRequested,
        modelServed: input.modelServed,
        conversationId: input.conversationId ?? null,
        taskId: input.taskId ?? null,
        agentId: input.agentId ?? null,
        inputTokens: input.usage?.inputTokens ?? null,
        outputTokens: input.usage?.outputTokens ?? null,
        totalTokens: input.usage?.totalTokens ?? null,
        source: input.usage?.source ?? 'local_estimate',
        latencyMs: input.latencyMs,
        outcome: input.outcome,
        requestId: input.requestId,
      },
    );
    return id;
  }

  private breakdown(
    groupKey: string,
    label: string,
    since: string,
    extraWhere = '',
  ): UsageBreakdownRow[] {
    return this.db
      .all<BreakdownRow>(
        `SELECT ${groupKey} AS key, ${label} AS label, ${AGGREGATES}
         FROM usage_records WHERE created_at >= :since ${extraWhere}
         GROUP BY ${groupKey} ORDER BY total_tokens DESC, calls DESC LIMIT 50`,
        { since },
      )
      .map(toBreakdown);
  }

  summary(periodDays: number): UsageSummaryDto {
    const since = new Date(Date.now() - periodDays * 86_400_000).toISOString();
    const totals = this.db.get<{
      calls: number;
      input_tokens: number;
      output_tokens: number;
      total_tokens: number;
      estimated_calls: number;
      failed_calls: number;
    }>(
      `SELECT ${AGGREGATES}, coalesce(sum(CASE WHEN outcome = 'error' THEN 1 ELSE 0 END), 0) AS failed_calls
       FROM usage_records WHERE created_at >= :since`,
      { since },
    );
    return {
      periodDays,
      totals: {
        calls: totals?.calls ?? 0,
        inputTokens: totals?.input_tokens ?? 0,
        outputTokens: totals?.output_tokens ?? 0,
        totalTokens: totals?.total_tokens ?? 0,
        estimatedCalls: totals?.estimated_calls ?? 0,
        failedCalls: totals?.failed_calls ?? 0,
      },
      byProvider: this.breakdown('provider_id', 'max(provider_name)', since),
      byModel: this.breakdown(
        "provider_id || '/' || model_requested",
        "model_requested || ' · ' || max(provider_name)",
        since,
      ),
      byServedModel: this.breakdown(
        'model_served',
        'model_served',
        since,
        'AND model_served IS NOT NULL',
      ),
      byAgent: this.breakdown(
        'agent_id',
        `max(${this.agentLabelSql})`,
        since,
        'AND agent_id IS NOT NULL',
      ),
      byTask: this.breakdown(
        'task_id',
        `max(${this.taskLabelSql})`,
        since,
        'AND task_id IS NOT NULL',
      ).slice(0, 20),
      byDay: this.db.all<{ day: string; totalTokens: number; calls: number }>(
        `SELECT substr(created_at, 1, 10) AS day, coalesce(sum(total_tokens), 0) AS totalTokens, count(*) AS calls
         FROM usage_records WHERE created_at >= :since GROUP BY day ORDER BY day`,
        { since },
      ),
      recent: this.db
        .all<UsageRow>('SELECT * FROM usage_records ORDER BY created_at DESC LIMIT 50')
        .map(toRecordDto),
    };
  }

  /** Tokens an agent's tasks used since a moment, for its daily limit. */
  agentTokensSince(agentId: string, since: Date): number {
    return (
      this.db.get<{ total: number }>(
        `SELECT coalesce(sum(total_tokens), 0) AS total FROM usage_records
         WHERE agent_id = :agentId AND created_at >= :since`,
        { agentId, since: since.toISOString() },
      )?.total ?? 0
    );
  }

  /** Token totals for one task, used for budget enforcement. */
  totalsForTask(taskId: string): { calls: number; totalTokens: number } {
    const row = this.db.get<{ calls: number; total: number }>(
      'SELECT count(*) AS calls, coalesce(sum(total_tokens), 0) AS total FROM usage_records WHERE task_id = :taskId',
      { taskId },
    );
    return { calls: row?.calls ?? 0, totalTokens: row?.total ?? 0 };
  }
}
