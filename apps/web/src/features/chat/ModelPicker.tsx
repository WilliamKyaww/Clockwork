import type { ModelDto, ProviderDto } from '@clockwork/shared';
import { Check, ChevronDown } from 'lucide-react';
import { Select } from 'radix-ui';
import { RouteDisc } from '../../components/Signage.tsx';
import { formatContext } from '../../lib/format.ts';
import { lineColourFor } from '../../lib/line-colours.ts';
import styles from './ModelPicker.module.css';

export interface ModelRef {
  providerId: string;
  modelId: string;
}

const SEPARATOR = '::';

export function encodeModelRef(ref: ModelRef): string {
  return `${ref.providerId}${SEPARATOR}${ref.modelId}`;
}

export function decodeModelRef(value: string): ModelRef | null {
  const index = value.indexOf(SEPARATOR);
  if (index <= 0) {
    return null;
  }
  return { providerId: value.slice(0, index), modelId: value.slice(index + SEPARATOR.length) };
}

const AVAILABILITY: Record<ModelDto['availability'], string> = {
  ready: 'Ready',
  needs_key: 'Needs a key',
  exhausted: 'Limit reached',
  unavailable: 'Unavailable',
  unknown: 'Availability unknown',
};

function usable(model: ModelDto): boolean {
  return model.availability === 'ready' || model.availability === 'unknown';
}

function describe(model: ModelDto): string {
  const parts: string[] = [];
  if (model.kind === 'router') {
    parts.push('Chooses an upstream model per request');
  } else {
    if (model.contextWindow) {
      parts.push(`${formatContext(model.contextWindow)} context`);
    }
    parts.push(
      model.capabilities.tools === 'supported'
        ? 'Tools'
        : model.capabilities.tools === 'unsupported'
          ? 'No tools'
          : 'Tools unknown',
    );
  }
  if (model.availability !== 'ready') {
    parts.push(AVAILABILITY[model.availability]);
  }
  return parts.join(' · ');
}

/** Chooses the provider and model for a conversation or agent. */
export function ModelPicker({
  value,
  onChange,
  models,
  providers,
  disabled = false,
  label = 'Model',
}: {
  value: ModelRef | null;
  onChange: (ref: ModelRef) => void;
  models: ModelDto[];
  providers: ProviderDto[];
  disabled?: boolean;
  label?: string;
}) {
  const groups = providers
    .map((provider) => ({
      provider,
      models: models.filter((model) => model.providerId === provider.id),
    }))
    .filter((group) => group.models.length > 0);
  const encoded = value ? encodeModelRef(value) : undefined;
  const known = value
    ? models.some((model) => model.providerId === value.providerId && model.id === value.modelId)
    : false;

  return (
    <Select.Root
      value={encoded}
      onValueChange={(next) => {
        const ref = decodeModelRef(next);
        if (ref) {
          onChange(ref);
        }
      }}
      disabled={disabled || groups.length === 0}
    >
      <Select.Trigger className={styles.trigger} aria-label={label}>
        {value ? (
          <RouteDisc
            letter={providers.find((provider) => provider.id === value.providerId)?.name ?? '?'}
            colour={lineColourFor(value.providerId)}
            size="sm"
          />
        ) : null}
        <Select.Value placeholder={groups.length === 0 ? 'No models yet' : 'Choose a model'}>
          {value && !known ? value.modelId : undefined}
        </Select.Value>
        <Select.Icon className={styles.chevron}>
          <ChevronDown aria-hidden="true" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className={styles.content} position="popper" sideOffset={6} align="start">
          <Select.Viewport className={styles.viewport}>
            {groups.map(({ provider, models: providerModels }) => (
              <Select.Group key={provider.id} className={styles.group}>
                <Select.Label className={styles.groupLabel}>
                  <RouteDisc letter={provider.name} colour={lineColourFor(provider.id)} size="sm" />
                  {provider.name}
                </Select.Label>
                {providerModels.map((model) => (
                  <Select.Item
                    key={model.id}
                    value={encodeModelRef({ providerId: provider.id, modelId: model.id })}
                    disabled={!usable(model)}
                    className={styles.item}
                  >
                    <span className={styles.itemMain}>
                      <Select.ItemText>{model.name}</Select.ItemText>
                      <span className={styles.itemMeta}>{describe(model)}</span>
                    </span>
                    <Select.ItemIndicator className={styles.indicator}>
                      <Check aria-hidden="true" />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.Group>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
