/**
 * Kaggle Stock Data Importer
 *
 * Imports S&P 500 company profiles + OHLCV historical data from Kaggle datasets
 * into the IntelliInvest database (company_profiles + ohlcv_bars tables).
 *
 * Data sources:
 * - andrewmvd/sp-500-stocks  -> sp500_companies.csv + sp500_stocks.csv
 * - dgawlik/nyse             -> securities.csv + prices.csv (supplementary)
 *
 * Usage: pnpm seed:kaggle
 */

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';
import * as schema from '../schema/index.js';
import { companyProfiles } from '../schema/company-profiles.js';
import { ohlcvBars } from '../schema/ohlcv.js';
import { stockQuotes } from '../schema/market.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';
const DATA_ROOT = resolve(process.cwd(), 'data/kaggle');

// ── CSV Parser (no external deps) ──────────────────────────────

function parseCSV(content: string): Array<Record<string, string>> {
  const lines = content.split('\n').filter((l) => l.trim());
  if (lines.length < 2) return [];

  // Handle quoted CSV headers
  const headers = parseCSVLine(lines[0]!);
  const rows: Array<Record<string, string>> = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]!);
    const row: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      row[headers[j]!] = values[j] ?? '';
    }
    rows.push(row);
  }
  return rows;
}

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i]!;
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

// ── Sector Mapping (GICS -> IntelliInvest standard) ────────────

const SECTOR_MAP: Record<string, string> = {
  'Technology': 'Technology',
  'Information Technology': 'Technology',
  'Consumer Electronics': 'Technology',
  'Semiconductors': 'Technology',
  'Software—Infrastructure': 'Technology',
  'Software—Application': 'Technology',
  'Health Care': 'Healthcare',
  'Healthcare': 'Healthcare',
  'Financials': 'Financials',
  'Financial Services': 'Financials',
  'Consumer Discretionary': 'Consumer Discretionary',
  'Consumer Cyclical': 'Consumer Discretionary',
  'Industrials': 'Industrials',
  'Communication Services': 'Communication Services',
  'Telecommunications Services': 'Communication Services',
  'Utilities': 'Utilities',
  'Real Estate': 'Real Estate',
  'Energy': 'Energy',
  'Consumer Staples': 'Consumer Staples',
  'Consumer Defensive': 'Consumer Staples',
  'Materials': 'Materials',
  'Basic Materials': 'Materials',
};

function normalizeSector(raw: string): string {
  return SECTOR_MAP[raw] ?? raw;
}

// ── Main Import ────────────────────────────────────────────────

