import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { z } from 'zod';
import { ok, fail } from '../../utils/envelope.js';
import { parseBodyWithSchema } from '../../utils/validate.js';
import { verifyOwnership } from '../../utils/ownership.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { safePublish } from '../../utils/events.js';

const registerSchema = z.object({
  connector_type: z.enum(['broker', 'email', 'messaging']),
  provider_name: z.string().trim().min(1, 'provider_name is required'),
  credentials_ref: z.string().trim().min(1, 'credentials_ref is required'),
  metadata: z.record(z.unknown()).optional(),
});

export async function connectorRoutes(app: FastifyInstance, container: Container) {
  const { connectorRepo, eventBus } = container;

  // GET /v3/connectors — list user connectors
  app.get('/', { onRequest: [app.authenticate] }, async (request) => {
    const connectors = await connectorRepo.findByUserId(request.user.sub);
    return ok(request, { connectors });
  });

  // GET /v3/connectors/:id — connector detail
  app.get('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const ownership = await verifyOwnership(
      (cid) => connectorRepo.findById(cid),
      id,
      request.user.sub,
      request,
      reply,
      'Connector',
    );
    if (!ownership.ok) return ownership.response;
    const result = ownership.data;
    return ok(request, { connector: result });
  });

  // POST /v3/connectors/register — register a new connector
  app.post('/register', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, registerSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const connector = await connectorRepo.create({
      userId: request.user.sub,
      connectorType: parsed.data.connector_type,
      providerName: parsed.data.provider_name,
      credentialsRef: parsed.data.credentials_ref,
      metadata: parsed.data.metadata,
    });

    safePublish(eventBus, createDomainEvent({
      event_type: 'connector.registered',
      actor_id: request.user.sub, actor_type: 'user', source_module: 'connector',
      payload: { connector_id: connector.id, connector_type: parsed.data.connector_type, provider: parsed.data.provider_name },
      trace_id: request.traceId,
    }), request.log);

    return ok(request, { connector });
  });

  // PATCH /v3/connectors/:id/connect — mark as connected
  app.patch('/:id/connect', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const existingOwnership = await verifyOwnership(
      (cid) => connectorRepo.findById(cid),
      id,
      request.user.sub,
      request,
      reply,
      'Connector',
    );
    if (!existingOwnership.ok) return existingOwnership.response;
    const existing = existingOwnership.data;

    const updated = await connectorRepo.updateStatus(id, 'connected');
    safePublish(eventBus, createDomainEvent({
      event_type: 'connector.connected',
      actor_id: request.user.sub, actor_type: 'user', source_module: 'connector',
      payload: { connector_id: id },
      trace_id: request.traceId,
    }), request.log);
    return ok(request, { connector: updated });
  });

  // PATCH /v3/connectors/:id/disconnect — mark as disconnected
  app.patch('/:id/disconnect', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const existingOwnership = await verifyOwnership(
      (cid) => connectorRepo.findById(cid),
      id,
      request.user.sub,
      request,
      reply,
      'Connector',
    );
    if (!existingOwnership.ok) return existingOwnership.response;
    const existing = existingOwnership.data;

    const updated = await connectorRepo.updateStatus(id, 'disconnected');
    safePublish(eventBus, createDomainEvent({
      event_type: 'connector.disconnected',
      actor_id: request.user.sub, actor_type: 'user', source_module: 'connector',
      payload: { connector_id: id },
      trace_id: request.traceId,
    }), request.log);
    return ok(request, { connector: updated });
  });

  // DELETE /v3/connectors/:id — remove a connector
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const existingOwnership = await verifyOwnership(
      (cid) => connectorRepo.findById(cid),
      id,
      request.user.sub,
      request,
      reply,
      'Connector',
    );
    if (!existingOwnership.ok) return existingOwnership.response;
    const existing = existingOwnership.data;

    await connectorRepo.delete(id);
    safePublish(eventBus, createDomainEvent({
      event_type: 'connector.deleted',
      actor_id: request.user.sub, actor_type: 'user', source_module: 'connector',
      payload: { connector_id: id },
      trace_id: request.traceId,
    }), request.log);
    return ok(request, { message: 'Connector removed' });
  });
}
