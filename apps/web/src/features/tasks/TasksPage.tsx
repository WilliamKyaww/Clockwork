import type { AgentDto, TaskDto } from '@clockwork/shared';
import { Pause, Play, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { errorMessage } from '../../api/client.ts';
import {
  useAgents,
  useProjects,
  useSetWorkerPaused,
  useTasks,
  useWorkerStatus,
} from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { Notice } from '../../components/Notice.tsx';
import { EmptyState, Page } from '../../components/Page.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { RouteDisc, StationMark } from '../../components/Signage.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { formatCompact, formatCount, formatWhen } from '../../lib/format.ts';
import { isActive, TASK_STATUS_LABELS, taskNow, taskStation } from '../../lib/tasks.ts';
import { NewTaskForm } from './NewTaskForm.tsx';
import styles from './Tasks.module.css';

type Filter = 'active' | 'waiting' | 'finished' | 'all';

const FILTERS: Record<Filter, (task: TaskDto) => boolean> = {
  active: (task) => isActive(task),
  waiting: (task) => task.status === 'waiting_approval',
  finished: (task) => !isActive(task),
  all: () => true,
};

const EMPTY: Record<Filter, string> = {
  active: 'No task is running, queued or waiting',
  waiting: 'No task is waiting for you',
  finished: 'No finished tasks yet',
  all: 'No tasks yet',
};

export function TaskRow({
  task,
  agent,
  projectName,
}: {
  task: TaskDto;
  agent: AgentDto | undefined;
  projectName: string | null;
}) {
  return (
    <li className={styles.taskRow} data-status={task.status}>
      <StationMark
        state={taskStation(task.status)}
        colour={agent ? `var(--line-${agent.colour})` : undefined}
        label={TASK_STATUS_LABELS[task.status]}
      />
      <div className={styles.taskMain}>
        <Link to={`/tasks/${task.id}`} className={styles.taskTitle}>
          {task.title}
        </Link>
        <span className={styles.taskMeta}>
          <RouteDisc
            letter={agent?.letter ?? task.agentName}
            colour={agent?.colour ?? 'grey'}
            size="sm"
          />
          {task.agentName}
          {projectName ? <span>· {projectName}</span> : null}
          {task.runMode === 'unattended' ? <span>· Scheduled</span> : null}
        </span>
      </div>
      <span className={styles.taskNow} data-status={task.status}>
        {taskNow(task)}
      </span>
      <span className={styles.figure} title="Model calls">
        {formatCount(task.modelCalls)}
        <span className="visually-hidden"> model calls</span>
      </span>
      <span className={styles.figure} title="Tokens">
        {formatCompact(task.totalTokens)}
        <span className="visually-hidden"> tokens</span>
      </span>
      <time className={styles.when} dateTime={task.updatedAt}>
        {formatWhen(task.updatedAt)}
      </time>
    </li>
  );
}

export function TasksPage() {
  const [params, setParams] = useSearchParams();
  const creating = params.get('new') === '1';
  const { data: tasks, isPending, isError, error } = useTasks();
  const { data: agents = [] } = useAgents();
  const { data: projects = [] } = useProjects();
  const { data: worker } = useWorkerStatus();
  const setPaused = useSetWorkerPaused();
  const list = tasks ?? [];
  const [filter, setFilter] = useState<Filter>(() =>
    list.some(isActive) || list.length === 0 ? 'active' : 'all',
  );

  const counts = Object.fromEntries(
    (Object.keys(FILTERS) as Filter[]).map((key) => [key, list.filter(FILTERS[key]).length]),
  ) as Record<Filter, number>;
  const shown = list.filter(FILTERS[filter]);
  const agentById = new Map(agents.map((agent) => [agent.id, agent]));
  const projectName = new Map(projects.map((project) => [project.id, project.name]));

  return (
    <Page
      title="Tasks"
      width="wide"
      description="Work you have given to agents. Every step is recorded as it happens, including what each agent was allowed to do."
      actions={
        <>
          <Button
            variant="ghost"
            icon={worker?.paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            busy={setPaused.isPending}
            onClick={() => setPaused.mutate(!worker?.paused)}
          >
            {worker?.paused ? 'Resume the queue' : 'Pause the queue'}
          </Button>
          {creating ? null : (
            <Button
              variant="primary"
              icon={<Plus aria-hidden="true" />}
              onClick={() => setParams({ new: '1' }, { replace: true })}
            >
              New task
            </Button>
          )}
        </>
      }
    >
      {worker?.paused ? (
        <Notice
          tone="hold"
          title="The queue is paused"
          action={
            <Button size="sm" onClick={() => setPaused.mutate(false)}>
              Resume
            </Button>
          }
        >
          Tasks already running carry on. New and queued tasks wait until you resume.
        </Notice>
      ) : null}
      {setPaused.isError ? <Notice tone="fail">{errorMessage(setPaused.error)}</Notice> : null}

      {creating ? (
        <NewTaskForm
          initialAgentId={params.get('agent')}
          initialProjectId={params.get('project')}
          onCancel={() => setParams({}, { replace: true })}
        />
      ) : null}

      <div className={styles.board}>
        <div className={styles.listHead}>
          <Segmented
            label="Show tasks"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'active', label: `Active ${counts.active}` },
              { value: 'waiting', label: `Waiting for you ${counts.waiting}` },
              { value: 'finished', label: `Finished ${counts.finished}` },
              { value: 'all', label: `All ${counts.all}` },
            ]}
            size="sm"
          />
          <span className={styles.columns} aria-hidden="true">
            <span>Now</span>
            <span>Calls</span>
            <span>Tokens</span>
            <span>Updated</span>
          </span>
        </div>

        {isPending ? (
          <p className={styles.muted}>
            <Spinner size={14} /> Loading tasks…
          </p>
        ) : isError ? (
          <Notice tone="fail">{errorMessage(error)}</Notice>
        ) : shown.length === 0 ? (
          <EmptyState
            title={EMPTY[filter]}
            action={
              list.length === 0 && !creating ? (
                <Button
                  variant="primary"
                  icon={<Plus aria-hidden="true" />}
                  onClick={() => setParams({ new: '1' }, { replace: true })}
                >
                  Give an agent a task
                </Button>
              ) : undefined
            }
          >
            {list.length === 0
              ? 'Give an agent an objective. You can follow every step it takes here, and approve anything its profile does not allow on its own.'
              : undefined}
          </EmptyState>
        ) : (
          <ul className={styles.taskList}>
            {shown.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                agent={task.agentId ? agentById.get(task.agentId) : undefined}
                projectName={task.projectId ? (projectName.get(task.projectId) ?? null) : null}
              />
            ))}
          </ul>
        )}
      </div>
    </Page>
  );
}
