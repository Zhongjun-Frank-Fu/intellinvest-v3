import type { FastifyInstance } from 'fastify';
import compress from '@fastify/compress';

export async function compressPlugin(app: FastifyInstance) {
  await app.register(compress, { global: true });
}
