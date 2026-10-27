import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import {
  useAgents,
  useApprovals,
  useConversations,
  useModels,
  useProviders,
  useSettings,
  useTasks,
  useUsageSummary,
} from '../../api/queries.ts';
import { EmptyState, Page, Section } from '../../components/Page.tsx';
import { IdleLine, RouteLine, StationMark } from '../../components/Signage.tsx';
import { formatCompact, formatCount, formatWhen, plural } from '../../lib/format.ts';
import { lineColourFor } from '../../lib/line-colours.ts';
import { isActive } from '../../lib/tasks.ts';
import { TaskList, WaitingList } from '../activity/ActivityPanel.tsx';
import { SetupPrompt } from '../chat/SetupPrompt.tsx';
import { GettingStarted } from './GettingStarted.tsx';
import styles from './OverviewPage.module.css';

const today = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

export function OverviewPage() {
  const { data: conversations = [] } = useConversations();
  const providersQuery = useProviders();
  const providers = providersQuery.data ?? [];
  const { data: models = [] } = useModels();
  const { data: settings } = useSettings();
  const { data: usage } = useUsageSummary(1);
  const { data: pending = [] } = useApprovals('pending');
  const { data: tasks = [] } = useTasks();
  const { data: agents = [] } = useAgents();
  const active = tasks.filter(isActive).filter((task) => task.status !== 'waiting_approval');
  const finished = tasks.filter((task) => !isActive(task)).slice(0, 5);

  const provider =
    providers.find((item) => item.id === settings?.defaultProviderId) ?? providers[0];
  const defaultModel = models.find(
    (model) =>
      model.providerId === settings?.defaultProviderId && model.id === settings?.defaultModelId,
  );

  return (
    <Page title="Overview" width="wide" description={today.format(new Date())}>
      {providersQuery.isSuccess && providers.length === 0 ? <SetupPrompt /> : null}
      <GettingStarted />
      <div className={styles.grid}>
        <div className={styles.main}>
          <Section
            title="Waiting for you"
            id="overview-waiting"
            aside={pending.length > 0 ? plural(pending.length, 'request') : undefined}
          >
            {pending.length === 0 ? (
              <EmptyState title="Nothing needs your approval">
                When an agent asks to do something its autonomy profile does not allow on its own,
                the request appears here.
              </EmptyState>
            ) : (
              <>
                <WaitingList approvals={pending} limit={6} />
                <Link to="/approvals" className={styles.inlineLink}>
                  Review approvals <ArrowRight aria-hidden="true" />
                </Link>
              </>
            )}
          </Section>

          <Section
            title="Running now"
            id="overview-running"
            aside={
              <Link to="/tasks?new=1" className={styles.inlineLink}>
                New task <ArrowRight aria-hidden="true" />
              </Link>
            }
          >
            {active.length === 0 ? (
              <>
                <IdleLine label="No agent task is running" />
                <EmptyState title="No agent tasks are running">
                  {agents.length === 0 ? (
                    <>
                      Create an agent in <Link to="/agents/new">Agents</Link>, then give it a task.
                    </>
                  ) : (
                    'Tasks you give to agents show their progress here as they work.'
                  )}
                </EmptyState>
              </>
            ) : (
              <TaskList tasks={active} agents={agents} />
            )}
            {finished.length > 0 ? (
              <>
                <h3 className={styles.subTitle}>Finished recently</h3>
                <TaskList tasks={finished} agents={agents} />
                <Link to="/tasks" className={styles.inlineLink}>
                  All tasks <ArrowRight aria-hidden="true" />
                </Link>
              </>
            ) : null}
          </Section>

          <Section
            title="Recent conversations"
            id="overview-conversations"
            aside={
              <Link to="/chat" className={styles.inlineLink}>
                New conversation <ArrowRight aria-hidden="true" />
              </Link>
            }
          >
            {conversations.length === 0 ? (
              <EmptyState title="No conversations yet" />
            ) : (
              <ul className={styles.list}>
                {conversations.slice(0, 8).map((conversation) => (
                  <li key={conversation.id}>
                    <Link to={`/chat/${conversation.id}`} className={styles.listLink}>
                      <span className={styles.listTitle}>{conversation.title}</span>
                      <span className={styles.listMeta}>
                        {conversation.modelId ? (
                          <span className={styles.code}>{conversation.modelId}</span>
                        ) : null}
                        <span>
                          {formatWhen(conversation.lastMessageAt ?? conversation.createdAt)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div className={styles.side}>
          <Section title="Last 24 hours" id="overview-usage">
            {usage && usage.totals.calls > 0 ? (
              <>
                <dl className={styles.figures}>
                  <div>
                    <dt>Calls</dt>
                    <dd>{formatCount(usage.totals.calls)}</dd>
                  </div>
                  <div>
                    <dt>Tokens</dt>
                    <dd>{formatCompact(usage.totals.totalTokens)}</dd>
                  </div>
                  <div>
                    <dt>Estimated calls</dt>
                    <dd>{formatCount(usage.totals.estimatedCalls)}</dd>
                  </div>
                  <div>
                    <dt>Failed</dt>
                    <dd>{formatCount(usage.totals.failedCalls)}</dd>
                  </div>
                </dl>
                <ul className={styles.models}>
                  {usage.byServedModel.slice(0, 4).map((row) => (
                    <li key={row.key}>
                      <span className={styles.code}>{row.label}</span>
                      <span className={styles.num}>{formatCompact(row.totalTokens)}</span>
                    </li>
                  ))}
                </ul>
                <Link to="/usage" className={styles.inlineLink}>
                  All usage <ArrowRight aria-hidden="true" />
                </Link>
              </>
            ) : (
              <EmptyState title="No model calls yet today" />
            )}
          </Section>

          <Section title="Model route" id="overview-route">
            {provider ? (
              <>
                <RouteLine
                  label={`Default route: Clockwork to ${provider.name} to ${settings?.defaultModelId ?? 'no default model'}`}
                  stops={[
                    { label: 'Clockwork' },
                    {
                      label: provider.name,
                      colour: lineColourFor(provider.id),
                      state: provider.health.state === 'error' ? 'failed' : 'passed',
                    },
                    {
                      label: defaultModel?.id ?? settings?.defaultModelId ?? 'No default model',
                      code: true,
                      state: 'pending',
                    },
                  ]}
                />
                <p className={styles.status}>
                  <StationMark
                    state={
                      provider.health.state === 'ok'
                        ? 'passed'
                        : provider.health.state === 'error'
                          ? 'failed'
                          : 'pending'
                    }
                    colour={provider.health.state === 'ok' ? 'var(--ok)' : undefined}
                  />
                  {provider.health.message ?? 'Connection not checked yet.'}
                </p>
                <Link to="/settings/providers" className={styles.inlineLink}>
                  Providers and models <ArrowRight aria-hidden="true" />
                </Link>
              </>
            ) : (
              <EmptyState title="No provider connected" />
            )}
          </Section>
        </div>
      </div>
      <p className={styles.footnote}>
        To open Clockwork on this page or on chat, choose a start screen in{' '}
        <Link to="/settings/appearance">Settings → Appearance</Link>.
      </p>
    </Page>
  );
}
