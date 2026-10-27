import { DatabaseBackup } from 'lucide-react';
import { errorMessage } from '../../api/client.ts';
import { useBackups, useCreateBackup, useSystemStatus } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { Notice } from '../../components/Notice.tsx';
import { Section } from '../../components/Page.tsx';
import { formatBytes, formatDateTime } from '../../lib/format.ts';
import styles from './Settings.module.css';

export function DataSettings() {
  const { data: status } = useSystemStatus();
  return (
    <>
      <Section title="Where your data is stored" id="storage-heading">
        <dl className={styles.facts}>
          <dt>Data folder</dt>
          <dd className={styles.mono}>{status?.dataDir ?? '—'}</dd>
          <dt>Database</dt>
          <dd className={styles.mono}>{status?.databasePath ?? '—'}</dd>
          <dt>API keys</dt>
          <dd>
            {status
              ? status.secretStore.kind === 'keyring'
                ? 'Your operating system’s credential store (Windows Credential Manager, macOS Keychain or Secret Service).'
                : 'Memory only — keys are forgotten when Clockwork stops.'
              : '—'}
          </dd>
          <dt>Where work runs</dt>
          <dd>
            This computer. Agent work pauses when Clockwork or the computer stops, and resumes
            afterwards.
          </dd>
        </dl>
        {status && !status.secretStore.available ? (
          <Notice tone="fail" title="The credential store is not available">
            {status.secretStore.message}
          </Notice>
        ) : null}
        {status?.mockProviderEnabled ? (
          <Notice tone="hold" title="Development mode">
            The mock provider is turned on. It answers locally with generated text and never calls a
            real model.
          </Notice>
        ) : null}
      </Section>

      <Section title="Where your messages go" id="routing-heading">
        <div className={styles.prose}>
          <p>
            Each message is sent to the provider and model you choose — nowhere else. Clockwork
            never switches provider on its own.
          </p>
          <p>
            <strong>FreeLLMAPI routing.</strong> If you pick a router model such as “auto”, your
            FreeLLMAPI instance decides which upstream provider answers, so a message may reach any
            provider you have enabled there. Each reply shows the upstream that served it. Free
            tiers may log or train on prompts; check each upstream provider’s terms.
          </p>
          <p>
            <strong>OpenAI and Anthropic.</strong> With either connected, messages, task objectives
            and anything an agent reads for a task go to that company, under its terms, and are
            billed to your account.
          </p>
          <p>
            <strong>Web search.</strong> If you set up a search service, the queries agents write go
            to it. Nothing else is sent with them.
          </p>
          <p>
            <strong>Diagnostic logs</strong> record errors and timings only. They never include your
            messages or API keys.
          </p>
        </div>
      </Section>

      <Backups />
    </>
  );
}

function Backups() {
  const { data: backups = [], isPending } = useBackups();
  const create = useCreateBackup();
  return (
    <Section
      title="Backups"
      id="backups-heading"
      aside="A copy of everything in the database, made while Clockwork runs. API keys are not included; they stay in the credential store."
    >
      <div className={styles.backupActions}>
        <Button
          icon={<DatabaseBackup aria-hidden="true" />}
          busy={create.isPending}
          onClick={() => create.mutate()}
        >
          Make a backup
        </Button>
        {create.data ? (
          <p className={styles.muted} role="status">
            Saved as <span className={styles.mono}>{create.data.path}</span>
          </p>
        ) : null}
      </div>
      {create.isError ? <Notice tone="fail">{errorMessage(create.error)}</Notice> : null}
      {isPending ? null : backups.length === 0 ? (
        <p className={styles.muted}>No backups yet.</p>
      ) : (
        <table className={styles.backups}>
          <caption className="visually-hidden">Backups, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Made</th>
              <th scope="col">File</th>
              <th scope="col">Size</th>
            </tr>
          </thead>
          <tbody>
            {backups.slice(0, 10).map((backup) => (
              <tr key={backup.name}>
                <td>{formatDateTime(backup.createdAt)}</td>
                <td className={styles.mono}>{backup.name}</td>
                <td>{formatBytes(backup.sizeBytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className={styles.prose}>
        <p>
          Backups are kept in the <span className={styles.mono}>backups</span> folder inside the
          data folder above, until you delete them. To restore one, stop Clockwork, replace{' '}
          <span className={styles.mono}>clockwork.db</span> with the backup file renamed to that
          name, and start Clockwork again.
        </p>
      </div>
    </Section>
  );
}
