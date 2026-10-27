import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.ts';
import { type AppConfig, loadConfig } from '../../src/config/config.ts';
import { type AppContext, createAppContext } from '../../src/context.ts';
import { createLogger } from '../../src/observability/logger.ts';
import { MemorySecretStore } from '../../src/secrets/secret-store.ts';
import type { GuardedFetch } from '../../src/tools/net-guard.ts';

export interface TestHarness {
  ctx: AppContext;
  app: FastifyInstance;
  config: AppConfig;
  secretStore: MemorySecretStore;
  /** Default headers a same-origin browser request would carry. */
  headers: Record<string, string>;
  close(): Promise<void>;
}

export interface HarnessOptions {
  mockProvider?: boolean;
  fetch?: typeof globalThis.fetch;
  /** Replaces the web tools' guarded fetch. */
  guardedFetch?: GuardedFetch;
  env?: NodeJS.ProcessEnv;
  /** Serve a built web app from this folder. */
  webDist?: string;
  /** Use a database file instead of memory, for restart tests. */
  databasePath?: string;
  /** A real data folder (tests of backups); by default nothing is written to disk. */
  dataDir?: string;
  /** Start the task worker (default: true). */
  worker?: boolean;
  /** Delay between mock stream chunks (default: 0). */
  mockChunkDelayMs?: number;
}

/** An in-memory Clockwork with the mock provider enabled and no streaming delay. */
export async function createHarness(options: HarnessOptions = {}): Promise<TestHarness> {
  const config = loadConfig({
    CLOCKWORK_DATA_DIR: options.dataDir ?? 'test-data-not-used',
    CLOCKWORK_SECRET_STORE: 'memory',
    CLOCKWORK_ENABLE_MOCK_PROVIDER: options.mockProvider === false ? '0' : '1',
    CLOCKWORK_LOG_LEVEL: 'silent',
    ...(options.webDist ? { CLOCKWORK_WEB_DIST: options.webDist } : {}),
  });
  const secretStore = new MemorySecretStore();
  const ctx = await createAppContext(config, createLogger('silent'), {
    databasePath: options.databasePath ?? ':memory:',
    secretStore,
    env: options.env ?? {},
    mockChunkDelayMs: options.mockChunkDelayMs ?? 0,
    ...(options.fetch ? { fetch: options.fetch } : {}),
    ...(options.guardedFetch ? { guardedFetch: options.guardedFetch } : {}),
  });
  const app = await buildApp(ctx);
  await app.ready();
  if (options.worker !== false) {
    ctx.worker.start();
  }
  return {
    ctx,
    app,
    config,
    secretStore,
    headers: { host: `127.0.0.1:${config.port}`, 'content-type': 'application/json' },
    async close() {
      await app.close();
      await ctx.close();
    },
  };
}
