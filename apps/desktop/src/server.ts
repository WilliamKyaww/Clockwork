import { createWriteStream, mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { type UtilityProcess, utilityProcess } from 'electron';

/** How long a running task gets to pause before the server is ended anyway. */
const STOP_TIMEOUT_MS = 10_000;

export interface ServerOptions {
  /** Where the bundled server and interface are. */
  appPath: string;
  logPath: string;
  port: string;
  onExit: () => void;
}

/**
 * Keeps the previous run's log, so a failed start does not erase the one before
 * it. A log that cannot be moved or written is no reason not to run.
 */
function openLog(logPath: string, onError: () => void): NodeJS.WritableStream {
  mkdirSync(path.dirname(logPath), { recursive: true });
  try {
    renameSync(logPath, `${logPath}.old`);
  } catch {
    // There is no previous log, or something has it open.
  }
  return createWriteStream(logPath).on('error', onError);
}

/**
 * The server runs in its own process, so a stuck model call or a crash cannot
 * freeze the window. Its configuration is the same as `pnpm start`: the
 * owner's `CLOCKWORK_*` settings apply, except that it serves the interface
 * bundled with the app and only ever listens on loopback.
 */
export class ServerProcess {
  private readonly child: UtilityProcess;
  private exited = false;

  constructor(options: ServerOptions) {
    this.child = utilityProcess.fork(path.join(options.appPath, 'server', 'main.mjs'), [], {
      serviceName: 'Clockwork server',
      stdio: 'pipe',
      env: {
        ...process.env,
        CLOCKWORK_HOST: '127.0.0.1',
        CLOCKWORK_PORT: options.port,
        CLOCKWORK_WEB_DIST: path.join(options.appPath, 'web'),
        // node:sqlite is experimental in Node 24; keep the log readable.
        NODE_NO_WARNINGS: '1',
      },
    });
    // With no log to write to, keep reading: a full pipe would stall the server.
    const log = openLog(options.logPath, () => {
      this.child.stdout?.resume();
      this.child.stderr?.resume();
    });
    this.child.stdout?.pipe(log, { end: false });
    this.child.stderr?.pipe(log, { end: false });
    this.child.once('exit', () => {
      this.exited = true;
      options.onExit();
    });
  }

  get hasExited(): boolean {
    return this.exited;
  }

  /**
   * Asks the server to pause its tasks and close. Windows has no signal to do
   * this with, and `kill()` would end it on the spot, so it is asked by message.
   */
  stop(): Promise<void> {
    if (this.exited) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.child.kill(), STOP_TIMEOUT_MS);
      this.child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      this.child.postMessage('shutdown');
    });
  }
}
