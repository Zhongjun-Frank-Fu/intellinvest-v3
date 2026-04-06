import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Fastify from 'fastify';
import { createContainer } from './container.js';
import { loadSecrets } from '@intellinvest/config';
import { dbReady, runMigrations, waitForDb } from '@intellinvest/domain';
import { registerPlugins } from './plugins/index.js';
import { registerModules } from './modules/index.js';
import { registerAiSubscribers } from './events/ai-subscribers.js';
import { registerTaskSubscribers } from './events/task-subscribers.js';
import { registerStrategySubscribers } from './events/strategy-subscribers.js';
import { registerSensingSubscribers } from './events/sensing-subscribers.js';
import { registerNotificationSubscribers } from './events/notification-subscribers.js';
import { registerSemanticFeedbackSubscribers } from './events/semantic-feedback-subscribers.js';
import { registerPortfolioSubscribers } from './events/portfolio-subscribers.js';
import { createMarketSyncScheduler, type MarketSyncScheduler } from './services/market-sync-scheduler.js';

// Load .env file if present (development convenience — production uses real env vars)
for (const envPath of ['.env', '../../.env']) {
  const abs = resolve(envPath);
  if (existsSync(abs)) {
    const envContent = readFileSync(abs, 'utf-8');
    for (const raw of envContent.split('\n')) {
      const t = raw.trimEnd().trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq < 0) continue;
      const k = t.slice(0, eq).trim();
      const v = t.slice(eq + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
    break;
  }
}

export async function buildApp(
  envOverride?: Record<string, string | undefined>,
) {
  // T-010: Load secrets from configured provider before wiring the container
  const secretsProvider = (envOverride?.SECRETS_PROVIDER ?? process.env.SECRETS_PROVIDER ?? 'env') as 'env' | 'cloudflare' | 'aws';
  const secrets = await loadSecrets(secretsProvider);
  const mergedEnv: Record<string, string | undefined> = { ...secrets, ...envOverride };

  // T11-02: Initialize OTel SDK before any HTTP instrumentation
  const { initOtel } = await import('./utils/telemetry.js');
  await initOtel({
    OTEL_ENABLED: mergedEnv.OTEL_ENABLED === 'true',
    OTEL_EXPORTER_ENDPOINT: mergedEnv.OTEL_EXPORTER_ENDPOINT ?? process.env.OTEL_EXPORTER_ENDPOINT,
    SERVICE_NAME: mergedEnv.SERVICE_NAME ?? process.env.SERVICE_NAME,
  });

  const container = await createContainer(mergedEnv);
  // Wait for SQLite pragmas to finish before accepting any requests
  await dbReady;

  // Production: verify DB connectivity with retry (handles cold-start latency)
  // Skip for PG (Neon HTTP driver is connectionless — no TCP pool to wait for)
  if (container.env.NODE_ENV === 'production' && container.env.DB_DRIVER !== 'pg') {
    await waitForDb(container.db, { maxRetries: 5, baseDelayMs: 1_000 });
  }

  // T-016: Run Drizzle migrations in production before registering routes
  if (container.env.NODE_ENV === 'production') {
    try {
      const migrationsFolder =
        container.env.DB_DRIVER === 'pg'
          ? './packages/domain/drizzle/pg'
          : './packages/domain/drizzle/sqlite';
      await runMigrations(container.db, {
        driver: container.env.DB_DRIVER,
        migrationsFolder,
      });
    } catch (err) {
      // Log but don't crash — DB tables may already exist from prior setup
      console.error('[server] Migration error (non-fatal, tables may already exist):', err);
    }
  }

  const app = Fastify({
    logger: {
      level: container.env.LOG_LEVEL,
      transport:
        container.env.NODE_ENV === 'development'
          ? { target: 'pino-pretty' }
          : undefined,
    },
  });

  app.decorate('container', container);

  // Global error handler — normalize unhandled route errors into envelope format
  app.setErrorHandler(async (error, request, reply) => {
    const statusCode = error.statusCode ?? 500;
    request.log.error({ err: error, statusCode }, 'Unhandled route error');

    return reply.status(statusCode).send({
      ok: false,
      error: {
        code: statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
        message: container.env.NODE_ENV === 'production' && statusCode >= 500
          ? 'Internal server error'
          : error.message,
      },
      meta: { trace_id: (request as Record<string, unknown>).traceId ?? null },
    });
  });

  await registerPlugins(app, container);
  await registerModules(app, container);
  registerAiSubscribers(container, app.log);
  registerTaskSubscribers(container, app.log);
  registerStrategySubscribers(container, app.log);
  registerSensingSubscribers(container, app.log);
  registerNotificationSubscribers(container);  // CC-24: Event-to-notification bridge
  registerSemanticFeedbackSubscribers(container, app.log);  // Phase 5: Feedback loop
  registerPortfolioSubscribers(container, app.log);  // OPT-7: Portfolio rebalance signals

  return { app, container };
}

async function main() {
  const { app, container } = await buildApp();
  const port = Number(process.env.PORT ?? 3001);

  await app.listen({ port, host: '0.0.0.0' });
  app.log.info(`API ready on http://localhost:${port}`);

  // Start background market data sync scheduler (gated by MARKET_SYNC_ENABLED)
  const scheduler = createMarketSyncScheduler(container, null, app.log);

  // P04: Start Kafka consumers (behind FF flags)
  if (container.alertConsumer) {
    container.alertConsumer.start();
    app.log.info('AlertConsumer started');
  }
  if (container.userProfileConsumer) {
    container.userProfileConsumer.start();
    app.log.info('UserProfileConsumer started');
  }

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, async () => {
      app.log.info(`Received ${signal}, shutting down...`);
      scheduler?.stop();
      // P04: Stop Kafka consumers
      if (container.alertConsumer) await container.alertConsumer.stop();
      if (container.userProfileConsumer) await container.userProfileConsumer.stop();
      await app.close();
      process.exit(0);
    });
  }
}

// ── Process-level safety nets ──────────────────────────────────
process.on('unhandledRejection', (reason) => {
  console.error('[CRITICAL] Unhandled promise rejection:', reason);
  process.exit(1);
});
process.on('uncaughtException', (error) => {
  console.error('[CRITICAL] Uncaught exception:', error);
  process.exit(1);
});

// Only run main() when this file is executed directly (not imported in tests)
const scriptPath = process.argv[1]?.replace(/\\/g, '/');
const isDirectRun =
  import.meta.url === `file://${scriptPath}` ||
  import.meta.url === `file:///${scriptPath}`;
if (isDirectRun) {
  main().catch((err) => {
    console.error('Fatal startup error:', err);
    process.exit(1);
  });
}

declare module 'fastify' {
  interface FastifyInstance {
    container: import('./container.js').Container;
  }
}
