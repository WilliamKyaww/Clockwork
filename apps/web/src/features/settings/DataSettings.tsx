import { useSystemStatus } from '../../api/queries.ts';
import { Notice } from '../../components/Notice.tsx';
import { Section } from '../../components/Page.tsx';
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
            <strong>Diagnostic logs</strong> record errors and timings only. They never include your
            messages or API keys.
          </p>
        </div>
      </Section>

      <Section title="Backups" id="backups-heading">
        <div className={styles.prose}>
          <p>
            Backups cannot be made from the interface yet. To keep a copy, stop Clockwork and copy
            the database file shown above.
          </p>
        </div>
      </Section>
    </>
  );
}
