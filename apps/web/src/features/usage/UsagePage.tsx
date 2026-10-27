import type { UsageBreakdownRow, UsageRecordDto } from '@clockwork/shared';
import { type CSSProperties, useState } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '../../api/client.ts';
import { useUsageSummary } from '../../api/queries.ts';
import { Notice } from '../../components/Notice.tsx';
import { EmptyState, Page, Section } from '../../components/Page.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import {
  formatCompact,
  formatCount,
  formatDuration,
  formatWhen,
  plural,
  usageSourceLabel,
} from '../../lib/format.ts';
import { lineColourFor, upstreamPlatform } from '../../lib/line-colours.ts';
import styles from './UsagePage.module.css';

type Period = '7' | '30' | '90';

/** A small ring in the upstream's line colour, matching its stop on reply routes. */
function UpstreamMark({ routedVia }: { routedVia: string | null }) {
  const colour = lineColourFor(upstreamPlatform(routedVia));
  return (
    <span
      className={styles.upstreamMark}
      style={{ '--mark': `var(--line-${colour})` } as CSSProperties}
      aria-hidden="true"
    />
  );
}

function Breakdown({
  rows,
  label,
  emptyText,
  upstream = false,
  linkTo,
}: {
  rows: UsageBreakdownRow[];
  label: string;
  emptyText: string;
  upstream?: boolean;
  /** Makes each row's label a link, e.g. to the task. */
  linkTo?: (key: string) => string;
}) {
  if (rows.length === 0) {
    return <p className={styles.muted}>{emptyText}</p>;
  }
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{label}</th>
            <th scope="col" className={styles.num}>
              Calls
            </th>
            <th scope="col" className={styles.num}>
              Input
            </th>
            <th scope="col" className={styles.num}>
              Output
            </th>
            <th scope="col" className={styles.num}>
              Total
            </th>
            <th scope="col" className={styles.num}>
              Estimated
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" className={[styles.rowLabel, upstream ? styles.code : ''].join(' ')}>
                {upstream ? <UpstreamMark routedVia={row.key} /> : null}
                {linkTo ? <Link to={linkTo(row.key)}>{row.label}</Link> : row.label}
              </th>
              <td className={styles.num}>{formatCount(row.calls)}</td>
              <td className={styles.num}>{formatCompact(row.inputTokens)}</td>
              <td className={styles.num}>{formatCompact(row.outputTokens)}</td>
              <td className={styles.num}>{formatCompact(row.totalTokens)}</td>
              <td className={styles.num}>
                {row.estimatedCalls > 0 ? (
                  <span className={styles.est}>
                    {formatCount(row.estimatedCalls)} of {formatCount(row.calls)}
                  </span>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const OUTCOME: Record<UsageRecordDto['outcome'], string> = {
  success: 'Completed',
  error: 'Failed',
  cancelled: 'Stopped',
};

export function UsagePage() {
  const [period, setPeriod] = useState<Period>('30');
  const { data, isPending, isError, error } = useUsageSummary(Number(period));

  return (
    <Page
      title="Usage"
      width="wide"
      description="Every model call is recorded with its token counts. Figures estimated by the gateway or by Clockwork, rather than reported by the model, are drawn hollow."
      actions={
        <Segmented<Period>
          label="Period"
          value={period}
          onChange={setPeriod}
          options={[
            { value: '7', label: '7 days' },
            { value: '30', label: '30 days' },
            { value: '90', label: '90 days' },
          ]}
        />
      }
    >
      {isPending ? (
        <p className={styles.muted}>
          <Spinner size={14} /> Loading usage…
        </p>
      ) : isError ? (
        <Notice tone="fail">{errorMessage(error)}</Notice>
      ) : data.totals.calls === 0 ? (
        <EmptyState title="No model calls in this period">
          Usage appears here after your first conversation or agent task.
        </EmptyState>
      ) : (
        <>
          <div className={styles.ledgerWrap}>
            <table className={styles.ledger} aria-label={`Totals for the last ${period} days`}>
              <thead>
                <tr>
                  <th scope="col">Calls</th>
                  <th scope="col">Input tokens</th>
                  <th scope="col">Output tokens</th>
                  <th scope="col">Total tokens</th>
                  <th scope="col">Estimated</th>
                  <th scope="col">Failed</th>
                  <th scope="col">Cost</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{formatCount(data.totals.calls)}</td>
                  <td>{formatCount(data.totals.inputTokens)}</td>
                  <td>{formatCount(data.totals.outputTokens)}</td>
                  <td>{formatCount(data.totals.totalTokens)}</td>
                  <td>
                    {data.totals.estimatedCalls > 0 ? (
                      <span className={styles.est}>
                        {plural(data.totals.estimatedCalls, 'call')}
                      </span>
                    ) : (
                      'None'
                    )}
                  </td>
                  <td>{formatCount(data.totals.failedCalls)}</td>
                  <td className={styles.notReported}>Not reported</td>
                </tr>
              </tbody>
            </table>
            <p className={styles.footnote}>
              Cost is not reported because your providers send no prices (FreeLLMAPI pools free
              tiers). Clockwork never guesses one.
            </p>
          </div>

          <Section title="By model requested" id="by-model">
            <Breakdown rows={data.byModel} label="Model · provider" emptyText="No calls." />
          </Section>
          <Section
            title="By upstream that answered"
            id="by-upstream"
            aside="Reported by FreeLLMAPI for each response. Router models can reach several upstreams."
          >
            <Breakdown
              rows={data.byServedModel}
              label="Upstream"
              emptyText="No upstream was reported for these calls."
              upstream
            />
          </Section>
          <Section title="By provider" id="by-provider">
            <Breakdown rows={data.byProvider} label="Provider" emptyText="No calls." />
          </Section>
          {data.byTask.length > 0 ? (
            <Section title="By task" id="by-task" aside="The 20 tasks that used the most tokens">
              <Breakdown
                rows={data.byTask}
                label="Task"
                emptyText="No task calls."
                linkTo={(key) => `/tasks/${key}`}
              />
            </Section>
          ) : null}
          {data.byAgent.length > 0 ? (
            <Section title="By agent" id="by-agent">
              <Breakdown rows={data.byAgent} label="Agent" emptyText="No agent calls." />
            </Section>
          ) : null}

          <Section title="Recent calls" id="recent-calls">
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">Model</th>
                    <th scope="col">Answered by</th>
                    <th scope="col" className={styles.num}>
                      Tokens
                    </th>
                    <th scope="col">Figures</th>
                    <th scope="col" className={styles.num}>
                      Time
                    </th>
                    <th scope="col">Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent.map((record) => (
                    <tr key={record.id}>
                      <td className={styles.nowrap}>{formatWhen(record.createdAt)}</td>
                      <td className={styles.code}>{record.modelRequested}</td>
                      <td className={styles.code}>
                        {record.modelServed ? (
                          <>
                            <UpstreamMark routedVia={record.modelServed} />
                            {record.modelServed}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className={styles.num}>
                        {record.totalTokens === null ? (
                          '—'
                        ) : (
                          <span className={record.source !== 'provider' ? styles.est : undefined}>
                            {formatCount(record.totalTokens)}
                          </span>
                        )}
                      </td>
                      <td className={styles.small}>
                        {/* A call with no usage at all was not estimated either. */}
                        {record.totalTokens === null
                          ? 'Not reported'
                          : usageSourceLabel(record.source, record.providerName)}
                      </td>
                      <td className={styles.num}>{formatDuration(record.latencyMs)}</td>
                      <td>
                        <span className={styles.outcome} data-outcome={record.outcome}>
                          {OUTCOME[record.outcome]}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      )}
    </Page>
  );
}
