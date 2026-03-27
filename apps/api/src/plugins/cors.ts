import type { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import type { Env } from '@intellinvest/config';

function getAllowedOrigins(env: Env): string[] {
  if (env.NODE_ENV === 'development') {
    return ['http://localhost:4321', 'http://localhost:3000'];
  }
  return ['https://intellinvest.dev', 'https://app.intellinvest.dev'];
}

export async function corsPlugin(app: FastifyInstance, env: Env) {
  await app.register(cors, {
    origin: getAllowedOrigins(env),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });
}
