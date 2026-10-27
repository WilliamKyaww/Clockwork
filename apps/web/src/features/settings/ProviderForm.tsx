import type { ProviderDto, ProviderKind } from '@clockwork/shared';
import { KEY_REQUIRED, PAID_PROVIDER_KINDS, PROVIDER_KIND_LABELS } from '@clockwork/shared';
import { Eye, EyeOff } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { errorMessage } from '../../api/client.ts';
import {
  useCreateProvider,
  useProviderKinds,
  useRefreshModels,
  useTestProvider,
} from '../../api/queries.ts';
import { Button, IconButton } from '../../components/Button.tsx';
import { Field, TextInput } from '../../components/Field.tsx';
import { Notice } from '../../components/Notice.tsx';
import styles from './Providers.module.css';

const KIND_SUMMARIES: Record<ProviderKind, string> = {
  freellmapi: 'Your own FreeLLMAPI server: one key for many free model providers.',
  openai: 'OpenAI’s models with your own API key.',
  anthropic: 'Claude models through Anthropic’s API, with your own key.',
  'openai-compatible': 'Any other server that speaks the OpenAI API, such as llama.cpp or vLLM.',
  mock: 'Scripted replies for development. Nothing leaves this computer.',
};

const KEY_HINTS: Record<ProviderKind, { missing: string; placeholder: string }> = {
  freellmapi: {
    missing: 'Paste the unified key from your FreeLLMAPI dashboard.',
    placeholder: 'freellmapi-…',
  },
  openai: { missing: 'Paste an API key from your OpenAI account.', placeholder: 'sk-…' },
  anthropic: { missing: 'Paste an API key from the Anthropic Console.', placeholder: 'sk-ant-…' },
  'openai-compatible': { missing: '', placeholder: '' },
  mock: { missing: '', placeholder: '' },
};

function urlHint(kind: ProviderKind, defaultUrl: string | undefined): string {
  switch (kind) {
    case 'freellmapi':
      return 'FreeLLMAPI listens on http://localhost:3001/v1 unless you changed it.';
    case 'openai':
    case 'anthropic':
      return `Leave it as ${defaultUrl ?? 'it is'} unless you reach ${PROVIDER_KIND_LABELS[kind]} through a gateway.`;
    default:
      return 'Include the /v1 path.';
  }
}

export function SecretInput({
  id,
  value,
  onChange,
  placeholder,
  describedBy,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  describedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={styles.secret}>
      <TextInput
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={describedBy}
        className={styles.secretInput}
      />
      <IconButton
        label={visible ? 'Hide key' : 'Show key'}
        icon={visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        onClick={() => setVisible((current) => !current)}
        size="sm"
      />
    </div>
  );
}

/** Adds a provider, then checks the connection and loads its models in one go. */
export function ProviderForm({
  initialKind,
  onDone,
  onCancel,
}: {
  initialKind: ProviderKind;
  onDone: (provider: ProviderDto) => void;
  onCancel: () => void;
}) {
  const { data: kinds = [] } = useProviderKinds();
  const create = useCreateProvider();
  const test = useTestProvider();
  const refresh = useRefreshModels();
  const [kind, setKind] = useState<ProviderKind>(initialKind);
  const defaults = kinds.find((item) => item.kind === kind);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const busy = create.isPending || test.isPending || refresh.isPending;

  const effectiveName = name.trim() || defaults?.name || PROVIDER_KIND_LABELS[kind];
  const effectiveUrl = baseUrl.trim() || defaults?.baseUrl || '';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    if (KEY_REQUIRED[kind] && apiKey.trim().length === 0) {
      setFieldErrors({ apiKey: KEY_HINTS[kind].missing });
      return;
    }
    try {
      const provider = await create.mutateAsync({
        kind,
        name: effectiveName,
        baseUrl: effectiveUrl,
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      });
      const check = await test.mutateAsync(provider.id);
      if (check.ok) {
        await refresh.mutateAsync(provider.id).catch(() => undefined);
      }
      onDone(provider);
    } catch (failure) {
      const details = (failure as { details?: unknown }).details;
      if (Array.isArray(details)) {
        const next: Record<string, string> = {};
        for (const item of details as { path: string; message: string }[]) {
          next[item.path] = item.message;
        }
        setFieldErrors(next);
      }
      setError(errorMessage(failure));
    }
  };

  const paid = PAID_PROVIDER_KINDS.includes(kind);

  return (
    <form className={styles.form} onSubmit={submit} aria-labelledby="add-provider-heading">
      <h3 id="add-provider-heading" className={styles.formTitle}>
        Add a provider
      </h3>
      {kinds.length > 1 ? (
        <fieldset className={styles.kinds}>
          <legend className="visually-hidden">Provider type</legend>
          {kinds.map((item) => (
            <label key={item.kind} className={styles.kind}>
              <span className={styles.kindHead}>
                <input
                  type="radio"
                  name="provider-kind"
                  value={item.kind}
                  checked={kind === item.kind}
                  onChange={() => setKind(item.kind)}
                />
                {PROVIDER_KIND_LABELS[item.kind]}
              </span>
              <span className={styles.kindSummary}>{KIND_SUMMARIES[item.kind]}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <div className={styles.formGrid}>
        <Field
          label="Name"
          hint="Shown in the model picker and on each reply’s route."
          error={fieldErrors.name}
        >
          {(props) => (
            <TextInput
              {...props}
              value={name}
              placeholder={defaults?.name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <Field label="Base URL" hint={urlHint(kind, defaults?.baseUrl)} error={fieldErrors.baseUrl}>
          {(props) => (
            <TextInput
              {...props}
              value={baseUrl}
              placeholder={defaults?.baseUrl}
              inputMode="url"
              spellCheck={false}
              onChange={(event) => setBaseUrl(event.target.value)}
            />
          )}
        </Field>
        {kind !== 'mock' ? (
          <Field
            label={
              kind === 'freellmapi'
                ? 'Unified API key'
                : KEY_REQUIRED[kind]
                  ? 'API key'
                  : 'API key (optional)'
            }
            hint="Saved in your operating system’s credential store. It never leaves this computer except to this provider."
            error={fieldErrors.apiKey}
          >
            {(props) => (
              <SecretInput
                id={props.id}
                value={apiKey}
                onChange={setApiKey}
                placeholder={KEY_HINTS[kind].placeholder}
                {...(props['aria-describedby'] ? { describedBy: props['aria-describedby'] } : {})}
              />
            )}
          </Field>
        ) : null}
      </div>
      {paid ? (
        <Notice title={`What goes to ${PROVIDER_KIND_LABELS[kind]}`}>
          Messages, task objectives and anything an agent reads for a task are sent to{' '}
          {PROVIDER_KIND_LABELS[kind]} and handled under its terms. Each request is billed to your{' '}
          {PROVIDER_KIND_LABELS[kind]} account; Clockwork counts tokens but does not know your
          prices.
        </Notice>
      ) : null}
      {error ? <Notice tone="fail">{error}</Notice> : null}
      <div className={styles.formActions}>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" busy={busy}>
          {create.isPending
            ? 'Saving…'
            : test.isPending
              ? 'Checking connection…'
              : refresh.isPending
                ? 'Loading models…'
                : 'Connect'}
        </Button>
      </div>
    </form>
  );
}
