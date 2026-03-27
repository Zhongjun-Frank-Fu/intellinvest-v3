import type { FastifyInstance } from 'fastify';
import sensible from '@fastify/sensible';

export async function sensiblePlugin(app: FastifyInstance) {
  await app.register(sensible);
}
