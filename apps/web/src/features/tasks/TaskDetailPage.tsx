import type { ServerEvent, TaskDetailDto } from '@clockwork/shared';
import { topics, UNATTENDED_APPROVAL_HOURS } from '@clockwork/shared';
import { useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Square } from 'lucide-react';
import { useRef } from 'react';
import { Link, useParams } from 'react-router';
import { errorMessage } from '../../api/client.ts';
import { useServerEvents } from '../../api/events.ts';
import {
  keys,
  storeApproval,
  storeTask,
  useAgents,
  useApprovals,
  useCancelTask,
  useProjects,
  useRetryTask,
  useSettings,
  useTask,
} from '../../api/queries.ts';
import { Button, ButtonLink } from '../../components/Button.tsx';
import { Markdown } from '../../components/Markdown.tsx';
import { Notice } from '../../components/Notice.tsx';
import { Page, Section } from '../../components/Page.tsx';
import { RouteDisc, StationMark } from '../../components/Signage.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { formatCompact, formatCount, formatDateTime, formatDuration } from '../../lib/format.ts';
import { isActive, TASK_STATUS_LABELS, taskNow, taskStation } from '../../lib/tasks.ts';
import { ApprovalCard } from '../approvals/ApprovalCard.tsx';
import styles from './Tasks.module.css';
import { Timeline } from './Timeline.tsx';

/** Keeps one task's cache current while its page is open. */
function useTaskLiveUpdates(taskId: string | undefined): void {
  const client = useQueryClient();
  const refresh = useRef<ReturnType<typeof setTimeout> | null>(null);
  useServerEvents(
    taskId ? [topics.task(taskId)] : [],
    (event: ServerEvent) => {
      if (!taskId) {
        return;
      }
      const scheduleRefresh = () => {
        // Tool call states are not streamed; refetch the detail shortly after a burst of events.
        if (refresh.current) {
          clearTimeout(refresh.current);
        }
        refresh.current = setTimeout(
          () => void client.invalidateQueries({ queryKey: keys.task(taskId) }),
          250,
        );
      };
      switch (event.type) {
        case 'task.updated':
          storeTask(client, event.task);
          break;
        case 'task.event':
          client.setQueryData<TaskDetailDto>(keys.task(taskId), (current) =>
            current && !current.events.some((item) => item.seq === event.event.seq)
              ? { ...current, events: [...current.events, event.event] }
              : current,
          );
          scheduleRefresh();
          break;
        case 'approval.updated':
          storeApproval(client, event.approval);
          scheduleRefresh();
          break;
        case 'resync':
          void client.invalidateQueries({ queryKey: keys.task(taskId) });
          break;
        default:
          break;
      }
    },
    { catchUp: true },
  );
}

function Figures({ task }: { task: TaskDetailDto }) {
  return (
    <dl className={styles.figures}>
      <div>
        <dt>Model calls</dt>
        <dd>
          {formatCount(task.modelCalls)}{' '}
          <span className={styles.of}>of {formatCount(task.limits.maxModelCalls)}</span>
        </dd>
      </div>
      <div>
        <dt>Tokens</dt>
        <dd>
          {formatCompact(task.totalTokens)}{' '}
          <span className={styles.of}>of {formatCompact(task.limits.maxTotalTokens)}</span>
        </dd>
      </div>
      <div>
        <dt>Time working</dt>
        <dd>
          {formatDuration(task.activeMs)}{' '}
          <span className={styles.of}>of {task.limits.maxWallTimeMinutes} min</span>
        </dd>
      </div>
    </dl>
  );
}

function Exposure({ task }: { task: TaskDetailDto }) {
  return (
    <ul className={styles.exposure}>
      <li>
        <StationMark
          state={task.taint.untrustedInput ? 'hold' : 'pending'}
          label={task.taint.untrustedInput ? 'Yes' : 'No'}
        />
        <span>
          {task.taint.untrustedInput
            ? 'Has read outside content (web pages or untrusted files), so changes now need your approval.'
            : 'Has not read any outside content.'}
        </span>
      </li>
      <li>
        <StationMark
          state={task.taint.privateData ? 'passed' : 'pending'}
          label={task.taint.privateData ? 'Yes' : 'No'}
        />
        <span>{task.taint.privateData ? 'Has read your files.' : 'Has not read your files.'}</span>
      </li>
      {task.runMode === 'unattended' ? (
        <li>
          <StationMark state="hold" label="Unattended" />
          <span>
            Runs with nobody watching. Beyond reading, it only does what a folder or site rule
            allows; anything else waits for you and lapses after {UNATTENDED_APPROVAL_HOURS} hours.
          </span>
        </li>
      ) : null}
    </ul>
  );
}

