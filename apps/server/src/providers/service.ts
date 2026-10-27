import {
  ANTHROPIC_DEFAULT_BASE_URL,
  type ConnectionCheckDto,
  type CreateProviderInput,
  FREELLMAPI_DEFAULT_BASE_URL,
  KEY_REQUIRED,
  type ModelDto,
  OPENAI_DEFAULT_BASE_URL,
  PROVIDER_KIND_LABELS,
  type ProviderDto,
  type ProviderKind,
  type UpdateProviderInput,
} from '@clockwork/shared';
import type { Database } from '../db/database.ts';
import { AppError, notFound } from '../lib/errors.ts';
import { newId } from '../lib/ids.ts';
import { nowIso } from '../lib/time.ts';
import type { Logger } from '../observability/logger.ts';
import type { ProviderSecrets } from '../secrets/provider-secrets.ts';
import { ProviderError } from './errors.ts';
import { type ProviderRecord, ProviderRepository } from './repository.ts';
import type { ProviderAdapter, ProviderContext } from './types.ts';

export const MOCK_PROVIDER_ID = 'prv_mock';

export interface ProviderServiceDeps {
  db: Database;
  secrets: ProviderSecrets;
  adapters: Record<ProviderKind, ProviderAdapter>;
  fetch: typeof globalThis.fetch;
  mockEnabled: boolean;
  logger: Logger;
}

/** Everything needed to call a provider for one request. */
export interface ResolvedProvider {
  record: ProviderRecord;
  adapter: ProviderAdapter;
  context: ProviderContext;
}

export class ProviderService {
  private readonly repo: ProviderRepository;
  private readonly deps: ProviderServiceDeps;

  constructor(deps: ProviderServiceDeps) {
    this.deps = deps;
    this.repo = new ProviderRepository(deps.db);
  }

  private toDto(record: ProviderRecord): ProviderDto {
    return { ...record, secret: this.deps.secrets.status(record.id) };
  }

  private require(id: string): ProviderRecord {
    const record = this.repo.get(id);
    if (!record || (record.kind === 'mock' && !this.deps.mockEnabled)) {
      throw notFound('That provider');
    }
    return record;
  }

  /** Providers visible to the user. The mock provider is hidden unless enabled. */
  list(): ProviderDto[] {
    return this.repo
      .list()
      .filter((record) => record.kind !== 'mock' || this.deps.mockEnabled)
      .map((record) => this.toDto(record));
  }

  get(id: string): ProviderDto {
    return this.toDto(this.require(id));
  }

  private storeSecret(providerId: string, apiKey: string | null): void {
    try {
      if (apiKey === null) {
        this.deps.secrets.delete(providerId);
      } else {
        this.deps.secrets.set(providerId, apiKey);
      }
    } catch (error) {
      this.deps.logger.warn(
        { err: { message: (error as Error).message } },
        'secret store operation failed',
      );
      throw new AppError(
        'secret_store_unavailable',
        'The API key could not be saved to your operating system’s credential store. See Settings → Data and privacy, or provide the key in an environment variable instead.',
      );
    }
  }

  create(input: CreateProviderInput): ProviderDto {
    if (input.kind === 'mock' && !this.deps.mockEnabled) {
      throw new AppError('forbidden', 'The mock provider is only available in development mode.');
    }
    const id = newId('prv');
    const now = nowIso();
    this.repo.insert({
      id,
      kind: input.kind,
      name: input.name,
      baseUrl: input.baseUrl,
      enabled: true,
      defaultModel: input.defaultModel ?? null,
      createdAt: now,
      updatedAt: now,
    });
    if (input.apiKey) {
      try {
        this.storeSecret(id, input.apiKey);
      } catch (error) {
        this.repo.delete(id);
        throw error;
      }
    }
    return this.get(id);
  }

  update(id: string, input: UpdateProviderInput): ProviderDto {
    const record = this.require(id);
    const baseUrl = input.baseUrl ?? record.baseUrl;
    this.repo.update(id, {
      name: input.name ?? record.name,
      baseUrl,
      enabled: input.enabled ?? record.enabled,
      defaultModel: input.defaultModel === undefined ? record.defaultModel : input.defaultModel,
      updatedAt: nowIso(),
    });
    if (input.apiKey !== undefined) {
      this.storeSecret(id, input.apiKey);
    }
    if (input.apiKey !== undefined || baseUrl !== record.baseUrl) {
      this.repo.resetHealth(id);
    }
    return this.get(id);
  }

  delete(id: string): void {
    this.require(id);
    this.repo.delete(id);
    try {
      this.deps.secrets.delete(id);
    } catch (error) {
      this.deps.logger.warn(
        { err: { message: (error as Error).message } },
        'could not delete provider secret',
      );
    }
  }

