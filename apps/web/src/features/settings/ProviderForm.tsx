import type { ProviderDto, ProviderKind } from '@clockwork/shared';
import { PROVIDER_KIND_LABELS } from '@clockwork/shared';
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
import { Segmented } from '../../components/Segmented.tsx';
import styles from './Providers.module.css';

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
    if (kind === 'freellmapi' && apiKey.trim().length === 0) {
      setFieldErrors({ apiKey: 'Paste the unified key from your FreeLLMAPI dashboard.' });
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

  const options = kinds.map((item) => ({
    value: item.kind,
    label: PROVIDER_KIND_LABELS[item.kind],
  }));

  return (
    <form className={styles.form} onSubmit={submit} aria-labelledby="add-provider-heading">
      <h3 id="add-provider-heading" className={styles.formTitle}>
        Add a provider
      </h3>
      {options.length > 1 ? (
        <Segmented
          label="Provider type"
          value={kind}
          options={options}
          onChange={setKind}
          size="sm"
        />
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
        <Field
          label="Base URL"
          hint={
            kind === 'freellmapi'
              ? 'FreeLLMAPI listens on http://localhost:3001/v1 unless you changed it.'
              : 'Include the /v1 path.'
          }
          error={fieldErrors.baseUrl}
        >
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
            label={kind === 'freellmapi' ? 'Unified API key' : 'API key (optional)'}
            hint="Saved in your operating system’s credential store. It never leaves this computer except to this provider."
            error={fieldErrors.apiKey}
          >
            {(props) => (
              <SecretInput
                id={props.id}
                value={apiKey}
                onChange={setApiKey}
                placeholder={kind === 'freellmapi' ? 'freellmapi-…' : ''}
                {...(props['aria-describedby'] ? { describedBy: props['aria-describedby'] } : {})}
              />
            )}
          </Field>
        ) : null}
      </div>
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
