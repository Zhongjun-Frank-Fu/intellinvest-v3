import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import fjwt from '@fastify/jwt';
import { ACCESS_TOKEN_COOKIE } from '@intellinvest/config';
import type { ITokenRevocationStore } from '../utils/token-revocation.js';

export async function authPlugin(
  app: FastifyInstance,
  secret: string,
  revocationStore?: ITokenRevocationStore,
) {
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters');
  }

  await app.register(fjwt, {
    secret,
    cookie: {
      cookieName: ACCESS_TOKEN_COOKIE,
      signed: false,
    },
  });

  app.decorate(
    'authenticate',
    async function (request: FastifyRequest, reply: FastifyReply) {
      try {
        await request.jwtVerify();

        // T-004: Check token revocation if store is available
        if (revocationStore) {
          const payload = request.user;

          // Check if this specific token is revoked (by jti)
          const jti = (payload as Record<string, unknown>).jti as string | undefined;
          if (jti && await revocationStore.isRevoked(jti)) {
            reply.unauthorized('Token has been revoked');
            return;
          }

          // Check if all tokens for this user are revoked (e.g., after password change)
          if (await revocationStore.isUserRevoked(payload.sub)) {
            reply.unauthorized('All sessions have been revoked');
            return;
          }
        }
      } catch {
        reply.unauthorized('Invalid or missing authentication token');
      }
    },
  );

  // Make revocation store accessible to routes
  if (revocationStore) {
    app.decorate('revocationStore', revocationStore);
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (
      request: FastifyRequest,
      reply: FastifyReply,
    ) => Promise<void>;
    revocationStore?: ITokenRevocationStore;
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; role: string; type?: 'access' | 'refresh'; jti?: string; iat?: number };
    user: { sub: string; role: string; type?: 'access' | 'refresh'; jti?: string; iat?: number };
  }
}
