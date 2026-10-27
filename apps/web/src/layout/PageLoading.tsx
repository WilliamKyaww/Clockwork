import { Spinner } from '../components/Spinner.tsx';
import styles from './PageLoading.module.css';

/**
 * Shown while a screen's code loads. Loading is usually too quick to notice,
 * so the spinner fades in only after a moment, and never flashes.
 */
export function PageLoading() {
  return (
    <div className={styles.loading} role="status">
      <Spinner size={16} />
      <span>Loading…</span>
    </div>
  );
}
