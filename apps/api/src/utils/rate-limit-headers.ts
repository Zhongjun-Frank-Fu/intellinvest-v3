import type { FastifyReply, FastifyRequest } from 'fastify';
import type { IRateLimiter } from './rate-limiter.js';
import { fail } from './envelope.js';

/**
 * Check per-user AI rate limit. If limited, sets Retry-After and X-RateLimit-* headers
 * and sends a 429 response. Returns true if the request should proceed.
 */
export async function checkAiRateLimit(
  limiter: IRateLimiter,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<boolean> {
  const key = request.user.sub;
  const allowed = await limiter.check(key);
  const headers = await limiter.getHeaders(key);

  reply.header('X-RateLimit-Limit', headers.limit);
  reply.header('X-RateLimit-Remaining', headers.remaining);
  reply.header('X-RateLimit-Reset', headers.reset);

  if (!allowed) {
    if (headers.retryAfter) {
      reply.header('Retry-After', headers.retryAfter);
    }
    reply.status(429);
    reply.send(fail(request, 'RATE_LIMITED', 'Too many AI requests. Please try again later.'));
    return false;
  }

  return true;
}
