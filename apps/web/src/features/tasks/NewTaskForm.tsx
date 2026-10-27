import { PROFILE_INFO } from '@clockwork/shared';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { errorMessage } from '../../api/client.ts';
import {
  useAgents,
  useCreateTask,
  useModels,
  useProjects,
  useProviders,
  useSettings,
} from '../../api/queries.ts';
import { Button, ButtonLink } from '../../components/Button.tsx';
import { Field, SelectInput, TextArea } from '../../components/Field.tsx';
import { Notice } from '../../components/Notice.tsx';
import { EmptyState } from '../../components/Page.tsx';
import { RouteDisc } from '../../components/Signage.tsx';
import { plural } from '../../lib/format.ts';
import { toolLabel } from '../../lib/tasks.ts';
import { networkLabel } from '../agents/AgentsPage.tsx';
import { ModelPicker, type ModelRef } from '../chat/ModelPicker.tsx';
import styles from './Tasks.module.css';

/** Gives an agent an objective. The task starts as soon as the queue has room. */
export function NewTaskForm({
  initialAgentId,
  initialProjectId = null,
  onCancel,
}: {
  initialAgentId: string | null;
  initialProjectId?: string | null;
  onCancel: () => void;
}) {
  const navigate = useNavigate();
  const { data: agents = [], isPending } = useAgents();
  const { data: projects = [] } = useProjects();
  const { data: models = [] } = useModels();
  const { data: providers = [] } = useProviders();
  const { data: settings } = useSettings();
  const create = useCreateTask();
  const enabled = agents.filter((agent) => agent.enabled);
  /** `null`: use the agent's own model (or the default). */
  const [model, setModel] = useState<ModelRef | null>(null);
  const [agentId, setAgentId] = useState<string>(
    initialAgentId && enabled.some((agent) => agent.id === initialAgentId) ? initialAgentId : '',
  );
  const [projectId, setProjectId] = useState(initialProjectId ?? '');
  const [objective, setObjective] = useState('');
  const [errors, setErrors] = useState<{ agent?: string; objective?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);

  const chosen =
    enabled.find((agent) => agent.id === (agentId || initialAgentId)) ??
    (enabled.length === 1 ? enabled[0] : undefined);
  const project = projects.find((item) => item.id === projectId);

  if (!isPending && enabled.length === 0) {
    return (
      <div className={styles.plate}>
        <EmptyState
          title={agents.length === 0 ? 'Create an agent first' : 'All agents are turned off'}
          action={
            <ButtonLink to={agents.length === 0 ? '/agents/new' : '/agents'} variant="primary">
              {agents.length === 0 ? 'Create an agent' : 'Agents'}
            </ButtonLink>
          }
        >
          A task is always carried out by an agent, within the permissions you gave it.
        </EmptyState>
      </div>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    const found: typeof errors = {};
    if (!chosen) {
      found.agent = 'Choose an agent.';
    }
    if (!objective.trim()) {
      found.objective = 'Describe what the agent should do.';
    }
    setErrors(found);
    if (!chosen || found.objective) {
      return;
    }
    create.mutate(
      {
        agentId: chosen.id,
        objective: objective.trim(),
        ...(projectId ? { projectId } : {}),
        ...(model ? { providerId: model.providerId, modelId: model.modelId } : {}),
      },
      {
        onSuccess: (task) => navigate(`/tasks/${task.id}`),
        onError: (error) => setFailure(errorMessage(error)),
      },
    );
  };

  return (
    <form className={styles.plate} onSubmit={submit} noValidate aria-label="New task">
      <h2 className={styles.plateTitle}>New task</h2>
      <div className={styles.formGrid}>
        <Field label="Agent" error={errors.agent}>
          {(props) => (
            <SelectInput
              {...props}
              value={chosen?.id ?? ''}
              onChange={(event) => setAgentId(event.target.value)}
            >
              {chosen ? null : <option value="">Choose an agent</option>}
              {enabled.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </SelectInput>
          )}
        </Field>
        <Field
          label="Project"
          hint={
            project
              ? project.workspaces.length > 0
                ? `Files: ${project.workspaces.map((workspace) => `${workspace.name} (${workspace.access === 'read_write' ? 'read and write' : 'read only'})`).join(', ')}`
                : 'This project has no folders, so the agent cannot use files.'
              : 'Without a project, the agent cannot use any files.'
          }
        >
          {(props) => (
            <SelectInput
              {...props}
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
            >
              <option value="">No project</option>
              {projects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({plural(item.workspaces.length, 'folder')})
                </option>
              ))}
            </SelectInput>
          )}
        </Field>
      </div>
      {chosen ? (
        <p className={styles.agentLine}>
          <RouteDisc letter={chosen.letter} colour={chosen.colour} size="sm" />
          <span>
            {PROFILE_INFO[chosen.autonomy].label} · Tools:{' '}
            {chosen.tools.length > 0 ? chosen.tools.map(toolLabel).join(', ') : 'none'} · Internet:{' '}
            {networkLabel(chosen.network).toLowerCase()}
          </span>
        </p>
      ) : null}
      <Field
        label="Objective"
        error={errors.objective}
        hint="Say what done looks like. The agent reports what it did, what it used and what is unfinished."
      >
        {(props) => (
          <TextArea
            {...props}
            rows={5}
            value={objective}
            maxLength={20_000}
            placeholder="Read the meeting notes in notes/ and write a one-page summary to notes/summary.md."
            onChange={(event) => setObjective(event.target.value)}
          />
        )}
      </Field>
      {chosen ? (
        <div className={styles.modelChoice}>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={model === null}
              onChange={(event) => {
                const providerId = chosen.providerId ?? settings?.defaultProviderId ?? null;
                const modelId = chosen.modelId ?? settings?.defaultModelId ?? null;
                setModel(
                  event.target.checked || !providerId || !modelId ? null : { providerId, modelId },
                );
              }}
            />
            Use {chosen.name}’s model
            <span className={styles.mono}>
              {' '}
              ({chosen.modelId ?? settings?.defaultModelId ?? 'the default'})
            </span>
          </label>
          {model ? (
            <ModelPicker
              label="Model for this task"
              value={model}
              models={models}
              providers={providers}
              onChange={setModel}
            />
          ) : null}
        </div>
      ) : null}
      {failure ? <Notice tone="fail">{failure}</Notice> : null}
      <div className={styles.formActions}>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" busy={create.isPending}>
          Start task
        </Button>
      </div>
    </form>
  );
}
