import {
  createConversationInput,
  sendMessageInput,
  updateConversationInput,
} from '@clockwork/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';

const idParams = z.object({ id: z.string().min(1).max(100) });
const regenerateInput = z.object({
  providerId: z.string().min(1).max(100).optional(),
  modelId: z.string().min(1).max(200).optional(),
});

export function registerConversationRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/conversations', async () => ctx.chat.listConversations());

  app.post('/api/conversations', async (request, reply) => {
    const conversation = ctx.chat.createConversation(
      createConversationInput.parse(request.body ?? {}),
    );
    return reply.status(201).send(conversation);
  });

  app.get('/api/conversations/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.chat.getConversation(id);
  });

  app.patch('/api/conversations/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.chat.updateConversation(id, updateConversationInput.parse(request.body));
  });

  app.delete('/api/conversations/:id', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    await ctx.chat.deleteConversation(id);
    return reply.status(204).send();
  });

  app.post('/api/conversations/:id/messages', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    const result = ctx.chat.sendMessage(id, sendMessageInput.parse(request.body));
    return reply.status(201).send(result);
  });

  app.post('/api/conversations/:id/regenerate', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    const input = regenerateInput.parse(request.body ?? {});
    const message = ctx.chat.regenerate(id, {
      ...(input.providerId ? { providerId: input.providerId } : {}),
      ...(input.modelId ? { modelId: input.modelId } : {}),
    });
    return reply.status(201).send(message);
  });

  app.post('/api/messages/:id/cancel', async (request) => {
    const { id } = idParams.parse(request.params);
    return { cancelled: ctx.chat.cancel(id) };
  });
}
