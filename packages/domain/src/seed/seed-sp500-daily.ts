/**
 * Import S&P 500 daily OHLCV from Kaggle wide-format CSV.
 *
 * Dataset: yash16jr/s-and-p500-daily-update-dataset
 * Format:  Wide CSV — 503 tickers × 5 metrics (Close, High, Low, Open, Volume)
 * Range:   2010-01-04 to 2026-04-02 (daily updated)
 *
 * Strategy:
 *   - Parse the wide CSV row-by-row (memory-efficient)
 *   - For each date, extract OHLCV for all 503 tickers
 *   - Only import bars from 2020-01-01 onward (backtest needs recent data)
 *   - Skip rows where existing ohlcv_bars already has data (no overwrite)
 *   - Batch upsert to SQLite (1000 bars per batch)
 *   - Also update stock_quotes with latest prices
 *
 * Usage: pnpm seed:sp500-daily
 */

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';
const CSV_PATH = resolve(
  import.meta.dirname ?? process.cwd(),
  '../../../../data/kaggle/sp500-daily/SnP_daily_update.csv',
);

/** Only import bars from this date onward (keeps DB lean for backtest). */
const MIN_DATE = '2020-01-01';

/** Batch size for DB upserts. */
const BATCH_SIZE = 1000;

interface TickerMeta {
  /** Column index within each section (0-based, relative to section start). */
  index: number;
  ticker: string;
}