async function seedKaggle() {
  const client = createClient({ url: `file:${SQLITE_PATH}` });
  const db = drizzle(client, { schema });

  console.log('=== IntelliInvest Kaggle Data Import ===\n');
  console.log(`  Database: ${SQLITE_PATH}`);
  console.log(`  Data root: ${DATA_ROOT}\n`);

  // ── Phase 1: Company Profiles (S&P 500) ──────────────────────

  console.log('[Phase 1] Importing S&P 500 company profiles...');
  const companiesCSV = readFileSync(
    resolve(DATA_ROOT, 'sp500/sp500_companies.csv'),
    'utf-8',
  );
  const companies = parseCSV(companiesCSV);

  let profileCount = 0;
  for (const c of companies) {
    const symbol = c['Symbol'];
    if (!symbol) continue;

    const marketCap = c['Marketcap'];
    const marketCapStr = marketCap
      ? formatMarketCap(Number(marketCap))
      : undefined;

    await db
      .insert(companyProfiles)
      .values({
        symbol,
        name: c['Longname'] || c['Shortname'] || symbol,
        sector: normalizeSector(c['Sector'] || ''),
        industry: c['Industry'] || undefined,
        marketCap: marketCapStr,
        description: truncate(c['Longbusinesssummary'] || '', 500),
        exchange: mapExchange(c['Exchange'] || ''),
        country: c['Country'] || 'United States',
        employees: c['Fulltimeemployees']
          ? parseInt(c['Fulltimeemployees'], 10) || undefined
          : undefined,
        source: 'kaggle:sp500',
      })
      .onConflictDoUpdate({
        target: companyProfiles.symbol,
        set: {
          name: c['Longname'] || c['Shortname'] || symbol,
          sector: normalizeSector(c['Sector'] || ''),
          industry: c['Industry'] || undefined,
          marketCap: marketCapStr,
          description: truncate(c['Longbusinesssummary'] || '', 500),
          exchange: mapExchange(c['Exchange'] || ''),
          country: c['Country'] || 'United States',
          source: 'kaggle:sp500',
          updatedAt: new Date().toISOString(),
        },
      });
    profileCount++;
  }
  console.log(`  -> ${profileCount} company profiles imported\n`);

  // ── Phase 1b: Supplement with NYSE securities ────────────────

  console.log('[Phase 1b] Supplementing with NYSE securities data...');
  const nyseSecCSV = readFileSync(
    resolve(DATA_ROOT, 'nyse/securities.csv'),
    'utf-8',
  );
  const nyseSecurities = parseCSV(nyseSecCSV);

  let supplementCount = 0;
  for (const s of nyseSecurities) {
    const symbol = s['Ticker symbol'];
    if (!symbol) continue;

    // Only insert if not already present from SP500
    await db
      .insert(companyProfiles)
      .values({
        symbol,
        name: s['Security'] || symbol,
        sector: normalizeSector(s['GICS Sector'] || ''),
        industry: s['GICS Sub Industry'] || undefined,
        exchange: 'NYSE',
        country: 'United States',
        source: 'kaggle:nyse',
      })
      .onConflictDoNothing();
    supplementCount++;
  }
  console.log(`  -> ${supplementCount} NYSE securities processed (new only)\n`);

  // ── Phase 2: OHLCV Historical Data (S&P 500) ────────────────

  console.log('[Phase 2] Importing S&P 500 OHLCV data...');
  console.log('  Reading sp500_stocks.csv (this may take a moment)...');

  const stocksCSV = readFileSync(
    resolve(DATA_ROOT, 'sp500/sp500_stocks.csv'),
    'utf-8',
  );
  const stockLines = stocksCSV.split('\n');
  const stockHeaders = parseCSVLine(stockLines[0]!);
  // Headers: Date,Symbol,Adj Close,Close,High,Low,Open,Volume

  const dateIdx = stockHeaders.indexOf('Date');
  const symIdx = stockHeaders.indexOf('Symbol');
  const adjCloseIdx = stockHeaders.indexOf('Adj Close');
  const closeIdx = stockHeaders.indexOf('Close');
  const highIdx = stockHeaders.indexOf('High');
  const lowIdx = stockHeaders.indexOf('Low');
  const openIdx = stockHeaders.indexOf('Open');
  const volIdx = stockHeaders.indexOf('Volume');

  // We'll import only data from 2020 onwards to keep DB manageable
  const MIN_DATE = '2020-01-01';
  let ohlcvCount = 0;
  let skippedCount = 0;
  const BATCH_SIZE = 500;
  let batch: Array<{
    symbol: string;
    barDate: string;
    timeframe: 'daily';
    open: string;
    high: string;
    low: string;
    close: string;
    volume: number | undefined;
    adjClose: string | undefined;
    source: string;
  }> = [];

  console.log(`  Filtering from ${MIN_DATE} onwards...`);

  for (let i = 1; i < stockLines.length; i++) {
    const line = stockLines[i]!.trim();
    if (!line) continue;

    const vals = parseCSVLine(line);
    const date = vals[dateIdx!];
    const symbol = vals[symIdx!];
    const open = vals[openIdx!];
    const high = vals[highIdx!];
    const low = vals[lowIdx!];
    const close = vals[closeIdx!];

    // Skip rows before 2020 or with missing data
    if (!date || !symbol || date < MIN_DATE) {
      skippedCount++;
      continue;
    }

    // Skip rows with empty OHLC
    if (!open || !high || !low || !close) {
      skippedCount++;
      continue;
    }

    const volume = vals[volIdx!]
      ? Math.round(parseFloat(vals[volIdx!]!))
      : undefined;
    const adjClose = vals[adjCloseIdx!] || undefined;

    batch.push({
      symbol,
      barDate: date,
      timeframe: 'daily' as const,
      open,
      high,
      low,
      close,
      volume: volume && !isNaN(volume) ? volume : undefined,
      adjClose,
      source: 'kaggle:sp500',
    });

    if (batch.length >= BATCH_SIZE) {
      await insertBatch(db, batch);
      ohlcvCount += batch.length;
      if (ohlcvCount % 50000 === 0) {
        console.log(`  ... ${ohlcvCount.toLocaleString()} bars imported`);
      }
      batch = [];
    }
  }

  // Flush remaining
  if (batch.length > 0) {
    await insertBatch(db, batch);
    ohlcvCount += batch.length;
  }

  console.log(
    `  -> ${ohlcvCount.toLocaleString()} OHLCV bars imported (${skippedCount.toLocaleString()} pre-2020 or empty rows skipped)\n`,
  );

  // ── Phase 2b: Supplement with NYSE prices ────────────────────

  console.log('[Phase 2b] Importing NYSE historical prices...');
  const nysePricesCSV = readFileSync(
    resolve(DATA_ROOT, 'nyse/prices.csv'),
    'utf-8',
  );
  const nyseLines = nysePricesCSV.split('\n');
  const nyseHeaders = parseCSVLine(nyseLines[0]!);
  // Headers: date,symbol,open,close,low,high,volume

  const nDateIdx = nyseHeaders.indexOf('date');
  const nSymIdx = nyseHeaders.indexOf('symbol');
  const nOpenIdx = nyseHeaders.indexOf('open');
  const nCloseIdx = nyseHeaders.indexOf('close');
  const nLowIdx = nyseHeaders.indexOf('low');
  const nHighIdx = nyseHeaders.indexOf('high');
  const nVolIdx = nyseHeaders.indexOf('volume');

  let nyseOhlcvCount = 0;
  batch = [];

  for (let i = 1; i < nyseLines.length; i++) {
    const line = nyseLines[i]!.trim();
    if (!line) continue;

    const vals = parseCSVLine(line);
    const rawDate = vals[nDateIdx!] || '';
    const date = rawDate.slice(0, 10); // "2016-01-05 00:00:00" -> "2016-01-05"
    const symbol = vals[nSymIdx!];
    const open = vals[nOpenIdx!];
    const close = vals[nCloseIdx!];
    const low = vals[nLowIdx!];
    const high = vals[nHighIdx!];

    if (!date || !symbol || !open || !close || !low || !high) continue;

    const volume = vals[nVolIdx!]
      ? Math.round(parseFloat(vals[nVolIdx!]!))
      : undefined;

    batch.push({
      symbol,
      barDate: date,
      timeframe: 'daily' as const,
      open,
      high,
      low,
      close,
      volume: volume && !isNaN(volume) ? volume : undefined,
      adjClose: undefined,
      source: 'kaggle:nyse',
    });

    if (batch.length >= BATCH_SIZE) {
      await insertBatch(db, batch);
      nyseOhlcvCount += batch.length;
      if (nyseOhlcvCount % 50000 === 0) {
        console.log(`  ... ${nyseOhlcvCount.toLocaleString()} NYSE bars imported`);
      }
      batch = [];
    }
  }

  if (batch.length > 0) {
    await insertBatch(db, batch);
    nyseOhlcvCount += batch.length;
  }

  console.log(
    `  -> ${nyseOhlcvCount.toLocaleString()} NYSE OHLCV bars imported\n`,
  );

  // ── Phase 3: Update Stock Quotes with latest prices ──────────

  console.log('[Phase 3] Updating stock_quotes with latest OHLCV data...');

  const latestBars = await db.all(sql`
    SELECT symbol, bar_date, open, high, low, close, volume, adj_close
    FROM ohlcv_bars
    WHERE (symbol, bar_date) IN (
      SELECT symbol, MAX(bar_date)
      FROM ohlcv_bars
      WHERE timeframe = 'daily'
      GROUP BY symbol
    )
    AND timeframe = 'daily'
  `);

  let quoteCount = 0;
  for (const bar of latestBars as Array<{
    symbol: string;
    bar_date: string;
    open: string;
    high: string;
    low: string;
    close: string;
    volume: number | null;
    adj_close: string | null;
  }>) {
    const price = bar.close;
    const openPrice = parseFloat(bar.open);
    const closePrice = parseFloat(bar.close);
    const change = (closePrice - openPrice).toFixed(2);
    const changePct =
      openPrice > 0
        ? (((closePrice - openPrice) / openPrice) * 100).toFixed(2)
        : '0';

    await db
      .insert(stockQuotes)
      .values({
        symbol: bar.symbol,
        price,
        change,
        changePct,
        volume: bar.volume ?? undefined,
        dayHigh: bar.high,
        dayLow: bar.low,
      })
      .onConflictDoUpdate({
        target: stockQuotes.symbol,
        set: {
          price,
          change,
          changePct,
          volume: bar.volume ?? undefined,
          dayHigh: bar.high,
          dayLow: bar.low,
        },
      });
    quoteCount++;
  }
  console.log(`  -> ${quoteCount} stock quotes updated\n`);

  // ── Phase 4: Print Summary ───────────────────────────────────

  const [profileTotal] = await db.all(
    sql`SELECT COUNT(*) as cnt FROM company_profiles`,
  );
  const [ohlcvTotal] = await db.all(
    sql`SELECT COUNT(*) as cnt FROM ohlcv_bars`,
  );
  const [quoteTotal] = await db.all(
    sql`SELECT COUNT(*) as cnt FROM stock_quotes`,
  );
  const [symbolCount] = await db.all(
    sql`SELECT COUNT(DISTINCT symbol) as cnt FROM ohlcv_bars`,
  );
  const [dateRange] = await db.all(
    sql`SELECT MIN(bar_date) as min_date, MAX(bar_date) as max_date FROM ohlcv_bars`,
  );

  console.log('=== Import Summary ===');
  console.log(
    `  Company profiles: ${(profileTotal as { cnt: number }).cnt}`,
  );
  console.log(
    `  OHLCV bars total: ${(ohlcvTotal as { cnt: number }).cnt.toLocaleString()}`,
  );
  console.log(
    `  Unique symbols w/ OHLCV: ${(symbolCount as { cnt: number }).cnt}`,
  );
  console.log(
    `  Date range: ${(dateRange as { min_date: string; max_date: string }).min_date} ~ ${(dateRange as { min_date: string; max_date: string }).max_date}`,
  );
  console.log(
    `  Stock quotes: ${(quoteTotal as { cnt: number }).cnt}`,
  );
  console.log('\n=== Kaggle import complete ===\n');

  client.close();
}

