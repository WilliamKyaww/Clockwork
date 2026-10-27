import { type SystemStatusDto, updateSettingsInput } from '@clockwork/shared';
import type { FastifyInstance } from 'fastify';
import { APP_VERSION, type AppContext } from '../../context.ts';
import { createBackup, listBackups } from '../../db/backups.ts';
import { AppError } from '../../lib/errors.ts';

export function registerSystemRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/system/status', async (): Promise<SystemStatusDto> => {
    const store = ctx.secretStore.check();
    return {
      version: APP_VERSION,
      dataDir: ctx.config.dataDir,
      databasePath: ctx.db.path,
      secretStore: {
        kind: ctx.secretStore.kind,
        available: store.available,
        message: store.message,
      },
      mockProviderEnabled: ctx.config.mockProviderEnabled,
      executionLocation: 'local',
      startedAt: ctx.startedAt,
    };
  });

  app.get('/api/system/backups', async () => listBackups(ctx.config.dataDir));

  app.post('/api/system/backups', async (_request, reply) => {
    const backup = await createBackup(ctx.db, ctx.config.dataDir);
    ctx.audit.record('user', 'backup.created', undefined, { name: backup.name });
    return reply.status(201).send(backup);
  });

  app.get('/api/settings', async () => ctx.settings.get());

  app.patch('/api/settings', async (request) => {
    const input = updateSettingsInput.parse(request.body);
    if (input.defaultProviderId) {
      // Throws not_found for unknown or hidden providers.
      ctx.providers.get(input.defaultProviderId);
    }
    if (input.defaultModelId && !input.defaultProviderId && !ctx.settings.get().defaultProviderId) {
      throw new AppError(
        'bad_request',
        'Choose a default provider before choosing a default model.',
      );
    }
    return ctx.settings.update(input);
  });
}
