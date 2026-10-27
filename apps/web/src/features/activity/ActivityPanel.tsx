import type { AgentDto, ApprovalDto, TaskDto } from '@clockwork/shared';
import { Link } from 'react-router';
import { useAgents, useApprovals, useTasks } from '../../api/queries.ts';
import { IdleLine, StationMark } from '../../components/Signage.tsx';
import { formatWhen } from '../../lib/format.ts';
import { isActive, TASK_STATUS_LABELS, taskNow, taskStation } from '../../lib/tasks.ts';
import styles from './ActivityPanel.module.css';

export function WaitingList({
  approvals,
  limit = 5,
}: {
  approvals: ApprovalDto[];
  limit?: number;
}) {
  return (
    <ul className={styles.items}>
      {approvals.slice(0, limit).map((approval) => (
        <li key={approval.id} className={styles.item}>
          <StationMark state="hold" label="Waiting for you" />
          <span className={styles.itemText}>
            <Link to="/approvals" className={styles.itemTitle}>
              {approval.title}
            </Link>
            <span className={styles.itemMeta}>
              {approval.agentName} · {approval.taskTitle}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function TaskList({ tasks, agents }: { tasks: TaskDto[]; agents: AgentDto[] }) {
  return (
    <ul className={styles.items}>
      {tasks.map((task) => {
        const agent = agents.find((item) => item.id === task.agentId);
        return (
          <li key={task.id} className={styles.item}>
            <StationMark
              state={taskStation(task.status)}
              colour={agent ? `var(--line-${agent.colour})` : undefined}
              label={TASK_STATUS_LABELS[task.status]}
            />
            <span className={styles.itemText}>
              <Link to={`/tasks/${task.id}`} className={styles.itemTitle}>
                {task.title}
              </Link>
              <span className={styles.itemMeta}>
                {task.agentName} ·{' '}
                {isActive(task)
                  ? taskNow(task)
                  : `${TASK_STATUS_LABELS[task.status]} ${formatWhen(task.finishedAt ?? task.updatedAt)}`}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * "Running now": live agent work and anything waiting for the user, beside
 * the conversation. Everything shown comes from recorded task state.
 */
export function ActivityPanel({ onHide }: { onHide?: () => void }) {
  const { data: pending = [] } = useApprovals('pending');
  const { data: tasks = [] } = useTasks();
  const { data: agents = [] } = useAgents();
  const running = tasks.filter((task) => task.status === 'running' || task.status === 'queued');
  const finished = tasks.filter((task) => !isActive(task)).slice(0, 3);

  return (
    <aside className={styles.panel} aria-labelledby="activity-heading" data-scroll-region="">
      <div className={styles.head}>
        <h2 id="activity-heading" className={styles.title}>
          Running now
        </h2>
        {onHide ? (
          <button type="button" className={styles.hide} onClick={onHide}>
            Hide
          </button>
        ) : null}
      </div>

      <section className={styles.block} aria-labelledby="activity-waiting">
        <h3 id="activity-waiting" className={styles.blockTitle}>
          Waiting for you
        </h3>
        {pending.length === 0 ? (
          <p className={styles.empty}>Nothing needs your approval.</p>
        ) : (
          <>
            <WaitingList approvals={pending} />
            <Link to="/approvals" className={styles.link}>
              Review {pending.length === 1 ? 'the request' : `all ${pending.length} requests`}
            </Link>
          </>
        )}
      </section>

      <section className={styles.block} aria-labelledby="activity-tasks">
        <h3 id="activity-tasks" className={styles.blockTitle}>
          Agent tasks
        </h3>
        {running.length === 0 ? (
          <>
            <IdleLine label="No agent task is running" />
            <p className={styles.empty}>No agent tasks are running.</p>
          </>
        ) : (
          <TaskList tasks={running} agents={agents} />
        )}
        {finished.length > 0 ? (
          <>
            <h4 className={styles.subTitle}>Finished recently</h4>
            <TaskList tasks={finished} agents={agents} />
          </>
        ) : null}
        <Link to={agents.length === 0 ? '/agents' : '/tasks'} className={styles.link}>
          {agents.length === 0 ? 'Create an agent' : 'All tasks'}
        </Link>
      </section>
    </aside>
  );
}
