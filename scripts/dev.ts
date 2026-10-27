/**
 * Starts the Clockwork server and the Vite dev server together.
 * Usage: `pnpm dev` (add CLOCKWORK_ENABLE_MOCK_PROVIDER=1 to try it without FreeLLMAPI).
 */
import { type ChildProcess, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const env: NodeJS.ProcessEnv = {
  ...process.env,
  // The Vite dev server is a second loopback origin the API must accept.
  CLOCKWORK_DEV_ORIGINS:
    process.env.CLOCKWORK_DEV_ORIGINS ?? 'http://127.0.0.1:5545,http://localhost:5545',
  // Development data stays inside the repository (git-ignored) unless overridden.
  CLOCKWORK_DATA_DIR: process.env.CLOCKWORK_DATA_DIR ?? path.join(root, '.data'),
};

const children: ChildProcess[] = [];

function run(label: string, args: string[]): void {
  const child = spawn('pnpm', args, {
    cwd: root,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  child.on('exit', (code) => {
    console.log(`[dev] ${label} exited with code ${code ?? 'null'}`);
    shutdown(code ?? 0);
  });
  children.push(child);
}

let stopping = false;
function shutdown(code: number): void {
  if (stopping) {
    return;
  }
  stopping = true;
  for (const child of children) {
    if (!child.killed) {
      child.kill();
    }
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

console.log('[dev] Clockwork API on http://127.0.0.1:4545, interface on http://127.0.0.1:5545');
run('server', ['--filter', '@clockwork/server', 'dev']);
run('web', ['--filter', '@clockwork/web', 'dev']);
