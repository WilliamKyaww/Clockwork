import type { ActionCategory, AgentDetailDto, Decision } from '@clockwork/shared';
import { ACTION_CATEGORIES, CATEGORY_INFO } from '@clockwork/shared';
import { ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { errorMessage } from '../../api/client.ts';
import { useAddAgentRule, useRemoveAgentRule } from '../../api/queries.ts';
import { Button, IconButton } from '../../components/Button.tsx';
import { Field, SelectInput, TextInput } from '../../components/Field.tsx';
import { Notice } from '../../components/Notice.tsx';
import { EmptyState, Section } from '../../components/Page.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { StationMark } from '../../components/Signage.tsx';
import { DECISION_LABELS, DECISION_STATIONS } from '../../lib/tasks.ts';
import styles from './Agents.module.css';

const RULE_DECISIONS: { value: Decision; label: string }[] = [
  { value: 'allow', label: 'Allow' },
  { value: 'ask', label: 'Ask first' },
  { value: 'deny', label: 'Never' },
];

/** How a rule reads as a sentence: "Ask before creating files under notes/drafts/". */
const RULE_SENTENCES: Record<Decision, string> = {
  allow: 'Allow',
  ask: 'Ask before',
  deny: 'Never allow',
};

/** Categories a rule can usefully target: something a tool can do, and not fixed by the floor. */
const RULE_CATEGORIES = ACTION_CATEGORIES.filter(
  (category) => CATEGORY_INFO[category].available && !CATEGORY_INFO[category].humanOnly,
);

function scopeKind(category: ActionCategory): 'path' | 'domain' | null {
  if (category.startsWith('workspace.')) {
    return 'path';
  }
  if (category.startsWith('network.')) {
    return 'domain';
  }
  return null;
}

function PermissionTable({ agent }: { agent: AgentDetailDto }) {
  const [showAll, setShowAll] = useState(false);
  const available = agent.permissions.filter((permission) => permission.available);
  const later = agent.permissions.filter((permission) => !permission.available);
  const rows = showAll ? [...available, ...later] : available;

  return (
    <div className={styles.stack}>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Action</th>
              <th scope="col">Decision</th>
              <th scope="col">Why</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((permission) => (
              <tr key={permission.category} data-available={permission.available}>
                <td>
                  <span className={styles.actionLabel}>{permission.label}</span>
                  {permission.available ? null : (
                    <span className={styles.actionNote}>No tool does this yet</span>
                  )}
                </td>
                <td>
                  <span className={styles.decision}>
                    <StationMark
                      state={DECISION_STATIONS[permission.decision]}
                      label={DECISION_LABELS[permission.decision]}
                    />
                    {DECISION_LABELS[permission.decision]}
                  </span>
                </td>
                <td className={styles.reason}>{permission.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {later.length > 0 ? (
        <button
          type="button"
          className={styles.disclosure}
          aria-expanded={showAll}
          onClick={() => setShowAll((value) => !value)}
        >
          {showAll ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
          {showAll
            ? 'Hide actions no tool performs yet'
            : `Show ${later.length} actions no tool performs yet`}
        </button>
      ) : null}
    </div>
  );
}

function RuleForm({ agentId }: { agentId: string }) {
  const add = useAddAgentRule();
  const [category, setCategory] = useState<ActionCategory>(RULE_CATEGORIES[0] ?? 'workspace.read');
  const [decision, setDecision] = useState<Decision>('ask');
  const [scope, setScope] = useState('');
  const [error, setError] = useState<string | null>(null);
  const kind = scopeKind(category);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const value = scope.trim();
    add.mutate(
      {
        agentId,
        input: {
          category,
          decision,
          ...(value && kind === 'path' ? { pathPrefix: value } : {}),
          ...(value && kind === 'domain' ? { domain: value.toLowerCase() } : {}),
        },
      },
      {
        onSuccess: () => setScope(''),
        onError: (failure) => setError(errorMessage(failure)),
      },
    );
  };

  return (
    <form onSubmit={submit} className={styles.stack} aria-label="Add a rule">
      <div className={styles.ruleForm}>
        <Field label="Action">
          {(props) => (
            <SelectInput
              {...props}
              value={category}
              onChange={(event) => {
                setCategory(event.target.value as ActionCategory);
                setScope('');
              }}
            >
              {RULE_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {CATEGORY_INFO[item].label}
                </option>
              ))}
            </SelectInput>
          )}
        </Field>
        <div className={styles.stack}>
          <span className={styles.actionLabel}>Decision</span>
          <Segmented
            label="Decision"
            value={decision}
            options={RULE_DECISIONS}
            onChange={setDecision}
            size="sm"
          />
        </div>
        <Field
          label={
            kind === 'domain'
              ? 'Only for this site (optional)'
              : 'Only under this folder (optional)'
          }
        >
          {(props) => (
            <TextInput
              {...props}
              value={scope}
              spellCheck={false}
              placeholder={kind === 'domain' ? 'docs.python.org' : 'notes/drafts/'}
              disabled={kind === null}
              onChange={(event) => setScope(event.target.value)}
            />
          )}
        </Field>
        <Button type="submit" busy={add.isPending}>
          Add rule
        </Button>
      </div>
      <p className={styles.hint}>
        Folder paths start with the workspace name, as in the approval cards (for example{' '}
        <code>notes/drafts/</code>). A “never” rule always wins over “allow” and “ask first”.
      </p>
      {error ? <Notice tone="fail">{error}</Notice> : null}
    </form>
  );
}

/** What an agent may do, from the same engine that enforces it, plus its standing rules. */
export function AgentPermissions({ agent }: { agent: AgentDetailDto }) {
  const remove = useRemoveAgentRule();
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <Section
        title="What this agent may do"
        id="agent-permissions"
        aside="Based on the saved settings. The safety floor applies on top and cannot be changed."
      >
        <PermissionTable agent={agent} />
      </Section>

      <Section
        title="Rules"
        id="agent-rules"
        aside="Exceptions to the profile, for a folder or a site. Approvals marked “always” add rules here."
      >
        {agent.rules.length === 0 ? (
          <EmptyState title="No rules yet" />
        ) : (
          <ul className={styles.rules}>
            {agent.rules.map((rule) => {
              const action = CATEGORY_INFO[rule.category].gerund;
              const where = rule.pathPrefix
                ? `under ${rule.pathPrefix}`
                : rule.domain
                  ? `on ${rule.domain}`
                  : 'everywhere';
              const lead = RULE_SENTENCES[rule.decision];
              return (
                <li key={rule.id} className={styles.rule}>
                  <span className={styles.ruleText}>
                    <StationMark
                      state={DECISION_STATIONS[rule.decision]}
                      label={RULE_DECISIONS.find((item) => item.value === rule.decision)?.label}
                    />
                    <span>
                      <strong>{lead}</strong> {action} {where}
                    </span>
                    <span className={styles.ruleSource}>
                      {rule.source === 'approval' ? 'From an approval' : 'Added by you'}
                    </span>
                  </span>
                  <IconButton
                    label={`Remove rule: ${lead} ${action} ${where}`}
                    icon={<Trash2 aria-hidden="true" />}
                    size="sm"
                    onClick={() =>
                      remove.mutate(
                        { agentId: agent.id, ruleId: rule.id },
                        { onError: (failure) => setError(errorMessage(failure)) },
                      )
                    }
                  />
                </li>
              );
            })}
          </ul>
        )}
        {error ? <Notice tone="fail">{error}</Notice> : null}
        <RuleForm agentId={agent.id} />
      </Section>
    </>
  );
}
