import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';

const summaryQuery = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
});

export function registerUsageRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/usage/summary', async (request) => {
    const { days } = summaryQuery.parse(request.query);
    return ctx.usage.summary(days);
  });
}
