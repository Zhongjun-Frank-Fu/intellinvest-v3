import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

// ── Company Profiles (Layer A — Authoritative Data) ──

export const companyProfiles = sqliteTable('company_profiles', {
  id: text('id').primaryKey().$defaultFn(createId),
  symbol: text('symbol').notNull().unique(),
  name: text('name').notNull(),
  sector: text('sector'),
  industry: text('industry'),
  marketCap: text('market_cap'),
  description: text('description'),
  ceo: text('ceo'),
  website: text('website'),
  employees: integer('employees'),
  ipoDate: text('ipo_date'),
  exchange: text('exchange'),
  country: text('country'),
  logoUrl: text('logo_url'),
  source: text('source').notNull(),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(datetime('now'))`),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});
