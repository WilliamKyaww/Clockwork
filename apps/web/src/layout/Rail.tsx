import type { ProviderDto } from '@clockwork/shared';
import {
  Activity,
  BookMarked,
  CalendarClock,
  ChartColumn,
  CircleDot,
  Folder,
  ListChecks,
  MessagesSquare,
  Plus,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import {
  useAgents,
  useApprovals,
  useConversations,
  useMemories,
  useProviders,
  useSettings,
  useTasks,
} from '../api/queries.ts';
import { RouteDisc } from '../components/Signage.tsx';
import { formatWhen, plural } from '../lib/format.ts';
import styles from './Rail.module.css';

export function Wordmark() {
  return (
    <Link to="/" className={styles.wordmark} aria-label="Clockwork home">
      <span className={styles.mark} aria-hidden="true" />
      Clockwork
    </Link>
  );
}

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  count?: { value: number; label: string; tone: 'hold' | 'quiet' };
}

const NAV: NavItem[] = [
  { to: '/overview', label: 'Overview', icon: <Activity aria-hidden="true" /> },
  { to: '/chat', label: 'Chat', icon: <MessagesSquare aria-hidden="true" /> },
  { to: '/tasks', label: 'Tasks', icon: <ListChecks aria-hidden="true" /> },
  { to: '/schedules', label: 'Schedules', icon: <CalendarClock aria-hidden="true" /> },
  { to: '/approvals', label: 'Approvals', icon: <ShieldCheck aria-hidden="true" /> },
  { to: '/agents', label: 'Agents', icon: <CircleDot aria-hidden="true" /> },
  { to: '/projects', label: 'Projects', icon: <Folder aria-hidden="true" /> },
  { to: '/memory', label: 'Memory', icon: <BookMarked aria-hidden="true" /> },
  { to: '/usage', label: 'Usage', icon: <ChartColumn aria-hidden="true" /> },
];

function navClass({ isActive }: { isActive: boolean }): string {
  return isActive ? `${styles.navLink} ${styles.active}` : (styles.navLink ?? '');
}

function ProviderStatus({
  providers,
  defaultId,
}: {
  providers: ProviderDto[];
  defaultId: string | null;
}) {
  const provider = providers.find((item) => item.id === defaultId) ?? providers[0];
  if (!provider) {
    return (
      <Link to="/settings/providers" className={styles.footLink}>
        <span className={styles.footTitle}>No provider yet</span>
        <span className={styles.footText}>Connect a provider to start</span>
      </Link>
    );
  }
  const state =
    provider.health.state === 'ok'
      ? `Connected${provider.health.readyModelCount !== null ? ` · ${provider.health.readyModelCount} ready` : ''}`
      : provider.health.state === 'error'
        ? 'Last check failed'
        : 'Not checked yet';
  return (
    <Link to="/settings/providers" className={styles.footLink}>
      <span className={styles.footTitle}>
        <span className={styles.health} data-state={provider.health.state} aria-hidden="true" />
        {provider.name}
      </span>
      <span className={styles.footText}>{state}</span>
    </Link>
  );
}

export function Rail() {
  const { data: conversations = [] } = useConversations();
  const { data: providers = [] } = useProviders();
  const { data: settings } = useSettings();
  const { data: tasks = [] } = useTasks();
  const { data: pending = [] } = useApprovals('pending');
  const { data: agents = [] } = useAgents();
  const { data: proposals = [] } = useMemories({ status: 'pending_review' });

  const active = tasks.filter(
    (task) => task.status === 'running' || task.status === 'queued',
  ).length;
  const counts: Record<string, NavItem['count']> = {
    '/tasks': {
      value: active,
      label: `${plural(active, 'task')} running or queued`,
      tone: 'quiet',
    },
    '/approvals': {
      value: pending.length,
      label: `${plural(pending.length, 'approval')} waiting for you`,
      tone: 'hold',
    },
    '/memory': {
      value: proposals.length,
      label: `${plural(proposals.length, 'proposed memory', 'proposed memories')} to review`,
      tone: 'hold',
    },
  };
  const nav = NAV.map((item) => ({ ...item, count: counts[item.to] }));

  return (
    <nav className={styles.rail} aria-label="Main">
      <div className={styles.top}>
        <Wordmark />
        <Link to="/chat" className={styles.newButton}>
          <Plus aria-hidden="true" />
          New conversation
        </Link>
      </div>

      <div className={styles.scroll}>
        <ul className={styles.nav}>
          {nav.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                className={navClass}
                end={item.to === '/chat' ? false : undefined}
              >
                {item.icon}
                <span className={styles.navLabel}>{item.label}</span>
                {item.count && item.count.value > 0 ? (
                  <>
                    <span className={styles.count} data-tone={item.count.tone} aria-hidden="true">
                      {item.count.value}
                    </span>
                    <span className="visually-hidden">{item.count.label}</span>
                  </>
                ) : null}
              </NavLink>
            </li>
          ))}
        </ul>

        {agents.length > 0 ? (
          <div className={styles.group}>
            <h2 className={styles.groupTitle}>Agents</h2>
            <ul className={styles.conversations}>
              {agents.slice(0, 8).map((agent) => (
                <li key={agent.id}>
                  <NavLink to={`/agents/${agent.id}`} className={navClass}>
                    <RouteDisc letter={agent.letter} colour={agent.colour} size="sm" />
                    <span className={styles.convTitle}>{agent.name}</span>
                    {agent.enabled ? null : <span className={styles.convTime}>Off</span>}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className={styles.group}>
          <h2 className={styles.groupTitle}>Conversations</h2>
          {conversations.length === 0 ? (
            <p className={styles.groupEmpty}>None yet.</p>
          ) : (
            <ul className={styles.conversations}>
              {conversations.slice(0, 12).map((conversation) => (
                <li key={conversation.id}>
                  <NavLink to={`/chat/${conversation.id}`} className={navClass}>
                    <span className={styles.convTitle}>{conversation.title}</span>
                    <span className={styles.convTime}>
                      {formatWhen(conversation.lastMessageAt ?? conversation.createdAt)}
                    </span>
                  </NavLink>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className={styles.foot}>
        <ProviderStatus providers={providers} defaultId={settings?.defaultProviderId ?? null} />
        <NavLink to="/settings" className={navClass}>
          <Settings aria-hidden="true" />
          <span className={styles.navLabel}>Settings</span>
        </NavLink>
      </div>
    </nav>
  );
}
