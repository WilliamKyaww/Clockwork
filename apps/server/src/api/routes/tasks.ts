import { createTaskInput, decideApprovalInput, TASK_STATUSES } from '@clockwork/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';

const idParams = z.object({ id: z.string().min(1).max(100) });
const taskQuery = z.object({
  status: z.enum(TASK_STATUSES).optional(),
  agentId: z.string().min(1).max(100).optional(),
  projectId: z.string().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});
const approvalQuery = z.object({
  status: z
    .enum(['pending', 'approved', 'denied', 'expired', 'cancelled', 'all'])
    .default('pending'),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});
const auditQuery = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  subjectType: z.string().min(1).max(40).optional(),
  subjectId: z.string().min(1).max(100).optional(),
});

export function registerTaskRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/tasks', async (request) => {
    const query = taskQuery.parse(request.query);
    return ctx.tasks.list({
      ...(query.status ? { status: query.status } : {}),
      ...(query.agentId ? { agentId: query.agentId } : {}),
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(query.limit ? { limit: query.limit } : {}),
    });
  });

  app.post('/api/tasks', async (request, reply) => {
    const task = ctx.tasks.create(createTaskInput.parse(request.body ?? {}));
    return reply.status(201).send(task);
  });

  app.get('/api/tasks/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.tasks.detail(id);
  });

  app.post('/api/tasks/:id/cancel', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.tasks.cancel(id);
  });

  app.post('/api/tasks/:id/retry', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.tasks.retry(id);
  });

  app.get('/api/tasks/:id/approvals', async (request) => {
    const { id } = idParams.parse(request.params);
    ctx.tasks.get(id);
    return ctx.approvals.forTask(id);
  });

  app.get('/api/approvals', async (request) => {
    const query = approvalQuery.parse(request.query);
    return ctx.approvals.list(query.status, query.limit);
  });

  app.get('/api/approvals/:id', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.approvals.get(id);
  });

  app.post('/api/approvals/:id/decision', async (request) => {
    const { id } = idParams.parse(request.params);
    return ctx.approvals.decide(id, decideApprovalInput.parse(request.body));
  });

  app.get('/api/worker', async () => ctx.worker.status());

  app.post('/api/worker/pause', async () => {
    ctx.worker.pause();
    return ctx.worker.status();
  });

  app.post('/api/worker/resume', async () => {
    ctx.worker.resume();
    return ctx.worker.status();
  });

  app.get('/api/audit', async (request) => {
    const query = auditQuery.parse(request.query);
    const subject =
      query.subjectType && query.subjectId
        ? { type: query.subjectType, id: query.subjectId }
        : undefined;
    return ctx.audit.recent(query.limit, subject);
  });
}
