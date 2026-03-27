/**
 * S1: Portfolio State Sensor — Reads live portfolio data, computes drift,
 * concentration flags, P&L summary, and position changes.
 *
 * Pure assembly + computation layer. Outputs PortfolioStateSnapshot.
 * Zero business decisions — only observes and measures.
 */

import type { Container } from '../../container.js';
import type {
  PortfolioStateSnapshot,
  PositionDetail,
  PnlSummary,
  PositionChanges,
  DriftReport,
  DriftItem,
  TacticSummary,
} from '@intellinvest/domain';
import {
  PORTFOLIO_MIN_POSITION_WEIGHT_PCT,
  PORTFOLIO_SINGLE_STOCK_ALERT_PCT,
  PORTFOLIO_SECTOR_ALERT_PCT,
  PORTFOLIO_MIN_CASH_PCT,
  PORTFOLIO_DRIFT_THRESHOLD_PCT,
  PORTFOLIO_WEIGHT_CHANGE_THRESHOLD_PCT,
} from '@intellinvest/config';

// ── Public API ───────────────────────────────────────────

export async function sensePortfolioState(
  userId: string,
  strategyId: string,
  container: Container,
): Promise<PortfolioStateSnapshot> {
  const { portfolioRepo, portfolioSnapshotRepo } = container;

  // Find portfolio linked to this strategy (or first active)
  const portfolios = await portfolioRepo.findActiveByUserId(userId);
  const linked = portfolios.find(p => p.linkedStrategyId === strategyId)
    ?? portfolios[0];

  if (!linked) {
    return emptyPortfolioSnapshot();
  }

  // Fetch live positions and previous snapshot in parallel
  const [rawPositions, previousSnapshot] = await Promise.all([
    portfolioRepo.findAllPositions(linked.id),
    portfolioSnapshotRepo.getLatestSnapshot(linked.id),
  ]);

  const cashBalance = parseFloat(linked.initialCash ?? '0');
  const totalValue = rawPositions.reduce(
    (sum, p) => sum + parseFloat(p.marketValue ?? p.costBasis),
    cashBalance,
  );

  // Build position details
  const positions = buildPositionDetails(rawPositions, totalValue);

  // Sector weights
  const sectorWeights = computeSectorWeights(positions);

  // Cash percentage
  const cashPct = totalValue > 0 ? (cashBalance / totalValue) * 100 : 100;

  // Concentration flags
  const concentrationFlags = computeConcentrationFlags(positions, sectorWeights, cashPct);

  // P&L summary
  const pnlSummary = computePnlSummary(positions);

  // Position changes vs previous snapshot
  const positionChanges = computePositionChanges(positions, previousSnapshot);

  return {
    snapshot_id: previousSnapshot?.id ?? `live_${linked.id}`,
    snapshot_time: new Date().toISOString(),
    portfolio_id: linked.id,
    total_value: Math.round(totalValue),
    cash_balance: Math.round(cashBalance),
    cash_pct: round1(cashPct),
    positions,
    sector_weights: sectorWeights,
    concentration_flags: concentrationFlags,
    pnl_summary: pnlSummary,
    position_changes: positionChanges,
  };
}

/** Compute drift report by comparing portfolio weights against tactic target allocations. */
export function computeDrift(
  positions: PositionDetail[],
  tactics: TacticSummary[],
): DriftReport {
  const items: DriftItem[] = [];

  for (const tactic of tactics) {
    if (!tactic.target_allocation) continue;

    for (const [symbol, allocation] of Object.entries(tactic.target_allocation)) {
      const position = positions.find(p => p.symbol === symbol);
      const currentWeight = position?.weight_pct ?? 0;
      const targetWeight = allocation.target_pct;
      const driftPct = round1(currentWeight - targetWeight);

      items.push({
        symbol,
        tactic_id: tactic.tactic_id,
        target_weight_pct: targetWeight,
        current_weight_pct: round1(currentWeight),
        drift_pct: driftPct,
        actionable: Math.abs(driftPct) >= PORTFOLIO_DRIFT_THRESHOLD_PCT,
      });
    }
  }

  // RMS drift score
  const totalDriftScore = items.length > 0
    ? round1(Math.sqrt(items.reduce((sum, d) => sum + d.drift_pct ** 2, 0) / items.length))
    : 0;

  return {
    items,
    total_drift_score: totalDriftScore,
    has_actionable_drift: items.some(d => d.actionable),
  };
}

// ── Internal Helpers ─────────────────────────────────────

function buildPositionDetails(
  rawPositions: Array<{
    symbol: string;
    assetType: string;
    quantity: string;
    costBasis: string;
    marketValue: string | null;
    currentPrice: string | null;
    unrealizedPnl: string | null;
  }>,
  totalValue: number,
): PositionDetail[] {
  return rawPositions
    .map(p => {
      const mv = parseFloat(p.marketValue ?? p.costBasis);
      const costBasis = parseFloat(p.costBasis);
      const weightPct = totalValue > 0 ? (mv / totalValue) * 100 : 0;
      const unrealizedPnlPct = costBasis > 0 ? ((mv - costBasis) / costBasis) * 100 : 0;

      return {
        symbol: p.symbol,
        asset_type: p.assetType,
        quantity: parseFloat(p.quantity),
        cost_basis: costBasis,
        market_value: mv,
        weight_pct: round1(weightPct),
        unrealized_pnl_pct: round1(unrealizedPnlPct),
      };
    })
    .filter(p => p.weight_pct >= PORTFOLIO_MIN_POSITION_WEIGHT_PCT);
}

