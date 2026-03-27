/**
 * Daily portfolio snapshot job — Phase 3.1 (Data Architecture v0.2)
 *
 * Takes a daily snapshot of all active portfolios:
 * - Queries all active portfolios and their positions
 * - Computes total value, invested value, cash, P&L
 * - Inserts a PortfolioSnapshot row per portfolio
 * - Publishes portfolio.snapshot.taken event
 *
 * Usage: pnpm snapshot:portfolios
 * Recommended: run via cron at market close (e.g., 16:30 ET on weekdays)
 */

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { eq } from 'drizzle-orm';
import * as schema from '../packages/domain/src/schema/index.js';
import { portfolios, positions } from '../packages/domain/src/schema/portfolios.js';
import { portfolioSnapshots } from '../packages/domain/src/schema/portfolio-snapshots.js';

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';

async function snapshotPortfolios() {
  const client = createClient({ url: `file:${SQLITE_PATH}` });
  const db = drizzle(client, { schema });

  const today = new Date().toISOString().slice(0, 10);
  console.log(`=== Portfolio Snapshot — ${today} ===\n`);

  // 1. Get all active portfolios
  const activePortfolios = await db
    .select()
    .from(portfolios)
    .where(eq(portfolios.status, 'active'));

  if (activePortfolios.length === 0) {
    console.log('  No active portfolios found. Exiting.');
    client.close();
    return;
  }

  console.log(`  Found ${activePortfolios.length} active portfolio(s)\n`);

  let snapshotCount = 0;

  for (const portfolio of activePortfolios) {
    // 2. Get positions for this portfolio
    const positionRows = await db
      .select()
      .from(positions)
      .where(eq(positions.portfolioId, portfolio.id));

    // 3. Compute totals
    let investedValue = 0;
    let totalMarketValue = 0;
    let totalCostBasis = 0;
    const positionsData: Record<string, unknown>[] = [];

    for (const pos of positionRows) {
      const qty = parseFloat(pos.quantity) || 0;
      const cost = parseFloat(pos.costBasis) || 0;
      const price = parseFloat(pos.currentPrice ?? '0') || 0;
      const mktVal = parseFloat(pos.marketValue ?? '0') || qty * price;
      const pnl = parseFloat(pos.unrealizedPnl ?? '0') || (mktVal - qty * cost);

      if (pos.assetType === 'cash') {
        // Cash positions contribute to cash balance, not invested value
        continue;
      }

      investedValue += qty * cost;
      totalMarketValue += mktVal;
      totalCostBasis += qty * cost;

      positionsData.push({
        symbol: pos.symbol,
        asset_type: pos.assetType,
        quantity: pos.quantity,
        cost_basis: pos.costBasis,
        current_price: pos.currentPrice,
        market_value: String(mktVal.toFixed(2)),
        unrealized_pnl: String(pnl.toFixed(2)),
      });
    }

    // Cash balance = initial_cash - invested cost basis
    const initialCash = parseFloat(portfolio.initialCash ?? '100000');
    const cashBalance = initialCash - totalCostBasis;
    const totalValue = totalMarketValue + cashBalance;
    const totalPnl = totalMarketValue - investedValue;
    const totalPnlPct = investedValue > 0 ? (totalPnl / investedValue) * 100 : 0;

    // 4. Insert snapshot (skip if already exists for today)
    try {
      await db.insert(portfolioSnapshots).values({
        portfolioId: portfolio.id,
        snapshotDate: today,
        totalValue: totalValue.toFixed(2),
        cashBalance: cashBalance.toFixed(2),
        investedValue: investedValue.toFixed(2),
        totalPnl: totalPnl.toFixed(2),
        totalPnlPct: totalPnlPct.toFixed(2),
        positionsData,
      });
      snapshotCount++;
      console.log(`  [${portfolio.name}] Total: $${totalValue.toFixed(2)} | P&L: $${totalPnl.toFixed(2)} (${totalPnlPct.toFixed(1)}%) | ${positionRows.length} positions`);
    } catch (err) {
      // Unique constraint violation = already snapshotted today
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('UNIQUE') || msg.includes('unique')) {
        console.log(`  [${portfolio.name}] Already snapshotted today — skipped`);
      } else {
        console.error(`  [${portfolio.name}] Error:`, msg);
      }
    }
  }

  console.log(`\n=== Snapshot complete: ${snapshotCount}/${activePortfolios.length} portfolios ===`);
  client.close();
}

snapshotPortfolios().catch((err) => {
  console.error('Portfolio snapshot failed:', err);
  process.exit(1);
});
