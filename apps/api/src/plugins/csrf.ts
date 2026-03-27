import type { FastifyInstance } from 'fastify';
import csrf from '@fastify/csrf-protection';
import type { Env } from '@intellinvest/config';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const EXEMPT_PATHS = new Set(['/v3/health']);

/**
 * T-013: CSRF Double-Submit Cookie Protection.
 *
 * - Uses double-submit cookie strategy via @fastify/csrf-protection.
 * - Disabled when FF_CSRF_ENABLED is falsy (default) for gradual rollout.
 * - Disabled entirely in test environments (NODE_ENV=test).
 * - Safe methods (GET, HEAD, OPTIONS) and health endpoints are exempt.
 */
export async function csrfPlugin(app: FastifyInstance, env: Env) {
  // Feature flag: skip if not enabled
  if (!env.FF_CSRF_ENABLED) {
    return;
  }

  // Skip in test environments to avoid breaking existing tests
  if (env.NODE_ENV === 'test') {
    return;
  }

  const isProduction = env.NODE_ENV === 'production';

  await app.register(csrf, {
    sessionPlugin: '@fastify/cookie',
    cookieKey: '_csrf',
    cookieOpts: {
      httpOnly: true,
      sameSite: 'strict',
      secure: isProduction,
      path: '/',
      signed: false,
    },
  });

  // Add a preHandler hook that verifies CSRF tokens on unsafe methods
  app.addHook('onRequest', async (request, reply) => {
    // Skip safe methods
    if (SAFE_METHODS.has(request.method)) {
      return;
    }

    // Skip exempt paths (health check)
    if (EXEMPT_PATHS.has(request.url) || request.url.startsWith('/v3/health/')) {
      return;
    }

    // Verify the CSRF token
    try {
      // @fastify/csrf-protection decorates the instance with csrfProtection
      await new Promise<void>((resolve, reject) => {
        app.csrfProtection(request, reply, (err?: Error) => {
          if (err) reject(err);
          else resolve();
        });
      });
      return;
    } catch {
      return reply.status(403).send({
        ok: false,
        error: {
          code: 'CSRF_VALIDATION_FAILED',
          message: 'Invalid or missing CSRF token',
        },
      });
    }
  });

  // GET /v3/csrf-token — Generate and return a CSRF token for SPA clients
  app.get('/v3/csrf-token', async (request, reply) => {
    const token = reply.generateCsrf();
    return { ok: true, data: { token } };
  });
}
