import type { Cadence, ScheduleDto } from '@clockwork/shared';
import {
  cadenceSchema,
  describeCadence,
  nextRun,
  UNATTENDED_APPROVAL_HOURS,
} from '@clockwork/shared';
import { type FormEvent, useState } from 'react';
import { errorMessage } from '../../api/client.ts';
import { useAgents, useCreateSchedule, useProjects, useUpdateSchedule } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { Field, SelectInput, TextArea, TextInput } from '../../components/Field.tsx';
import { Notice } from '../../components/Notice.tsx';
import { FieldRow, PlateForm } from '../../components/Plate.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { formatUpcoming } from '../../lib/format.ts';
import styles from './Schedules.module.css';

type Kind = Cadence['kind'];

const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'On certain days' },
  { value: 'interval', label: 'Every few hours' },
];

const DAYS = [
  { value: 1, label: 'Mon', name: 'Monday' },
  { value: 2, label: 'Tue', name: 'Tuesday' },
  { value: 3, label: 'Wed', name: 'Wednesday' },
  { value: 4, label: 'Thu', name: 'Thursday' },
  { value: 5, label: 'Fri', name: 'Friday' },
  { value: 6, label: 'Sat', name: 'Saturday' },
  { value: 0, label: 'Sun', name: 'Sunday' },
];

interface Draft {
  agentId: string;
  projectId: string;
  title: string;
  objective: string;
  kind: Kind;
  time: string;
  days: number[];
  every: string;
  unit: 'minutes' | 'hours';
}

function draftFrom(schedule: ScheduleDto | undefined, agentId: string | null): Draft {
  const cadence = schedule?.cadence;
  const minutes = cadence?.kind === 'interval' ? cadence.minutes : 120;
  return {
    agentId: schedule?.agentId ?? agentId ?? '',
    projectId: schedule?.projectId ?? '',
    title: schedule?.title ?? '',
    objective: schedule?.objective ?? '',
    kind: cadence?.kind ?? 'daily',
    time: cadence && cadence.kind !== 'interval' ? cadence.time : '08:00',
    days: cadence?.kind === 'weekly' ? cadence.days : [1, 2, 3, 4, 5],
    every: String(minutes % 60 === 0 ? minutes / 60 : minutes),
    unit: minutes % 60 === 0 ? 'hours' : 'minutes',
  };
}

function cadenceFrom(draft: Draft): Cadence {
  if (draft.kind === 'interval') {
    const amount = Number(draft.every);
    return { kind: 'interval', minutes: Math.round(draft.unit === 'hours' ? amount * 60 : amount) };
  }
  return draft.kind === 'daily'
    ? { kind: 'daily', time: draft.time }
    : { kind: 'weekly', days: draft.days, time: draft.time };
}

