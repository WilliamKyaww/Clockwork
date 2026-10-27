import { addWorkspaceInput, createProjectInput, updateProjectInput } from '@clockwork/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';
import { AppError } from '../../lib/errors.ts';

const idParams = z.object({ id: z.string().min(1).max(100) });
const workspaceParams = z.object({
  id: z.string().min(1).max(100),
  workspaceId: z.string().min(1).max(100),
});
const updateWorkspaceInput = z.object({
  access: z.enum(['read', 'read_write']).optional(),
  trust: z.enum(['trusted', 'untrusted']).optional(),
});

export function registerProjectRoutes(app: FastifyInstance, ctx: AppContext): void {
  const assertIdle = (projectId: string, action: string) => {
    if (ctx.tasks.repo.countActive({ projectId }) > 0) {
      throw new AppError(
        'conflict',
        `This project has tasks that have not finished. Stop them before you ${action}.`,
      );
    }
  };

  app.get('/api/projects', async () => ctx.projects.list());

  app.post('/api/projects', async (request, reply) => {
    const project = ctx.projects.create(createProjectInput.parse(request.body ?? {}));
    return reply.status(201).send(project);
  });

  app.get('/api/projects/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.projects.get(id);
  });

  app.patch('/api/projects/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.projects.update(id, updateProjectInput.parse(request.body));
  });

  app.delete('/api/projects/:id', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    ctx.projects.get(id);
    assertIdle(id, 'delete it');
    ctx.projects.delete(id);
    return reply.status(204).send();
  });

  app.post('/api/projects/:id/workspaces', async (request, reply) => {
    const { id } = idParams.parse(request.params);
    const workspace = await ctx.projects.addWorkspace(id, addWorkspaceInput.parse(request.body));
    return reply.status(201).send(workspace);
  });

  app.patch('/api/projects/:id/workspaces/:workspaceId', async (request) => {
    const { id, workspaceId } = workspaceParams.parse(request.params);
    const input = updateWorkspaceInput.parse(request.body);
    if (input.access !== undefined || input.trust !== undefined) {
      assertIdle(id, 'change its folders');
    }
    return ctx.projects.updateWorkspace(id, workspaceId, input);
  });

  app.delete('/api/projects/:id/workspaces/:workspaceId', async (request, reply) => {
    const { id, workspaceId } = workspaceParams.parse(request.params);
    assertIdle(id, 'remove a folder');
    ctx.projects.removeWorkspace(id, workspaceId);
    return reply.status(204).send();
  });
}
