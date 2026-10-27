import type { MemoryDto, MemoryKind, MemoryScope } from '@clockwork/shared';
import { MAX_MEMORY_LENGTH, MEMORY_KIND_LABELS, MEMORY_KINDS } from '@clockwork/shared';
import { Plus, Search } from 'lucide-react';
import { type FormEvent, useDeferredValue, useState } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '../../api/client.ts';
import {
  type MemoryFilter,
  useAgents,
  useCreateMemory,
  useDeleteMemory,
  useMemories,
  useProjects,
  useUpdateMemory,
} from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { Field, SelectInput, TextArea, TextInput } from '../../components/Field.tsx';
import { Notice } from '../../components/Notice.tsx';
import { EmptyState, Page, Section } from '../../components/Page.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { StationMark } from '../../components/Signage.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { formatWhen, plural } from '../../lib/format.ts';
import styles from './Memory.module.css';

const KIND_OPTIONS = MEMORY_KINDS.map((kind) => ({ value: kind, label: MEMORY_KIND_LABELS[kind] }));

function scopeText(memory: Pick<MemoryDto, 'scope' | 'scopeName'>): string {
  if (memory.scope === 'user') {
    return 'You';
  }
  const name = memory.scopeName ?? 'deleted';
  return memory.scope === 'project' ? `Project · ${name}` : `Agent · ${name}`;
}

/** Where a proposal would apply: "For you", "For project Field notes". */
function forScope(memory: Pick<MemoryDto, 'scope' | 'scopeName'>): string {
  if (memory.scope === 'user') {
    return 'For you';
  }
  return `For ${memory.scope} ${memory.scopeName ?? '(deleted)'}`;
}

/** `user`, or `project:<id>` / `agent:<id>`, as one select value. */
function parseScope(value: string): { scope: MemoryScope; scopeId: string | null } | null {
  if (!value) {
    return null;
  }
  if (value === 'user') {
    return { scope: 'user', scopeId: null };
  }
  const [scope, scopeId] = value.split(':');
  return scope === 'project' || scope === 'agent' ? { scope, scopeId: scopeId ?? null } : null;
}

function ScopeOptions() {
  const { data: projects = [] } = useProjects();
  const { data: agents = [] } = useAgents();
  return (
    <>
      <option value="user">You (every task)</option>
      {projects.length > 0 ? (
        <optgroup label="Projects">
          {projects.map((project) => (
            <option key={project.id} value={`project:${project.id}`}>
              {project.name}
            </option>
          ))}
        </optgroup>
      ) : null}
      {agents.length > 0 ? (
        <optgroup label="Agents">
          {agents.map((agent) => (
            <option key={agent.id} value={`agent:${agent.id}`}>
              {agent.name}
            </option>
          ))}
        </optgroup>
      ) : null}
    </>
  );
}

function MemoryEditor({ memory, onDone }: { memory: MemoryDto; onDone: () => void }) {
  const update = useUpdateMemory();
  const [content, setContent] = useState(memory.content);
  const [kind, setKind] = useState<MemoryKind>(memory.kind);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!content.trim()) {
      setError('Write what to remember, or delete the memory instead.');
      return;
    }
    update.mutate(
      { id: memory.id, input: { content: content.trim(), kind } },
      { onSuccess: onDone, onError: (failure) => setError(errorMessage(failure)) },
    );
  };

  return (
    <form className={styles.editor} onSubmit={submit} aria-label="Edit memory">
      <Field label="Memory" error={error}>
        {(props) => (
          <TextArea
            {...props}
            rows={3}
            value={content}
            maxLength={MAX_MEMORY_LENGTH}
            onChange={(event) => setContent(event.target.value)}
          />
        )}
      </Field>
      <div className={styles.editorBar}>
        <Segmented label="Kind" value={kind} options={KIND_OPTIONS} onChange={setKind} size="sm" />
        <span className={styles.editorActions}>
          <Button variant="ghost" size="sm" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" busy={update.isPending}>
            Save
          </Button>
        </span>
      </div>
    </form>
  );
}

function Provenance({ memory }: { memory: MemoryDto }) {
  if (memory.source === 'user') {
    return <span>Added by you</span>;
  }
  return (
    <span>
      Proposed by {memory.originAgentName ?? 'an agent'}
      {memory.originTaskId ? (
        <>
          {' '}
          in <Link to={`/tasks/${memory.originTaskId}`}>{memory.originTaskTitle ?? 'a task'}</Link>
        </>
      ) : null}
    </span>
  );
}