// ── Helpers ────────────────────────────────────────────────────

async function insertBatch(
  db: ReturnType<typeof drizzle>,
  batch: Array<{
    symbol: string;
    barDate: string;
    timeframe: 'daily';
    open: string;
    high: string;
    low: string;
    close: string;
    volume: number | undefined;
    adjClose: string | undefined;
    source: string;
  }>,
) {
  // Use raw SQL for fast batch insert with ON CONFLICT
  for (const bar of batch) {
    await db
      .insert(ohlcvBars)
      .values(bar)
      .onConflictDoUpdate({
        target: [ohlcvBars.symbol, ohlcvBars.barDate, ohlcvBars.timeframe],
        set: {
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          volume: bar.volume,
          adjClose: bar.adjClose,
          source: bar.source,
        },
      });
  }
}

function formatMarketCap(value: number): string {
  if (value >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(0)}M`;
  return String(value);
}

function mapExchange(raw: string): string {
  const map: Record<string, string> = {
    NMS: 'NASDAQ',
    NGM: 'NASDAQ',
    NYQ: 'NYSE',
    PCX: 'NYSE ARCA',
    BTS: 'CBOE',
  };
  return map[raw] ?? raw;
}

function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 3) + '...';
}

seedKaggle().catch((err) => {
  console.error('Kaggle import failed:', err);
  process.exit(1);
});
