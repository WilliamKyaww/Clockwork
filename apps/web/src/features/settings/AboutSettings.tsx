import { useSystemStatus } from '../../api/queries.ts';
import { Section } from '../../components/Page.tsx';
import { formatDateTime } from '../../lib/format.ts';
import styles from './Settings.module.css';

export function AboutSettings() {
  const { data: status } = useSystemStatus();
  return (
    <Section title="About Clockwork" id="about-heading">
      <dl className={styles.facts}>
        <dt>Version</dt>
        <dd className={styles.mono}>{status?.version ?? '—'}</dd>
        <dt>Server started</dt>
        <dd>{formatDateTime(status?.startedAt)}</dd>
        <dt>Listening on</dt>
        <dd className={styles.mono}>{window.location.origin}</dd>
      </dl>
      <div className={styles.prose}>
        <p>
          Clockwork is a personal AI agent platform that runs on this computer. It listens only on
          this computer’s loopback address, so other devices on your network cannot reach it.
        </p>
      </div>
    </Section>
  );
}
