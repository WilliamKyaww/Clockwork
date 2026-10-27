import {
  SEARCH_KIND_LABELS,
  type SearchCheckDto,
  type SearchKind,
  type SearchSettingsDto,
  type UpdateSearchInput,
} from '@clockwork/shared';
import type { Database } from '../db/database.ts';
import { AppError } from '../lib/errors.ts';
import { parseJson } from '../lib/json.ts';
import { nowIso } from '../lib/time.ts';
import type { AuditLog } from '../observability/audit.ts';
import type { Logger } from '../observability/logger.ts';
import type { ProviderSecrets } from '../secrets/provider-secrets.ts';
import { ToolError, type WebSearch } from '../tools/types.ts';
import { runSearch, type SearchConfig, SearchError, searchEndpoint } from './client.ts';

/** The settings row holding the search configuration (the key lives in the secret store). */
const SETTINGS_KEY = 'search';
/** Brave's key is stored like a provider's, under this ID (`CLOCKWORK_SECRET_SEARCH_BRAVE`). */
export const BRAVE_SECRET_ID = 'search_brave';

interface Stored {
  kind: SearchKind | null;
  baseUrl: string | null;
  lastCheck: SearchSettingsDto['lastCheck'];
}

const OFF: Stored = { kind: null, baseUrl: null, lastCheck: null };

export interface SearchServiceDeps {
  db: Database;
  secrets: ProviderSecrets;
  audit: AuditLog;
  fetch: typeof globalThis.fetch;
  logger: Logger;
}

export class SearchService {
  private readonly deps: SearchServiceDeps;

  constructor(deps: SearchServiceDeps) {
    this.deps = deps;
  }

  private stored(): Stored {
    const row = this.deps.db.get<{ value: string }>('SELECT value FROM settings WHERE key = :key', {
      key: SETTINGS_KEY,
    });
    return { ...OFF, ...parseJson<Partial<Stored>>(row?.value ?? null, {}) };
  }

  private save(stored: Stored): void {
    this.deps.db.run(
      `INSERT INTO settings (key, value) VALUES (:key, :value)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      { key: SETTINGS_KEY, value: JSON.stringify(stored) },
    );
  }

  private key(): string | null {
    try {
      return this.deps.secrets.resolve(BRAVE_SECRET_ID)?.value ?? null;
    } catch {
      throw new AppError(
        'secret_store_unavailable',
        'Your operating system’s credential store could not be read. See Settings → Data and privacy.',
      );
    }
  }

  get(): SearchSettingsDto {
    const stored = this.stored();
    return {
      kind: stored.kind,
      baseUrl: stored.baseUrl,
      secret: this.deps.secrets.status(BRAVE_SECRET_ID),
      lastCheck: stored.lastCheck,
    };
  }

  update(input: UpdateSearchInput): SearchSettingsDto {
    const current = this.stored();
    const baseUrl = input.baseUrl === undefined ? current.baseUrl : input.baseUrl;
    if (input.kind === 'searxng' && !baseUrl) {
      throw new AppError('validation_failed', 'Enter the address of your SearXNG instance.', [
        { path: 'baseUrl', message: 'Enter the address of your SearXNG instance.' },
      ]);
    }
    if (input.apiKey !== undefined) {
      try {
        if (input.apiKey === null) {
          this.deps.secrets.delete(BRAVE_SECRET_ID);
        } else {
          this.deps.secrets.set(BRAVE_SECRET_ID, input.apiKey);
        }
      } catch {
        throw new AppError(
          'secret_store_unavailable',
          'The API key could not be saved to your operating system’s credential store. See Settings → Data and privacy.',
        );
      }
    }
    if (input.kind === 'brave' && !this.key()) {
      throw new AppError('validation_failed', 'Paste your Brave Search API key.', [
        { path: 'apiKey', message: 'Paste your Brave Search API key.' },
      ]);
    }
    const changed = input.kind !== current.kind || baseUrl !== current.baseUrl;
    this.save({
      kind: input.kind,
      baseUrl,
      // A check says something only about the service it was made against.
      lastCheck: changed || input.apiKey !== undefined ? null : current.lastCheck,
    });
    this.deps.audit.record('user', 'search.updated', undefined, {
      kind: input.kind,
      keyChanged: input.apiKey !== undefined,
    });
    return this.get();
  }

  private config(): SearchConfig | null {
    const stored = this.stored();
    if (stored.kind === 'searxng' && stored.baseUrl) {
      return { kind: 'searxng', baseUrl: stored.baseUrl, apiKey: null };
    }
    if (stored.kind === 'brave') {
      const apiKey = this.key();
      return apiKey ? { kind: 'brave', baseUrl: null, apiKey } : null;
    }
    return null;
  }

  /** Runs one test query and records the outcome. */
  async check(): Promise<SearchCheckDto> {
    const config = this.config();
    if (!config) {
      throw new AppError('bad_request', 'Choose a search service first.');
    }
    const started = performance.now();
    let result: SearchCheckDto;
    try {
      const found = await runSearch(config, 'Clockwork', { fetch: this.deps.fetch, count: 3 });
      result = {
        ok: true,
        message:
          found.length > 0
            ? `${SEARCH_KIND_LABELS[config.kind]} answered with ${found.length} ${found.length === 1 ? 'result' : 'results'}.`
            : `${SEARCH_KIND_LABELS[config.kind]} answered, but found nothing for a test query.`,
        latencyMs: Math.round(performance.now() - started),
        resultCount: found.length,
      };
    } catch (error) {
      if (!(error instanceof SearchError)) {
        this.deps.logger.warn(
          { err: { message: (error as Error).message } },
          'search check failed',
        );
      }
      result = {
        ok: false,
        message:
          error instanceof SearchError ? error.message : 'The search service did not answer.',
        latencyMs: null,
        resultCount: null,
      };
    }
    this.save({ ...this.stored(), lastCheck: { ...result, checkedAt: nowIso() } });
    return result;
  }

  /** The configured service for a task's tools, or null when search is off. */
  forTools(): WebSearch | null {
    let config: SearchConfig | null;
    try {
      config = this.config();
    } catch {
      return null;
    }
    if (!config) {
      return null;
    }
    const resolved = config;
    return {
      label: SEARCH_KIND_LABELS[resolved.kind],
      endpoint: searchEndpoint(resolved),
      search: async (query, signal) => {
        try {
          return await runSearch(resolved, query, { fetch: this.deps.fetch, signal });
        } catch (error) {
          throw error instanceof SearchError ? new ToolError(error.message) : error;
        }
      },
    };
  }
}
