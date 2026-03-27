import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';

export async function tracePlugin(app: FastifyInstance) {
  app.addHook('onRequest', async (request) => {
    const traceId =
      (request.headers['x-trace-id'] as string | undefined) ??
      crypto.randomUUID();
    request.traceId = traceId;
  });

  app.addHook('onSend', async (_request, reply) => {
    if (reply.raw.headersSent) return;
    reply.header('x-trace-id', _request.traceId);
  });
}

declare module 'fastify' {
  interface FastifyRequest {
    traceId: string;
  }
}
