import { updateSearchInput } from '@clockwork/shared';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.ts';

/** The web search service agents use. Its key, like a provider's, is never returned. */
export function registerSearchRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/search', async () => ctx.search.get());

  app.put('/api/search', async (request) =>
    ctx.search.update(updateSearchInput.parse(request.body)),
  );

  app.post('/api/search/check', async () => ctx.search.check());
}
