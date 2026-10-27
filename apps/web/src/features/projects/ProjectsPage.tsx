import type {
  AgentDto,
  ConversationDto,
  ProjectDto,
  TaskDto,
  WorkspaceDto,
} from '@clockwork/shared';
import { FolderPlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { errorMessage } from '../../api/client.ts';
import {
  useAddWorkspace,
  useAgents,
  useConversations,
  useCreateProject,
  useDeleteProject,
  useProjects,
  useRemoveWorkspace,
  useTasks,
  useUpdateProject,
  useUpdateWorkspace,
} from '../../api/queries.ts';
import { Button, IconButton } from '../../components/Button.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { Field, TextArea, TextInput } from '../../components/Field.tsx';
import { Notice } from '../../components/Notice.tsx';
import { EmptyState, Page, Section } from '../../components/Page.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { TaskList } from '../activity/ActivityPanel.tsx';
import styles from './Projects.module.css';

const ACCESS_OPTIONS: { value: WorkspaceDto['access']; label: string }[] = [
  { value: 'read', label: 'Read only' },
  { value: 'read_write', label: 'Read and write' },
];

const TRUST_OPTIONS: { value: WorkspaceDto['trust']; label: string; description: string }[] = [
  { value: 'trusted', label: 'Trusted', description: 'Your own files.' },
  {
    value: 'untrusted',
    label: 'Untrusted',
    description: 'Downloads or third-party code: reading them makes the agent ask before changes.',
  },
];

function ProjectForm({
  project,
  onDone,
  onCancel,
}: {
  project?: ProjectDto;
  onDone: () => void;
  onCancel: () => void;
}) {
  const create = useCreateProject();
  const update = useUpdateProject();
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [instructions, setInstructions] = useState(project?.instructions ?? '');
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setNameError('Give the project a name.');
      return;
    }
    setNameError(null);
    const input = {
      name: name.trim(),
      description: description.trim(),
      instructions: instructions.trim(),
    };
    const handlers = {
      onSuccess: onDone,
      onError: (failure: unknown) => setError(errorMessage(failure)),
    };
    if (project) {
      update.mutate({ id: project.id, input }, handlers);
    } else {
      create.mutate(input, handlers);
    }
  };

  return (
    <form
      className={styles.plate}
      onSubmit={submit}
      noValidate
      aria-label={project ? `Edit ${project.name}` : 'New project'}
    >
      <h2 className={styles.plateTitle}>{project ? `Edit ${project.name}` : 'New project'}</h2>
      <div className={styles.formGrid}>
        <Field label="Name" error={nameError}>
          {(props) => (
            <TextInput
              {...props}
              value={name}
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <Field label="Description" hint="Optional. One line.">
          {(props) => (
            <TextInput
              {...props}
              value={description}
              maxLength={500}
              onChange={(event) => setDescription(event.target.value)}
            />
          )}
        </Field>
      </div>
      <Field
        label="Instructions for agents"
        hint="Optional. Added to every task in this project, after the agent’s own instructions."
      >
        {(props) => (
          <TextArea
            {...props}
            rows={4}
            value={instructions}
            maxLength={20_000}
            onChange={(event) => setInstructions(event.target.value)}
          />
        )}
      </Field>
      {error ? <Notice tone="fail">{error}</Notice> : null}
      <div className={styles.formActions}>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" busy={create.isPending || update.isPending}>
          {project ? 'Save changes' : 'Create project'}
        </Button>
      </div>
    </form>
  );
}

function AttachFolder({ project, onDone }: { project: ProjectDto; onDone: () => void }) {
  const add = useAddWorkspace();
  const [folder, setFolder] = useState('');
  const [name, setName] = useState('');
  const [access, setAccess] = useState<WorkspaceDto['access']>('read');
  const [trust, setTrust] = useState<WorkspaceDto['trust']>('trusted');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    add.mutate(
      {
        projectId: project.id,
        input: {
          path: folder.trim(),
          access,
          trust,
          ...(name.trim() ? { name: name.trim() } : {}),
        },
      },
      { onSuccess: onDone, onError: (failure) => setError(errorMessage(failure)) },
    );
  };

  return (
    <form
      className={styles.plate}
      onSubmit={submit}
      aria-label={`Attach a folder to ${project.name}`}
    >
      <h3 className={styles.plateTitle}>Attach a folder</h3>
      <div className={styles.formGrid}>
        <Field
          label="Folder path"
          hint="The full path on this computer, for example C:\Users\you\Documents\notes. Agents can never leave this folder."
        >
          {(props) => (
            <TextInput
              {...props}
              value={folder}
              spellCheck={false}
              required
              className={styles.mono}
              onChange={(event) => setFolder(event.target.value)}
            />
          )}
        </Field>
        <Field
          label="Name"
          hint="Optional. Agents refer to the folder by this name; the folder’s own name is used otherwise."
        >
          {(props) => (
            <TextInput
              {...props}
              value={name}
              maxLength={40}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
      </div>
      <div className={styles.choiceRow}>
        <div className={styles.choice}>
          <span className={styles.choiceLabel}>Agents may</span>
          <Segmented
            label="Agents may"
            value={access}
            options={ACCESS_OPTIONS}
            onChange={setAccess}
            size="sm"
          />
        </div>
        <div className={styles.choice}>
          <span className={styles.choiceLabel}>Content</span>
          <Segmented
            label="Content"
            value={trust}
            options={TRUST_OPTIONS}
            onChange={setTrust}
            size="sm"
          />
        </div>
      </div>
      <p className={styles.hint}>
        Secret files such as <code>.env</code>, keys and credentials are never readable, whatever
        you choose here, and <code>.git</code> is never writable.
      </p>
      {error ? <Notice tone="fail">{error}</Notice> : null}
      <div className={styles.formActions}>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" busy={add.isPending} disabled={!folder.trim()}>
          Attach folder
        </Button>
      </div>
    </form>
  );
}

function WorkspaceRow({ project, workspace }: { project: ProjectDto; workspace: WorkspaceDto }) {
  const update = useUpdateWorkspace();
  const remove = useRemoveWorkspace();
  const [error, setError] = useState<string | null>(null);
  const change = (input: { access?: WorkspaceDto['access']; trust?: WorkspaceDto['trust'] }) =>
    update.mutate(
      { projectId: project.id, workspaceId: workspace.id, input },
      { onError: (failure) => setError(errorMessage(failure)) },
    );

  return (
    <tr>
      <th scope="row" className={styles.wsName}>
        {workspace.name}
      </th>
      <td>
        <span className={styles.path}>{workspace.path}</span>
        {error ? <span className={styles.rowError}>{error}</span> : null}
      </td>
      <td>
        <Segmented
          label={`Access to ${workspace.name}`}
          value={workspace.access}
          options={ACCESS_OPTIONS}
          onChange={(access) => change({ access })}
          size="sm"
        />
      </td>
      <td>
        <Segmented
          label={`Trust for ${workspace.name}`}
          value={workspace.trust}
          options={TRUST_OPTIONS}
          onChange={(trust) => change({ trust })}
          size="sm"
        />
      </td>
      <td className={styles.end}>
        <ConfirmDialog
          trigger={
            <IconButton
              label={`Remove ${workspace.name}`}
              icon={<Trash2 aria-hidden="true" />}
              size="sm"
            />
          }
          title={`Remove ${workspace.name} from ${project.name}?`}
          description="Agents in this project will no longer be able to use the folder. Nothing in the folder is deleted."
          confirmLabel="Remove folder"
          busy={remove.isPending}
          onConfirm={() =>
            remove.mutate(
              { projectId: project.id, workspaceId: workspace.id },
              { onError: (failure) => setError(errorMessage(failure)) },
            )
          }
        />
      </td>
    </tr>
  );
}

function ProjectSection({
  project,
  tasks,
  conversations,
  agents,
}: {
  project: ProjectDto;
  /** This project's tasks, newest first. */
  tasks: TaskDto[];
  /** This project's conversations, most recent first. */
  conversations: ConversationDto[];
  agents: AgentDto[];
}) {
  const [editing, setEditing] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const remove = useDeleteProject();
  const [error, setError] = useState<string | null>(null);
  const headingId = `project-${project.id}`;

  return (
    <Section
      title={project.name}
      id={headingId}
      aside={
        <span className={styles.headActions}>
          <Button
            size="sm"
            variant="ghost"
            icon={<Pencil aria-hidden="true" />}
            onClick={() => setEditing(true)}
          >
            Edit
          </Button>
          <ConfirmDialog
            trigger={
              <Button size="sm" variant="ghost" icon={<Trash2 aria-hidden="true" />}>
                Delete
              </Button>
            }
            title={`Delete ${project.name}?`}
            description="The project, its folder list and its schedules are deleted. The folders themselves and finished tasks are kept."
            confirmLabel="Delete project"
            busy={remove.isPending}
            onConfirm={() =>
              remove.mutate(project.id, { onError: (failure) => setError(errorMessage(failure)) })
            }
          />
        </span>
      }
    >
      {editing ? (
        <ProjectForm
          project={project}
          onDone={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div className={styles.about}>
          {project.description ? <p>{project.description}</p> : null}
          <p className={styles.instructions}>
            <span className={styles.choiceLabel}>Instructions for agents: </span>
            {project.instructions ? project.instructions : 'None.'}
          </p>
        </div>
      )}
      {error ? <Notice tone="fail">{error}</Notice> : null}

      {project.workspaces.length === 0 ? (
        <EmptyState title="No folders yet">
          Attach a folder so agents in this project can read or write files. Without one, they work
          from the objective and the web only.
        </EmptyState>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table} aria-labelledby={headingId}>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Folder</th>
                <th scope="col">Agents may</th>
                <th scope="col">Content</th>
                <th scope="col">
                  <span className="visually-hidden">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {project.workspaces.map((workspace) => (
                <WorkspaceRow key={workspace.id} project={project} workspace={workspace} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {attaching ? (
        <AttachFolder project={project} onDone={() => setAttaching(false)} />
      ) : (
        <div>
          <Button
            size="sm"
            icon={<FolderPlus aria-hidden="true" />}
            onClick={() => setAttaching(true)}
          >
            Attach a folder
          </Button>
        </div>
      )}
      <div className={styles.tasks}>
        <h3 className={styles.subTitle}>Recent tasks</h3>
        {tasks.length === 0 ? (
          <p className={styles.hint}>No tasks in this project yet.</p>
        ) : (
          <TaskList tasks={tasks.slice(0, 5)} agents={agents} />
        )}
        <Link to={`/tasks?new=1&project=${project.id}`} className={styles.inlineLink}>
          Give an agent a task in this project
        </Link>
      </div>
      <div className={styles.tasks}>
        <h3 className={styles.subTitle}>Conversations</h3>
        {conversations.length === 0 ? (
          <p className={styles.hint}>
            No conversations in this project yet. Chat in a project follows its instructions.
          </p>
        ) : (
          <ul className={styles.conversations}>
            {conversations.slice(0, 5).map((conversation) => (
              <li key={conversation.id}>
                <Link to={`/chat/${conversation.id}`}>{conversation.title}</Link>
              </li>
            ))}
          </ul>
        )}
        <Link to={`/chat?project=${project.id}`} className={styles.inlineLink}>
          Start a conversation in this project
        </Link>
      </div>
    </Section>
  );
}

export function ProjectsPage() {
  const { data: projects, isPending, isError, error } = useProjects();
  const { data: tasks = [] } = useTasks();
  const { data: conversations = [] } = useConversations();
  const { data: agents = [] } = useAgents();
  const [params, setParams] = useSearchParams();
  const creating = params.get('new') === '1';
  const close = () => setParams({}, { replace: true });

  return (
    <Page
      title="Projects"
      description="A project groups tasks with the folders its agents may use. Agents in one project can never reach another project’s folders."
      actions={
        creating ? undefined : (
          <Button
            variant="primary"
            icon={<Plus aria-hidden="true" />}
            onClick={() => setParams({ new: '1' }, { replace: true })}
          >
            New project
          </Button>
        )
      }
    >
      {creating ? <ProjectForm onDone={close} onCancel={close} /> : null}
      {isPending ? (
        <p className={styles.muted}>
          <Spinner size={14} /> Loading projects…
        </p>
      ) : isError ? (
        <Notice tone="fail">{errorMessage(error)}</Notice>
      ) : projects.length === 0 && !creating ? (
        <EmptyState
          title="No projects yet"
          action={
            <Button
              variant="primary"
              icon={<Plus aria-hidden="true" />}
              onClick={() => setParams({ new: '1' }, { replace: true })}
            >
              Create a project
            </Button>
          }
        >
          Tasks outside a project have no files to work with. Create a project and attach a folder
          to let agents read or write in it.
        </EmptyState>
      ) : (
        projects.map((project) => (
          <ProjectSection
            key={project.id}
            project={project}
            tasks={tasks.filter((task) => task.projectId === project.id)}
            conversations={conversations.filter(
              (conversation) => conversation.projectId === project.id,
            )}
            agents={agents}
          />
        ))
      )}
    </Page>
  );
}
