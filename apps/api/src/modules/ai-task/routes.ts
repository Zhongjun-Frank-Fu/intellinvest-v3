import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { parsePagination, paginationOffset } from '../../utils/pagination.js';

export async function aiTaskRoutes(app: FastifyInstance, container: Container) {
  const { aiTaskRunRepo } = container;

  // GET /v3/ai-tasks/:id — poll task status
  app.get('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const task = await aiTaskRunRepo.findById(id);

    if (!task) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'AI task not found');
    }

    // Ownership check — only the task owner can poll
    if (task.userId !== request.user.sub) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'AI task not found');
    }

    const result: Record<string, unknown> = {
      id: task.id,
      use_case: task.useCase,
      status: task.status,
      created_at: task.createdAt,
      started_at: task.startedAt,
      completed_at: task.completedAt,
    };

    if (task.status === 'completed' && task.output) {
      try {
        result.output = JSON.parse(task.output);
      } catch {
        result.output = task.output;
      }
    }

    if (task.status === 'failed') {
      result.error = task.errorMessage;
    }

    return ok(request, { task: result });
  });

  // GET /v3/ai-tasks — list user's AI tasks (paginated)
  app.get('/', { onRequest: [app.authenticate] }, async (request) => {
    const { page, pageSize } = parsePagination(request);
    const userId = request.user.sub;

    const [items, total] = await Promise.all([
      aiTaskRunRepo.findByUserId(userId, pageSize, paginationOffset({ page, pageSize })),
      aiTaskRunRepo.countByUserId(userId),
    ]);

    const tasks = items.map((t) => ({
      id: t.id,
      use_case: t.useCase,
      status: t.status,
      created_at: t.createdAt,
      started_at: t.startedAt,
      completed_at: t.completedAt,
    }));

    return ok(request, { tasks }, { total, page, page_size: pageSize });
  });
}
