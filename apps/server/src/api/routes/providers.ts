import {
  createProviderInput,
  PROVIDER_KINDS,
  type ProviderKind,
  updateProviderInput,
} from '@clockwork/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';
import { ProviderService } from '../../providers/service.ts';

const idParams = z.object({ id: z.string().min(1).max(100) });

export function registerProviderRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/providers', async () => ctx.providers.list());

  /** Form defaults for each kind the user may add. */
  app.get('/api/providers/kinds', async () =>
    PROVIDER_KINDS.filter((kind) => kind !== 'mock' || ctx.config.mockProviderEnabled).map(
      (kind: ProviderKind) => ({
        kind,
        ...ProviderService.defaultsFor(kind),
      }),
    ),
  );

  app.post('/api/providers', async (request, reply) => {
    const input = createProviderInput.parse(request.body);
    const provider = ctx.providers.create(input);
    if (!ctx.settings.get().defaultProviderId) {
      ctx.settings.update({
        defaultProviderId: provider.id,
        defaultModelId: provider.defaultModel,
      });
    }
    return reply.status(201).send(provider);
  });

  app.get('/api/providers/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.providers.get(id);
  });

  app.patch('/api/providers/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.providers.update(id, updateProviderInput.parse(request.body));
  });

  app.delete('/api/providers/:id', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    ctx.providers.delete(id);
    const settings = ctx.settings.get();
    if (settings.defaultProviderId === id) {
      ctx.settings.update({ defaultProviderId: null, defaultModelId: null });
    }
    return reply.status(204).send();
  });

  app.post('/api/providers/:id/test', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.providers.testConnection(id);
  });

  app.get('/api/providers/:id/models', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.providers.listModels(id);
  });

  app.post('/api/providers/:id/models/refresh', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.providers.refreshModels(id);
  });

  /** Cached models from every enabled provider, for model pickers. */
  app.get('/api/models', async () => ctx.providers.listAllModels());
}