/** Creates or edits a schedule. The agent of an existing schedule cannot change. */
export function ScheduleForm({
  schedule,
  initialAgentId = null,
  onDone,
}: {
  schedule?: ScheduleDto;
  initialAgentId?: string | null;
  onDone: () => void;
}) {
  const { data: agents = [] } = useAgents();
  const { data: projects = [] } = useProjects();
  const create = useCreateSchedule();
  const update = useUpdateSchedule();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(schedule, initialAgentId));
  const [errors, setErrors] = useState<
    Partial<Record<'agent' | 'title' | 'objective' | 'cadence', string>>
  >({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const agentId = draft.agentId || (agents.length === 1 ? (agents[0]?.id ?? '') : '');
  const agent = agents.find((item) => item.id === agentId);
  const parsed = cadenceSchema.safeParse(cadenceFrom(draft));
  const preview = parsed.success
    ? `${describeCadence(parsed.data)}. Next run: ${formatUpcoming(nextRun(parsed.data, new Date()).toISOString())}.`
    : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    const found: typeof errors = {};
    if (!schedule && !agentId) found.agent = 'Choose an agent.';
    if (!draft.title.trim()) found.title = 'Give the schedule a name.';
    if (!draft.objective.trim()) found.objective = 'Describe what the agent should do each time.';
    if (!parsed.success) found.cadence = parsed.error.issues[0]?.message ?? 'Check the timetable.';
    setErrors(found);
    if (Object.keys(found).length > 0 || !parsed.success) {
      return;
    }
    const handlers = {
      onSuccess: onDone,
      onError: (error: unknown) => setFailure(errorMessage(error)),
    };
    const common = {
      projectId: draft.projectId || null,
      title: draft.title.trim(),
      objective: draft.objective.trim(),
      cadence: parsed.data,
    };
    if (schedule) {
      update.mutate({ id: schedule.id, input: common }, handlers);
    } else {
      create.mutate({ agentId, ...common }, handlers);
    }
  };

  return (
    <PlateForm
      title={schedule ? `Edit ${schedule.title}` : 'New schedule'}
      onSubmit={submit}
      actions={
        <>
          <Button variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" busy={create.isPending || update.isPending}>
            {schedule ? 'Save changes' : 'Create schedule'}
          </Button>
        </>
      }
    >
      <FieldRow>
        <Field label="Name" error={errors.title}>
          {(props) => (
            <TextInput
              {...props}
              value={draft.title}
              maxLength={120}
              placeholder="Morning digest"
              onChange={(event) => set('title', event.target.value)}
            />
          )}
        </Field>
        {schedule ? (
          <Field label="Agent" hint="A schedule always runs the same agent.">
            {(props) => <TextInput {...props} value={schedule.agentName} disabled />}
          </Field>
        ) : (
          <Field label="Agent" error={errors.agent}>
            {(props) => (
              <SelectInput
                {...props}
                value={agentId}
                onChange={(event) => set('agentId', event.target.value)}
              >
                {agentId ? null : <option value="">Choose an agent</option>}
                {agents.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.enabled ? '' : ' (turned off)'}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
        )}
        <Field label="Project">
          {(props) => (
            <SelectInput
              {...props}
              value={draft.projectId}
              onChange={(event) => set('projectId', event.target.value)}
            >
              <option value="">No project</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </SelectInput>
          )}
        </Field>
      </FieldRow>

      <Field label="Each time, the agent should" error={errors.objective}>
        {(props) => (
          <TextArea
            {...props}
            rows={4}
            value={draft.objective}
            maxLength={20_000}
            placeholder="Read yesterday’s notes in notes/ and write a short digest to notes/digests/."
            onChange={(event) => set('objective', event.target.value)}
          />
        )}
      </Field>

      <div className={styles.when}>
        <span className={styles.label}>When</span>
        <Segmented
          label="When"
          value={draft.kind}
          options={KIND_OPTIONS}
          onChange={(kind) => set('kind', kind)}
          size="sm"
        />
        {draft.kind === 'interval' ? (
          <span className={styles.inline}>
            <span>Every</span>
            <TextInput
              aria-label="How often"
              inputMode="numeric"
              value={draft.every}
              className={styles.number}
              onChange={(event) => set('every', event.target.value)}
            />
            <SelectInput
              aria-label="Unit"
              value={draft.unit}
              className={styles.unit}
              onChange={(event) => set('unit', event.target.value as Draft['unit'])}
            >
              <option value="minutes">minutes</option>
              <option value="hours">hours</option>
            </SelectInput>
          </span>
        ) : (
          <span className={styles.inline}>
            {draft.kind === 'weekly' ? (
              <fieldset className={styles.days}>
                <legend className="visually-hidden">Days</legend>
                {DAYS.map((day) => (
                  <label key={day.value} className={styles.day} title={day.name}>
                    <input
                      type="checkbox"
                      checked={draft.days.includes(day.value)}
                      aria-label={day.name}
                      onChange={(event) =>
                        set(
                          'days',
                          event.target.checked
                            ? [...draft.days, day.value]
                            : draft.days.filter((value) => value !== day.value),
                        )
                      }
                    />
                    <span aria-hidden="true">{day.label}</span>
                  </label>
                ))}
              </fieldset>
            ) : null}
            <span>at</span>
            <TextInput
              type="time"
              aria-label="Time"
              value={draft.time}
              className={styles.time}
              onChange={(event) => set('time', event.target.value)}
            />
          </span>
        )}
        <p
          className={errors.cadence || !parsed.success ? styles.cadenceError : styles.preview}
          role="status"
        >
          {parsed.success ? preview : (parsed.error.issues[0]?.message ?? 'Check the timetable.')}
        </p>
      </div>

      <Notice title="Runs with nobody watching">
        Beyond reading, {agent ? `${agent.name}` : 'the agent'} only does what a folder or site rule
        allows in advance, or a site on its list. Anything else waits for your approval, and the
        request lapses after {UNATTENDED_APPROVAL_HOURS} hours. If Clockwork is not running at the
        time, the run happens once when it next starts.
      </Notice>
      {failure ? <Notice tone="fail">{failure}</Notice> : null}
    </PlateForm>
  );
}
