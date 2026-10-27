import { createScheduleInput, updateScheduleInput } from '@clockwork/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';

const idParams = z.object({ id: z.string().min(1).max(100) });

export function registerScheduleRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/schedules', async () => ctx.schedules.list());

  app.post('/api/schedules', async (request, reply) => {
    const schedule = ctx.schedules.create(createScheduleInput.parse(request.body ?? {}));
    return reply.status(201).send(schedule);
  });

  app.get('/api/schedules/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.schedules.get(id);
  });

  app.patch('/api/schedules/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.schedules.update(id, updateScheduleInput.parse(request.body));
  });

  app.delete('/api/schedules/:id', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    ctx.schedules.delete(id);
    return reply.status(204).send();
  });

  app.post('/api/schedules/:id/run', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    return reply.status(201).send(ctx.schedules.runNow(id));
  });
}