  /** Resolves a provider for a request, checking that it is usable. */
  resolve(id: string): ResolvedProvider {
    const record = this.require(id);
    if (!record.enabled) {
      throw new AppError(
        'provider_not_configured',
        `${record.name} is turned off. Turn it on in Settings → Providers.`,
      );
    }
    let apiKey: string | null = null;
    try {
      apiKey = this.deps.secrets.resolve(id)?.value ?? null;
    } catch {
      throw new AppError(
        'secret_store_unavailable',
        'Your operating system’s credential store could not be read. See Settings → Data and privacy.',
      );
    }
    if (!apiKey && KEY_REQUIRED[record.kind]) {
      throw new AppError(
        'provider_not_configured',
        `Add the API key for ${record.name} in Settings → Providers.`,
      );
    }
    return {
      record,
      adapter: this.deps.adapters[record.kind],
      context: {
        connection: {
          id: record.id,
          kind: record.kind,
          name: record.name,
          baseUrl: record.baseUrl,
        },
        apiKey,
        fetch: this.deps.fetch,
      },
    };
  }

  async testConnection(id: string): Promise<ConnectionCheckDto> {
    const { adapter, context } = this.resolve(id);
    const result = await adapter.testConnection(context);
    this.repo.setHealth(id, {
      state: result.ok ? 'ok' : 'error',
      checkedAt: nowIso(),
      message: result.message,
      modelCount: result.modelCount,
      readyModelCount: result.readyModelCount,
      latencyMs: result.latencyMs,
    });
    return result;
  }

  async refreshModels(id: string): Promise<ModelDto[]> {
    const { adapter, context } = this.resolve(id);
    const started = performance.now();
    try {
      const models = await adapter.listModels(context);
      const now = nowIso();
      this.repo.replaceModels(id, models, now);
      const ready = models.filter((model) => model.availability === 'ready').length;
      this.repo.setHealth(id, {
        state: 'ok',
        checkedAt: now,
        message: `Model list refreshed. ${models.length} ${models.length === 1 ? 'model' : 'models'} listed.`,
        modelCount: models.length,
        readyModelCount: ready,
        latencyMs: Math.round(performance.now() - started),
      });
      return this.repo.listModels(id);
    } catch (error) {
      if (error instanceof ProviderError) {
        this.repo.setHealth(id, {
          state: 'error',
          checkedAt: nowIso(),
          message: error.message,
          modelCount: null,
          readyModelCount: null,
          latencyMs: null,
        });
        throw new AppError('provider_error', error.message);
      }
      throw error;
    }
  }

  listModels(id: string): ModelDto[] {
    this.require(id);
    return this.repo.listModels(id);
  }

  getModel(providerId: string, modelId: string): ModelDto | undefined {
    return this.repo.getModel(providerId, modelId);
  }

  listAllModels(): ModelDto[] {
    return this.repo
      .listEnabledModels()
      .filter((model) => this.deps.mockEnabled || !model.providerId.startsWith(MOCK_PROVIDER_ID));
  }

  /** In development mode, makes sure the mock provider exists with its models cached. */
  async ensureMockProvider(): Promise<void> {
    if (!this.deps.mockEnabled || this.repo.get(MOCK_PROVIDER_ID)) {
      return;
    }
    const now = nowIso();
    this.repo.insert({
      id: MOCK_PROVIDER_ID,
      kind: 'mock',
      name: PROVIDER_KIND_LABELS.mock,
      baseUrl: 'mock://local',
      enabled: true,
      defaultModel: 'mock-echo',
      createdAt: now,
      updatedAt: now,
    });
    await this.refreshModels(MOCK_PROVIDER_ID);
  }

  /** Suggested defaults for the "add provider" form. */
  static defaultsFor(kind: ProviderKind): { name: string; baseUrl: string } {
    switch (kind) {
      case 'freellmapi':
        return { name: 'FreeLLMAPI', baseUrl: FREELLMAPI_DEFAULT_BASE_URL };
      case 'openai':
        return { name: 'OpenAI', baseUrl: OPENAI_DEFAULT_BASE_URL };
      case 'anthropic':
        return { name: 'Anthropic', baseUrl: ANTHROPIC_DEFAULT_BASE_URL };
      case 'openai-compatible':
        return { name: 'OpenAI-compatible server', baseUrl: 'http://localhost:8080/v1' };
      case 'mock':
        return { name: PROVIDER_KIND_LABELS.mock, baseUrl: 'mock://local' };
    }
  }
}
