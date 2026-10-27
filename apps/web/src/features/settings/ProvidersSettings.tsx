import type { ProviderKind } from '@clockwork/shared';
import { PROVIDER_KINDS } from '@clockwork/shared';
import { Plus } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../../api/client.ts';
import { useModels, useProviders, useSettings, useUpdateSettings } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { Notice } from '../../components/Notice.tsx';
import { EmptyState, Section } from '../../components/Page.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { ModelPicker } from '../chat/ModelPicker.tsx';
import { ProviderForm } from './ProviderForm.tsx';
import { ProviderRow } from './ProviderRow.tsx';
import styles from './Providers.module.css';
import { SearchSettings } from './SearchSettings.tsx';

export function ProvidersSettings() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('add');
  const adding = requested !== null;
  const initialKind: ProviderKind = PROVIDER_KINDS.includes(requested as ProviderKind)
    ? (requested as ProviderKind)
    : 'freellmapi';
  const { data: providers, isPending, isError, error } = useProviders();
  const { data: models = [] } = useModels();
  const { data: settings } = useSettings();
  const updateSettings = useUpdateSettings();

  const openForm = () => setParams({ add: 'freellmapi' }, { replace: true });
  const closeForm = () => setParams({}, { replace: true });

  return (
    <>
      <Section
        title="Providers"
        id="providers-heading"
        aside="Where Clockwork sends model requests. Keys stay in your operating system’s credential store."
      >
        {isPending ? (
          <p className={styles.muted}>
            <Spinner size={14} /> Loading providers…
          </p>
        ) : isError ? (
          <Notice tone="fail">{errorMessage(error)}</Notice>
        ) : providers.length === 0 && !adding ? (
          <EmptyState
            title="No providers yet"
            action={
              <Button variant="primary" icon={<Plus aria-hidden="true" />} onClick={openForm}>
                Connect FreeLLMAPI
              </Button>
            }
          >
            FreeLLMAPI runs on this computer and gives Clockwork one key for many free model
            providers. You can also use your own OpenAI or Anthropic key.
          </EmptyState>
        ) : (
          <div className={styles.rows}>
            {providers.map((provider) => (
              <ProviderRow
                key={provider.id}
                provider={provider}
                isDefault={settings?.defaultProviderId === provider.id}
              />
            ))}
          </div>
        )}
        {adding ? (
          <ProviderForm initialKind={initialKind} onDone={closeForm} onCancel={closeForm} />
        ) : providers && providers.length > 0 ? (
          <div>
            <Button icon={<Plus aria-hidden="true" />} onClick={openForm}>
              Add a provider
            </Button>
          </div>
        ) : null}
      </Section>

      <Section
        title="Default model"
        id="default-model-heading"
        aside="Used for new conversations. Each conversation can choose its own."
      >
        {providers && providers.length > 0 ? (
          <div className={styles.defaultModel}>
            <ModelPicker
              label="Default model"
              value={
                settings?.defaultProviderId && settings.defaultModelId
                  ? { providerId: settings.defaultProviderId, modelId: settings.defaultModelId }
                  : null
              }
              models={models}
              providers={providers}
              onChange={(ref) =>
                updateSettings.mutate({
                  defaultProviderId: ref.providerId,
                  defaultModelId: ref.modelId,
                })
              }
            />
            {updateSettings.isError ? (
              <Notice tone="fail">{errorMessage(updateSettings.error)}</Notice>
            ) : null}
          </div>
        ) : (
          <p className={styles.muted}>Connect a provider first.</p>
        )}
      </Section>

      <SearchSettings />
    </>
  );
}
