import { drizzle as drizzleLibsql } from 'drizzle-orm/libsql';
import { createClient, type Client } from '@libsql/client';
import { neon } from '@neondatabase/serverless';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-http';
import { sql } from 'drizzle-orm';
import * as schema from './schema/index.js';

export type DatabaseClient = ReturnType<typeof createSqliteDb>;

export interface DbConfig {
  driver: 'sqlite' | 'pg';
  url: string;
  authToken?: string;
  /** PostgreSQL connection pool size (default: 10) */
  poolSize?: number;
}

/** Promise that resolves once SQLite pragmas have been applied. Await before first query. */
export let dbReady: Promise<void> = Promise.resolve();

export function createDb(config: DbConfig) {
  if (config.driver === 'pg') {
    dbReady = Promise.resolve();
    return createPgDb(config.url);
  }
  return createSqliteDb(config.url, config.authToken);
}

async function applySqlitePragmas(client: Client) {
  // Execute pragmas individually — some (synchronous, journal_mode) cannot be
  // changed inside the implicit transaction that batch() creates.
  for (const pragma of [
    'PRAGMA journal_mode = WAL',
    'PRAGMA foreign_keys = ON',
    'PRAGMA synchronous = NORMAL',
    'PRAGMA busy_timeout = 5000',
  ]) {
    await client.execute(pragma);
  }
}

function createSqliteDb(url: string, authToken?: string) {
  const client = createClient({ url, authToken });
  // Store the pragma promise so callers can await it before first query
  dbReady = applySqlitePragmas(client).catch((err) => {
    console.warn('[db] Failed to apply SQLite pragmas:', err);
  });
  return drizzleLibsql(client, { schema });
}

function createPgDb(url: string, poolSize = 10) {
  const sql = neon(url, { fetchOptions: { keepalive: true } });
  // Cast to shared DatabaseClient type — both drivers expose the same Drizzle query API.
  // Schema definitions use sqliteTable but Drizzle ORM handles SQL generation for both dialects.
  // Note: Neon serverless HTTP driver is connectionless (no TCP pool), but poolSize is reserved
  // for future migration to @neondatabase/serverless WebSocket driver with connection pooling.
  return drizzleNeon(sql, { schema }) as unknown as ReturnType<typeof createSqliteDb>;
}

/**
 * Retry a database connection check with exponential backoff.
 * Used during startup to wait for slow databases (e.g., PG cold start on Fly.io).
 */
export async function waitForDb(
  db: DatabaseClient,
  options: { maxRetries?: number; baseDelayMs?: number } = {},
): Promise<void> {
  const maxRetries = options.maxRetries ?? 5;
  const baseDelay = options.baseDelayMs ?? 1_000;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      // Simple connectivity check — uses drizzle's sql template tag (works with all drivers)
      await db.run(sql`SELECT 1`);
      return; // success
    } catch (err) {
      if (attempt === maxRetries) {
        throw new Error(
          `Database connection failed after ${maxRetries} retries: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      const delay = baseDelay * Math.pow(2, attempt - 1) + Math.random() * 500;
      console.warn(
        `[db] Connection attempt ${attempt}/${maxRetries} failed, retrying in ${Math.round(delay)}ms...`,
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

/**
 * Create an in-memory database for testing.
 */
export function createTestDb() {
  const client = createClient({ url: ':memory:' });
  return drizzleLibsql(client, { schema });
}
