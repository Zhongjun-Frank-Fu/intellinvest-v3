/**
 * Database Maintenance Agent — IntelliInvest v3
 *
 * Comprehensive health check, freshness report, stale data cleanup,
 * and OHLCV gap detection for the local SQLite dev database.
 *
 * Usage:
 *   pnpm db:maintain              # Report only
 *   pnpm db:maintain --cleanup    # Report + perform cleanup actions
 *   pnpm db:maintain --verbose    # Show per-symbol OHLCV gap details
 */

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';
import * as fs from 'node:fs';

// ── ANSI color helpers ──────────────────────────────────────────────

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  bgBlue: '\x1b[44m',
};

function header(title: string) {
  console.log(
    `\n${C.bgBlue}${C.white}${C.bold}  ${title}  ${C.reset}`,
  );
  console.log(`${C.dim}${'─'.repeat(60)}${C.reset}`);
}

function ok(msg: string) {
  console.log(`  ${C.green}✓${C.reset} ${msg}`);
}
function warn(msg: string) {
  console.log(`  ${C.yellow}⚠${C.reset} ${msg}`);
}
function err(msg: string) {
  console.log(`  ${C.red}✗${C.reset} ${msg}`);
}
function info(msg: string) {
  console.log(`  ${C.cyan}i${C.reset} ${msg}`);
}

// ── CLI flags ────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const FLAG_CLEANUP = args.includes('--cleanup');
const FLAG_VERBOSE = args.includes('--verbose');

// ── Database connection ──────────────────────────────────────────────

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';

const client = createClient({ url: `file:${SQLITE_PATH}` });
const db = drizzle(client);

// ── Helpers ──────────────────────────────────────────────────────────

async function queryOne<T>(query: ReturnType<typeof sql>): Promise<T | null> {
  const rows = await db.all(query);
  return (rows[0] as T) ?? null;
}

async function queryAll<T>(query: ReturnType<typeof sql>): Promise<T[]> {
  return db.all(query) as Promise<T[]>;
}

