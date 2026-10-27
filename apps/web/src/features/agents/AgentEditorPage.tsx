import type {
  ActionCategory,
  AgentColour,
  AgentDetailDto,
  AutonomyProfile,
  CreateAgentInput,
  Decision,
  NetworkPolicy,
  PresetProfile,
} from '@clockwork/shared';
import {
  ACTION_CATEGORIES,
  AGENT_COLOURS,
  AUTONOMY_PROFILES,
  CATEGORY_INFO,
  DEFAULT_AGENT_LIMITS,
  PROFILE_DEFAULTS,
  PROFILE_INFO,
} from '@clockwork/shared';
import { Copy, Power, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { errorMessage } from '../../api/client.ts';
import {
  useAgent,
  useCreateAgent,
  useDeleteAgent,
  useDuplicateAgent,
  useModels,
  useProviders,
  useSettings,
  useTools,
  useUpdateAgent,
} from '../../api/queries.ts';
import { Button, ButtonLink } from '../../components/Button.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { Field, SelectInput, TextArea, TextInput } from '../../components/Field.tsx';
import { Notice } from '../../components/Notice.tsx';
import { Page, Section } from '../../components/Page.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { RouteDisc } from '../../components/Signage.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { ModelPicker, type ModelRef } from '../chat/ModelPicker.tsx';
import { AgentPermissions } from './AgentPermissions.tsx';
import styles from './Agents.module.css';

const DOMAIN = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

const NETWORK_OPTIONS: { value: NetworkPolicy['mode']; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'allowlist', label: 'Listed sites only' },
  { value: 'public', label: 'Public web' },
];

const BASE_PROFILES: { value: PresetProfile; label: string }[] = [
  { value: 'manual', label: 'Manual' },
  { value: 'supervised', label: 'Supervised' },
  { value: 'autonomous', label: 'Autonomous' },
];

const DECISION_WORDS: Record<Decision, string> = {
  allow: 'Allow',
  ask: 'Ask first',
  deny: 'Never',
};

interface Draft {
  name: string;
  description: string;
  instructions: string;
  letter: string;
  colour: AgentColour | null;
  model: ModelRef | null;
  autonomy: AutonomyProfile;
  baseProfile: PresetProfile;
  overrides: Partial<Record<ActionCategory, Decision>>;
  tools: string[];
  networkMode: NetworkPolicy['mode'];
  domains: string;
  maxModelCalls: string;
  maxTotalTokens: string;
  maxWallTimeMinutes: string;
  /** Empty for no daily limit. */
  maxTokensPerDay: string;
}

function draftFrom(agent: AgentDetailDto | undefined): Draft {
  return {
    name: agent?.name ?? '',
    description: agent?.description ?? '',
    instructions: agent?.instructions ?? '',
    letter: agent?.letter ?? '',
    colour: agent?.colour ?? null,
    model:
      agent?.providerId && agent.modelId
        ? { providerId: agent.providerId, modelId: agent.modelId }
        : null,
    autonomy: agent?.autonomy ?? 'supervised',
    baseProfile: agent?.baseProfile ?? 'supervised',
    overrides: agent?.overrides ?? {},
    tools: agent?.tools ?? ['list_files', 'read_file'],
    networkMode: agent?.network.mode ?? 'off',
    domains: agent?.network.domains.join('\n') ?? '',
    maxModelCalls: String(agent?.limits.maxModelCalls ?? DEFAULT_AGENT_LIMITS.maxModelCalls),
    maxTotalTokens: String(agent?.limits.maxTotalTokens ?? DEFAULT_AGENT_LIMITS.maxTotalTokens),
    maxWallTimeMinutes: String(
      agent?.limits.maxWallTimeMinutes ?? DEFAULT_AGENT_LIMITS.maxWallTimeMinutes,
    ),
    maxTokensPerDay:
      agent?.limits.maxTokensPerDay != null ? String(agent.limits.maxTokensPerDay) : '',
  };
}

type Errors = Partial<
  Record<
    | 'name'
    | 'letter'
    | 'domains'
    | 'maxModelCalls'
    | 'maxTotalTokens'
    | 'maxWallTimeMinutes'
    | 'maxTokensPerDay',
    string
  >
>;

function whole(
  value: string,
  min: number,
  max: number,
  what: string,
): [number | null, string | null] {
  // People write large numbers with separators: "1,000,000" or "1 000 000".
  const number = Number(value.replace(/[\s,_]/g, ''));
  if (!Number.isInteger(number) || number < min || number > max) {
    return [
      null,
      `Enter a whole number of ${what} between ${min.toLocaleString('en-GB')} and ${max.toLocaleString('en-GB')}.`,
    ];
  }
  return [number, null];
}

