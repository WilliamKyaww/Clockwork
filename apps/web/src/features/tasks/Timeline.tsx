import type { AgentColour, Density, TaskDetailDto } from '@clockwork/shared';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { StationMark } from '../../components/Signage.tsx';
import { formatCompact, formatDuration } from '../../lib/format.ts';
import {
  buildTimeline,
  modelCallFacts,
  PHASE_LABELS,
  permissionOf,
  type TimelineStep,
  TOOL_STATUS_LABELS,
} from '../../lib/tasks.ts';
import styles from './Tasks.module.css';

const clock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function Time({ iso }: { iso: string }) {
  return (
    <time className={styles.stepTime} dateTime={iso}>
      {clock.format(new Date(iso))}
    </time>
  );
}

function decisionWords(decision: unknown): string | null {
  return decision === 'allow'
    ? 'Allowed'
    : decision === 'ask'
      ? 'Needed your approval'
      : decision === 'deny'
        ? 'Blocked'
        : null;
}

function ActionStep({
  step,
  open,
}: {
  step: Extract<TimelineStep, { kind: 'action' }>;
  open: boolean;
}) {
  const [expanded, setExpanded] = useState(open);
  const permission = permissionOf(step);
  const decided = step.events.find((event) => event.type === 'approval_decided');
  const call = step.call;
  const reason =
    typeof permission?.data?.reason === 'string' ? permission.data.reason : call.decisionReason;
  const verdict = decisionWords(permission?.data?.decision ?? call.decision);
  const detailsId = `step-${call.id}`;

  return (
    <>
      <p className={styles.stepTitle}>{step.title}</p>
      <p className={styles.stepMeta}>
        <Time iso={step.at} />
        <span>{TOOL_STATUS_LABELS[call.status]}</span>
        {verdict && call.status !== 'awaiting_approval' ? <span>{verdict}</span> : null}
        {decided ? <span>{decided.summary.replace(/:.*$/, '')}</span> : null}
        <button
          type="button"
          className={styles.stepToggle}
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
          Details
        </button>
      </p>
      {expanded ? (
        <dl className={styles.stepDetails} id={detailsId}>
          {call.purpose ? (
            <div>
              <dt>Agent’s stated purpose</dt>
              <dd>“{call.purpose}”</dd>
            </div>
          ) : null}
          {reason ? (
            <div>
              <dt>Permission</dt>
              <dd>{reason}</dd>
            </div>
          ) : null}
          {call.resources.length > 0 ? (
            <div>
              <dt>Affects</dt>
              <dd className={styles.mono}>{call.resources.join(', ')}</dd>
            </div>
          ) : null}
          {call.error ? (
            <div>
              <dt>Error</dt>
              <dd>{call.error}</dd>
            </div>
          ) : null}
          {call.result ? (
            <div>
              <dt>Returned to the agent</dt>
              <dd>
                <pre className={styles.result}>{call.result}</pre>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </>
  );
}

function EventStep({
  step,
  dense,
}: {
  step: Extract<TimelineStep, { kind: 'event' }>;
  dense: boolean;
}) {
  const { event } = step;
  if (event.type === 'model_call') {
    const facts = modelCallFacts(event);
    const estimated = facts.source !== null && facts.source !== 'provider';
    return (
      <>
        <p className={styles.stepTitle}>{event.summary}</p>
        <p className={styles.stepMeta}>
          <Time iso={event.createdAt} />
          {facts.routedVia ? <span className={styles.mono}>via {facts.routedVia}</span> : null}
          {facts.tokens !== null ? (
            estimated ? (
              <span className={styles.estimate} title="Estimated, not reported by the model">
                {formatCompact(facts.tokens)} tokens <em>est.</em>
              </span>
            ) : (
              <span className={styles.mono}>{formatCompact(facts.tokens)} tokens</span>
            )
          ) : null}
          {dense && facts.latencyMs !== null ? (
            <span className={styles.mono}>{formatDuration(facts.latencyMs)}</span>
          ) : null}
        </p>
      </>
    );
  }
  if (event.type === 'assistant_message') {
    return (
      <>
        <p className={styles.stepNote}>{event.summary}</p>
        <p className={styles.stepMeta}>
          <Time iso={event.createdAt} />
          <span>The agent’s note</span>
        </p>
      </>
    );
  }
  return (
    <>
      <p
        className={styles.stepTitle}
        data-tone={event.type === 'error' ? 'fail' : event.type === 'note' ? 'quiet' : undefined}
      >
        {event.summary}
      </p>
      <p className={styles.stepMeta}>
        <Time iso={event.createdAt} />
      </p>
    </>
  );
}

/**
 * The run line: a task's recorded steps as a vertical line of stations in the
 * agent's colour. Sparse density shows milestones only; dense opens details.
 */
export function Timeline({
  task,
  colour,
  density,
}: {
  task: TaskDetailDto;
  colour: AgentColour | null;
  density: Density;
}) {
  const [showAll, setShowAll] = useState(false);
  const steps = buildTimeline(task.events, task.toolCalls);
  const sparse = density === 'sparse' && !showAll;
  const visible = sparse ? steps.filter((step) => step.milestone) : steps;
  const hidden = steps.length - visible.length;
  const line = colour ? `var(--line-${colour})` : 'var(--ink)';
  // While running between recorded steps, show where the task is now (from its recorded phase).
  const working = task.status === 'running' && !visible.some((step) => step.station === 'current');

  return (
    <div className={styles.timelineWrap}>
      <ol className={styles.timeline} style={{ '--run-line': line } as CSSProperties}>
        {visible.map((step) => (
          <li key={step.key} className={styles.step}>
            <span className={styles.stepStation}>
              <StationMark
                state={step.station}
                colour={step.station === 'passed' || step.station === 'current' ? line : undefined}
              />
            </span>
            <div className={styles.stepBody}>
              {step.kind === 'action' ? (
                <ActionStep step={step} open={density === 'dense'} />
              ) : (
                <EventStep step={step} dense={density === 'dense'} />
              )}
            </div>
          </li>
        ))}
        {working ? (
          <li className={styles.step}>
            <span className={styles.stepStation}>
              <StationMark state="current" colour={line} />
            </span>
            <div className={styles.stepBody}>
              <p className={styles.stepTitle}>
                {task.phase ? PHASE_LABELS[task.phase] : 'Working'}…
              </p>
            </div>
          </li>
        ) : null}
      </ol>
      {density === 'sparse' && steps.some((step) => !step.milestone) ? (
        <button
          type="button"
          className={styles.disclosure}
          aria-expanded={showAll}
          onClick={() => setShowAll((value) => !value)}
        >
          {showAll ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
          {showAll ? 'Show milestones only' : `Show all steps (${hidden} more)`}
        </button>
      ) : null}
    </div>
  );
}