async function main() {
  const client = createClient({ url: `file:${SQLITE_PATH}` });
  const db = drizzle(client);

  console.log('=== S&P 500 Daily OHLCV Import ===\n');
  console.log(`CSV: ${CSV_PATH}`);
  console.log(`DB:  ${SQLITE_PATH}`);
  console.log(`Min date: ${MIN_DATE}\n`);

  // ── Phase 0: Read existing date ranges per symbol (to skip duplicates) ──
  console.log('Phase 0: Scanning existing OHLCV data...');
  const existingMaxDates = new Map<string, string>();
  const rows = await db.all<{ symbol: string; max_date: string }>(sql`
    SELECT symbol, MAX(bar_date) as max_date
    FROM ohlcv_bars
    WHERE timeframe = 'daily'
    GROUP BY symbol
  `);
  for (const row of rows) {
    existingMaxDates.set(row.symbol, row.max_date);
  }
  console.log(`  Found ${existingMaxDates.size} symbols with existing data\n`);

  // ── Phase 1: Parse CSV header to build ticker index ──
  console.log('Phase 1: Parsing CSV header...');

  const rl = createInterface({
    input: createReadStream(CSV_PATH, { encoding: 'utf-8' }),
    crlfDelay: Infinity,
  });

  let lineNum = 0;
  const tickers: TickerMeta[] = [];
  const sectionOffsets = { close: 0, high: 0, low: 0, open: 0, volume: 0 };
  let sectionSize = 0;

  const pendingBatch: Array<{
    symbol: string;
    barDate: string;
    open: string;
    high: string;
    low: string;
    close: string;
    volume: number;
  }> = [];

  let importedBars = 0;
  let skippedBars = 0;
  let totalDates = 0;

  // Latest prices for stock_quotes update
  const latestPrices = new Map<string, { price: number; date: string }>();

  for await (const line of rl) {
    lineNum++;

    if (lineNum === 1) {
      // Row 0: Price type headers — detect section boundaries
      const types = line.split(',');
      let currentType = '';
      let sectionStart = 0;
      for (let i = 1; i < types.length; i++) {
        if (types[i] !== currentType) {
          if (currentType) {
            const key = currentType.toLowerCase() as keyof typeof sectionOffsets;
            if (key in sectionOffsets) {
              sectionOffsets[key] = sectionStart - 1; // -1 because col 0 is label
              if (!sectionSize) sectionSize = i - sectionStart;
            }
          }
          currentType = types[i]!;
          sectionStart = i;
        }
      }
      // Handle last section
      const lastKey = currentType.toLowerCase() as keyof typeof sectionOffsets;
      if (lastKey in sectionOffsets) {
        sectionOffsets[lastKey] = sectionStart - 1;
      }

      console.log(`  Section offsets: ${JSON.stringify(sectionOffsets)}`);
      console.log(`  Section size: ${sectionSize}`);
      continue;
    }

    if (lineNum === 2) {
      // Row 1: Ticker symbols
      const parts = line.split(',');
      // Only first section's tickers (they repeat in each section)
      for (let i = 1; i <= sectionSize; i++) {
        const ticker = parts[i]?.trim();
        if (ticker) {
          tickers.push({ index: i - 1, ticker });
        }
      }
      console.log(`  Tickers: ${tickers.length}`);
      continue;
    }

    if (lineNum === 3) {
      // Row 2: "Date" label row — skip
      continue;
    }

    // ── Data rows (Row 3+): date, then OHLCV values ──
    const parts = line.split(',');
    const rawDate = parts[0]!.trim();
    // Normalize date: "2010-01-04 00:00:00" → "2010-01-04"
    const date = rawDate.slice(0, 10);

    if (date < MIN_DATE) {
      continue; // Skip old data
    }

    totalDates++;

    for (const { index, ticker } of tickers) {
      // Check if we already have newer data for this symbol
      const existingMax = existingMaxDates.get(ticker);
      if (existingMax && existingMax >= date) {
        skippedBars++;
        continue;
      }

      // Extract values from each section
      // Column layout: [label, close0..closeN, high0..highN, low0..lowN, open0..openN, vol0..volN]
      const closeIdx = 1 + sectionOffsets.close + index;
      const highIdx = 1 + sectionOffsets.high + index;
      const lowIdx = 1 + sectionOffsets.low + index;
      const openIdx = 1 + sectionOffsets.open + index;
      const volIdx = 1 + sectionOffsets.volume + index;

      const closeStr = parts[closeIdx]?.trim() ?? '';
      const highStr = parts[highIdx]?.trim() ?? '';
      const lowStr = parts[lowIdx]?.trim() ?? '';
      const openStr = parts[openIdx]?.trim() ?? '';
      const volStr = parts[volIdx]?.trim() ?? '';

      // Skip empty/invalid values
      if (!closeStr || closeStr === '' || isNaN(Number(closeStr))) {
        continue;
      }

      const close = Number(closeStr);
      const high = highStr ? Number(highStr) : close;
      const low = lowStr ? Number(lowStr) : close;
      const open = openStr ? Number(openStr) : close;
      const volume = volStr ? Math.round(Number(volStr)) : 0;

      // Validate
      if (close <= 0 || isNaN(close)) continue;
      if (high < low) continue;

      pendingBatch.push({
        symbol: ticker,
        barDate: date,
        open: open.toFixed(2),
        high: high.toFixed(2),
        low: low.toFixed(2),
        close: close.toFixed(2),
        volume: isNaN(volume) ? 0 : volume,
      });

      // Track latest price
      const current = latestPrices.get(ticker);
      if (!current || current.date < date) {
        latestPrices.set(ticker, { price: close, date });
      }

      // Flush batch
      if (pendingBatch.length >= BATCH_SIZE) {
        await flushBatch(db, pendingBatch);
        importedBars += pendingBatch.length;
        pendingBatch.length = 0;

        if (importedBars % 50000 === 0) {
          process.stdout.write(`\r  Imported: ${importedBars.toLocaleString()} bars (${totalDates} dates)...`);
        }
      }
    }
  }

  // Flush remaining
  if (pendingBatch.length > 0) {
    await flushBatch(db, pendingBatch);
    importedBars += pendingBatch.length;
  }

  console.log(`\n  Imported: ${importedBars.toLocaleString()} bars`);
  console.log(`  Skipped (existing): ${skippedBars.toLocaleString()}`);
  console.log(`  Dates processed: ${totalDates}`);

  // ── Phase 2: Update stock_quotes with latest prices ──
  console.log('\nPhase 2: Updating stock_quotes...');
  let quotesUpdated = 0;
  const quoteBatch: Array<{
    symbol: string;
    price: string;
    change: string;
    changePct: string;
    volume: number;
  }> = [];

  for (const [symbol, { price }] of latestPrices) {
    // Get previous day's close for change calculation
    const prevRow = await db.all<{ close: string }>(sql`
      SELECT close FROM ohlcv_bars
      WHERE symbol = ${symbol} AND timeframe = 'daily'
      ORDER BY bar_date DESC
      LIMIT 1 OFFSET 1
    `);
    const prevClose = prevRow[0] ? Number(prevRow[0].close) : price;
    const change = price - prevClose;
    const changePct = prevClose > 0 ? (change / prevClose) * 100 : 0;

    quoteBatch.push({
      symbol,
      price: price.toFixed(2),
      change: change.toFixed(2),
      changePct: changePct.toFixed(2),
      volume: 0,
    });

    if (quoteBatch.length >= 50) {
      await flushQuotes(db, quoteBatch);
      quotesUpdated += quoteBatch.length;
      quoteBatch.length = 0;
    }
  }

  if (quoteBatch.length > 0) {
    await flushQuotes(db, quoteBatch);
    quotesUpdated += quoteBatch.length;
  }

  console.log(`  Updated: ${quotesUpdated} quotes`);

  // ── Phase 3: Verify backtest readiness ──
  console.log('\nPhase 3: Verifying backtest readiness...');
  const oneYearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const readyRows = await db.all<{ cnt: number }>(sql`
    SELECT COUNT(*) as cnt FROM (
      SELECT symbol FROM ohlcv_bars
      WHERE timeframe = 'daily' AND bar_date >= ${oneYearAgo}
      GROUP BY symbol
      HAVING COUNT(*) >= 30
    )
  `);
  const readyCount = readyRows[0]?.cnt ?? 0;

  const totalSymbolsRow = await db.all<{ cnt: number }>(sql`
    SELECT COUNT(DISTINCT symbol) as cnt FROM ohlcv_bars WHERE timeframe = 'daily'
  `);
  const totalSymbols = totalSymbolsRow[0]?.cnt ?? 0;

  console.log(`  Total symbols in DB: ${totalSymbols}`);
  console.log(`  Backtest-ready (≥30 bars since ${oneYearAgo}): ${readyCount}`);

  console.log('\n=== Import Complete ===\n');

  client.close();
}

