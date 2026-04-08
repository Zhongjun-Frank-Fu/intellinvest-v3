import { z } from 'zod';

/** Coerce env-style booleans: "true"/"1" → true, everything else → false */
const booleanStr = z
  .union([z.boolean(), z.string()])
  .transform((v) =>
    typeof v === 'string' ? v === 'true' || v === '1' : v,
  );

const envSchema = z.object({
  // ── Database ──
  DB_DRIVER: z.enum(['sqlite', 'pg']).default('sqlite'),
  DATABASE_URL: z.string().optional(),
  SQLITE_PATH: z.string().default('./dev.db'),

  // ── AI Providers ──
  AI_PROVIDER: z.enum(['anthropic', 'openai']).default('anthropic'),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),

  // ── Auth ──
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRY: z.string().default('1h'),
  REFRESH_TOKEN_EXPIRY: z.string().default('30d'),

  // ── AI Rate Limiting ──
  AI_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  AI_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),

  // ── AI Budget Limits ──
  AI_BUDGET_DAILY_TOKENS: z.coerce.number().int().positive().default(100_000),
  AI_BUDGET_MONTHLY_TOKENS: z.coerce.number().int().positive().default(2_000_000),

  // ── HSM v2 Feature Flag ──
  HSM_V2_ENABLED: z.enum(['true', 'false']).default('false').transform(v => v === 'true'),

  // ── Broker (Alpaca) ──
  BROKER_PROVIDER: z.enum(['mock', 'alpaca']).default('mock'),
  ALPACA_API_KEY: z.string().optional(),
  ALPACA_SECRET_KEY: z.string().optional(),
  ALPACA_BASE_URL: z.string().default('https://paper-api.alpaca.markets'),
  /** Paper trading mode (default: true). Set to false for live trading. */
  ALPACA_PAPER: booleanStr.default(true),

  // ── Market Data Providers ──
  MARKET_DATA_PROVIDER: z.enum(['mock', 'live']).default('mock'),
  /** Enable background market data sync scheduler (default: false — opt-in) */
  MARKET_SYNC_ENABLED: booleanStr.default(false),
  FMP_API_KEY: z.string().optional(),
  TWELVE_DATA_API_KEY: z.string().optional(),
  FINNHUB_API_KEY: z.string().optional(),
  ALPHA_VANTAGE_API_KEY: z.string().optional(),
  MASSIVE_API_KEY: z.string().optional(),
  MARKETAUX_API_KEY: z.string().optional(),
  NEWSDATA_API_KEY: z.string().optional(),

  // ── Redis (optional — shared state for rate limiter, event bus, token revocation) ──
  REDIS_URL: z.string().url().optional(),

  // ── Feature Flags ──
  FF_CSRF_ENABLED: booleanStr.default(false),
  FF_COMMUNITY_ENABLED: booleanStr.default(false),
  FF_STREAMING_ENABLED: booleanStr.default(true),
  EVENT_BUS_IMPL: z.enum(['in-process', 'queue', 'redis']).default('in-process'),

  // ── v0.13 Streaming Pipeline Flags ──
  FF_V013_STREAMING: booleanStr.default(false),
  FF_V013_SLIDING_WINDOW: booleanStr.default(false),
  FF_V013_VERCEL_ADAPTER: booleanStr.default(false),
  FF_V013_STREAMBUS: booleanStr.default(false),
  FF_V013_INCREMENTAL_CARDS: booleanStr.default(false),

  // ── StreamBus (Kafka / InMemory) ──
  STREAM_BUS_DRIVER: z.enum(['memory', 'kafka']).default('memory'),
  KAFKA_BROKERS: z.string().optional(),

  // ── Secrets ──
  SECRETS_PROVIDER: z.enum(['env', 'cloudflare', 'aws']).default('env'),

  // ── Session Store (P0-1: ADR-010) ──
  SESSION_STORE_DRIVER: z.enum(['memory', 'redis']).default('memory'),
  SESSION_STORE_TTL_MS: z.coerce.number().int().positive().default(86_400_000),

  // ── Feature Flags (P0-1) ──
  FF_SESSION_STORE_REDIS: booleanStr.default(false),
  FF_REDIS_TOKEN_BUDGET: booleanStr.default(false),

  // ── Feature Flags (P0-2) ──
  FF_SESSION_SERVICE_ENABLED: booleanStr.default(false),
  FF_MULTI_CARD_SSE: booleanStr.default(false),
  FF_SSE_RECONNECT: booleanStr.default(false),
  FF_STREAM_EVENTS_ENABLED: booleanStr.default(false),
  /** Two-phase card loading: emit card_shell before AI stream, card_data after */
  FF_TWO_PHASE_CARDS: booleanStr.default(false),
  /** Replace AI-fabricated card metrics with server-computed real data from market APIs */
  FF_REAL_METRICS: booleanStr.default(false),
  /** Card Pipeline V2: Resolver-based card generation + composite cards (FEAT-15) */
  FF_CARD_PIPELINE_V2: booleanStr.default(false),

  // ── Flink Cluster (P0-4) ──
  FLINK_JM_HOST: z.string().default('localhost'),
  FLINK_REST_PORT: z.coerce.number().int().default(8081),
  FLINK_KAFKA_BROKERS: z.string().optional(),
  FLINK_KAFKA_SASL_USERNAME: z.string().optional(),
  FLINK_KAFKA_SASL_PASSWORD: z.string().optional(),
  FLINK_KAFKA_SASL_MECHANISM: z.string().default('SCRAM-SHA-256'),
  FLINK_KAFKA_SECURITY_PROTOCOL: z.string().default('SASL_SSL'),
  FLINK_S3_BUCKET: z.string().default('intellinvest-datalake'),
  FLINK_S3_CHECKPOINT_BUCKET: z.string().default('intellinvest-flink-checkpoints'),
  FLINK_REDIS_HOST: z.string().optional(),
  FLINK_REDIS_PASSWORD: z.string().optional(),

  // ── Feature Flags (P0-4: Phase 3 + 4) ──
  FF_FLINK_ALERTS_ENABLED: booleanStr.default(false),
  FF_USER_PROFILE_ENRICHMENT: booleanStr.default(false),
  FF_DATALAKE_ENABLED: booleanStr.default(false),
  FF_ADMIN_ANALYTICS: booleanStr.default(false),
  FF_EVENT_REPLAY: booleanStr.default(false),

  // ── Observability (T-011) ──
  OTEL_ENABLED: z.coerce.boolean().default(false),
  OTEL_EXPORTER_ENDPOINT: z.string().optional(),

  // ── Logging ──
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  SERVICE_NAME: z.string().default('intellinvest-api'),
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
}).refine(
  (data) => data.DB_DRIVER !== 'pg' || !!data.DATABASE_URL,
  { message: 'DATABASE_URL is required when DB_DRIVER is "pg"', path: ['DATABASE_URL'] },
).refine(
  (data) => data.NODE_ENV !== 'production' || data.DB_DRIVER !== 'sqlite',
  { message: 'SQLite is not supported in production. Set DB_DRIVER="pg" and provide DATABASE_URL.', path: ['DB_DRIVER'] },
).refine(
  (data) => data.EVENT_BUS_IMPL !== 'redis' || !!data.REDIS_URL,
  { message: 'REDIS_URL is required when EVENT_BUS_IMPL is "redis"', path: ['REDIS_URL'] },
);

export type Env = z.infer<typeof envSchema>;

/**
 * Parse and validate environment variables.
 * Throws ZodError if required fields are missing or invalid.
 */
export function parseEnv(
  raw: Record<string, string | undefined> = process.env,
): Env {
  return envSchema.parse(raw);
}

/**
 * Build a DbConfig object from validated environment.
 * Selects DATABASE_URL or SQLITE_PATH based on DB_DRIVER.
 */
/** Mirrors DbConfig from @intellinvest/domain — kept in sync manually to avoid circular deps */
export interface DbConfigLite {
  driver: 'sqlite' | 'pg';
  url: string;
}

export function createDbConfig(env: Env): DbConfigLite {
  if (env.DB_DRIVER === 'pg') {
    if (!env.DATABASE_URL) {
      throw new Error(
        'DATABASE_URL is required when DB_DRIVER is "pg"',
      );
    }
    return { driver: 'pg', url: env.DATABASE_URL };
  }
  const sqliteUrl = env.SQLITE_PATH.startsWith('file:') ? env.SQLITE_PATH : `file:${env.SQLITE_PATH}`;
  return { driver: 'sqlite', url: sqliteUrl };
}

/** The raw Zod schema — useful for extending in tests */
export { envSchema };
