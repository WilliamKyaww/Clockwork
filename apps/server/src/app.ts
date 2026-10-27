import { existsSync } from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyBaseLogger, type FastifyInstance, LogController } from 'fastify';
import { registerErrorHandling } from './api/errors.ts';
import { registerEventRoutes } from './api/events.ts';
import { registerAgentRoutes } from './api/routes/agents.ts';
import { registerConversationRoutes } from './api/routes/conversations.ts';
import { registerMemoryRoutes } from './api/routes/memories.ts';
import { registerProjectRoutes } from './api/routes/projects.ts';
import { registerProviderRoutes } from './api/routes/providers.ts';
import { registerScheduleRoutes } from './api/routes/schedules.ts';
import { registerSearchRoutes } from './api/routes/search.ts';
import { registerSystemRoutes } from './api/routes/system.ts';
import { registerTaskRoutes } from './api/routes/tasks.ts';
import { registerUsageRoutes } from './api/routes/usage.ts';
import { registerSecurityGuard } from './api/security.ts';
import type { AppContext } from './context.ts';

/** Builds the HTTP application. Tests call this and use `app.inject()`. */
export async function buildApp(ctx: AppContext): Promise<FastifyInstance> {
  const app = Fastify({
    // pino's Logger satisfies Fastify's logger contract; the cast keeps the
    // instance's generic type at the default so route modules stay simple.
    loggerInstance: ctx.logger as FastifyBaseLogger,
    // Per-request logs only at debug level; they never include bodies.
    logController: new LogController({
      disableRequestLogging: ctx.config.logLevel !== 'debug' && ctx.config.logLevel !== 'trace',
    }),
    bodyLimit: 2 * 1024 * 1024,
    // SSE connections stay open; close them when the server stops.
    forceCloseConnections: true,
  });

  const webDist = ctx.config.webDistDir;
  const serveSpa = webDist !== null && existsSync(path.join(webDist, 'index.html'));

  registerSecurityGuard(app, {
    allowedHosts: ctx.config.allowedHosts,
    allowedOrigins: ctx.config.allowedOrigins,
  });
  registerErrorHandling(app, { serveSpa });

  // Treat an empty JSON body as `{}` (e.g. a bodiless POST to cancel), but
  // otherwise keep Fastify's prototype-poisoning-safe parser.
  const parseJson = app.getDefaultJsonParser('error', 'error');
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    const text = typeof body === 'string' ? body : body.toString('utf8');
    if (text.trim().length === 0) {
      done(null, {});
      return;
    }
    parseJson(request, text, done);
  });

  registerSystemRoutes(app, ctx);
  registerProviderRoutes(app, ctx);
  registerConversationRoutes(app, ctx);
  registerUsageRoutes(app, ctx);
  registerAgentRoutes(app, ctx);
  registerProjectRoutes(app, ctx);
  registerTaskRoutes(app, ctx);
  registerMemoryRoutes(app, ctx);
  registerScheduleRoutes(app, ctx);
  registerSearchRoutes(app, ctx);
  registerEventRoutes(app, ctx.hub);

  if (serveSpa && webDist) {
    // Files are resolved per request, so a rebuild is served without a restart.
    // Client-side routes (e.g. /chat/abc) fall back to index.html via the not-found handler.
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      wildcard: true,
      index: ['index.html'],
    });
  }

  return app;
}
