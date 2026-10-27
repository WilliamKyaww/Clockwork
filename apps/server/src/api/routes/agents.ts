import { createAgentInput, createAgentRuleInput, updateAgentInput } from '@clockwork/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';
import { AppError } from '../../lib/errors.ts';

const idParams = z.object({ id: z.string().min(1).max(100) });
const ruleParams = z.object({ id: z.string().min(1).max(100), ruleId: z.string().min(1).max(100) });

export function registerAgentRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/tools', async () => ctx.tools.catalogue());

  app.get('/api/agents', async () => ctx.agents.list());

  app.post('/api/agents', async (request, reply) => {
    const agent = ctx.agents.create(createAgentInput.parse(request.body ?? {}));
    return reply.status(201).send(ctx.agents.detail(agent.id));
  });

  app.get('/api/agents/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.agents.detail(id);
  });

  app.patch('/api/agents/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    ctx.agents.update(id, updateAgentInput.parse(request.body));
    return ctx.agents.detail(id);
  });

  app.delete('/api/agents/:id', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    if (ctx.tasks.repo.countActive({ agentId: id }) > 0) {
      throw new AppError(
        'conflict',
        'This agent has tasks that have not finished. Stop them before deleting the agent.',
      );
    }
    ctx.agents.delete(id);
    return reply.status(204).send();
  });

  app.post('/api/agents/:id/duplicate', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    const copy = ctx.agents.duplicate(id);
    return reply.status(201).send(ctx.agents.detail(copy.id));
  });

  app.post('/api/agents/:id/rules', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    ctx.agents.addRule(id, createAgentRuleInput.parse(request.body), 'user');
    return reply.status(201).send(ctx.agents.detail(id));
  });

  app.delete('/api/agents/:id/rules/:ruleId', async (request) => {
    const { id, ruleId } = ruleParams.parse(request.params);
    ctx.agents.removeRule(id, ruleId);
    return ctx.agents.detail(id);
  });
}
