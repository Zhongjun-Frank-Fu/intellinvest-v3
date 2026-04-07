/**
 * Sync local SQLite data → Neon PostgreSQL.
 * Run: npx tsx scripts/sync-to-neon.ts
 */
import { readFileSync } from 'node:fs';
import { createClient as createSqliteClient } from '@libsql/client';
import pg from 'pg';

// Load .env manually
const envContent = readFileSync('.env', 'utf-8');
for (const line of envContent.split('\n')) {
  const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
  if (match && !process.env[match[1]]) {
    process.env[match[1]] = match[2].trim();
  }
}

const SQLITE_PATH = process.env.SQLITE_PATH ?? './dev.db';
let DATABASE_URL = process.env.DATABASE_URL!;
if (!DATABASE_URL) throw new Error('DATABASE_URL required');

// Use direct endpoint (non-pooler) — pooler adds channel_binding=require which hangs pg driver
DATABASE_URL = DATABASE_URL
  .replace('-pooler.', '.')                          // switch to direct endpoint
  .replace(/[?&]channel_binding=[^&]*/g, '')         // strip channel_binding
  .replace(/\?&/, '?').replace(/\?$/, '');

const sqlite = createSqliteClient({ url: `file:${SQLITE_PATH}` });
const pool = new pg.Pool({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });

// ─── Small tables: full sync ────────────────────────────────────
const SMALL_TABLES = [
  'company_profiles',
  'stock_quotes',
  'sector_performance',
  'market_snapshots',
  'sentiment_snapshots',
  'technical_indicators',
  'market_movers',
];

async function syncSmallTable(table: string) {
  const { rows } = await sqlite.execute(`SELECT * FROM ${table}`);
  if (rows.length === 0) { console.log(`  ${table}: 0 rows (skip)`); return; }

  const cols = Object.keys(rows[0]);
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
  const colList = cols.map(c => `"${c}"`).join(', ');
  const upsertSql = `INSERT INTO ${table} (${colList}) VALUES (${placeholders}) ON CONFLICT (id) DO NOTHING`;

  let inserted = 0;
  for (const row of rows) {
    const values = cols.map(c => {
      const v = row[c];
      // Convert SQLite JSON strings that are objects
      if (v !== null && typeof v === 'object') return JSON.stringify(v);
      return v;
    });
    try {
      const res = await pool.query(upsertSql, values);
      inserted += res.rowCount ?? 0;
    } catch (e: any) {
      if (!e.message.includes('duplicate')) console.error(`  ${table} error:`, e.message);
    }
  }
  console.log(`  ${table}: ${inserted}/${rows.length} inserted`);
}

// ─── Large tables: batch sync ───────────────────────────────────
async function syncLargeTable(table: string, batchSize = 500) {
  const { rows: [{ cnt }] } = await sqlite.execute(`SELECT count(*) as cnt FROM ${table}`);
  const total = Number(cnt);
  if (total === 0) { console.log(`  ${table}: 0 rows (skip)`); return; }

  // Check how many already in Neon
  const pgCount = await pool.query(`SELECT count(*) as cnt FROM ${table}`);
  const existing = Number(pgCount.rows[0].cnt);
  if (existing >= total) { console.log(`  ${table}: already synced (${existing} rows)`); return; }

  console.log(`  ${table}: syncing ${total} rows (${existing} already in Neon)...`);

  let offset = 0;
  let inserted = 0;

  while (offset < total) {
    const { rows } = await sqlite.execute(`SELECT * FROM ${table} LIMIT ${batchSize} OFFSET ${offset}`);
    if (rows.length === 0) break;

    const cols = Object.keys(rows[0]);
    const colList = cols.map(c => `"${c}"`).join(', ');

    // Build multi-row VALUES
    const allValues: any[] = [];
    const valueClauses: string[] = [];
    for (let r = 0; r < rows.length; r++) {
      const rowPlaceholders = cols.map((_, ci) => `$${r * cols.length + ci + 1}`);
      valueClauses.push(`(${rowPlaceholders.join(', ')})`);
      for (const c of cols) {
        const v = rows[r][c];
        allValues.push(v !== null && typeof v === 'object' ? JSON.stringify(v) : v);
      }
    }

    const sql = `INSERT INTO ${table} (${colList}) VALUES ${valueClauses.join(', ')} ON CONFLICT (id) DO NOTHING`;
    try {
      const res = await pool.query(sql, allValues);
      inserted += res.rowCount ?? 0;
    } catch (e: any) {
      // If multi-row fails, fall back to single-row
      for (const row of rows) {
        const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
        const values = cols.map(c => {
          const v = row[c];
          return v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
        });
        try {
          const res = await pool.query(
            `INSERT INTO ${table} (${colList}) VALUES (${placeholders}) ON CONFLICT (id) DO NOTHING`,
            values
          );
          inserted += res.rowCount ?? 0;
        } catch {
          // skip individual failures
        }
      }
    }

    offset += batchSize;
    if (offset % 5000 === 0) process.stdout.write(`    ${offset}/${total} (${inserted} new)\r`);
  }
  console.log(`  ${table}: ${inserted} new rows inserted (total now: ${existing + inserted})`);
}

async function main() {
  console.log('=== Syncing SQLite → Neon ===\n');

  console.log('[1/3] Small tables:');
  for (const t of SMALL_TABLES) {
    await syncSmallTable(t);
  }

  console.log('\n[2/3] Medium tables:');
  await syncLargeTable('economic_indicators', 500);

  console.log('\n[3/3] Large tables:');
  await syncLargeTable('news_items', 500);
  await syncLargeTable('ohlcv_bars', 1000);

  console.log('\n=== Done ===');
  await pool.end();
}

main().catch(e => { console.error(e); process.exit(1); });
