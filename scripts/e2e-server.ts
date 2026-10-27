/**
 * Starts Clockwork for end-to-end tests: the mock provider, an in-memory
 * secret store and a fresh temporary data folder, serving the built web app.
 * Used by playwright.config.ts; run `pnpm --filter @clockwork/web build` first.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = mkdtempSync(path.join(os.tmpdir(), 'clockwork-e2e-'));

const child = spawn(
  process.execPath,
  ['--disable-warning=ExperimentalWarning', path.join(root, 'apps/server/src/main.ts')],
  {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      CLOCKWORK_DATA_DIR: dataDir,
      CLOCKWORK_ENABLE_MOCK_PROVIDER: '1',
      CLOCKWORK_SECRET_STORE: 'memory',
      CLOCKWORK_PORT: process.env.CLOCKWORK_PORT ?? '4547',
      CLOCKWORK_LOG_LEVEL: process.env.CLOCKWORK_LOG_LEVEL ?? 'warn',
    },
  },
);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => child.kill(signal));
}
child.on('exit', (code) => {
  rmSync(dataDir, { recursive: true, force: true });
  process.exit(code ?? 0);
});
