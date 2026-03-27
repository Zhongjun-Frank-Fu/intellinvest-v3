import { migrate as migrateSqlite } from 'drizzle-orm/libsql/migrator';
import { migrate as migratePg } from 'drizzle-orm/neon-http/migrator';
import type { DatabaseClient } from './db.js';

export interface MigrationConfig {
  driver: 'sqlite' | 'pg';
  migrationsFolder: string;
}

/**
 * Run Drizzle ORM migrations against the given database client.
 * Selects the appropriate migrator based on the configured driver.
 */
export async function runMigrations(
  db: DatabaseClient,
  config: MigrationConfig,
): Promise<void> {
  console.log(
    `[migrate] Starting migrations (driver=${config.driver}, folder=${config.migrationsFolder})`,
  );

  if (config.driver === 'pg') {
    // The pg client is cast to DatabaseClient (sqlite type) in createDb,
    // so we need to cast it back for the pg migrator.
    await migratePg(db as any, {
      migrationsFolder: config.migrationsFolder,
    });
  } else {
    await migrateSqlite(db, {
      migrationsFolder: config.migrationsFolder,
    });
  }

  console.log('[migrate] Migrations completed successfully');
}
