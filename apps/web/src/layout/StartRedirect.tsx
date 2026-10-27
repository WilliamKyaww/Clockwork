import { Navigate } from 'react-router';
import { useSettings } from '../api/queries.ts';
import { Spinner } from '../components/Spinner.tsx';
import styles from './ErrorPages.module.css';

/** Opens the start screen the user chose in Settings → Appearance. */
export function StartRedirect() {
  const { data: settings, isError } = useSettings();
  if (isError) {
    return <Navigate to="/chat" replace />;
  }
  if (!settings) {
    return (
      <div className={styles.centre}>
        <Spinner size={20} label="Loading Clockwork" />
      </div>
    );
  }
  return <Navigate to={settings.startView === 'overview' ? '/overview' : '/chat'} replace />;
}
