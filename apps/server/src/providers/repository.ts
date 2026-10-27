import type { ModelCapabilities, ModelDto, ProviderHealth, ProviderKind } from '@clockwork/shared';
import type { Database } from '../db/database.ts';
import { parseJson } from '../lib/json.ts';
import type { ModelInfo } from './types.ts';

export interface ProviderRecord {
  id: string;
  kind: ProviderKind;
  name: string;
  baseUrl: string;
  enabled: boolean;
  defaultModel: string | null;
  health: ProviderHealth;
  createdAt: string;
  updatedAt: string;
}

interface ProviderRow {
  id: string;
  kind: ProviderKind;
  name: string;
  base_url: string;
  enabled: number;
  default_model: string | null;
  health_state: ProviderHealth['state'];
  health_checked_at: string | null;
  health_message: string | null;
  health_model_count: number | null;
  health_ready_count: number | null;
  health_latency_ms: number | null;
  created_at: string;
  updated_at: string;
}

interface ModelRow {
  provider_id: string;
  model_id: string;
  name: string;
  kind: ModelDto['kind'];
  owned_by: string | null;
  context_window: number | null;
  availability: ModelDto['availability'];
  availability_reason: string | null;
  capabilities: string;
  refreshed_at: string;
}

const UNKNOWN_CAPABILITIES: ModelCapabilities = {
  streaming: 'unknown',
  tools: 'unknown',
  vision: 'unknown',
  json: 'unknown',
};

function toRecord(row: ProviderRow): ProviderRecord {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    baseUrl: row.base_url,
    enabled: row.enabled === 1,
    defaultModel: row.default_model,
    health: {
      state: row.health_state,
      checkedAt: row.health_checked_at,
      message: row.health_message,
      modelCount: row.health_model_count,
      readyModelCount: row.health_ready_count,
      latencyMs: row.health_latency_ms,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toModelDto(row: ModelRow): ModelDto {
  return {
    providerId: row.provider_id,
    id: row.model_id,
    name: row.name,
    kind: row.kind,
    ownedBy: row.owned_by,
    contextWindow: row.context_window,
    availability: row.availability,
    availabilityReason: row.availability_reason,
    capabilities: {
      ...UNKNOWN_CAPABILITIES,
      ...parseJson<Partial<ModelCapabilities>>(row.capabilities, {}),
    },
    refreshedAt: row.refreshed_at,
  };
}

export class ProviderRepository {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  list(): ProviderRecord[] {
    return this.db.all<ProviderRow>('SELECT * FROM providers ORDER BY created_at').map(toRecord);
  }

  get(id: string): ProviderRecord | undefined {
    const row = this.db.get<ProviderRow>('SELECT * FROM providers WHERE id = :id', { id });
    return row ? toRecord(row) : undefined;
  }

  insert(record: Omit<ProviderRecord, 'health'>): void {
    this.db.run(
      `INSERT INTO providers (id, kind, name, base_url, enabled, default_model, created_at, updated_at)
       VALUES (:id, :kind, :name, :baseUrl, :enabled, :defaultModel, :createdAt, :updatedAt)`,
      {
        id: record.id,
        kind: record.kind,
        name: record.name,
        baseUrl: record.baseUrl,
        enabled: record.enabled ? 1 : 0,
        defaultModel: record.defaultModel,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
      },
    );
  }

  update(
    id: string,
    fields: {
      name: string;
      baseUrl: string;
      enabled: boolean;
      defaultModel: string | null;
      updatedAt: string;
    },
  ): void {
    this.db.run(
      `UPDATE providers SET name = :name, base_url = :baseUrl, enabled = :enabled,
         default_model = :defaultModel, updated_at = :updatedAt WHERE id = :id`,
      {
        id,
        name: fields.name,
        baseUrl: fields.baseUrl,
        enabled: fields.enabled ? 1 : 0,
        defaultModel: fields.defaultModel,
        updatedAt: fields.updatedAt,
      },
    );
  }

  setHealth(id: string, health: ProviderHealth): void {
    this.db.run(
      `UPDATE providers SET health_state = :state, health_checked_at = :checkedAt, health_message = :message,
         health_model_count = :modelCount, health_ready_count = :readyCount, health_latency_ms = :latencyMs
       WHERE id = :id`,
      {
        id,
        state: health.state,
        checkedAt: health.checkedAt,
        message: health.message,
        modelCount: health.modelCount,
        readyCount: health.readyModelCount,
        latencyMs: health.latencyMs,
      },
    );
  }

  /** Clears cached health, e.g. after the base URL or key changes. */
  resetHealth(id: string): void {
    this.setHealth(id, {
      state: 'unknown',
      checkedAt: null,
      message: null,
      modelCount: null,
      readyModelCount: null,
      latencyMs: null,
    });
  }

  delete(id: string): boolean {
    return this.db.run('DELETE FROM providers WHERE id = :id', { id }).changes > 0;
  }

  replaceModels(providerId: string, models: readonly ModelInfo[], refreshedAt: string): void {
    this.db.transaction(() => {
      this.db.run('DELETE FROM provider_models WHERE provider_id = :providerId', { providerId });
      models.forEach((model, position) => {
        this.db.run(
          `INSERT INTO provider_models (provider_id, model_id, name, kind, owned_by, context_window, availability,
             availability_reason, capabilities, position, refreshed_at)
           VALUES (:providerId, :modelId, :name, :kind, :ownedBy, :contextWindow, :availability,
             :availabilityReason, :capabilities, :position, :refreshedAt)`,
          {
            providerId,
            modelId: model.id,
            name: model.name,
            kind: model.kind,
            ownedBy: model.ownedBy,
            contextWindow: model.contextWindow,
            availability: model.availability,
            availabilityReason: model.availabilityReason,
            capabilities: JSON.stringify(model.capabilities),
            position,
            refreshedAt,
          },
        );
      });
    });
  }

  listModels(providerId: string): ModelDto[] {
    return this.db
      .all<ModelRow>(
        'SELECT * FROM provider_models WHERE provider_id = :providerId ORDER BY position',
        { providerId },
      )
      .map(toModelDto);
  }

  getModel(providerId: string, modelId: string): ModelDto | undefined {
    const row = this.db.get<ModelRow>(
      'SELECT * FROM provider_models WHERE provider_id = :providerId AND model_id = :modelId',
      { providerId, modelId },
    );
    return row ? toModelDto(row) : undefined;
  }

  listEnabledModels(): ModelDto[] {
    return this.db
      .all<ModelRow>(
        `SELECT m.* FROM provider_models m JOIN providers p ON p.id = m.provider_id
         WHERE p.enabled = 1 ORDER BY p.created_at, m.position`,
      )
      .map(toModelDto);
  }
}
