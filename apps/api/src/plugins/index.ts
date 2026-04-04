import type { FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import { swaggerPlugin } from './swagger.js';
import { compressPlugin } from './compress.js';
import { sensiblePlugin } from './sensible.js';
import { securityHeadersPlugin } from './security-headers.js';
import { cookiePlugin } from './cookie.js';
import { csrfPlugin } from './csrf.js';
import { corsPlugin } from './cors.js';
import { tracePlugin } from './trace.js';
import { otelPlugin } from './otel.js';
import { authPlugin } from './auth.js';
import { rateLimitPlugin } from './rate-limit.js';
import { auditPlugin } from './audit.js';
import { tokenUsagePlugin } from './token-usage.js';

/**
 * Register all plugins in strict order:
 * swagger → sensible → security-headers → cookie → csrf → cors → trace → otel → auth → rate-limit → token-usage → audit
 */
export async function registerPlugins(
  app: FastifyInstance,
  container: Container,
) {
  await swaggerPlugin(app);
  await compressPlugin(app);
  await sensiblePlugin(app);
  await securityHeadersPlugin(app);
  await cookiePlugin(app);
  await csrfPlugin(app, container.env);
  await corsPlugin(app, container.env);
  await tracePlugin(app);
  await otelPlugin(app, container.telemetry);  // T-011: OTel HTTP instrumentation
  await authPlugin(app, container.env.JWT_SECRET, container.revocationStore);
  await rateLimitPlugin(app);
  await tokenUsagePlugin(app);  // ADR-008: X-Token-Usage header
  await auditPlugin(app, container.eventBus);
}
