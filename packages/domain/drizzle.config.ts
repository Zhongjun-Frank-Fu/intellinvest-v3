import { defineConfig } from 'drizzle-kit';

const driver = process.env['DB_DRIVER'] ?? 'sqlite';

export default driver === 'pg'
  ? defineConfig({
      schema: './src/schema/index.ts',
      out: './drizzle/pg',
      dialect: 'postgresql',
      dbCredentials: {
        url: process.env['DATABASE_URL']!,
      },
    })
  : defineConfig({
      schema: './src/schema/index.ts',
      out: './drizzle/sqlite',
      dialect: 'sqlite',
      dbCredentials: {
        url: process.env['SQLITE_PATH'] ?? 'file:./dev.db',
      },
    });
