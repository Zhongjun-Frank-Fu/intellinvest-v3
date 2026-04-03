import type { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import type { Env } from '@intellinvest/config';

function getAllowedOrigins(env: Env): (string | RegExp)[] {
  if (env.NODE_ENV === 'development') {
    return ['http://localhost:4321', 'http://localhost:3000'];
  }
  return [
    'https://intellinvest.dev',
    'https://app.intellinvest.dev',
    // Cloudflare Pages: production + preview deployments
    'https://intellinvest-web.pages.dev',
    /^https:\/\/[a-z0-9]+\.intellinvest-web\.pages\.dev$/,
  ];
}

export async function corsPlugin(app: FastifyInstance, env: Env) {
  await app.register(cors, {
    origin: getAllowedOrigins(env),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });
}
