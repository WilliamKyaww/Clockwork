import type { SearchKind } from '@clockwork/shared';
import { SEARCH_KIND_LABELS } from '@clockwork/shared';
import { type FormEvent, useState } from 'react';
import { errorMessage } from '../../api/client.ts';
import { useCheckSearch, useSearchSettings, useUpdateSearch } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { Field, TextInput } from '../../components/Field.tsx';
import { Notice } from '../../components/Notice.tsx';
import { Section } from '../../components/Page.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { StationMark } from '../../components/Signage.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { formatWhen } from '../../lib/format.ts';
import { SecretInput } from './ProviderForm.tsx';
import styles from './Providers.module.css';

type Choice = SearchKind | 'off';

const CHOICES: { value: Choice; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'searxng', label: SEARCH_KIND_LABELS.searxng },
  { value: 'brave', label: SEARCH_KIND_LABELS.brave },
];

const WHERE_QUERIES_GO: Record<SearchKind, string> = {
  searxng:
    'Queries go to your SearXNG instance, which passes them on to the search engines it is set up to use.',
  brave:
    'Queries go to Brave, under its terms, and count towards your Brave Search API plan. Nothing else is sent.',
};

/** Which service agents' web searches go through. Keys stay in the credential store. */
export function SearchSettings() {
  const { data: settings, isPending, isError, error } = useSearchSettings();
  const update = useUpdateSearch();
  const check = useCheckSearch();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [baseUrl, setBaseUrl] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const saved: Choice = settings?.kind ?? 'off';
  const selected = choice ?? saved;
  const url = baseUrl ?? settings?.baseUrl ?? '';
  const dirty =
    selected !== saved ||
    (selected === 'searxng' && url.trim() !== (settings?.baseUrl ?? '')) ||
    (selected === 'brave' && apiKey.trim().length > 0);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    setFieldErrors({});
    update.mutate(
      {
        kind: selected === 'off' ? null : selected,
        ...(selected === 'searxng' ? { baseUrl: url.trim() || null } : {}),
        ...(selected === 'brave' && apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      },
      {
        onSuccess: () => {
          setChoice(null);
          setBaseUrl(null);
          setApiKey('');
          check.reset();
        },
        onError: (problem) => {
          const details = (problem as { details?: unknown }).details;
          if (Array.isArray(details)) {
            setFieldErrors(
              Object.fromEntries(
                (details as { path: string; message: string }[]).map((item) => [
                  item.path,
                  item.message,
                ]),
              ),
            );
          }
          setFailure(errorMessage(problem));
        },
      },
    );
  };

  const lastCheck = check.data ?? settings?.lastCheck ?? null;
  const checkedAt = check.data ? null : (settings?.lastCheck?.checkedAt ?? null);

  return (
    <Section
      title="Web search"
      id="search-heading"
      aside="Lets agents that have the Search the web tool look things up. Results are treated as untrusted, like any web page."
    >
      {isPending ? (
        <p className={styles.muted}>
          <Spinner size={14} /> Loading…
        </p>
      ) : isError ? (
        <Notice tone="fail">{errorMessage(error)}</Notice>
      ) : (
        <form className={styles.form} onSubmit={submit} aria-label="Web search">
          <Segmented
            label="Search service"
            value={selected}
            options={CHOICES}
            onChange={(next) => setChoice(next)}
            size="sm"
          />
          {selected === 'searxng' ? (
            <Field
              label="SearXNG address"
              hint="Your instance must allow JSON: add json to search.formats in its settings.yml."
              error={fieldErrors.baseUrl}
            >
              {(props) => (
                <TextInput
                  {...props}
                  value={url}
                  placeholder="http://localhost:8888"
                  inputMode="url"
                  spellCheck={false}
                  onChange={(event) => setBaseUrl(event.target.value)}
                />
              )}
            </Field>
          ) : null}
          {selected === 'brave' ? (
            <Field
              label="Brave Search API key"
              hint={
                settings.secret.configured
                  ? `A key is saved (${settings.secret.hint}). Paste a new one to replace it.`
                  : 'From your Brave Search API dashboard. Saved in your operating system’s credential store.'
              }
              error={fieldErrors.apiKey}
            >
              {(props) => (
                <SecretInput
                  id={props.id}
                  value={apiKey}
                  onChange={setApiKey}
                  placeholder={settings.secret.configured ? 'Saved' : 'BSA…'}
                  {...(props['aria-describedby'] ? { describedBy: props['aria-describedby'] } : {})}
                />
              )}
            </Field>
          ) : null}
          {selected === 'off' ? null : (
            <Notice title={`What goes to ${SEARCH_KIND_LABELS[selected]}`}>
              {WHERE_QUERIES_GO[selected]} Before a task that has read both your files and outside
              content searches again, it asks you, because a query could carry what it read.
            </Notice>
          )}
          {failure ? <Notice tone="fail">{failure}</Notice> : null}
          {!dirty && saved !== 'off' && lastCheck ? (
            <p className={styles.health} role="status">
              <StationMark
                state={lastCheck.ok ? 'passed' : 'failed'}
                colour={lastCheck.ok ? 'var(--ok)' : undefined}
                label={lastCheck.ok ? 'Working' : 'Not working'}
              />
              <span className={styles.healthText}>
                <span>{lastCheck.message}</span>
                {checkedAt ? (
                  <span className={styles.checked}>Checked {formatWhen(checkedAt)}</span>
                ) : null}
              </span>
            </p>
          ) : null}
          {check.isError ? <Notice tone="fail">{errorMessage(check.error)}</Notice> : null}
          <div className={styles.formActions}>
            {!dirty && saved !== 'off' ? (
              <Button busy={check.isPending} onClick={() => check.mutate()}>
                Check
              </Button>
            ) : null}
            <Button type="submit" variant="primary" busy={update.isPending} disabled={!dirty}>
              Save
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}
