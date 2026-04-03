import type { FastifyInstance } from 'fastify';
import type { DomainEvent } from '@intellinvest/domain/events';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { parsePagination, paginationOffset } from '../../utils/pagination.js';
import { sseCorsHeaders } from '../../utils/sse-cors.js';

export async function notificationRoutes(app: FastifyInstance, container: Container) {
  const { notificationRepo } = container;

  // GET /v3/notifications — list user notifications (paginated)
  app.get('/', { onRequest: [app.authenticate] }, async (request) => {
    const { page, pageSize } = parsePagination(request);

    const [items, total] = await Promise.all([
      notificationRepo.findByUserId(request.user.sub, pageSize, paginationOffset({ page, pageSize })),
      notificationRepo.countByUserId(request.user.sub),
    ]);

    return ok(request, { notifications: items }, { total, page, page_size: pageSize });
  });

  // GET /v3/notifications/unread-count — get unread count
  app.get('/unread-count', { onRequest: [app.authenticate] }, async (request) => {
    const count = await notificationRepo.countUnread(request.user.sub);
    return ok(request, { unread_count: count });
  });

  // PATCH /v3/notifications/:id/read — mark single notification as read
  app.patch('/:id/read', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await notificationRepo.markRead(id, request.user.sub);
    if (!result) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Notification not found');
    }
    return ok(request, { notification: result });
  });

  // POST /v3/notifications/read-all — mark all as read
  app.post('/read-all', { onRequest: [app.authenticate] }, async (request) => {
    await notificationRepo.markAllRead(request.user.sub);
    return ok(request, { message: 'All notifications marked as read' });
  });

  // GET /v3/notifications/stream — SSE endpoint for real-time notifications
  app.get('/stream', { onRequest: [app.authenticate] }, async (request, reply) => {
    // CORS via sseCorsHeaders — reply.raw bypasses @fastify/cors
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Trace-Id': request.traceId,
      ...sseCorsHeaders(request.headers.origin as string | undefined),
    });

    // Send initial unread count
    const unreadCount = await notificationRepo.countUnread(request.user.sub);
    reply.raw.write(`event: unread\ndata: ${JSON.stringify({ unread_count: unreadCount })}\n\n`);

    // Heartbeat to keep connection alive
    const heartbeat = setInterval(() => {
      reply.raw.write(`: heartbeat\n\n`);
    }, 30_000);

    // Listen for domain events that should trigger notifications
    const userId = request.user.sub;
    const handler = async (event: DomainEvent) => {
      // Only forward events for this user
      if ((event.payload as Record<string, unknown>)?.user_id !== userId) return;

      const count = await notificationRepo.countUnread(userId);
      reply.raw.write(`event: notification\ndata: ${JSON.stringify({
        type: event.event_type,
        payload: event.payload,
        unread_count: count,
      })}\n\n`);
    };

    container.eventBus.subscribe('*', handler);

    // Clean up on disconnect
    request.raw.on('close', () => {
      clearInterval(heartbeat);
      container.eventBus.unsubscribe('*', handler);
    });
  });
}
