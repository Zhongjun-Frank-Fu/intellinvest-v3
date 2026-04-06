/**
 * Data refresh scheduler — standalone CLI for periodic market data updates.
 *
 * Runs outside the Fastify server, creating its own DB + adapter connections.
 *
 * Usage:
 *   pnpm data:refresh --task=quotes    # Refresh stock quotes for tracked symbols
 *   pnpm data:refresh --task=ohlcv     # Append today's OHLCV bars
 *   pnpm data:refresh --task=health    # Quick data freshness health check
 */

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql, desc, gte } from 'drizzle-orm';
import * as schema from '../packages/domain/src/schema/index.js';
import { ohlcvBars } from '../packages/domain/src/schema/ohlcv.js';
import { stockQuotes } from '../packages/domain/src/schema/market.js';
import { newsItems } from '../packages/domain/src/schema/market.js';
import { createMarketAdapterManager } from '../packages/connectors/src/market-adapter-factory.js';

// ── Config ──────────────────────────────────────────────────

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';
const QUOTE_BATCH_SIZE = 5;
const OHLCV_TOP_N = 50;
const STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000; // 24 hours

// ── DB + Adapter bootstrap ──────────────────────────────────

function createStandaloneDb() {
  const client = createClient({ url: `file:${SQLITE_PATH}` });
  const db = drizzle(client, { schema });
  return { client, db };
}

function createAdapters() {
  return createMarketAdapterManager({
    provider: process.env['MARKET_DATA_PROVIDER'] === 'mock' ? 'mock' : 'live',
    fmp: process.env['FMP_API_KEY'] ? { apiKey: process.env['FMP_API_KEY'] } : undefined,
    twelveData: process.env['TWELVE_DATA_API_KEY'] ? { apiKey: process.env['TWELVE_DATA_API_KEY'] } : undefined,
    finnhub: process.env['FINNHUB_API_KEY'] ? { apiKey: process.env['FINNHUB_API_KEY'] } : undefined,
    alphaVantage: process.env['ALPHA_VANTAGE_API_KEY'] ? { apiKey: process.env['ALPHA_VANTAGE_API_KEY'] } : undefined,
    massive: process.env['MASSIVE_API_KEY'] ? { apiKey: process.env['MASSIVE_API_KEY'] } : undefined,
    marketaux: process.env['MARKETAUX_API_KEY'] ? { apiKey: process.env['MARKETAUX_API_KEY'] } : undefined,
    newsdata: process.env['NEWSDATA_API_KEY'] ? { apiKey: process.env['NEWSDATA_API_KEY'] } : undefined,
  });
}

// ── Helpers ─────────────────────────────────────────────────

function parseArgs(): { task: string } {
  const taskArg = process.argv.find((a) => a.startsWith('--task='));
  if (!taskArg) {
    console.error('Usage: pnpm data:refresh --task=quotes|ohlcv|health');
    process.exit(2);
  }
  return { task: taskArg.split('=')[1]! };
}

function elapsed(startMs: number): string {
  return `${((Date.now() - startMs) / 1000).toFixed(1)}s`;
}

/** Chunk an array into batches of a given size. */
function chunk<T>(arr: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    result.push(arr.slice(i, i + size));
  }
  return result;
}

// ── Task: quotes ────────────────────────────────────────────