async function flushBatch(
  db: ReturnType<typeof drizzle>,
  batch: Array<{
    symbol: string;
    barDate: string;
    open: string;
    high: string;
    low: string;
    close: string;
    volume: number;
  }>,
): Promise<void> {
  if (batch.length === 0) return;

  // Use INSERT OR IGNORE to skip existing bars (preserve original source data)
  const values = batch
    .map(
      (b) =>
        `('bar_' || hex(randomblob(8)), '${b.symbol}', '${b.barDate}', 'daily', '${b.open}', '${b.high}', '${b.low}', '${b.close}', ${b.volume}, NULL, 'kaggle:sp500-daily', datetime('now'))`,
    )
    .join(',\n');

  await db.run(sql.raw(`
    INSERT OR IGNORE INTO ohlcv_bars
      (id, symbol, bar_date, timeframe, open, high, low, close, volume, adj_close, source, created_at)
    VALUES ${values}
  `));
}

async function flushQuotes(
  db: ReturnType<typeof drizzle>,
  batch: Array<{
    symbol: string;
    price: string;
    change: string;
    changePct: string;
    volume: number;
  }>,
): Promise<void> {
  if (batch.length === 0) return;

  for (const q of batch) {
    await db.run(sql`
      INSERT INTO stock_quotes (id, symbol, price, change, change_pct, volume, updated_at)
      VALUES ('q_' || hex(randomblob(8)), ${q.symbol}, ${q.price}, ${q.change}, ${q.changePct}, ${q.volume}, datetime('now'))
      ON CONFLICT (symbol) DO UPDATE SET
        price = ${q.price},
        change = ${q.change},
        change_pct = ${q.changePct},
        volume = ${q.volume},
        updated_at = datetime('now')
    `);
  }
}

main().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
