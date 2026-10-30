import type { Density, StartView, Theme } from '@clockwork/shared';
import { useState } from 'react';
import { useSettings, useUpdateSettings } from '../../api/queries.ts';
import { Notice } from '../../components/Notice.tsx';
import { Section } from '../../components/Page.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { notificationPermission, requestNotifications } from '../../lib/notifications.ts';
import styles from './Settings.module.css';

function NotificationSetting({ enabled }: { enabled: boolean }) {
  const update = useUpdateSettings();
  const [permission, setPermission] = useState(notificationPermission);

  const choose = async (value: 'on' | 'off') => {
    if (value === 'on') {
      const granted = await requestNotifications();
      setPermission(notificationPermission());
      if (!granted) {
        return;
      }
    }
    update.mutate({ notifications: value === 'on' });
  };

  return (
    <Section
      title="Notifications"
      id="notifications-heading"
      aside="Desktop notifications while Clockwork is open."
    >
      <Segmented<'on' | 'off'>
        label="Notifications"
        value={enabled && permission === 'granted' ? 'on' : 'off'}
        options={[
          { value: 'off', label: 'Off' },
          { value: 'on', label: 'On' },
        ]}
        onChange={(value) => void choose(value)}
      />
      <p className={styles.explain}>
        When an agent asks for approval, or a task finishes or fails while you are looking at
        another window, Clockwork can tell you. It only works while Clockwork is open, in its own
        window or a browser tab.
      </p>
      {permission === 'denied' ? (
        <Notice tone="hold" title="Notifications are blocked">
          Your browser has blocked notifications for Clockwork. Allow them in the browser’s site
          settings, then turn them on here.
        </Notice>
      ) : null}
      {permission === 'unsupported' ? (
        <Notice title="Not available here">This browser does not support notifications.</Notice>
      ) : null}
    </Section>
  );
}

const DENSITY_TEXT: Record<Density, string> = {
  sparse:
    'Calm and spacious. Models, routes, token counts and tool details stay hidden until you ask for them.',
  balanced:
    'The default. Each reply shows its route and token counts; the activity panel sits beside chat.',
  dense: 'Everything visible with tighter spacing — useful when you are watching several agents.',
};

export function AppearanceSettings() {
  const { data: settings } = useSettings();
  const update = useUpdateSettings();
  if (!settings) {
    return null;
  }
  return (
    <>
      <Section
        title="Theme"
        id="theme-heading"
        aside="System follows your computer’s light or dark setting."
      >
        <Segmented<Theme>
          label="Theme"
          value={settings.theme}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
          onChange={(theme) => update.mutate({ theme })}
        />
      </Section>

      <Section title="Detail" id="density-heading" aside="How much Clockwork shows on screen.">
        <Segmented<Density>
          label="Detail"
          value={settings.density}
          options={[
            { value: 'sparse', label: 'Sparse' },
            { value: 'balanced', label: 'Balanced' },
            { value: 'dense', label: 'Dense' },
          ]}
          onChange={(density) => update.mutate({ density })}
        />
        <p className={styles.explain}>{DENSITY_TEXT[settings.density]}</p>
      </Section>

      <Section title="Start screen" id="start-heading" aside="What opens when you open Clockwork.">
        <Segmented<StartView>
          label="Start screen"
          value={settings.startView}
          options={[
            { value: 'chat', label: 'Chat with activity' },
            { value: 'overview', label: 'Overview' },
          ]}
          onChange={(startView) => update.mutate({ startView })}
        />
        <p className={styles.explain}>
          {settings.startView === 'chat'
            ? 'Opens a new conversation, with running agents and waiting approvals beside it.'
            : 'Opens a summary of agent activity, approvals, recent conversations and today’s usage.'}
        </p>
      </Section>

      <NotificationSetting enabled={settings.notifications} />
    </>
  );
}
