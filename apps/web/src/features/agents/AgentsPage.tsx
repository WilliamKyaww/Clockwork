import type { AgentDto, NetworkPolicy } from '@clockwork/shared';
import { PROFILE_INFO } from '@clockwork/shared';
import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { errorMessage } from '../../api/client.ts';
import { useAgents, useSettings } from '../../api/queries.ts';
import { ButtonLink } from '../../components/Button.tsx';
import { Notice } from '../../components/Notice.tsx';
import { EmptyState, Page } from '../../components/Page.tsx';
import { RouteDisc } from '../../components/Signage.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { toolLabel } from '../../lib/tasks.ts';
import styles from './Agents.module.css';

export function networkLabel(network: NetworkPolicy): string {
  switch (network.mode) {
    case 'off':
      return 'Off';
    case 'allowlist':
      return network.domains.length === 1
        ? `Only ${network.domains[0]}`
        : `Only ${network.domains.length} listed sites`;
    case 'public':
      return 'Public web';
  }
}

function AgentRow({ agent, defaultModel }: { agent: AgentDto; defaultModel: string | null }) {
  return (
    <li className={styles.row}>
      <RouteDisc letter={agent.letter} colour={agent.colour} size="lg" />
      <div className={styles.rowMain}>
        <div className={styles.rowTitle}>
          <h2>
            <Link to={`/agents/${agent.id}`}>{agent.name}</Link>
          </h2>
          {agent.enabled ? null : <span className={styles.tagOff}>Off</span>}
        </div>
        {agent.description ? <p className={styles.description}>{agent.description}</p> : null}
        <dl className={styles.facts}>
          <div className={styles.factGroup}>
            <dt>Autonomy</dt>
            <dd>{PROFILE_INFO[agent.autonomy].label}</dd>
          </div>
          <div className={styles.factGroup}>
            <dt>Model</dt>
            <dd>
              {agent.modelId ? (
                <span className={styles.mono}>{agent.modelId}</span>
              ) : (
                <>
                  Default
                  {defaultModel ? <span className={styles.mono}> ({defaultModel})</span> : null}
                </>
              )}
            </dd>
          </div>
          <div className={styles.factGroup}>
            <dt>Tools</dt>
            <dd>{agent.tools.length > 0 ? agent.tools.map(toolLabel).join(', ') : 'None'}</dd>
          </div>
          <div className={styles.factGroup}>
            <dt>Internet</dt>
            <dd>{networkLabel(agent.network)}</dd>
          </div>
        </dl>
      </div>
      <div className={styles.rowActions}>
        {agent.enabled ? (
          <ButtonLink to={`/tasks?new=1&agent=${agent.id}`} size="sm">
            Give a task
          </ButtonLink>
        ) : null}
        <ButtonLink to={`/agents/${agent.id}`} size="sm" variant="ghost">
          Edit
        </ButtonLink>
      </div>
    </li>
  );
}

export function AgentsPage() {
  const { data: agents, isPending, isError, error } = useAgents();
  const { data: settings } = useSettings();

  return (
    <Page
      title="Agents"
      description="Each agent has its own instructions, model, tools and autonomy profile. Clockwork checks every action an agent takes against them."
      actions={
        <ButtonLink to="/agents/new" variant="primary" icon={<Plus aria-hidden="true" />}>
          New agent
        </ButtonLink>
      }
    >
      {isPending ? (
        <p className={styles.muted}>
          <Spinner size={14} /> Loading agents…
        </p>
      ) : isError ? (
        <Notice tone="fail">{errorMessage(error)}</Notice>
      ) : agents.length === 0 ? (
        <EmptyState
          title="No agents yet"
          action={
            <ButtonLink to="/agents/new" variant="primary" icon={<Plus aria-hidden="true" />}>
              Create an agent
            </ButtonLink>
          }
        >
          An agent works through a task on its own: it reads files, visits pages or writes notes
          with the tools you give it, and asks you first whenever its autonomy profile says so.
        </EmptyState>
      ) : (
        <ul className={styles.list}>
          {agents.map((agent) => (
            <AgentRow
              key={agent.id}
              agent={agent}
              defaultModel={settings?.defaultModelId ?? null}
            />
          ))}
        </ul>
      )}
    </Page>
  );
}
