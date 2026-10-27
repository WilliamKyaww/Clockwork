import {
  createMemoryInput,
  MEMORY_SCOPES,
  MEMORY_STATUSES,
  updateMemoryInput,
} from '@clockwork/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';

const idParams = z.object({ id: z.string().min(1).max(100) });
const listQuery = z.object({
  status: z.enum([...MEMORY_STATUSES, 'all']).default('all'),
  scope: z.enum(MEMORY_SCOPES).optional(),
  scopeId: z.string().min(1).max(100).optional(),
  q: z.string().trim().max(300).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

export function registerMemoryRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/memories', async (request) => {
    const query = listQuery.parse(request.query);
    return ctx.memory.list({
      status: query.status,
      ...(query.scope ? { scope: query.scope } : {}),
      ...(query.scopeId ? { scopeId: query.scopeId } : {}),
      ...(query.q ? { query: query.q } : {}),
      ...(query.limit ? { limit: query.limit } : {}),
    });
  });

  app.post('/api/memories', async (request, reply) => {
    const memory = ctx.memory.create(createMemoryInput.parse(request.body ?? {}));
    return reply.status(201).send(memory);
  });

  app.get('/api/memories/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.memory.get(id);
  });

  app.patch('/api/memories/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.memory.update(id, updateMemoryInput.parse(request.body));
  });

  app.delete('/api/memories/:id', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    ctx.memory.delete(id);
    return reply.status(204).send();
  });
}
