import type { Capability, ModelDto } from '@clockwork/shared';
import { useState } from 'react';
import { Segmented } from '../../components/Segmented.tsx';
import { formatContext, formatDateTime } from '../../lib/format.ts';
import styles from './Providers.module.css';

const AVAILABILITY: Record<
  ModelDto['availability'],
  { label: string; tone: 'ok' | 'hold' | 'quiet' }
> = {
  ready: { label: 'Ready', tone: 'ok' },
  needs_key: { label: 'Needs a key', tone: 'hold' },
  exhausted: { label: 'Limit reached', tone: 'hold' },
  unavailable: { label: 'Unavailable', tone: 'quiet' },
  unknown: { label: 'Unknown', tone: 'quiet' },
};

const CAPABILITY: Record<Capability, string> = {
  supported: 'Yes',
  unsupported: 'No',
  unknown: 'Unknown',
};

/** The models a provider lists, with honest capability and availability data. */
export function ModelCatalogue({ models }: { models: ModelDto[] }) {
  const [filter, setFilter] = useState<'all' | 'ready'>('all');
  const shown =
    filter === 'ready'
      ? models.filter((model) => model.availability === 'ready' || model.kind === 'router')
      : models;
  const refreshed = models[0]?.refreshedAt;

  if (models.length === 0) {
    return <p className={styles.muted}>No models listed yet. Use “Refresh models” to load them.</p>;
  }

  return (
    <div className={styles.catalogue}>
      <div className={styles.catalogueBar}>
        <Segmented
          label="Which models to show"
          value={filter}
          size="sm"
          options={[
            { value: 'all', label: `All (${models.length})` },
            { value: 'ready', label: 'Ready to use' },
          ]}
          onChange={setFilter}
        />
        {refreshed ? (
          <span className={styles.muted}>Listed {formatDateTime(refreshed)}</span>
        ) : null}
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col" className={styles.num}>
                Context
              </th>
              <th scope="col">Tools</th>
              <th scope="col">Availability</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((model) => {
              const availability = AVAILABILITY[model.availability];
              return (
                <tr key={model.id}>
                  <td>
                    <span className={styles.modelName}>{model.name}</span>
                    {model.name !== model.id ? (
                      <span className={styles.modelId}>{model.id}</span>
                    ) : null}
                    {model.kind === 'router' ? (
                      <span className={styles.routerNote}>
                        Router: the gateway picks the upstream model per request
                      </span>
                    ) : null}
                  </td>
                  <td className={styles.num}>{formatContext(model.contextWindow)}</td>
                  <td>
                    {model.kind === 'router'
                      ? 'Depends on route'
                      : CAPABILITY[model.capabilities.tools]}
                  </td>
                  <td>
                    <span className={styles.availability} data-tone={availability.tone}>
                      {availability.label}
                    </span>
                    {model.availabilityReason && model.availability !== 'ready' ? (
                      <span className={styles.modelId}>{model.availabilityReason}</span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
