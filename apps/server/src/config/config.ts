import { homedir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';

export type SecretStoreKind = 'keyring' | 'memory';

export interface AppConfig {
  host: string;
  port: number;
  dataDir: string;
  databasePath: string;
  secretStore: SecretStoreKind;
  mockProviderEnabled: boolean;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  /** Built web assets to serve; `null` when running the API on its own. */
  webDistDir: string | null;
  /** Browser origins allowed to call the API (the server's own plus dev origins). */
  allowedOrigins: string[];
  /** Accepted `Host` header values (defence against DNS rebinding). */
  allowedHosts: string[];
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);

const booleanFlag = z
  .enum(['0', '1', 'true', 'false'])
  .optional()
  .transform((value) => value === '1' || value === 'true');

const envSchema = z.object({
  CLOCKWORK_HOST: z.string().trim().default('127.0.0.1'),
  CLOCKWORK_PORT: z.coerce.number().int().min(1).max(65_535).default(4545),
  CLOCKWORK_DATA_DIR: z.string().trim().min(1).optional(),
  CLOCKWORK_SECRET_STORE: z.enum(['keyring', 'memory']).default('keyring'),
  CLOCKWORK_ENABLE_MOCK_PROVIDER: booleanFlag,
  CLOCKWORK_LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  CLOCKWORK_WEB_DIST: z.string().trim().min(1).optional(),
  /** Comma-separated extra origins, e.g. the Vite dev server. */
  CLOCKWORK_DEV_ORIGINS: z.string().trim().optional(),
});

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

/** The per-user data directory, following each platform's convention. */
export function defaultDataDir(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA ?? path.join(homedir(), 'AppData', 'Local');
    return path.join(base, 'Clockwork');
  }
  if (platform === 'darwin') {
    return path.join(homedir(), 'Library', 'Application Support', 'Clockwork');
  }
  const base = env.XDG_DATA_HOME ?? path.join(homedir(), '.local', 'share');
  return path.join(base, 'clockwork');
}

function hostForUrl(host: string): string {
  return host.includes(':') ? `[${host}]` : host;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new ConfigError(`Invalid configuration: ${problems}`);
  }
  const values = parsed.data;

  if (!LOOPBACK_HOSTS.has(values.CLOCKWORK_HOST)) {
    throw new ConfigError(
      `CLOCKWORK_HOST must be a loopback address (127.0.0.1, ::1 or localhost). ` +
        'Listening on other interfaces is disabled until remote authentication exists.',
    );
  }

  const dataDir = path.resolve(values.CLOCKWORK_DATA_DIR ?? defaultDataDir());
  const port = values.CLOCKWORK_PORT;

  const devOrigins = (values.CLOCKWORK_DEV_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  for (const origin of devOrigins) {
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      throw new ConfigError(`CLOCKWORK_DEV_ORIGINS contains an invalid origin: ${origin}`);
    }
    if (!LOOPBACK_HOSTS.has(url.hostname.replace(/^\[|\]$/g, ''))) {
      throw new ConfigError(`CLOCKWORK_DEV_ORIGINS may only contain loopback origins: ${origin}`);
    }
  }

  const ownHosts = ['127.0.0.1', 'localhost', '::1'].map((host) => `${hostForUrl(host)}:${port}`);
  const allowedOrigins = [...ownHosts.map((host) => `http://${host}`), ...devOrigins];
  const allowedHosts = [...ownHosts, ...devOrigins.map((origin) => new URL(origin).host)];

  return {
    host: values.CLOCKWORK_HOST,
    port,
    dataDir,
    databasePath: path.join(dataDir, 'clockwork.db'),
    secretStore: values.CLOCKWORK_SECRET_STORE,
    mockProviderEnabled: values.CLOCKWORK_ENABLE_MOCK_PROVIDER,
    logLevel: values.CLOCKWORK_LOG_LEVEL,
    webDistDir: values.CLOCKWORK_WEB_DIST ? path.resolve(values.CLOCKWORK_WEB_DIST) : null,
    allowedOrigins: [...new Set(allowedOrigins.map((origin) => origin.toLowerCase()))],
    allowedHosts: [...new Set(allowedHosts.map((host) => host.toLowerCase()))],
  };
}
