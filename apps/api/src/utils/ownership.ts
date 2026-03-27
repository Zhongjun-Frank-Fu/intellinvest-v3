import type { FastifyRequest, FastifyReply, preHandlerHookHandler } from 'fastify';
import { fail } from './envelope.js';

/**
 * Verify a resource belongs to the authenticated user.
 * Returns `{ ok: true, data }` or `{ ok: false, response }`.
 *
 * Callers MUST check: `if (!result.ok) return result.response;`
 * (mirrors the parseBodyWithSchema pattern).
 */
export async function verifyOwnership<T extends { userId: string }>(
  findById: (id: string) => Promise<T | null>,
  id: string,
  userId: string,
  request: FastifyRequest,
  reply: FastifyReply,
  resourceName: string,
): Promise<{ ok: true; data: T } | { ok: false; response: unknown }> {
  const resource = await findById(id);
  if (!resource || resource.userId !== userId) {
    reply.status(404);
    return { ok: false, response: fail(request, 'NOT_FOUND', `${resourceName} not found`) };
  }
  return { ok: true, data: resource };
}

/**
 * Factory: create a Fastify preHandler that loads a resource by :id param,
 * verifies ownership, and attaches it to `request.resource`.
 *
 * Usage:
 *   app.get('/:id', {
 *     onRequest: [app.authenticate],
 *     preHandler: [ownershipPreHandler(repo.findById.bind(repo), 'Strategy')],
 *   }, async (request) => {
 *     const strategy = request.resource; // typed via declaration merging
 *   });
 */
export function ownershipPreHandler<T extends { userId: string }>(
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

declare module 'fastify' {
  interface FastifyRequest {
    resource?: unknown;
  }
}
