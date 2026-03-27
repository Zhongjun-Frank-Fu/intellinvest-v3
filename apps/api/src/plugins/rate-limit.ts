import type { FastifyInstance } from 'fastify';
import rateLimit from '@fastify/rate-limit';

export interface RateLimitOptions {
  /** Override max requests per window (defaults based on NODE_ENV) */
  max?: number;
}

export async function rateLimitPlugin(app: FastifyInstance, opts?: RateLimitOptions) {
  const isDev = process.env.NODE_ENV !== 'production';
  await app.register(rateLimit, {
    // Dev: 500/min (SPA pages fire many parallel requests + SSE + polling)
    // Prod: 200/min (still generous but protective)
    max: opts?.max ?? (isDev ? 500 : 200),
    timeWindow: '1 minute',
  });
}