function daysBetween(dateStr: string, now: Date): number {
  const d = new Date(dateStr);
  return Math.max(0, Math.floor((now.getTime() - d.getTime()) / 86_400_000));
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ── 1. Data Freshness Check ──────────────────────────────────────────

interface FreshnessConfig {
  table: string;
  dateColumn: string;
  label: string;
}

const FRESHNESS_TABLES: FreshnessConfig[] = [
  { table: 'ohlcv_bars', dateColumn: 'bar_date', label: 'OHLCV Bars' },
  { table: 'stock_quotes', dateColumn: 'updated_at', label: 'Stock Quotes' },
  { table: 'company_profiles', dateColumn: 'updated_at', label: 'Company Profiles' },
  { table: 'news_items', dateColumn: 'published_at', label: 'News Items' },
  { table: 'market_movers', dateColumn: 'snapshot_date', label: 'Market Movers' },
  { table: 'sector_performance', dateColumn: 'snapshot_date', label: 'Sector Performance' },
  { table: 'technical_indicators', dateColumn: 'updated_at', label: 'Technical Indicators' },
  { table: 'market_snapshots', dateColumn: 'snapshot_date', label: 'Market Snapshots' },
  { table: 'sentiment_snapshots', dateColumn: 'snapshot_date', label: 'Sentiment Snapshots' },
];

async function checkDataFreshness() {
  header('DATA FRESHNESS CHECK');
  const now = new Date();

  for (const cfg of FRESHNESS_TABLES) {
    const countRow = await queryOne<{ cnt: number }>(
      sql.raw(`SELECT COUNT(*) as cnt FROM ${cfg.table}`),
    );
    const latestRow = await queryOne<{ latest: string }>(
      sql.raw(`SELECT MAX(${cfg.dateColumn}) as latest FROM ${cfg.table}`),
    );

    const count = countRow?.cnt ?? 0;
    const latest = latestRow?.latest ?? null;

    if (count === 0) {
      err(`${cfg.label.padEnd(24)} ${C.dim}empty${C.reset}`);
      continue;
    }

    const staleDays = latest ? daysBetween(latest, now) : null;
    const staleColor =
      staleDays === null
        ? C.dim
        : staleDays <= 1
          ? C.green
          : staleDays <= 7
            ? C.yellow
            : C.red;

    const staleText =
      staleDays === null
        ? 'unknown'
        : staleDays === 0
          ? 'today'
          : staleDays === 1
            ? '1 day ago'
            : `${staleDays} days ago`;

    console.log(
      `  ${C.bold}${cfg.label.padEnd(24)}${C.reset}` +
        `  rows: ${C.cyan}${String(count).padStart(8)}${C.reset}` +
        `  latest: ${staleColor}${(latest ?? 'n/a').padEnd(20)}${C.reset}` +
        `  (${staleColor}${staleText}${C.reset})`,
    );
  }
}

// ── 2. Stale Data Cleanup ────────────────────────────────────────────

async function staleDataCleanup() {
  header('STALE DATA CLEANUP');

  if (!FLAG_CLEANUP) {
    info(`${C.dim}Dry-run mode — pass --cleanup to execute${C.reset}`);
  }

  const now = new Date();

  // 2a. Archive inactive conversations (> 7 days)
  const sevenDaysAgo = new Date(now.getTime() - 7 * 86_400_000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');

  const staleConvos = await queryOne<{ cnt: number }>(
    sql.raw(
      `SELECT COUNT(*) as cnt FROM conversations WHERE status = 'active' AND updated_at < '${sevenDaysAgo}'`,
    ),
  );
  const convCount = staleConvos?.cnt ?? 0;

  if (convCount > 0) {
    if (FLAG_CLEANUP) {
      await db.run(
        sql.raw(
          `UPDATE conversations SET status = 'archived' WHERE status = 'active' AND updated_at < '${sevenDaysAgo}'`,
        ),
      );
      ok(`Archived ${convCount} inactive conversations (> 7 days)`);
    } else {
      warn(`${convCount} conversations would be archived (inactive > 7 days)`);
    }
  } else {
    ok('No stale conversations to archive');
  }

  // 2b. Delete audit.api_request domain events older than 30 days
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86_400_000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');

  const staleAudit = await queryOne<{ cnt: number }>(
    sql.raw(
      `SELECT COUNT(*) as cnt FROM domain_events WHERE event_type = 'audit.api_request' AND occurred_at < '${thirtyDaysAgo}'`,
    ),
  );
  const auditCount = staleAudit?.cnt ?? 0;

  if (auditCount > 0) {
    if (FLAG_CLEANUP) {
      await db.run(
        sql.raw(
          `DELETE FROM domain_events WHERE event_type = 'audit.api_request' AND occurred_at < '${thirtyDaysAgo}'`,
        ),
      );
      ok(`Deleted ${auditCount} audit.api_request events (> 30 days)`);
    } else {
      warn(`${auditCount} audit.api_request events would be deleted (> 30 days)`);
    }
  } else {
    ok('No stale audit events to purge');
  }

  // 2c. Delete ai_runs older than 90 days
  const ninetyDaysAgo = new Date(now.getTime() - 90 * 86_400_000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');

  const staleAiRuns = await queryOne<{ cnt: number }>(
    sql.raw(
      `SELECT COUNT(*) as cnt FROM ai_runs WHERE created_at < '${ninetyDaysAgo}'`,
    ),
  );
  const aiRunCount = staleAiRuns?.cnt ?? 0;

  if (aiRunCount > 0) {
    if (FLAG_CLEANUP) {
      await db.run(
        sql.raw(
          `DELETE FROM ai_runs WHERE created_at < '${ninetyDaysAgo}'`,
        ),
      );
      ok(`Deleted ${aiRunCount} ai_runs (> 90 days)`);
    } else {
      warn(`${aiRunCount} ai_runs would be deleted (> 90 days)`);
    }
  } else {
    ok('No stale AI runs to purge');
  }
}

// ── 3. OHLCV Gap Detection ───────────────────────────────────────────

interface OhlcvRow {
  symbol: string;
  bar_date: string;
}

async function detectOhlcvGaps() {
  header('OHLCV GAP DETECTION');

  // Get all symbols with data from 2025+
  const symbols = await queryAll<{ symbol: string }>(
    sql.raw(
      `SELECT DISTINCT symbol FROM ohlcv_bars WHERE bar_date >= '2025-01-01' ORDER BY symbol`,
    ),
  );

  if (symbols.length === 0) {
    info('No OHLCV data from 2025+ found. Skipping gap detection.');
    return;
  }

  info(`Scanning ${symbols.length} symbols for gaps > 3 trading days...\n`);

  const gapReport: { symbol: string; gapStart: string; gapEnd: string; gapDays: number }[] = [];

  for (const { symbol } of symbols) {
    const bars = await queryAll<OhlcvRow>(
      sql.raw(
        `SELECT symbol, bar_date FROM ohlcv_bars WHERE symbol = '${symbol}' AND bar_date >= '2025-01-01' ORDER BY bar_date ASC`,
      ),
    );

    if (bars.length < 2) continue;

    for (let i = 1; i < bars.length; i++) {
      const prev = new Date(bars[i - 1].bar_date);
      const curr = new Date(bars[i].bar_date);
      const calendarDays = Math.floor(
        (curr.getTime() - prev.getTime()) / 86_400_000,
      );

      // Approximate trading days: exclude weekends (~5/7 ratio)
      // A gap of 3 trading days ~ 5 calendar days (Mon-Mon with no data)
      // We use calendar days > 5 as a proxy for > 3 trading days
      if (calendarDays > 5) {
        gapReport.push({
          symbol,
          gapStart: bars[i - 1].bar_date,
          gapEnd: bars[i].bar_date,
          gapDays: calendarDays,
        });
      }
    }
  }

  if (gapReport.length === 0) {
    ok('No significant gaps detected (all symbols have continuous data)');
    return;
  }

  // Sort by gap size descending
  gapReport.sort((a, b) => b.gapDays - a.gapDays);

  // Aggregate by symbol
  const bySymbol = new Map<string, number>();
  for (const g of gapReport) {
    bySymbol.set(g.symbol, (bySymbol.get(g.symbol) ?? 0) + 1);
  }

  const topSymbols = [...bySymbol.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  warn(`Found ${gapReport.length} gap(s) across ${bySymbol.size} symbol(s)`);
  console.log();

  console.log(`  ${C.bold}Top symbols with gaps:${C.reset}`);
  for (const [sym, count] of topSymbols) {
    console.log(`    ${C.yellow}${sym.padEnd(8)}${C.reset} — ${count} gap(s)`);
  }

  if (FLAG_VERBOSE) {
    console.log(`\n  ${C.bold}All gaps (sorted by size):${C.reset}`);
    for (const g of gapReport.slice(0, 50)) {
      console.log(
        `    ${C.yellow}${g.symbol.padEnd(8)}${C.reset}` +
          `  ${g.gapStart} → ${g.gapEnd}` +
          `  ${C.red}(${g.gapDays} calendar days)${C.reset}`,
      );
    }
    if (gapReport.length > 50) {
      info(`... and ${gapReport.length - 50} more gaps (use a wider report for full list)`);
    }
  } else {
    info(`Pass --verbose to see per-symbol gap details`);
  }
}

// ── 4. Database Health ───────────────────────────────────────────────

async function databaseHealth() {
  header('DATABASE HEALTH');

  // File size
  try {
    const stats = fs.statSync(SQLITE_PATH);
    info(`Database file: ${C.bold}${SQLITE_PATH}${C.reset}  (${C.cyan}${formatBytes(stats.size)}${C.reset})`);
  } catch {
    warn(`Could not stat database file: ${SQLITE_PATH}`);
  }

  // WAL file size
  try {
    const walStats = fs.statSync(`${SQLITE_PATH}-wal`);
    info(`WAL file: ${C.cyan}${formatBytes(walStats.size)}${C.reset}`);
  } catch {
    // No WAL file is fine
  }

  // Get all tables and row counts
  const tables = await queryAll<{ name: string }>(
    sql.raw(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_litestream_%' AND name NOT LIKE '__drizzle%' ORDER BY name`,
    ),
  );

  let totalRows = 0;
  const emptyTables: string[] = [];
  const tableCounts: { name: string; count: number }[] = [];

  for (const { name } of tables) {
    const row = await queryOne<{ cnt: number }>(
      sql.raw(`SELECT COUNT(*) as cnt FROM "${name}"`),
    );
    const count = row?.cnt ?? 0;
    totalRows += count;
    tableCounts.push({ name, count });
    if (count === 0) emptyTables.push(name);
  }

  info(
    `Total tables: ${C.bold}${tables.length}${C.reset}  |  ` +
      `Total rows: ${C.bold}${totalRows.toLocaleString()}${C.reset}`,
  );

  if (emptyTables.length > 0) {
    warn(
      `Empty tables (${emptyTables.length}): ${C.dim}${emptyTables.join(', ')}${C.reset}`,
    );
  } else {
    ok('All tables have data');
  }

  // Top 5 largest tables
  tableCounts.sort((a, b) => b.count - a.count);
  console.log(`\n  ${C.bold}Top 5 largest tables:${C.reset}`);
  for (const t of tableCounts.slice(0, 5)) {
    console.log(
      `    ${C.cyan}${t.name.padEnd(30)}${C.reset} ${String(t.count.toLocaleString()).padStart(10)} rows`,
    );
  }

  // Freelist pages — VACUUM recommendation
  const freelistRow = await queryOne<{ freelist_count: number }>(
    sql.raw(`PRAGMA freelist_count`),
  );
  const freelistCount = freelistRow?.freelist_count ?? 0;

  if (freelistCount > 0) {
    warn(
      `Freelist pages: ${C.yellow}${freelistCount}${C.reset} — ` +
        `consider running ${C.bold}VACUUM${C.reset} to reclaim space`,
    );
  } else {
    ok('No freelist pages — database is compact');
  }

  // Page count / page size
  const pageSizeRow = await queryOne<{ page_size: number }>(
    sql.raw(`PRAGMA page_size`),
  );
  const pageCountRow = await queryOne<{ page_count: number }>(
    sql.raw(`PRAGMA page_count`),
  );
  if (pageSizeRow && pageCountRow) {
    const logicalSize = pageSizeRow.page_size * pageCountRow.page_count;
    info(
      `Page size: ${pageSizeRow.page_size} B  |  ` +
        `Pages: ${pageCountRow.page_count.toLocaleString()}  |  ` +
        `Logical size: ${C.cyan}${formatBytes(logicalSize)}${C.reset}`,
    );
  }
}

// ── Main ─────────────────────────────────────────────────────────────

async function main() {
  console.log(
    `\n${C.bold}${C.magenta}╔══════════════════════════════════════════════╗${C.reset}`,
  );
  console.log(
    `${C.bold}${C.magenta}║   IntelliInvest — Database Maintenance Agent ║${C.reset}`,
  );
  console.log(
    `${C.bold}${C.magenta}╚══════════════════════════════════════════════╝${C.reset}`,
  );

  const ts = new Date().toISOString().replace('T', ' ').slice(0, 19);
  info(`Run at: ${ts}  |  DB: ${SQLITE_PATH}`);
  if (FLAG_CLEANUP) warn(`${C.bold}CLEANUP MODE ENABLED${C.reset} — mutations will be applied`);
  if (FLAG_VERBOSE) info('Verbose mode enabled');

  await checkDataFreshness();
  await staleDataCleanup();
  await detectOhlcvGaps();
  await databaseHealth();

  console.log(
    `\n${C.dim}${'─'.repeat(60)}${C.reset}`,
  );
  ok(`${C.bold}Maintenance report complete.${C.reset}\n`);

  client.close();
}

main().catch((error) => {
  console.error(`\n${C.red}Fatal error:${C.reset}`, error);
  client.close();
  process.exit(1);
});