function validate(draft: Draft): { input: CreateAgentInput | null; errors: Errors } {
  const errors: Errors = {};
  if (!draft.name.trim()) {
    errors.name = 'Give the agent a name.';
  }
  if (draft.letter && !/^[A-Za-z0-9]$/.test(draft.letter)) {
    errors.letter = 'Use one letter or digit.';
  }
  const domains = draft.domains
    .split(/[\s,]+/)
    .map((domain) =>
      domain
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/\/.*$/, ''),
    )
    .filter(Boolean);
  const invalid = domains.filter((domain) => !DOMAIN.test(domain));
  if (invalid.length > 0) {
    errors.domains = `Not a domain: ${invalid.join(', ')}. Enter names such as docs.python.org.`;
  } else if (draft.networkMode === 'allowlist' && domains.length === 0) {
    errors.domains = 'List at least one site, or choose another option.';
  }
  const [maxModelCalls, callsError] = whole(draft.maxModelCalls, 1, 100, 'calls');
  const [maxTotalTokens, tokensError] = whole(draft.maxTotalTokens, 1000, 5_000_000, 'tokens');
  const [maxWallTimeMinutes, minutesError] = whole(draft.maxWallTimeMinutes, 1, 240, 'minutes');
  if (callsError) errors.maxModelCalls = callsError;
  if (tokensError) errors.maxTotalTokens = tokensError;
  if (minutesError) errors.maxWallTimeMinutes = minutesError;
  const [maxTokensPerDay, dailyError] = draft.maxTokensPerDay.trim()
    ? whole(draft.maxTokensPerDay, 1000, 100_000_000, 'tokens')
    : [null, null];
  if (dailyError) errors.maxTokensPerDay = dailyError;
  if (
    Object.keys(errors).length > 0 ||
    maxModelCalls === null ||
    maxTotalTokens === null ||
    maxWallTimeMinutes === null
  ) {
    return { input: null, errors };
  }
  return {
    errors,
    input: {
      name: draft.name.trim(),
      description: draft.description.trim(),
      instructions: draft.instructions.trim(),
      ...(draft.letter ? { letter: draft.letter.toUpperCase() } : {}),
      ...(draft.colour ? { colour: draft.colour } : {}),
      providerId: draft.model?.providerId ?? null,
      modelId: draft.model?.modelId ?? null,
      autonomy: draft.autonomy,
      baseProfile: draft.baseProfile,
      overrides: draft.autonomy === 'custom' ? draft.overrides : {},
      tools: draft.tools,
      network: { mode: draft.networkMode, domains: [...new Set(domains)] },
      limits: { maxModelCalls, maxTotalTokens, maxWallTimeMinutes, maxTokensPerDay },
    },
  };
}

function networkHint(mode: NetworkPolicy['mode'], autonomy: AutonomyProfile): string {
  if (mode === 'off') {
    return 'The agent cannot visit any site. Web tools are not offered to it.';
  }
  if (mode === 'allowlist') {
    return 'The agent can visit only these sites and their subdomains. Anything else is refused without asking you.';
  }
  return autonomy === 'manual'
    ? 'The agent asks before visiting any page. Listed sites still need approval under Manual.'
    : 'The agent asks before visiting a site that is not listed. Private and local network addresses are always blocked.';
}