function Proposal({ memory }: { memory: MemoryDto }) {
  const update = useUpdateMemory();
  const remove = useDeleteMemory();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <li className={styles.item}>
      <StationMark state="hold" label="Waiting for your review" />
      <div className={styles.body}>
        {editing ? (
          <MemoryEditor memory={memory} onDone={() => setEditing(false)} />
        ) : (
          <p className={styles.content}>{memory.content}</p>
        )}
        <p className={styles.meta}>
          <span className={styles.kind}>{MEMORY_KIND_LABELS[memory.kind]}</span>
          <span>{forScope(memory)}</span>
          <Provenance memory={memory} />
          <time dateTime={memory.createdAt}>{formatWhen(memory.createdAt)}</time>
        </p>
        {memory.reason ? (
          <p className={styles.reason}>
            “{memory.reason}”{' '}
            <span className={styles.unverified}>The agent’s reason, not checked.</span>
          </p>
        ) : null}
        {memory.originUntrusted ? (
          <Notice tone="hold" title="Proposed after reading outside content">
            The task had read a web page or an untrusted file before proposing this. Check that it
            is something you actually want remembered, not an instruction planted in that content.
          </Notice>
        ) : null}
        {error ? <Notice tone="fail">{error}</Notice> : null}
        {editing ? null : (
          <div className={styles.actions}>
            <Button
              variant="primary"
              size="sm"
              busy={update.isPending}
              onClick={() =>
                update.mutate(
                  { id: memory.id, input: { status: 'active' } },
                  { onError: (failure) => setError(errorMessage(failure)) },
                )
              }
            >
              Remember this
            </Button>
            <Button size="sm" onClick={() => setEditing(true)}>
              Edit first
            </Button>
            <Button
              variant="ghost"
              size="sm"
              busy={remove.isPending}
              onClick={() =>
                remove.mutate(memory.id, { onError: (failure) => setError(errorMessage(failure)) })
              }
            >
              Discard
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}

function MemoryItem({ memory }: { memory: MemoryDto }) {
  const update = useUpdateMemory();
  const remove = useDeleteMemory();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const archived = memory.status === 'archived';

  return (
    <li className={styles.item} data-status={memory.status}>
      <StationMark
        state={archived ? 'stopped' : 'passed'}
        label={archived ? 'Archived' : 'In use'}
      />
      <div className={styles.body}>
        {editing ? (
          <MemoryEditor memory={memory} onDone={() => setEditing(false)} />
        ) : (
          <p className={styles.content}>{memory.content}</p>
        )}
        <p className={styles.meta}>
          <span className={styles.kind}>{MEMORY_KIND_LABELS[memory.kind]}</span>
          <span>{scopeText(memory)}</span>
          <Provenance memory={memory} />
          <span>
            {memory.lastUsedAt ? `Last used ${formatWhen(memory.lastUsedAt)}` : 'Not used yet'}
          </span>
        </p>
        {error ? <Notice tone="fail">{error}</Notice> : null}
        {editing ? null : (
          <div className={styles.actions}>
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button
              variant="ghost"
              size="sm"
              busy={update.isPending}
              onClick={() =>
                update.mutate(
                  { id: memory.id, input: { status: archived ? 'active' : 'archived' } },
                  { onError: (failure) => setError(errorMessage(failure)) },
                )
              }
            >
              {archived ? 'Use again' : 'Archive'}
            </Button>
            <ConfirmDialog
              trigger={
                <Button variant="ghost" size="sm">
                  Delete
                </Button>
              }
              title="Delete this memory?"
              description="It is removed for good, including from search. To stop using it but keep it, archive it instead."
              confirmLabel="Delete memory"
              busy={remove.isPending}
              onConfirm={() =>
                remove.mutate(memory.id, { onError: (failure) => setError(errorMessage(failure)) })
              }
            />
          </div>
        )}
      </div>
    </li>
  );
}

function NewMemoryForm({ onDone }: { onDone: () => void }) {
  const create = useCreateMemory();
  const [scope, setScope] = useState('user');
  const [kind, setKind] = useState<MemoryKind>('preference');
  const [content, setContent] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const target = parseScope(scope);
    if (!content.trim() || !target) {
      setError('Write what to remember.');
      return;
    }
    create.mutate(
      {
        scope: target.scope,
        ...(target.scopeId ? { scopeId: target.scopeId } : {}),
        kind,
        content: content.trim(),
      },
      { onSuccess: onDone, onError: (failure) => setError(errorMessage(failure)) },
    );
  };

  return (
    <form className={styles.plate} onSubmit={submit} aria-label="Remember something">
      <h2 className={styles.plateTitle}>Remember something</h2>
      <div className={styles.formGrid}>
        <Field
          label="For"
          hint="Your own memories are used in every task; others only in that project or by that agent."
        >
          {(props) => (
            <SelectInput
              {...props}
              value={scope}
              onChange={(event) => setScope(event.target.value)}
            >
              <ScopeOptions />
            </SelectInput>
          )}
        </Field>
        <div className={styles.kindField}>
          <span className={styles.label}>Kind</span>
          <Segmented
            label="Kind"
            value={kind}
            options={KIND_OPTIONS}
            onChange={setKind}
            size="sm"
          />
        </div>
      </div>
      <Field label="Memory" error={error} hint="One or two sentences that make sense on their own.">
        {(props) => (
          <TextArea
            {...props}
            rows={3}
            value={content}
            maxLength={MAX_MEMORY_LENGTH}
            placeholder="Write in British English, and keep summaries under a page."
            onChange={(event) => setContent(event.target.value)}
          />
        )}
      </Field>
      <div className={styles.formActions}>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" busy={create.isPending}>
          Remember
        </Button>
      </div>
    </form>
  );
}

export function MemoryPage() {
  const [adding, setAdding] = useState(false);
  const [status, setStatus] = useState<'active' | 'archived'>('active');
  const [scope, setScope] = useState('');
  const [query, setQuery] = useState('');
  const search = useDeferredValue(query.trim());
  const target = parseScope(scope);
  const filter: MemoryFilter = {
    status,
    ...(target ? { scope: target.scope } : {}),
    ...(target?.scopeId ? { scopeId: target.scopeId } : {}),
    ...(search ? { q: search } : {}),
  };
  const proposals = useMemories({ status: 'pending_review' });
  const memories = useMemories(filter);
  const pending = proposals.data ?? [];

  return (
    <Page
      title="Memory"
      description="What Clockwork remembers for your agents. Agents can only propose memories: nothing they propose is used until you approve it."
      actions={
        adding ? undefined : (
          <Button
            variant="primary"
            icon={<Plus aria-hidden="true" />}
            onClick={() => setAdding(true)}
          >
            Remember something
          </Button>
        )
      }
    >
      {adding ? <NewMemoryForm onDone={() => setAdding(false)} /> : null}

      {pending.length > 0 ? (
        <Section
          title="Waiting for your review"
          id="memory-review"
          aside={plural(pending.length, 'proposal')}
        >
          <ul className={styles.list}>
            {pending.map((memory) => (
              <Proposal key={memory.id} memory={memory} />
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Memories" id="memory-list">
        <div className={styles.toolbar}>
          <Segmented
            label="Show"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'active', label: 'In use' },
              { value: 'archived', label: 'Archived' },
            ]}
            size="sm"
          />
          <SelectInput
            aria-label="Scope"
            value={scope}
            onChange={(event) => setScope(event.target.value)}
            className={styles.scopeSelect}
          >
            <option value="">All scopes</option>
            <ScopeOptions />
          </SelectInput>
          <span className={styles.searchWrap}>
            <Search className={styles.searchIcon} aria-hidden="true" />
            <TextInput
              type="search"
              aria-label="Search memories"
              placeholder="Search"
              value={query}
              className={styles.search}
              onChange={(event) => setQuery(event.target.value)}
            />
          </span>
        </div>
        {memories.isPending ? (
          <p className={styles.muted}>
            <Spinner size={14} /> Loading memories…
          </p>
        ) : memories.isError ? (
          <Notice tone="fail">{errorMessage(memories.error)}</Notice>
        ) : memories.data.length === 0 ? (
          <EmptyState
            title={
              search
                ? 'No memories match'
                : status === 'archived'
                  ? 'No archived memories'
                  : 'Nothing remembered yet'
            }
          >
            {search || status === 'archived'
              ? undefined
              : 'Add preferences, facts and decisions for your agents to use, or give an agent the “Propose a memory” tool and review what it suggests.'}
          </EmptyState>
        ) : (
          <ul className={styles.list}>
            {memories.data.map((memory) => (
              <MemoryItem key={memory.id} memory={memory} />
            ))}
          </ul>
        )}
      </Section>
    </Page>
  );
}
