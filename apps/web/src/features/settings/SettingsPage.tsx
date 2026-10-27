import { Navigate, NavLink, useParams } from 'react-router';
import { Page } from '../../components/Page.tsx';
import { AboutSettings } from './AboutSettings.tsx';
import { AppearanceSettings } from './AppearanceSettings.tsx';
import { DataSettings } from './DataSettings.tsx';
import { ProvidersSettings } from './ProvidersSettings.tsx';
import styles from './SettingsPage.module.css';

const SECTIONS = [
  { id: 'providers', label: 'Providers and models' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'data', label: 'Data and privacy' },
  { id: 'about', label: 'About' },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

export function SettingsPage() {
  const { section } = useParams<{ section: string }>();
  const current = SECTIONS.find((item) => item.id === section)?.id as SectionId | undefined;
  if (!current) {
    return <Navigate to="/settings/providers" replace />;
  }
  return (
    <Page title="Settings" width="wide">
      <div className={styles.layout}>
        <nav aria-label="Settings sections" className={styles.tabs}>
          <ul>
            {SECTIONS.map((item) => (
              <li key={item.id}>
                <NavLink
                  to={`/settings/${item.id}`}
                  className={({ isActive }) =>
                    isActive ? `${styles.tab} ${styles.active}` : styles.tab
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className={styles.content}>
          {current === 'providers' ? <ProvidersSettings /> : null}
          {current === 'appearance' ? <AppearanceSettings /> : null}
          {current === 'data' ? <DataSettings /> : null}
          {current === 'about' ? <AboutSettings /> : null}
        </div>
      </div>
    </Page>
  );
}