export function TaskDetailPage() {
  const { taskId } = useParams();
  const query = useTask(taskId);
  const task = query.data;
  const { data: agents = [] } = useAgents();
  const { data: projects = [] } = useProjects();
  const { data: settings } = useSettings();
  const { data: pending = [] } = useApprovals('pending');
  const cancel = useCancelTask();
  const retry = useRetryTask();
  useTaskLiveUpdates(taskId);

  if (query.isPending) {
    return (
      <Page title="Task">
        <p className={styles.muted}>
          <Spinner size={14} /> Loading task…
        </p>
      </Page>
    );
  }
  if (query.isError || !task) {
    return (
      <Page title="Task">
        <Notice tone="fail" action={<ButtonLink to="/tasks">All tasks</ButtonLink>}>
          {query.error ? errorMessage(query.error) : 'That task was not found.'}
        </Notice>
      </Page>
    );
  }

  const agent = agents.find((item) => item.id === task.agentId);
  const project = projects.find((item) => item.id === task.projectId);
  const approvals = pending.filter((approval) => approval.taskId === task.id);
  const density = settings?.density ?? 'balanced';
  const actionError = cancel.error ?? retry.error;

  return (
    <Page
      title={task.title}
      width="wide"
      description={
        <span className={styles.byline}>
          <RouteDisc
            letter={agent?.letter ?? task.agentName}
            colour={agent?.colour ?? 'grey'}
            size="sm"
          />
          {agent ? <Link to={`/agents/${agent.id}`}>{task.agentName}</Link> : task.agentName}
          <span aria-hidden="true">·</span>
          {project ? project.name : 'No project'}
          {task.runMode === 'unattended' ? (
            <>
              <span aria-hidden="true">·</span>
              {task.scheduleId ? <Link to="/schedules">On a schedule</Link> : 'On a schedule'}
            </>
          ) : null}
          <span aria-hidden="true">·</span>
          <span>Started {formatDateTime(task.startedAt ?? task.createdAt)}</span>
        </span>
      }
      actions={
        <>
          {isActive(task) ? (
            <Button
              icon={<Square aria-hidden="true" />}
              busy={cancel.isPending || task.cancelRequested}
              onClick={() => cancel.mutate(task.id)}
            >
              {task.cancelRequested ? 'Stopping…' : 'Stop task'}
            </Button>
          ) : null}
          {task.status === 'failed' ? (
            <Button
              variant="primary"
              icon={<RotateCcw aria-hidden="true" />}
              busy={retry.isPending}
              onClick={() => retry.mutate(task.id)}
            >
              Retry
            </Button>
          ) : null}
        </>
      }
    >
      <p className={styles.statusLine} role="status">
        <StationMark
          state={taskStation(task.status)}
          colour={agent ? `var(--line-${agent.colour})` : undefined}
          label={TASK_STATUS_LABELS[task.status]}
        />
        <strong>{TASK_STATUS_LABELS[task.status]}</strong>
        {task.status === 'running' ||
        (task.status === 'waiting_approval' && task.pendingApprovals > 1) ? (
          <span>{taskNow(task)}</span>
        ) : null}
        {task.finishedAt ? (
          <span className={styles.when}>{formatDateTime(task.finishedAt)}</span>
        ) : null}
      </p>
      {actionError ? <Notice tone="fail">{errorMessage(actionError)}</Notice> : null}

      {approvals.length > 0 ? (
        <Section title="Waiting for you" id="task-approvals">
          <div className={styles.approvals}>
            {approvals.map((approval) => (
              <ApprovalCard key={approval.id} approval={approval} agent={agent} showTask={false} />
            ))}
          </div>
        </Section>
      ) : null}

      {task.status === 'failed' && task.error ? (
        <Notice tone="fail" title="The task failed">
          <p>{task.error.message}</p>
          {task.error.unfinished ? <p>{task.error.unfinished}</p> : null}
        </Notice>
      ) : null}
      {task.status === 'cancelled' && task.error ? (
        <Notice title="The task was stopped">{task.error.unfinished ?? task.error.message}</Notice>
      ) : null}

      <div className={styles.detailGrid}>
        <div className={styles.detailMain}>
          {task.result ? (
            <Section title="Result" id="task-result">
              <Markdown text={task.result.summary} />
              {task.result.sources.length > 0 ? (
                <div className={styles.resultList}>
                  <h3 className={styles.smallTitle}>Sources</h3>
                  <ul>
                    {task.result.sources.map((source) => (
                      <li key={source.url}>
                        <a href={source.url} target="_blank" rel="noopener noreferrer nofollow">
                          {source.title ?? source.url}
                        </a>
                        {source.title ? <span className={styles.mono}> {source.url}</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {task.result.files.length > 0 ? (
                <div className={styles.resultList}>
                  <h3 className={styles.smallTitle}>Files changed</h3>
                  <ul>
                    {task.result.files.map((file) => (
                      <li key={file} className={styles.mono}>
                        {file}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Section>
          ) : null}

          <Section
            title="Run"
            id="task-run"
            aside={density === 'sparse' ? 'Milestones' : undefined}
          >
            <Timeline task={task} colour={agent?.colour ?? null} density={density} />
          </Section>
        </div>

        <div className={styles.detailSide}>
          <Section title="Objective" id="task-objective">
            <p className={styles.objective}>{task.objective}</p>
          </Section>
          {density === 'sparse' ? null : (
            <Section title="Budget" id="task-budget">
              <Figures task={task} />
            </Section>
          )}
          <Section title="What it has seen" id="task-exposure">
            <Exposure task={task} />
          </Section>
        </div>
      </div>
    </Page>
  );
}
