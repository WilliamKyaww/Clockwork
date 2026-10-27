import { AgentService } from './agents/service.ts';
import { ApprovalService } from './approvals/service.ts';
import { ChatService } from './chat/service.ts';
import type { AppConfig } from './config/config.ts';
import { Database } from './db/database.ts';
import { migrate } from './db/migrate.ts';
import { EventHub } from './events/event-hub.ts';
import { MemoryService } from './memory/service.ts';
import { AuditLog } from './observability/audit.ts';
import type { Logger } from './observability/logger.ts';
import { ProjectService } from './projects/service.ts';
import { createAdapters } from './providers/adapters.ts';
import { ProviderService } from './providers/service.ts';
import { AgentRuntime } from './runtime/runtime.ts';
import { ProviderSecrets } from './secrets/provider-secrets.ts';
import { KeyringSecretStore, MemorySecretStore, type SecretStore } from './secrets/secret-store.ts';
import { SettingsService } from './settings/service.ts';
import { TaskService } from './tasks/service.ts';
import { createGuardedFetch, type GuardedFetch } from './tools/net-guard.ts';
import { ToolRegistry } from './tools/registry.ts';
import { UsageService } from './usage/service.ts';
import { TaskWorker, type WorkerOptions } from './worker/worker.ts';

export const APP_VERSION = '0.1.0';

/** All long-lived services, created once and shared by routes and workers. */
export interface AppContext {
  config: AppConfig;
  logger: Logger;
  db: Database;
  hub: EventHub;
  secretStore: SecretStore;
  settings: SettingsService;
  usage: UsageService;
  providers: ProviderService;
  chat: ChatService;
  audit: AuditLog;
  tools: ToolRegistry;
  agents: AgentService;
  projects: ProjectService;
  tasks: TaskService;
  approvals: ApprovalService;
  memory: MemoryService;
  runtime: AgentRuntime;
  worker: TaskWorker;
  startedAt: string;
  close(): Promise<void>;
}

export interface ContextOverrides {
  /** Use an existing database (tests pass `:memory:`). */
  databasePath?: string;
  secretStore?: SecretStore;
  fetch?: typeof globalThis.fetch;
  /** The fetch agents' web tools use (tests point it at a local server). */
  guardedFetch?: GuardedFetch;
  env?: NodeJS.ProcessEnv;
  mockChunkDelayMs?: number;
  worker?: WorkerOptions;
  toolTimeoutMs?: number;
}

export async function createAppContext(
  config: AppConfig,
  logger: Logger,
  overrides: ContextOverrides = {},
): Promise<AppContext> {
  const db = new Database(overrides.databasePath ?? config.databasePath);
  const applied = migrate(db);
  if (applied.length > 0) {
    logger.info({ migrations: applied }, 'database migrated');
  }

  const secretStore =
    overrides.secretStore ??
    (config.secretStore === 'memory' ? new MemorySecretStore() : new KeyringSecretStore());
  const secrets = new ProviderSecrets(secretStore, overrides.env ?? process.env);
  const hub = new EventHub();
  const audit = new AuditLog(db);
  const settings = new SettingsService(db);
  const usage = new UsageService(db);
  const providers = new ProviderService({
    db,
    secrets,
    adapters: createAdapters(
      overrides.mockChunkDelayMs === undefined
        ? {}
        : { mockChunkDelayMs: overrides.mockChunkDelayMs },
    ),
    fetch: overrides.fetch ?? globalThis.fetch,
    mockEnabled: config.mockProviderEnabled,
    logger,
  });
  const chat = new ChatService({ db, hub, providers, settings, usage, logger });

  const tools = new ToolRegistry();
  const projects = new ProjectService({ db, audit, dataDir: config.dataDir });
  const agents = new AgentService({ db, audit, tools });
  const tasks = new TaskService({ db, hub, audit, agents, projects });
  const approvals = new ApprovalService({
    db,
    hub,
    audit,
    tasks: tasks.repo,
    agents,
    onTaskRequeued: () => tasks.wakeWorker(),
    cancelTask: (taskId, reason) => {
      tasks.cancel(taskId, reason);
    },
    publishTask: (taskId) => tasks.publish(taskId),
    publishEvent: (event) => tasks.publishEvent(event),
  });
  tasks.bindApprovals((taskId) => approvals.cancelPendingForTask(taskId));
  const memory = new MemoryService({ db, hub, audit });
  const runtime = new AgentRuntime({
    tasks,
    agents,
    projects,
    providers,
    settings,
    usage,
    approvals,
    tools,
    audit,
    fetch: overrides.guardedFetch ?? createGuardedFetch(),
    memory,
    logger,
    ...(overrides.toolTimeoutMs === undefined ? {} : { toolTimeoutMs: overrides.toolTimeoutMs }),
  });
  const worker = new TaskWorker({ tasks, runtime, audit, logger }, overrides.worker);
  tasks.bindWorker({ wake: () => worker.wake(), abort: (taskId) => worker.abort(taskId) });

  const interrupted = chat.recoverInterrupted();
  if (interrupted > 0) {
    logger.info(
      { count: interrupted },
      'marked replies cut short by the last shutdown as interrupted',
    );
  }
  await providers.ensureMockProvider();
  if (config.mockProviderEnabled && !settings.get().defaultProviderId) {
    settings.update({ defaultProviderId: 'prv_mock', defaultModelId: 'mock-echo' });
  }

  return {
    config,
    logger,
    db,
    hub,
    secretStore,
    settings,
    usage,
    providers,
    chat,
    audit,
    tools,
    agents,
    projects,
    tasks,
    approvals,
    memory,
    runtime,
    worker,
    startedAt: new Date().toISOString(),
    async close() {
      await worker.stop();
      await chat.shutdown();
      db.close();
    },
  };
}
