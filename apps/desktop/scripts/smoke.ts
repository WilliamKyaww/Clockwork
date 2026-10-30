/**
 * Starts the built desktop app and drives its real window: temporary data
 * folder and profile, mock provider, real credential store (only checked,
 * never written). Fails loudly at the first thing that does not work.
 *
 * Usage: `pnpm desktop:smoke [path to Clockwork.exe]`. The default is the
 * unpacked build `pnpm desktop:installer` leaves in dist/installer. For a
 * bundle that has not been packaged: `pnpm desktop:smoke <electron.exe> dist/app`.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from '@playwright/test';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.argv[2] ?? path.join(desktopRoot, 'dist/installer/win-unpacked/Clockwork.exe');
const appArguments = process.argv.slice(3);
const PORT = 4548;
const DEBUG_PORT = 9348;
const origin = `http://127.0.0.1:${PORT}`;

const scratch = mkdtempSync(path.join(os.tmpdir(), 'clockwork-smoke-'));
const dataDir = path.join(scratch, 'data');
const profileDir = path.join(scratch, 'profile');
const launched: ChildProcess[] = [];

function launch(): ChildProcess {
  const child = spawn(
    exe,
    [...appArguments, `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profileDir}`],
    {
      stdio: 'ignore',
      env: {
        ...process.env,
        // Set when this runs from an editor built on Electron; it would make
        // an unpackaged Electron behave as plain Node.
        ELECTRON_RUN_AS_NODE: undefined,
        CLOCKWORK_DATA_DIR: dataDir,
        CLOCKWORK_PORT: String(PORT),
        CLOCKWORK_ENABLE_MOCK_PROVIDER: '1',
      },
    },
  );
  launched.push(child);
  return child;
}

function check(condition: unknown, what: string): void {
  if (!condition) {
    throw new Error(`Failed: ${what}`);
  }
  console.log(`  ok  ${what}`);
}

async function until<T>(what: string, attempt: () => Promise<T | undefined>): Promise<T> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const value = await attempt();
      if (value !== undefined) {
        return value;
      }
    } catch {
      // Not there yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

function exitOf(child: ChildProcess, timeoutMs: number): Promise<number | null> {
  return new Promise((resolve, reject) => {
    if (child.exitCode !== null) {
      resolve(child.exitCode);
      return;
    }
    const timer = setTimeout(() => reject(new Error('The app did not exit in time.')), timeoutMs);
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

async function status(): Promise<Record<string, unknown>> {
  const response = await fetch(`${origin}/api/system/status`);
  return (await response.json()) as Record<string, unknown>;
}

async function driveWindow(page: Page): Promise<void> {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      problems.push(message.text());
    }
  });
  page.on('requestfailed', (request) => {
    problems.push(`${request.url()}: ${request.failure()?.errorText}`);
  });

  // Let the first load finish, then load again with the listeners above in place.
  await page.getByRole('navigation', { name: 'Main' }).waitFor();
  await page.reload();
  await page.getByRole('navigation', { name: 'Main' }).waitFor();
  check(page.url().startsWith(origin), 'the window shows the interface from the server');

  const reachable = await page.evaluate(() => ({
    require: typeof (window as unknown as { require?: unknown }).require,
    process: typeof (window as unknown as { process?: unknown }).process,
  }));
  check(
    reachable.require === 'undefined' && reachable.process === 'undefined',
    'the page cannot reach Node',
  );

  // A real conversation: Fastify, SSE and SQLite in the utility process.
  await page.goto(`${origin}/chat`);
  const input = page.getByLabel('Message', { exact: true });
  await input.fill('What does Clockwork record about each reply?');
  await input.press('Enter');
  await page.getByText('No real model was called').waitFor();
  check(/\/chat\/conv_/.test(page.url()), 'chat streams a reply from the mock provider');

  // A deep link falls back to index.html, served from inside the archive.
  await page.goto(`${origin}/settings`);
  await page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor();
  check(true, 'a deep link loads the interface');

  const backup = await fetch(`${origin}/api/system/backups`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
  });
  check(backup.status === 201, 'the online database backup works');
  check(existsSync(path.join(dataDir, 'backups')), 'the backup is in the data folder');

  const permissions = await page.evaluate(async () => {
    const query = async (name: string) =>
      (await navigator.permissions.query({ name: name as PermissionName })).state;
    return {
      notification: Notification.permission,
      clipboardWrite: await query('clipboard-write'),
      clipboardRead: await query('clipboard-read'),
      geolocation: await query('geolocation'),
      camera: await query('camera'),
    };
  });
  check(permissions.notification === 'granted', 'notifications are allowed');
  check(permissions.clipboardWrite === 'granted', 'copying to the clipboard is allowed');
  check(permissions.clipboardRead === 'denied', 'reading the clipboard is refused');
  check(permissions.geolocation === 'denied', 'location is refused');
  check(permissions.camera === 'denied', 'the camera is refused');

  // Before the refusals below, which Chromium reports as console errors.
  check(problems.length === 0, `no console errors or failed requests (${problems.join('; ')})`);

  const before = page.url();
  const popup = await page.evaluate(() => window.open('file:///C:/Windows/win.ini') === null);
  check(popup, 'a new window onto a local file is refused');
  await page.evaluate(() => {
    window.location.href = 'file:///C:/Windows/win.ini';
  });
  await new Promise((resolve) => setTimeout(resolve, 500));
  check(page.url() === before, 'navigating to a local file is refused');
  await page.evaluate(() => {
    window.location.href = 'clockwork-smoke-test:unregistered';
  });
  await new Promise((resolve) => setTimeout(resolve, 500));
  check(page.url() === before, 'navigating to a custom scheme is refused');
}

async function run(): Promise<void> {
  check(existsSync(exe), `the app exists at ${exe}`);
  const startedAt = Date.now();
  const app = launch();
  const first = await until('the server', () => status());
  console.log(`      the server answered after ${Date.now() - startedAt} ms`);

  check(first.dataDir === dataDir, 'the server uses the configured data folder');
  const store = first.secretStore as { kind: string; available: boolean; message: string | null };
  check(
    store.kind === 'keyring' && store.available,
    `the credential store loads (${store.message})`,
  );

  // Playwright can hang if it attaches while the window is still loading, so
  // wait for the page's title, and try again if it hangs anyway.
  await until('the window', async () => {
    const response = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
    const targets = (await response.json()) as { type: string; url: string; title: string }[];
    return targets.find((target) => target.type === 'page' && target.title === 'Clockwork');
  });
  console.log(`      the window was open after ${Date.now() - startedAt} ms`);
  const browser = await until('the debugging connection', () =>
    chromium.connectOverCDP(`http://127.0.0.1:${DEBUG_PORT}`, { timeout: 5_000 }),
  );
  const page = await until('the page', async () => browser.contexts()[0]?.pages()[0]);
  await driveWindow(page);

  const second = launch();
  await exitOf(second, 15_000);
  check((await status()).startedAt === first.startedAt, 'a second launch reuses the first');
  check(browser.contexts()[0]?.pages().length === 1, 'a second launch opens no second window');

  await page.close();
  await browser.close().catch(() => undefined);
  const code = await exitOf(app, 20_000);
  check(code === 0, 'closing the window quits the app');
  const portClosed = await fetch(origin).then(
    () => false,
    () => true,
  );
  check(portClosed, 'the server stopped with it');
  const log = readFileSync(path.join(profileDir, 'logs/server.log'), 'utf8');
  check(log.includes('"signal":"desktop"'), 'the server was shut down gracefully');
}

try {
  await run();
  console.log('Desktop smoke test passed.');
} finally {
  for (const child of launched) {
    if (child.exitCode === null) {
      child.kill();
    }
  }
  // The app may still be letting go of its files.
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
