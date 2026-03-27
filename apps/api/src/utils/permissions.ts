import type { FastifyRequest, FastifyReply, preHandlerHookHandler } from 'fastify';
import { fail } from './envelope.js';

/**
 * Factory: create a Fastify preHandler that checks `request.user.role`
 * is in the allowed roles list. Returns 403 FORBIDDEN if not.
 *
 * Usage:
 *   app.get('/admin/flags', {
 *     onRequest: [app.authenticate],
 *     preHandler: [requireRole('admin')],
 *   }, handler);
 */
export function requireRole(...roles: string[]): preHandlerHookHandler {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const userRole = request.user?.role;
    if (!userRole || !roles.includes(userRole)) {
      return reply.status(403).send(fail(request, 'FORBIDDEN', 'Insufficient permissions'));
    }
  };
}

/**
 * Factory: create a Fastify preHandler that loads a resource by :id param,
 * verifies `resource.userId === request.user.sub`, and attaches it to
 * `request.resource`. Returns 404 if not found or not owned.
 *
 * This is a thin wrapper combining authentication + ownership in one
 * declarative preHandler. Note: `onRequest: [app.authenticate]` must
 * still be set on the route so that `request.user` is populated.
 *
 * Usage:
 *   app.get('/:id', {
 *     onRequest: [app.authenticate],
 *     preHandler: [requireOwner(repo.findById.bind(repo), 'Strategy')],
 *   }, async (request) => {
 *     const strategy = request.resource;
 *   });
 */
export function requireOwner<T extends { userId: string }>(
  findById: (id: string) => Promise<T | null>,
  resourceName: string,
): preHandlerHookHandler {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    if (!id) {
      return reply.status(400).send(fail(request, 'VALIDATION_ERROR', 'Resource id is required'));
    }

    const resource = await findById(id);
    if (!resource || resource.userId !== request.user.sub) {
      return reply.status(404).send(fail(request, 'NOT_FOUND', `${resourceName} not found`));
    }

    (request as FastifyRequest & { resource: T }).resource = resource;
  };
}
