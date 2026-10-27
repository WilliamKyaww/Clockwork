import { errorMessage } from '../../api/client.ts';
import { useAgents, useApprovals } from '../../api/queries.ts';
import { Notice } from '../../components/Notice.tsx';
import { EmptyState, Page, Section } from '../../components/Page.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { plural } from '../../lib/format.ts';
import { ApprovalCard, ApprovalHistoryRow } from './ApprovalCard.tsx';
import styles from './Approvals.module.css';

export function ApprovalsPage() {
  const pending = useApprovals('pending');
  const all = useApprovals('all');
  const { data: agents = [] } = useAgents();
  const decided = (all.data ?? []).filter((approval) => approval.status !== 'pending').slice(0, 25);

  return (
    <Page
      title="Approvals"
      description="Actions an agent asked to take that its autonomy profile does not allow on its own. Nothing happens until you decide."
    >
      <Section
        title="Waiting for you"
        id="approvals-waiting"
        aside={
          pending.data && pending.data.length > 0
            ? plural(pending.data.length, 'request')
            : undefined
        }
      >
        {pending.isPending ? (
          <p className={styles.muted}>
            <Spinner size={14} /> Loading approvals…
          </p>
        ) : pending.isError ? (
          <Notice tone="fail">{errorMessage(pending.error)}</Notice>
        ) : pending.data.length === 0 ? (
          <EmptyState title="Nothing is waiting for you">
            When an agent wants to do something that needs your approval, the request appears here
            and in the rail, and the task waits.
          </EmptyState>
        ) : (
          <div className={styles.cards}>
            {pending.data.map((approval) => (
              <ApprovalCard
                key={approval.id}
                approval={approval}
                agent={agents.find((agent) => agent.id === approval.agentId)}
              />
            ))}
          </div>
        )}
      </Section>

      <Section title="Decided recently" id="approvals-history">
        {decided.length === 0 ? (
          <EmptyState title="No decisions yet" />
        ) : (
          <ul className={styles.history}>
            {decided.map((approval) => (
              <ApprovalHistoryRow key={approval.id} approval={approval} />
            ))}
          </ul>
        )}
      </Section>
    </Page>
  );
}
