/**
 * T11-03: Shared Pino logger for pre-Fastify usage (container, services).
 *
 * Fastify creates its own Pino child logger — this is for code that runs
 * before Fastify is initialized (container wiring, session store, anomaly engine).
 */

import pino from 'pino';

export type AppLogger = pino.Logger;

/**
 * Create a standalone Pino logger with the given log level and service name.
 * In development, uses pino-pretty for human-readable output.
 */
export function createAppLogger(opts: {
  level?: string;
  serviceName?: string;
  nodeEnv?: string;
}): AppLogger {
  const { level = 'info', serviceName = 'intellinvest-api', nodeEnv = 'development' } = opts;

  return pino({
    level,
    name: serviceName,
    ...(nodeEnv === 'development'
      ? { transport: { target: 'pino-pretty' } }
      : {}),
  });
}

/**
 * Minimal logger interface compatible with WriteThroughSessionStore and AnomalyEngine.
 * Bridges from Pino to the { warn, error, info } shape they expect.
 */
export interface MinimalLogger {
  info: (obj: Record<string, unknown>, msg?: string) => void;
  warn: (obj: Record<string, unknown>, msg?: string) => void;
  error: (obj: Record<string, unknown>, msg?: string) => void;
}

/** Adapt a Pino logger to the MinimalLogger shape. */
export function toMinimalLogger(logger: AppLogger): MinimalLogger {
  return {
    info: (obj, msg) => logger.info(obj, msg),
    warn: (obj, msg) => logger.warn(obj, msg),
    error: (obj, msg) => logger.error(obj, msg),
  };
}
