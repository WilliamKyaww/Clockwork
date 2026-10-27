import type { ConnectionCheckDto, ProviderDto, SecretSource } from '@clockwork/shared';
import { PROVIDER_KIND_LABELS } from '@clockwork/shared';
import { ChevronDown, ChevronRight, Pencil, Power, RefreshCw, Trash2, Zap } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { errorMessage } from '../../api/client.ts';
import {
  useDeleteProvider,
  useProviderModels,
  useRefreshModels,
  useTestProvider,
  useUpdateProvider,
} from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { Field, TextInput } from '../../components/Field.tsx';
import { Notice } from '../../components/Notice.tsx';
import { RouteDisc, StationMark } from '../../components/Signage.tsx';
import { formatDuration, formatWhen } from '../../lib/format.ts';
import { lineColourFor } from '../../lib/line-colours.ts';
import { ModelCatalogue } from './ModelCatalogue.tsx';
import { SecretInput } from './ProviderForm.tsx';
import styles from './Providers.module.css';

const SECRET_SOURCES: Record<SecretSource, string> = {
  keyring: 'in your operating system’s credential store',
  environment: 'from an environment variable',
  memory: 'in memory only (forgotten when Clockwork stops)',
};

function EditForm({ provider, onClose }: { provider: ProviderDto; onClose: () => void }) {
  const update = useUpdateProvider();
  const [name, setName] = useState(provider.name);
  const [baseUrl, setBaseUrl] = useState(provider.baseUrl);
  const [apiKey, setApiKey] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    update.mutate(
      {
        id: provider.id,
        input: {
          name: name.trim(),
          baseUrl: baseUrl.trim(),
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        },
      },
      { onSuccess: onClose, onError: (failure) => setError(errorMessage(failure)) },
    );
  };

  return (
    <form className={styles.form} onSubmit={submit} aria-label={`Edit ${provider.name}`}>
      <div className={styles.formGrid}>
        <Field label="Name">
          {(props) => (
            <TextInput {...props} value={name} onChange={(event) => setName(event.target.value)} />
          )}
        </Field>
        <Field label="Base URL">
          {(props) => (
            <TextInput
              {...props}
              value={baseUrl}
              spellCheck={false}
              onChange={(event) => setBaseUrl(event.target.value)}
            />
          )}
        </Field>
        {provider.kind !== 'mock' ? (
          <Field label="Replace API key" hint="Leave empty to keep the saved key.">
            {(props) => (
              <SecretInput
                id={props.id}
                value={apiKey}
                onChange={setApiKey}
                {...(props['aria-describedby'] ? { describedBy: props['aria-describedby'] } : {})}
              />
            )}
          </Field>
        ) : null}
      </div>
      {error ? <Notice tone="fail">{error}</Notice> : null}
      <div className={styles.formActions}>
        {provider.secret.configured && provider.secret.source !== 'environment' ? (
          <Button
            variant="ghost"
            className={styles.pushLeft}
            onClick={() =>
              update.mutate(
                { id: provider.id, input: { apiKey: null } },
                { onSuccess: onClose, onError: (failure) => setError(errorMessage(failure)) },
              )
            }
          >
            Remove saved key
          </Button>
        ) : null}
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" busy={update.isPending}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

export function ProviderRow({
  provider,
  isDefault,
}: {
  provider: ProviderDto;
  isDefault: boolean;
}) {
  const test = useTestProvider();
  const refresh = useRefreshModels();
  const update = useUpdateProvider();
  const remove = useDeleteProvider();
  const [editing, setEditing] = useState(false);
  const [showModels, setShowModels] = useState(false);
  const [result, setResult] = useState<ConnectionCheckDto | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const models = useProviderModels(showModels ? provider.id : null);

  const health = provider.health;
  const healthState =
    health.state === 'ok' ? 'passed' : health.state === 'error' ? 'failed' : 'pending';

  return (
    <article className={styles.row} aria-labelledby={`provider-${provider.id}`}>
      <div className={styles.rowHead}>
        <div className={styles.rowTitle}>
          <RouteDisc letter={provider.name} colour={lineColourFor(provider.id)} />
          <h3 id={`provider-${provider.id}`}>{provider.name}</h3>
          {provider.name !== PROVIDER_KIND_LABELS[provider.kind] ? (
            <span className={styles.kind}>{PROVIDER_KIND_LABELS[provider.kind]}</span>
          ) : null}
          {isDefault ? <span className={styles.tag}>Default</span> : null}
          {!provider.enabled ? <span className={styles.tagOff}>Turned off</span> : null}
        </div>
        <div className={styles.rowActions}>
          <Button
            size="sm"
            icon={<Zap aria-hidden="true" />}
            busy={test.isPending}
            disabled={!provider.enabled}
            onClick={() => {
              setActionError(null);
              test.mutate(provider.id, {
                onSuccess: setResult,
                onError: (failure) => setActionError(errorMessage(failure)),
              });
            }}
          >
            Test connection
          </Button>
          <Button
            size="sm"
            icon={<RefreshCw aria-hidden="true" />}
            busy={refresh.isPending}
            disabled={!provider.enabled}
            onClick={() => {
              setActionError(null);
              refresh.mutate(provider.id, {
                onSuccess: () => setShowModels(true),
                onError: (failure) => setActionError(errorMessage(failure)),
              });
            }}
          >
            Refresh models
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Pencil aria-hidden="true" />}
            onClick={() => setEditing((open) => !open)}
          >
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Power aria-hidden="true" />}
            busy={update.isPending}
            onClick={() =>
              update.mutate({ id: provider.id, input: { enabled: !provider.enabled } })
            }
          >
            {provider.enabled ? 'Turn off' : 'Turn on'}
          </Button>
          <ConfirmDialog
            trigger={
              <Button size="sm" variant="ghost" icon={<Trash2 aria-hidden="true" />}>
                Remove
              </Button>
            }
            title={`Remove ${provider.name}?`}
            description="Its saved API key is deleted from the credential store. Conversations keep their messages, and usage history is kept."
            confirmLabel="Remove provider"
            busy={remove.isPending}
            onConfirm={() => remove.mutate(provider.id)}
          />
        </div>
      </div>

      <dl className={styles.facts}>
        <div>
          <dt>Address</dt>
          <dd className={styles.mono}>{provider.baseUrl}</dd>
        </div>
        <div>
          <dt>API key</dt>
          <dd>
            {provider.secret.configured ? (
              <>
                <span className={styles.mono}>{provider.secret.hint}</span> saved{' '}
                {provider.secret.source ? SECRET_SOURCES[provider.secret.source] : ''}
              </>
            ) : provider.kind === 'mock' ? (
              'Not needed'
            ) : (
              'No key saved'
            )}
          </dd>
        </div>
        <div>
          <dt>Connection</dt>
          <dd className={styles.health}>
            <StationMark
              state={healthState}
              colour={health.state === 'ok' ? 'var(--ok)' : undefined}
            />
            <span className={styles.healthText}>
              <span>{health.message ?? 'Not checked yet.'}</span>
              {health.checkedAt ? (
                <span className={styles.checked}>
                  Checked {formatWhen(health.checkedAt)}
                  {health.latencyMs !== null ? ` · ${formatDuration(health.latencyMs)}` : ''}
                </span>
              ) : null}
            </span>
          </dd>
        </div>
      </dl>

      {result ? (
        <Notice
          tone={result.ok ? 'info' : 'fail'}
          title={result.ok ? 'Connection works' : 'Connection failed'}
        >
          {result.message}
        </Notice>
      ) : null}
      {actionError ? <Notice tone="fail">{actionError}</Notice> : null}
      {editing ? <EditForm provider={provider} onClose={() => setEditing(false)} /> : null}

      <button
        type="button"
        className={styles.disclosure}
        aria-expanded={showModels}
        onClick={() => setShowModels((open) => !open)}
      >
        {showModels ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
        Models{health.modelCount !== null ? ` (${health.modelCount})` : ''}
      </button>
      {showModels ? <ModelCatalogue models={models.data ?? []} /> : null}
    </article>
  );
}