function computeSectorWeights(positions: PositionDetail[]): Record<string, number> {
  const weights: Record<string, number> = {};
  for (const pos of positions) {
    const sector = pos.asset_type ?? 'other';
    weights[sector] = (weights[sector] ?? 0) + pos.weight_pct;
  }
  return weights;
}

export function computeConcentrationFlags(
  positions: PositionDetail[],
  sectorWeights: Record<string, number>,
  cashPct: number,
): string[] {
  const flags: string[] = [];

  for (const p of positions) {
    if (p.weight_pct > PORTFOLIO_SINGLE_STOCK_ALERT_PCT) {
      flags.push(`single_stock_${p.symbol}_over_${PORTFOLIO_SINGLE_STOCK_ALERT_PCT}pct`);
    }
  }

  for (const [sector, weight] of Object.entries(sectorWeights)) {
    if (weight > PORTFOLIO_SECTOR_ALERT_PCT) {
      flags.push(`${sector}_exceeds_upper_band_${PORTFOLIO_SECTOR_ALERT_PCT}pct`);
    }
  }

  if (cashPct < PORTFOLIO_MIN_CASH_PCT) {
    flags.push(`cash_below_min_${PORTFOLIO_MIN_CASH_PCT}pct`);
  }

  return flags;
}

function computePnlSummary(positions: PositionDetail[]): PnlSummary {
  if (positions.length === 0) {
    return { total_unrealized_pnl: 0, total_unrealized_pnl_pct: 0 };
  }

  let totalCost = 0;
  let totalMv = 0;
  let best: { symbol: string; pnl_pct: number } | undefined;
  let worst: { symbol: string; pnl_pct: number } | undefined;

  for (const p of positions) {
    totalCost += p.cost_basis;
    totalMv += p.market_value;

    if (!best || p.unrealized_pnl_pct > best.pnl_pct) {
      best = { symbol: p.symbol, pnl_pct: p.unrealized_pnl_pct };
    }
    if (!worst || p.unrealized_pnl_pct < worst.pnl_pct) {
      worst = { symbol: p.symbol, pnl_pct: p.unrealized_pnl_pct };
    }
  }

  const totalPnl = totalMv - totalCost;
  const totalPnlPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0;

  return {
    total_unrealized_pnl: Math.round(totalPnl),
    total_unrealized_pnl_pct: round1(totalPnlPct),
    best_performer: best,
    worst_performer: worst,
  };
}

function computePositionChanges(
  current: PositionDetail[],
  previousSnapshot: { positionsData?: Record<string, unknown>[] } | null,
): PositionChanges {
  if (!previousSnapshot?.positionsData) {
    return { added: [], removed: [], weight_changed: [], has_changes: false };
  }

  const prevPositions = previousSnapshot.positionsData as Array<{ symbol?: string; weight_pct?: number }>;
  const prevMap = new Map(
    prevPositions
      .filter(p => p.symbol)
      .map(p => [p.symbol!, p.weight_pct ?? 0]),
  );
  const currMap = new Map(current.map(p => [p.symbol, p.weight_pct]));

  const added: string[] = [];
  const removed: string[] = [];
  const weightChanged: PositionChanges['weight_changed'] = [];

  // Added: in current but not in previous
  for (const symbol of currMap.keys()) {
    if (!prevMap.has(symbol)) added.push(symbol);
  }

  // Removed: in previous but not in current
  for (const symbol of prevMap.keys()) {
    if (!currMap.has(symbol)) removed.push(symbol);
  }

  // Weight changed: in both but delta > threshold
  for (const [symbol, currWeight] of currMap) {
    const prevWeight = prevMap.get(symbol);
    if (prevWeight !== undefined) {
      const delta = currWeight - prevWeight;
      if (Math.abs(delta) >= PORTFOLIO_WEIGHT_CHANGE_THRESHOLD_PCT) {
        weightChanged.push({
          symbol,
          previous_weight_pct: round1(prevWeight),
          current_weight_pct: round1(currWeight),
          delta_pct: round1(delta),
        });
      }
    }
  }

  return {
    added,
    removed,
    weight_changed: weightChanged,
    has_changes: added.length > 0 || removed.length > 0 || weightChanged.length > 0,
  };
}

function emptyPortfolioSnapshot(): PortfolioStateSnapshot {
  return {
    snapshot_id: 'no_portfolio',
    snapshot_time: new Date().toISOString(),
    portfolio_id: '',
    total_value: 0,
    cash_balance: 0,
    cash_pct: 100,
    positions: [],
    sector_weights: {},
    concentration_flags: [],
    pnl_summary: { total_unrealized_pnl: 0, total_unrealized_pnl_pct: 0 },
    position_changes: { added: [], removed: [], weight_changed: [], has_changes: false },
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
