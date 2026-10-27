import type {
  AgentDto,
  ProjectDto,
  ScheduleDto,
  ScheduleOutcome,
  TaskDto,
} from '@clockwork/shared';
import { describeCadence } from '@clockwork/shared';
import { Pause, Play, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { errorMessage } from '../../api/client.ts';
import {
  useAgents,
  useDeleteSchedule,
  useProjects,
  useRunSchedule,
  useSchedules,
  useTasks,
  useUpdateSchedule,
} from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { Notice } from '../../components/Notice.tsx';
import { EmptyState, Page } from '../../components/Page.tsx';
import { RouteDisc, StationMark } from '../../components/Signage.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { formatUpcoming, formatWhen } from '../../lib/format.ts';
import { TASK_STATUS_LABELS } from '../../lib/tasks.ts';
import { ScheduleForm } from './ScheduleForm.tsx';
import styles from './Schedules.module.css';

const NOT_STARTED: Record<Exclude<ScheduleOutcome, 'started'>, string> = {
  skipped_overlap: 'Skipped',
  skipped_agent_off: 'Skipped',
  failed_to_start: 'Could not start',
};

/** The last run, with its task's current status when the task is to hand. */
function LastRun({ schedule, task }: { schedule: ScheduleDto; task: TaskDto | undefined }) {
  if (!schedule.lastRunAt || !schedule.lastOutcome) {
    return <>Not run yet</>;
  }
  const when = formatWhen(schedule.lastRunAt);
  if (schedule.lastOutcome !== 'started') {
    return (
      <>
        {when} · <span className={styles.skipped}>{NOT_STARTED[schedule.lastOutcome]}</span>
      </>
    );
  }
  const status = task ? TASK_STATUS_LABELS[task.status] : 'Started';
  return (
    <>
      {when} ·{' '}
      {schedule.lastTaskId ? <Link to={`/tasks/${schedule.lastTaskId}`}>{status}</Link> : status}
    </>
  );
}

function ScheduleRow({
  schedule,
  agent,
  project,
  lastTask,
}: {
  schedule: ScheduleDto;
  agent: AgentDto | undefined;
  project: ProjectDto | undefined;
  lastTask: TaskDto | undefined;
}) {
  const [editing, setEditing] = useState(false);
  const update = useUpdateSchedule();
  const run = useRunSchedule();
  const remove = useDeleteSchedule();
  const [error, setError] = useState<string | null>(null);
  const start = (mutate: (options: { onError: (failure: unknown) => void }) => void) => {
    setError(null);
    mutate({ onError: (failure) => setError(errorMessage(failure)) });
  };
  // The agent and project lists are kept current; the schedule's copies of their names may lag.
  const agentName = agent?.name ?? schedule.agentName;
  const projectName = project?.name ?? schedule.projectName;
  const agentOff = agent !== undefined && !agent.enabled;

  if (editing) {
    return (
      <li className={styles.item}>
        <ScheduleForm schedule={schedule} onDone={() => setEditing(false)} />
      </li>
    );
  }

  const station = !schedule.enabled
    ? { state: 'pending' as const, label: 'Paused' }
    : agentOff
      ? { state: 'stopped' as const, label: 'Not running: the agent is off' }
      : { state: 'passed' as const, label: 'On' };
  const next = !schedule.enabled
    ? 'None while paused'
    : agentOff
      ? `None while ${agentName} is off`
      : schedule.nextRunAt
        ? formatUpcoming(schedule.nextRunAt)
        : '—';

  return (
    <li className={styles.item}>
      <div className={styles.row}>
        <StationMark
          state={station.state}
          colour={agent ? `var(--line-${agent.colour})` : undefined}
          label={station.label}
        />
        <div className={styles.main}>
          <h2 className={styles.title}>{schedule.title}</h2>
          <p className={styles.meta}>
            <RouteDisc
              letter={agent?.letter ?? agentName}
              colour={agent?.colour ?? 'grey'}
              size="sm"
            />
            <span>{agentName}</span>
            {projectName ? <span>· {projectName}</span> : null}
          </p>
          <dl className={styles.times}>
            <div>
              <dt>When</dt>
              <dd>{describeCadence(schedule.cadence)}</dd>
            </div>
            <div>
              <dt>Next</dt>
              <dd>{next}</dd>
            </div>
            <div>
              <dt>Last</dt>
              <dd>
                <LastRun schedule={schedule} task={lastTask} />
              </dd>
            </div>
          </dl>
          {schedule.lastMessage ? <p className={styles.message}>{schedule.lastMessage}</p> : null}
          {agentOff && agent ? (
            <p className={styles.message}>
              <Link to={`/agents/${agent.id}`}>{agentName}</Link> is turned off. Turn it on to let
              this schedule run.
            </p>
          ) : null}
        </div>
        <div className={styles.actions}>
          <Button
            size="sm"
            busy={run.isPending}
            disabled={agentOff}
            onClick={() => start((options) => run.mutate(schedule.id, options))}
          >
            Run now
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={schedule.enabled ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
            busy={update.isPending}
            onClick={() =>
              start((options) =>
                update.mutate({ id: schedule.id, input: { enabled: !schedule.enabled } }, options),
              )
            }
          >
            {schedule.enabled ? 'Pause' : 'Resume'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            Edit
          </Button>
          <ConfirmDialog
            trigger={
              <Button size="sm" variant="ghost">
                Delete
              </Button>
            }
            title={`Delete ${schedule.title}?`}
            description="No more runs will start. Tasks it already started are kept."
            confirmLabel="Delete schedule"
            busy={remove.isPending}
            onConfirm={() => start((options) => remove.mutate(schedule.id, options))}
          />
        </div>
      </div>
      {error ? <Notice tone="fail">{error}</Notice> : null}
    </li>
  );
}

export function SchedulesPage() {
  const { data: schedules, isPending, isError, error } = useSchedules();
  const { data: agents = [] } = useAgents();
  const { data: projects = [] } = useProjects();
  const { data: tasks = [] } = useTasks();
  const [params, setParams] = useSearchParams();
  const creating = params.get('new') === '1';
  const open = () => setParams({ new: '1' }, { replace: true });
  const close = () => setParams({}, { replace: true });

  return (
    <Page
      title="Schedules"
      description="An agent’s task on a timetable. Scheduled runs happen with nobody watching, so anything beyond reading waits for your approval unless a rule allows it in advance."
      actions={
        creating ? undefined : (
          <Button variant="primary" icon={<Plus aria-hidden="true" />} onClick={open}>
            New schedule
          </Button>
        )
      }
    >
      {creating ? <ScheduleForm initialAgentId={params.get('agent')} onDone={close} /> : null}
      {isPending ? (
        <p className={styles.muted}>
          <Spinner size={14} /> Loading schedules…
        </p>
      ) : isError ? (
        <Notice tone="fail">{errorMessage(error)}</Notice>
      ) : schedules.length === 0 && !creating ? (
        <EmptyState
          title="No schedules yet"
          action={
            agents.length > 0 ? (
              <Button variant="primary" icon={<Plus aria-hidden="true" />} onClick={open}>
                Create a schedule
              </Button>
            ) : (
              <Link to="/agents/new">Create an agent first</Link>
            )
          }
        >
          A daily digest of a folder, a weekly check of a documentation site, or anything else an
          agent can do on its own.
        </EmptyState>
      ) : (
        <ul className={styles.list}>
          {schedules.map((schedule) => (
            <ScheduleRow
              key={schedule.id}
              schedule={schedule}
              agent={agents.find((agent) => agent.id === schedule.agentId)}
              project={projects.find((project) => project.id === schedule.projectId)}
              lastTask={tasks.find((task) => task.id === schedule.lastTaskId)}
            />
          ))}
        </ul>
      )}
    </Page>
  );
}
