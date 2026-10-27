import type { Density, StartView, Theme } from '@clockwork/shared';
import { useSettings, useUpdateSettings } from '../../api/queries.ts';
import { Section } from '../../components/Page.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import styles from './Settings.module.css';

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
    </>
  );
}