function OverrideTable({
  base,
  overrides,
  onChange,
}: {
  base: PresetProfile;
  overrides: Partial<Record<ActionCategory, Decision>>;
  onChange: (next: Partial<Record<ActionCategory, Decision>>) => void;
}) {
  const categories = [...ACTION_CATEGORIES].sort(
    (a, b) => Number(CATEGORY_INFO[b].available) - Number(CATEGORY_INFO[a].available),
  );
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Action</th>
            <th scope="col">Decision</th>
          </tr>
        </thead>
        <tbody>
          {categories.map((category) => {
            const info = CATEGORY_INFO[category];
            const fixed = info.alwaysDenied || info.humanOnly;
            const profileDecision = PROFILE_DEFAULTS[base][category];
            return (
              <tr key={category} data-available={info.available}>
                <td>
                  <span className={styles.actionLabel}>{info.label}</span>
                  <span className={styles.actionNote}>
                    {info.available ? info.description : 'No tool does this yet'}
                  </span>
                </td>
                <td className={styles.overrideCell}>
                  {fixed ? (
                    <span className={styles.reason}>
                      {info.humanOnly ? 'Always handed to you' : 'Never allowed'}
                    </span>
                  ) : (
                    <SelectInput
                      aria-label={`Decision for ${info.label}`}
                      value={overrides[category] ?? ''}
                      onChange={(event) => {
                        const next = { ...overrides };
                        if (event.target.value) {
                          next[category] = event.target.value as Decision;
                        } else {
                          delete next[category];
                        }
                        onChange(next);
                      }}
                    >
                      <option value="">
                        As {BASE_PROFILES.find((item) => item.value === base)?.label}:{' '}
                        {DECISION_WORDS[profileDecision].toLowerCase()}
                      </option>
                      <option value="allow">Allow</option>
                      <option value="ask">Ask first</option>
                      <option value="deny">Never</option>
                    </SelectInput>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AgentForm({ agent }: { agent: AgentDetailDto | undefined }) {
  const navigate = useNavigate();
  const { data: tools = [] } = useTools();
  const { data: models = [] } = useModels();
  const { data: providers = [] } = useProviders();
  const { data: settings } = useSettings();
  const create = useCreateAgent();
  const update = useUpdateAgent();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(agent));
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const busy = create.isPending || update.isPending;

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setSaved(false);
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    const { input, errors: found } = validate(draft);
    setErrors(found);
    if (!input) {
      return;
    }
    if (agent) {
      update.mutate(
        { id: agent.id, input },
        {
          onSuccess: (next) => {
            setDraft(draftFrom(next));
            setSaved(true);
          },
          onError: (error) => setFailure(errorMessage(error)),
        },
      );
    } else {
      create.mutate(input, {
        onSuccess: (created) => navigate(`/agents/${created.id}`, { replace: true }),
        onError: (error) => setFailure(errorMessage(error)),
      });
    }
  };

  const letter = (draft.letter || draft.name.match(/[A-Za-z0-9]/)?.[0] || 'A').toUpperCase();
  const defaultModel = settings?.defaultModelId ?? null;

  return (
    <form
      className={styles.form}
      onSubmit={submit}
      noValidate
      aria-label={agent ? `Edit ${agent.name}` : 'New agent'}
    >
      <Section title="Identity" id="agent-identity">
        <div className={styles.identity}>
          <Field label="Name" error={errors.name}>
            {(props) => (
              <TextInput
                {...props}
                value={draft.name}
                maxLength={60}
                required
                onChange={(event) => set('name', event.target.value)}
              />
            )}
          </Field>
          <Field label="Letter" error={errors.letter} hint="On its route disc.">
            {(props) => (
              <TextInput
                {...props}
                value={draft.letter}
                maxLength={1}
                placeholder={letter}
                onChange={(event) => set('letter', event.target.value)}
              />
            )}
          </Field>
        </div>
        <fieldset className={styles.colours}>
          <legend>Line colour</legend>
          {AGENT_COLOURS.map((colour) => (
            <label key={colour} className={styles.colourOption} title={colour}>
              <input
                type="radio"
                name="agent-colour"
                value={colour}
                checked={draft.colour === colour}
                onChange={() => set('colour', colour)}
                aria-label={`${colour[0]?.toUpperCase()}${colour.slice(1)}`}
              />
              <RouteDisc letter={letter} colour={colour} size="md" />
            </label>
          ))}
        </fieldset>
        <Field label="Description" hint="One line, shown in lists.">
          {(props) => (
            <TextInput
              {...props}
              value={draft.description}
              maxLength={300}
              onChange={(event) => set('description', event.target.value)}
            />
          )}
        </Field>
        <Field
          label="Instructions"
          hint="Included in every task this agent runs. They cannot grant permissions: Clockwork checks every action regardless."
        >
          {(props) => (
            <TextArea
              {...props}
              rows={6}
              value={draft.instructions}
              maxLength={20_000}
              onChange={(event) => set('instructions', event.target.value)}
            />
          )}
        </Field>
      </Section>

      <Section title="Model" id="agent-model">
        <div className={styles.stack}>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={draft.model === null}
              onChange={(event) =>
                set(
                  'model',
                  event.target.checked
                    ? null
                    : settings?.defaultProviderId && defaultModel
                      ? { providerId: settings.defaultProviderId, modelId: defaultModel }
                      : null,
                )
              }
            />
            Use the default model
            {defaultModel ? <span className={styles.mono}> ({defaultModel})</span> : null}
          </label>
          {draft.model !== null || !defaultModel ? (
            <ModelPicker
              label="Model for this agent"
              value={draft.model}
              models={models}
              providers={providers}
              onChange={(ref) => set('model', ref)}
            />
          ) : null}
          <p className={styles.hint}>
            Agents need a model that supports tools. If a model does not, the agent can only reply
            in text.
          </p>
        </div>
      </Section>

      <Section
        title="Autonomy"
        id="agent-autonomy"
        aside="How much the agent may do without asking you."
      >
        <fieldset className={styles.profiles}>
          <legend className="visually-hidden">Autonomy profile</legend>
          {AUTONOMY_PROFILES.map((profile) => (
            <label key={profile} className={styles.profile}>
              <span className={styles.profileHead}>
                <input
                  type="radio"
                  name="agent-autonomy"
                  value={profile}
                  checked={draft.autonomy === profile}
                  onChange={() => set('autonomy', profile)}
                />
                {PROFILE_INFO[profile].label}
              </span>
              <span className={styles.profileSummary}>{PROFILE_INFO[profile].summary}</span>
            </label>
          ))}
        </fieldset>
        {draft.autonomy === 'custom' ? (
          <div className={styles.stack}>
            <span className={styles.actionLabel}>Start from</span>
            <Segmented
              label="Start from"
              value={draft.baseProfile}
              options={BASE_PROFILES}
              onChange={(value) => set('baseProfile', value)}
            />
            <OverrideTable
              base={draft.baseProfile}
              overrides={draft.overrides}
              onChange={(next) => set('overrides', next)}
            />
          </div>
        ) : null}
        <p className={styles.hint}>
          Whatever the profile, Clockwork never lets an agent read credentials or secret files,
          never lets it make purchases or change account security, and asks before risky actions
          once a task has read web content.
        </p>
        <p className={styles.hint}>
          Tasks that run on a schedule have nobody watching. Beyond reading, they only do what one
          of the agent’s folder or site rules allows, whatever the profile; anything else waits for
          you.
        </p>
      </Section>

      <Section title="Tools" id="agent-tools">
        <ul className={styles.tools}>
          {tools.map((tool) => (
            <li key={tool.name}>
              <label className={styles.tool}>
                <input
                  type="checkbox"
                  checked={draft.tools.includes(tool.name)}
                  onChange={(event) =>
                    set(
                      'tools',
                      event.target.checked
                        ? [...draft.tools, tool.name]
                        : draft.tools.filter((name) => name !== tool.name),
                    )
                  }
                />
                <span className={styles.toolName}>
                  {tool.title}
                  <span className={styles.toolCode}>{tool.name}</span>
                </span>
                <span className={styles.toolEffects}>Side effects: {tool.sideEffects}</span>
              </label>
            </li>
          ))}
        </ul>
        <p className={styles.hint}>
          File tools work only in tasks that belong to a project with a workspace folder. Web search
          works once a search service is set up in Settings → Providers and models, and the agent
          has internet access. There is no tool that runs commands on this computer.
        </p>
      </Section>

      <Section title="Internet access" id="agent-network">
        <div className={styles.stack}>
          <Segmented
            label="Internet access"
            value={draft.networkMode}
            options={NETWORK_OPTIONS}
            onChange={(value) => set('networkMode', value)}
          />
          <p className={styles.hint}>{networkHint(draft.networkMode, draft.autonomy)}</p>
          {draft.networkMode !== 'off' ? (
            <Field
              label={
                draft.networkMode === 'allowlist'
                  ? 'Allowed sites'
                  : 'Sites it may visit without asking'
              }
              hint="One domain per line, such as docs.python.org. Subdomains are included."
              error={errors.domains}
            >
              {(props) => (
                <TextArea
                  {...props}
                  rows={3}
                  spellCheck={false}
                  value={draft.domains}
                  onChange={(event) => set('domains', event.target.value)}
                />
              )}
            </Field>
          ) : null}
        </div>
      </Section>

      <Section title="Limits" id="agent-limits" aside="A task stops when it reaches any of these.">
        <div className={styles.grid3}>
          <Field label="Model calls per task" error={errors.maxModelCalls}>
            {(props) => (
              <TextInput
                {...props}
                inputMode="numeric"
                value={draft.maxModelCalls}
                onChange={(event) => set('maxModelCalls', event.target.value)}
              />
            )}
          </Field>
          <Field label="Tokens per task" error={errors.maxTotalTokens}>
            {(props) => (
              <TextInput
                {...props}
                inputMode="numeric"
                value={draft.maxTotalTokens}
                onChange={(event) => set('maxTotalTokens', event.target.value)}
              />
            )}
          </Field>
          <Field
            label="Minutes of work per task"
            error={errors.maxWallTimeMinutes}
            hint="Time waiting for you does not count."
          >
            {(props) => (
              <TextInput
                {...props}
                inputMode="numeric"
                value={draft.maxWallTimeMinutes}
                onChange={(event) => set('maxWallTimeMinutes', event.target.value)}
              />
            )}
          </Field>
          <Field
            label="Tokens per day, all tasks"
            error={errors.maxTokensPerDay}
            hint="Leave empty for no daily limit. Counts from midnight."
          >
            {(props) => (
              <TextInput
                {...props}
                inputMode="numeric"
                value={draft.maxTokensPerDay}
                placeholder="No limit"
                onChange={(event) => set('maxTokensPerDay', event.target.value)}
              />
            )}
          </Field>
        </div>
      </Section>

      {failure ? <Notice tone="fail">{failure}</Notice> : null}
      {Object.keys(errors).length > 0 ? (
        <Notice tone="fail">Some fields need attention before the agent can be saved.</Notice>
      ) : null}
      <div className={styles.actions}>
        <Button type="submit" variant="primary" busy={busy}>
          {agent ? 'Save changes' : 'Create agent'}
        </Button>
        <ButtonLink to="/agents" variant="ghost">
          {agent ? 'Back to agents' : 'Cancel'}
        </ButtonLink>
        {saved ? (
          <span className={styles.muted} role="status">
            Saved. Changes apply from the agent’s next action.
          </span>
        ) : null}
      </div>
    </form>
  );
}

function ManageAgent({ agent }: { agent: AgentDetailDto }) {
  const navigate = useNavigate();
  const update = useUpdateAgent();
  const duplicate = useDuplicateAgent();
  const remove = useDeleteAgent();
  const [error, setError] = useState<string | null>(null);

  return (
    <Section title="Manage" id="agent-manage">
      <div className={styles.manageActions}>
        <Button
          icon={<Power aria-hidden="true" />}
          busy={update.isPending}
          onClick={() =>
            update.mutate(
              { id: agent.id, input: { enabled: !agent.enabled } },
              { onError: (failure) => setError(errorMessage(failure)) },
            )
          }
        >
          {agent.enabled ? 'Turn off' : 'Turn on'}
        </Button>
        <Button
          icon={<Copy aria-hidden="true" />}
          busy={duplicate.isPending}
          onClick={() =>
            duplicate.mutate(agent.id, {
              onSuccess: (copy) => navigate(`/agents/${copy.id}`),
              onError: (failure) => setError(errorMessage(failure)),
            })
          }
        >
          Duplicate
        </Button>
        <ConfirmDialog
          trigger={
            <Button variant="danger" icon={<Trash2 aria-hidden="true" />}>
              Delete agent
            </Button>
          }
          title={`Delete ${agent.name}?`}
          description="Its settings, rules and schedules are deleted. Finished tasks keep their records and show the agent’s name."
          confirmLabel="Delete agent"
          busy={remove.isPending}
          onConfirm={() =>
            remove.mutate(agent.id, {
              onSuccess: () => navigate('/agents'),
              onError: (failure) => setError(errorMessage(failure)),
            })
          }
        />
      </div>
      <p className={styles.hint}>
        {agent.enabled
          ? 'A turned-off agent keeps its settings but cannot be given tasks.'
          : 'This agent is off. Turn it on to give it tasks.'}
      </p>
      {error ? <Notice tone="fail">{error}</Notice> : null}
    </Section>
  );
}

export function AgentEditorPage() {
  const { agentId } = useParams();
  const isNew = agentId === undefined;
  const query = useAgent(agentId);
  const agent = query.data;

  if (!isNew && query.isPending) {
    return (
      <Page title="Agent">
        <p className={styles.muted}>
          <Spinner size={14} /> Loading agent…
        </p>
      </Page>
    );
  }
  if (!isNew && (query.isError || !agent)) {
    return (
      <Page title="Agent">
        <Notice tone="fail" action={<ButtonLink to="/agents">All agents</ButtonLink>}>
          {query.error ? errorMessage(query.error) : 'That agent was not found.'}
        </Notice>
      </Page>
    );
  }

  return (
    <Page
      title={agent ? agent.name : 'New agent'}
      description={
        agent
          ? 'Changes apply from the agent’s next action, including in tasks that are already running.'
          : 'Start with Supervised: the agent works inside its workspace and asks before anything riskier.'
      }
      actions={
        agent?.enabled ? (
          <ButtonLink to={`/tasks?new=1&agent=${agent.id}`} variant="primary">
            Give a task
          </ButtonLink>
        ) : undefined
      }
    >
      <AgentForm key={agent?.id ?? 'new'} agent={agent} />
      {agent ? (
        <>
          <AgentPermissions agent={agent} />
          <ManageAgent agent={agent} />
        </>
      ) : null}
    </Page>
  );
}
