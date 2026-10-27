import type { AgentDto, ApprovalChoice, ApprovalDto, RiskLevel } from '@clockwork/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '../../api/client.ts';
import { useDecideApproval } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { Field, TextInput } from '../../components/Field.tsx';
import { Notice } from '../../components/Notice.tsx';
import { RouteDisc, StationMark } from '../../components/Signage.tsx';
import { formatUpcoming, formatWhen } from '../../lib/format.ts';
import styles from './Approvals.module.css';
import { DiffView } from './DiffView.tsx';

const RISK_LABELS: Record<RiskLevel, string> = {
  low: 'Low risk',
  medium: 'Medium risk',
  high: 'High risk',
  critical: 'Critical risk',
};

function prettyArguments(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function Preview({ preview }: { preview: NonNullable<ApprovalDto['operation']['preview']> }) {
  const note = preview.truncated ? (
    <p className={styles.previewNote}>Preview shortened. The exact request below has everything.</p>
  ) : null;
  if (preview.kind === 'diff') {
    return (
      <div className={styles.preview}>
        <p className={styles.previewLabel}>Proposed change</p>
        <DiffView patch={preview.content} />
        {note}
      </div>
    );
  }
  if (preview.kind === 'query') {
    return (
      <div className={styles.preview}>
        <p className={styles.previewLabel}>Search query, exactly as it would be sent</p>
        <p className={styles.address}>{preview.content}</p>
      </div>
    );
  }
  if (preview.kind === 'url') {
    return (
      <div className={styles.preview}>
        <p className={styles.previewLabel}>Address</p>
        <p className={styles.address}>{preview.content}</p>
      </div>
    );
  }
  return (
    <div className={styles.preview}>
      <p className={styles.previewLabel}>Proposed content</p>
      <pre className={styles.text}>{preview.content}</pre>
      {note}
    </div>
  );
}

/**
 * One request for the owner's decision. Everything shown is what the backend
 * recorded; the agent's stated purpose is marked as unverified.
 */
export function ApprovalCard({
  approval,
  agent,
  showTask = true,
}: {
  approval: ApprovalDto;
  agent?: AgentDto | undefined;
  showTask?: boolean;
}) {
  const decide = useDecideApproval();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ApprovalChoice | null>(null);
  const headingId = `approval-${approval.id}`;

  const choose = (choice: ApprovalChoice) => {
    setError(null);
    setPending(choice);
    decide.mutate(
      { id: approval.id, choice, note },
      {
        onError: (failure) => setError(errorMessage(failure)),
        onSettled: () => setPending(null),
      },
    );
  };

  const choices: {
    choice: ApprovalChoice;
    label: string;
    explain: string;
    variant: 'primary' | 'secondary' | 'ghost';
  }[] = [
    {
      choice: 'approve_once',
      label: 'Approve once',
      explain: 'Only this action.',
      variant: 'primary',
    },
    ...(approval.choices.task
      ? [
          {
            choice: 'approve_task' as const,
            label: 'Approve for this task',
            explain: `${approval.choices.task.description}.`,
            variant: 'secondary' as const,
          },
        ]
      : []),
    ...(approval.choices.scope
      ? [
          {
            choice: 'approve_scope' as const,
            label: 'Always allow',
            explain: `${approval.choices.scope.description}, in every task. Adds a rule to ${approval.agentName}.`,
            variant: 'secondary' as const,
          },
        ]
      : []),
    {
      choice: 'deny',
      label: 'Deny',
      explain: 'The action is not carried out. The agent is told, with your note.',
      variant: 'secondary',
    },
    {
      choice: 'cancel_task',
      label: 'Stop the task',
      explain: 'Nothing more happens in this task.',
      variant: 'ghost',
    },
  ];

  return (
    <article className={styles.card} aria-labelledby={headingId}>
      <header className={styles.cardHead}>
        <StationMark state="hold" label="Waiting for you" />
        <h3 id={headingId} className={styles.cardTitle}>
          {approval.title}
        </h3>
        <span className={styles.risk}>{RISK_LABELS[approval.risk]}</span>
      </header>
      <p className={styles.meta}>
        <RouteDisc
          letter={agent?.letter ?? approval.agentName}
          colour={agent?.colour ?? 'grey'}
          size="sm"
        />
        <span>{approval.agentName}</span>
        {showTask ? (
          <>
            <span aria-hidden="true">·</span>
            <Link to={`/tasks/${approval.taskId}`}>{approval.taskTitle}</Link>
          </>
        ) : null}
        <span aria-hidden="true">·</span>
        <time dateTime={approval.createdAt}>{formatWhen(approval.createdAt)}</time>
      </p>

      <dl className={styles.facts}>
        <div>
          <dt>Why Clockwork is asking</dt>
          <dd>{approval.reason}</dd>
        </div>
        {approval.purpose ? (
          <div>
            <dt>What the agent says it is for</dt>
            <dd>
              “{approval.purpose}”{' '}
              <span className={styles.unverified}>Written by the agent, not checked.</span>
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Affects</dt>
          <dd>
            <ul className={styles.resources}>
              {approval.resources.map((resource) => (
                <li key={resource}>{resource}</li>
              ))}
            </ul>
          </dd>
        </div>
        <div>
          <dt>Side effects</dt>
          <dd>{approval.sideEffects}</dd>
        </div>
        {approval.unattended && approval.expiresAt ? (
          <div>
            <dt>If nobody decides</dt>
            <dd>
              The task runs on a schedule, so this request lapses{' '}
              <time dateTime={approval.expiresAt}>{formatUpcoming(approval.expiresAt)}</time> and
              the action is not done.
            </dd>
          </div>
        ) : null}
      </dl>

      {approval.operation.preview ? <Preview preview={approval.operation.preview} /> : null}

      <details className={styles.raw}>
        <summary>Exact request</summary>
        <p className={styles.previewNote}>
          The tool <code>{approval.toolName}</code> was called with:
        </p>
        <pre className={styles.text}>{prettyArguments(approval.operation.arguments)}</pre>
      </details>

      <div className={styles.decide}>
        <Field
          label="Note to the agent"
          hint="Optional. Sent with your decision; most useful when you deny."
        >
          {(props) => (
            <TextInput
              {...props}
              value={note}
              maxLength={1000}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
        <ul className={styles.choices}>
          {choices.map((item) => (
            <li key={item.choice} className={styles.choiceRow}>
              <Button
                variant={item.variant}
                size="sm"
                busy={pending === item.choice}
                disabled={decide.isPending}
                onClick={() => choose(item.choice)}
              >
                {item.label}
              </Button>
              <span className={styles.explain}>{item.explain}</span>
            </li>
          ))}
        </ul>
        {error ? <Notice tone="fail">{error}</Notice> : null}
      </div>
    </article>
  );
}

const STATUS_WORDS: Record<ApprovalDto['status'], string> = {
  pending: 'Waiting',
  approved: 'Approved',
  denied: 'Denied',
  expired: 'Expired',
  cancelled: 'Withdrawn',
};

const CHOICE_WORDS: Record<ApprovalChoice, string> = {
  approve_once: 'once',
  approve_task: 'for the task',
  approve_scope: 'always',
  deny: '',
  cancel_task: 'task stopped',
};

/** A decided approval, as one line of history. */
export function ApprovalHistoryRow({ approval }: { approval: ApprovalDto }) {
  const state =
    approval.status === 'approved'
      ? 'passed'
      : approval.status === 'denied'
        ? 'stopped'
        : 'pending';
  const how = approval.decision ? CHOICE_WORDS[approval.decision] : '';
  return (
    <li className={styles.historyRow}>
      <StationMark state={state} label={STATUS_WORDS[approval.status]} />
      <span className={styles.historyTitle}>
        <Link to={`/tasks/${approval.taskId}`}>{approval.title}</Link>
        <span className={styles.historyMeta}>
          {approval.agentName} · {approval.taskTitle}
        </span>
      </span>
      <span className={styles.historyStatus}>
        {STATUS_WORDS[approval.status]}
        {how ? ` (${how})` : ''}
      </span>
      <time className={styles.historyTime} dateTime={approval.decidedAt ?? approval.createdAt}>
        {formatWhen(approval.decidedAt ?? approval.createdAt)}
      </time>
    </li>
  );
}
