import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.ts';
import { ConfigError, loadConfig } from './config/config.ts';
import { createAppContext } from './context.ts';
import { createLogger } from './observability/logger.ts';

const BUNDLED_WEB_DIST = fileURLToPath(new URL('../../web/dist/', import.meta.url));

declare global {
  namespace NodeJS {
    interface Process {
      /** Set by Electron when this process was started with `utilityProcess.fork`. */
      parentPort?: { on(event: 'message', listener: (message: { data: unknown }) => void): void };
    }
  }
}

async function main(): Promise<void> {
  let config: ReturnType<typeof loadConfig>;
  try {
    config = loadConfig(process.env);
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(`Clockwork could not start: ${error.message}`);
      process.exit(1);
    }
    throw error;
  }
  if (!config.webDistDir && existsSync(BUNDLED_WEB_DIST)) {
    config = { ...config, webDistDir: BUNDLED_WEB_DIST };
  }

  const logger = createLogger(config.logLevel);
  const ctx = await createAppContext(config, logger);
  const app = await buildApp(ctx);

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) {
      return;
    }
    closing = true;
    logger.info({ signal }, 'shutting down');
    await app.close();
    await ctx.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  // Under the desktop app the server is a utility process, and Windows has no
  // signal to send it, so the app asks by message.
  process.parentPort?.on('message', ({ data }) => {
    if (data === 'shutdown') {
      void shutdown('desktop');
    }
  });

  // Take the port first: it is what stops a second copy on the same data
  // folder, which would otherwise treat this one's running tasks as interrupted.
  await app.listen({ host: config.host, port: config.port });
  // Resume tasks the last shutdown interrupted, then start the clock (missed
  // schedules run once now).
  ctx.worker.start();
  ctx.scheduler.start();
  const url = `http://${config.host === '::1' ? '[::1]' : config.host}:${config.port}`;
  logger.info(
    {
      url,
      dataDir: config.dataDir,
      ui: config.webDistDir ? 'served' : 'not built — run `pnpm build` or `pnpm dev`',
    },
    'Clockwork is running',
  );
}

main().catch((error: unknown) => {
  console.error('Clockwork failed to start:', error);
  process.exit(1);
});
