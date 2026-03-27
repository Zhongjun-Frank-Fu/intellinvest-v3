import type { FastifyInstance } from 'fastify';
import type { IEventBus } from '@intellinvest/domain/events';
import { createDomainEvent } from '@intellinvest/domain/events';
import { safePublish } from '../utils/events.js';

export async function auditPlugin(
  app: FastifyInstance,
  eventBus: IEventBus,
) {
  app.addHook('onResponse', async (request, reply) => {
    // Only audit mutation endpoints
    if (['GET', 'OPTIONS', 'HEAD'].includes(request.method)) return;

    const userId =
      (request.user as { sub?: string } | undefined)?.sub ?? 'anonymous';

    await safePublish(eventBus, createDomainEvent({
      event_type: 'audit.api_request',
      trace_id: request.traceId ?? 'unknown',
      actor_id: userId,
      actor_type: userId === 'anonymous' ? 'system' : 'user',
      source_module: 'api',
      payload: {
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
      },
    }), request.log);
  });
}
