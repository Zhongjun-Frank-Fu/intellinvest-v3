import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { parsePagination } from '../../utils/pagination.js';

/**
 * Audit & Event routes — Layer B (Event Log) + Audit Chain
 *
 * Data Architecture Spec v0.1 §7.3: "At least be able to answer:
 *  - what did the user ask
 *  - what did the system respond
 *  - were any tools invoked
 *  - which policy version was in effect"
 *
 * All endpoints require authentication.
 */
export async function auditRoutes(app: FastifyInstance, container: Container) {
  const { auditRepo, eventRepo } = container;

  // ── Audit Events ──────────────────────────────────────────

  // GET /audit — recent audit events (admin / own)
  app.get('/', { onRequest: [app.authenticate] }, async (request) => {
    const { page, pageSize } = parsePagination(request);
    const query = request.query as Record<string, string>;
    const module = query.module;
    const entityType = query.entity_type;
    const entityId = query.entity_id;

    let events;
    if (entityType && entityId) {
      events = await auditRepo.findByEntity(entityType, entityId, pageSize);
    } else if (module) {
      events = await auditRepo.findByModule(module, query.from, query.to, pageSize);
    } else {
      events = await auditRepo.findRecent(pageSize);
    }

    return ok(request, { events, count: events.length });
  });

  // GET /audit/trace/:traceId — full request trail
  app.get<{ Params: { traceId: string } }>(
    '/trace/:traceId',
    { onRequest: [app.authenticate] },
    async (request) => {
      const { traceId } = request.params;
      const [auditTrail, domainEvents] = await Promise.all([
        auditRepo.findByTrace(traceId),
        eventRepo.findByTrace(traceId),
      ]);
      return ok(request, { traceId, audit: auditTrail, events: domainEvents });
    },
  );

  // GET /audit/actor/:actorId — events by actor
  app.get<{ Params: { actorId: string } }>(
    '/actor/:actorId',
    { onRequest: [app.authenticate] },
    async (request) => {
      const events = await auditRepo.findByActor(request.params.actorId, 50);
      return ok(request, { events, count: events.length });
    },
  );

  // ── Domain Events (Layer B) ───────────────────────────────

  // GET /events — query domain events by type
  app.get('/events', { onRequest: [app.authenticate] }, async (request) => {
    const query = request.query as Record<string, string>;
    const type = query.type;
    if (!type) return fail(request, 'VALIDATION_ERROR', 'event type is required');
    const events = await eventRepo.findByType(type, query.from, query.to, 100);
    return ok(request, { type, events, count: events.length });
  });

  // GET /events/actor/:actorId — events by actor
  app.get<{ Params: { actorId: string } }>(
    '/events/actor/:actorId',
    { onRequest: [app.authenticate] },
    async (request) => {
      const events = await eventRepo.findByActor(request.params.actorId, 100);
      return ok(request, { events, count: events.length });
    },
  );
}
