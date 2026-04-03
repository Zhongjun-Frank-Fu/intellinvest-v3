import { defineConfig } from 'drizzle-kit';
import { existsSync } from 'node:fs';

const driver = process.env['DB_DRIVER'] ?? 'sqlite';

// drizzle-kit uses CJS internally, which cannot resolve .js extension imports
// in ESM TypeScript sources. Use compiled dist/ when available, fall back to src/.
const schemaPath = existsSync('./dist/schema/index.js')
  ? './dist/schema/index.js'
  : './src/schema/index.ts';

export default driver === 'pg'
  ? defineConfig({
      schema: schemaPath,
      out: './drizzle/pg',
      dialect: 'postgresql',
      dbCredentials: {
        // Prefer direct connection for DDL (migrations); fall back to pooler
        url: process.env['DATABASE_URL_DIRECT'] ?? process.env['DATABASE_URL']!,
      },
    })
  : defineConfig({
      schema: schemaPath,
      out: './drizzle/sqlite',
      dialect: 'sqlite',
      dbCredentials: {
        url: process.env['SQLITE_PATH'] ?? 'file:./dev.db',
      },
    });