async function refreshQuotes() {
  const start = Date.now();
  const { client, db } = createStandaloneDb();
  const adapters = createAdapters();

  console.log('=== Refresh Quotes ===\n');

  // Read all distinct symbols from ohlcv_bars that have data in 2026
  const symbolRows = await db
    .selectDistinct({ symbol: ohlcvBars.symbol })
    .from(ohlcvBars)
    .where(gte(ohlcvBars.barDate, '2026-01-01'));

  const symbols = symbolRows.map((r) => r.symbol);

  if (symbols.length === 0) {
    console.log('  No symbols found in ohlcv_bars with 2026 data. Exiting.');
    client.close();
    return;
  }

  console.log(`  Found ${symbols.length} symbol(s) to refresh\n`);

  let updatedCount = 0;
  let failedCount = 0;
  const batches = chunk(symbols, QUOTE_BATCH_SIZE);

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i]!;
    const batchLabel = `[batch ${i + 1}/${batches.length}]`;

    try {
      const quotes = await adapters.fetchQuotes(batch);

      // Upsert each quote into stock_quotes
      const now = new Date().toISOString();
      for (const q of quotes) {
        await db
          .insert(stockQuotes)
          .values({
            symbol: q.symbol,
            price: String(q.price),
            change: String(q.change),
            changePct: String(q.changePct),
            volume: q.volume,
            marketCap: q.marketCap != null ? String(q.marketCap) : undefined,
            peRatio: q.peRatio != null ? String(q.peRatio) : undefined,
            dayHigh: String(q.dayHigh),
            dayLow: String(q.dayLow),
            open: String(q.open),
            previousClose: String(q.previousClose),
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: stockQuotes.symbol,
            set: {
              price: String(q.price),
              change: String(q.change),
              changePct: String(q.changePct),
              volume: q.volume,
              marketCap: q.marketCap != null ? String(q.marketCap) : undefined,
              peRatio: q.peRatio != null ? String(q.peRatio) : undefined,
              dayHigh: String(q.dayHigh),
              dayLow: String(q.dayLow),
              open: String(q.open),
              previousClose: String(q.previousClose),
              updatedAt: now,
            },
          });
      }

      updatedCount += quotes.length;
      console.log(`  ${batchLabel} Updated ${quotes.length} quote(s): ${batch.join(', ')}`);
    } catch (err) {
      failedCount += batch.length;
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  ${batchLabel} FAILED (${batch.join(', ')}): ${msg}`);
    }
  }

  console.log(`\n=== Quotes complete: ${updatedCount} updated, ${failedCount} failed — ${elapsed(start)} ===`);
  client.close();
}

// ── Task: ohlcv ─────────────────────────────────────────────

async function refreshOhlcv() {
  const start = Date.now();
  const { client, db } = createStandaloneDb();
  const adapters = createAdapters();
  const today = new Date().toISOString().slice(0, 10);

  console.log(`=== Refresh OHLCV — ${today} ===\n`);

  // Get top N most-traded symbols by total volume (descending)
  const topSymbolRows = await db
    .select({
      symbol: ohlcvBars.symbol,
      totalVolume: sql<number>`SUM(${ohlcvBars.volume})`.as('total_volume'),
    })
    .from(ohlcvBars)
    .where(gte(ohlcvBars.barDate, '2026-01-01'))
    .groupBy(ohlcvBars.symbol)
    .orderBy(desc(sql`total_volume`))
    .limit(OHLCV_TOP_N);

  const symbols = topSymbolRows.map((r) => r.symbol);

  if (symbols.length === 0) {
    console.log('  No symbols found. Exiting.');
    client.close();
    return;
  }

  console.log(`  Checking ${symbols.length} symbol(s) for today's bars\n`);

  let newBarsAdded = 0;
  let symbolsChecked = 0;
  let alreadyExists = 0;

  for (const symbol of symbols) {
    symbolsChecked++;

    // Check if today's bar already exists
    const existing = await db
      .select({ id: ohlcvBars.id })
      .from(ohlcvBars)
      .where(
        sql`${ohlcvBars.symbol} = ${symbol} AND ${ohlcvBars.barDate} = ${today} AND ${ohlcvBars.timeframe} = 'daily'`,
      )
      .limit(1);

    if (existing.length > 0) {
      alreadyExists++;
      continue;
    }

    // Fetch today's bar from adapter
    try {
      const bars = await adapters.fetchHistoricalBars(symbol, today, today, 'daily');
      if (bars.length > 0) {
        for (const bar of bars) {
          await db
            .insert(ohlcvBars)
            .values({
              symbol: bar.symbol,
              barDate: bar.date,
              timeframe: 'daily',
              open: String(bar.open),
              high: String(bar.high),
              low: String(bar.low),
              close: String(bar.close),
              volume: bar.volume,
              adjClose: bar.adjClose != null ? String(bar.adjClose) : undefined,
              source: 'scheduled-refresh',
            })
            .onConflictDoUpdate({
              target: [ohlcvBars.symbol, ohlcvBars.barDate, ohlcvBars.timeframe],
              set: {
                open: String(bar.open),
                high: String(bar.high),
                low: String(bar.low),
                close: String(bar.close),
                volume: bar.volume,
                adjClose: bar.adjClose != null ? String(bar.adjClose) : undefined,
                source: 'scheduled-refresh',
              },
            });
          newBarsAdded++;
        }
        console.log(`  [${symbol}] Added ${bars.length} bar(s)`);
      } else {
        console.log(`  [${symbol}] No bar data available for today`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  [${symbol}] FAILED: ${msg}`);
    }
  }

  console.log(`\n=== OHLCV complete: ${newBarsAdded} new bars, ${alreadyExists} already existed, ${symbolsChecked} checked — ${elapsed(start)} ===`);
  client.close();
}

// ── Task: health ────────────────────────────────────────────

async function healthCheck() {
  const { client, db } = createStandaloneDb();
  const now = Date.now();
  let hasStale = false;

  console.log('=== Data Freshness Health Check ===\n');

  // 1. Latest stock quote
  const latestQuote = await db
    .select({ symbol: stockQuotes.symbol, updatedAt: stockQuotes.updatedAt })
    .from(stockQuotes)
    .orderBy(desc(stockQuotes.updatedAt))
    .limit(1);

  if (latestQuote.length > 0) {
    const q = latestQuote[0]!;
    const ageMs = now - new Date(q.updatedAt).getTime();
    const stale = ageMs > STALE_THRESHOLD_MS;
    if (stale) hasStale = true;
    const ageHrs = (ageMs / 3_600_000).toFixed(1);
    console.log(`  Quotes:  latest=${q.symbol} updatedAt=${q.updatedAt} age=${ageHrs}h ${stale ? '*** STALE ***' : 'OK'}`);
  } else {
    console.log('  Quotes:  NO DATA *** STALE ***');
    hasStale = true;
  }

  // 2. Latest OHLCV bar
  const latestBar = await db
    .select({ symbol: ohlcvBars.symbol, barDate: ohlcvBars.barDate })
    .from(ohlcvBars)
    .orderBy(desc(ohlcvBars.barDate))
    .limit(1);

  if (latestBar.length > 0) {
    const b = latestBar[0]!;
    const ageMs = now - new Date(b.barDate).getTime();
    const stale = ageMs > STALE_THRESHOLD_MS;
    if (stale) hasStale = true;
    const ageHrs = (ageMs / 3_600_000).toFixed(1);
    console.log(`  OHLCV:   latest=${b.symbol} barDate=${b.barDate} age=${ageHrs}h ${stale ? '*** STALE ***' : 'OK'}`);
  } else {
    console.log('  OHLCV:   NO DATA *** STALE ***');
    hasStale = true;
  }

  // 3. Latest news item
  const latestNews = await db
    .select({ title: newsItems.title, publishedAt: newsItems.publishedAt })
    .from(newsItems)
    .orderBy(desc(newsItems.publishedAt))
    .limit(1);

  if (latestNews.length > 0) {
    const n = latestNews[0]!;
    const ageMs = now - new Date(n.publishedAt).getTime();
    const stale = ageMs > STALE_THRESHOLD_MS;
    if (stale) hasStale = true;
    const ageHrs = (ageMs / 3_600_000).toFixed(1);
    const titlePreview = n.title.length > 50 ? n.title.slice(0, 50) + '...' : n.title;
    console.log(`  News:    latest="${titlePreview}" publishedAt=${n.publishedAt} age=${ageHrs}h ${stale ? '*** STALE ***' : 'OK'}`);
  } else {
    console.log('  News:    NO DATA *** STALE ***');
    hasStale = true;
  }

  // 4. Row counts
  const [quoteCount] = await db.select({ count: sql<number>`COUNT(*)` }).from(stockQuotes);
  const [ohlcvCount] = await db.select({ count: sql<number>`COUNT(*)` }).from(ohlcvBars);
  const [newsCount] = await db.select({ count: sql<number>`COUNT(*)` }).from(newsItems);

  console.log(`\n  Row counts: quotes=${quoteCount?.count ?? 0}, ohlcv_bars=${ohlcvCount?.count ?? 0}, news=${newsCount?.count ?? 0}`);

  if (hasStale) {
    console.log('\n*** HEALTH CHECK FAILED — stale data detected ***');
  } else {
    console.log('\n  All data fresh. Health check PASSED.');
  }

  client.close();

  if (hasStale) {
    process.exit(1);
  }
}

// ── Main ────────────────────────────────────────────────────

async function main() {
  const { task } = parseArgs();

  switch (task) {
    case 'quotes':
      await refreshQuotes();
      break;
    case 'ohlcv':
      await refreshOhlcv();
      break;
    case 'health':
      await healthCheck();
      break;
    default:
      console.error(`Unknown task: ${task}`);
      console.error('Available tasks: quotes, ohlcv, health');
      process.exit(2);
  }
}

main().catch((err) => {
  console.error('Scheduled refresh failed:', err);
  process.exit(1);
});
