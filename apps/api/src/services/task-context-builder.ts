/**
 * Task Context Builder (M1) — Assembles TaskDecompositionInput from live data.
 *
 * Pure assembly layer: reads from repositories, normalizes into the
 * contract-compliant input schema for the LLM Decomposition Engine (M3).
 *
 * Design: zero business logic here — just data shaping and pruning.
 * Token optimization: only positions with weight_pct > 1%, signals with relevance > 0.5.
 */

import type { Container } from '../container.js';
import type {
  TaskDecompositionInput,
  PortfolioSummary,
  PositionSummary,
  MarketSummary,
  ConstraintSummary,
  OpenTaskSummary,
  ExecutionIntentSummary,
  TacticSummary,
  DecompositionContext,
  GenerationTrigger,
  VolatilityRegime,
} from '@intellinvest/domain';
import {
  DECOMPOSITION_MAX_DEPTH,
} from '@intellinvest/config';

// ── Public API ───────────────────────────────────────────

export interface ContextBuilderInput {
  userId: string;
  generationRunId: string;
  trigger: GenerationTrigger;
  tacticId: string;
  /** Strategy version for this tactic */
  strategyId: string;
  /** Optional: for recursive decomposition */
  parentCandidateId?: string;
  currentDepth?: number;
}

export async function buildDecompositionInput(
  input: ContextBuilderInput,
  container: Container,
): Promise<TaskDecompositionInput> {
  const [
    tacticSummary,
    goalAndStrategy,
    portfolioSummary,
    marketSummary,
    constraintSummary,
    openTasks,
    executionIntents,
  ] = await Promise.all([
    buildTacticSummary(input.tacticId, container),
    buildGoalAndStrategySummary(input.userId, input.strategyId, container),
    buildPortfolioSummary(input.userId, input.strategyId, container),
    buildMarketSummary(container),
    buildConstraintSummary(input.strategyId, input.userId, container),
    buildOpenTasksSummary(input.userId, container),
    buildExecutionIntentsSummary(input.userId, container),
  ]);

  const decompositionContext: DecompositionContext = {
    parent_candidate_id: input.parentCandidateId ?? null,
    current_depth: input.currentDepth ?? 0,
    max_depth: DECOMPOSITION_MAX_DEPTH,
    expansion_reason: input.parentCandidateId
      ? 'recursive_decomposition'
      : 'initial_decomposition',
  };

  return {
    generation_run_id: input.generationRunId,
    user_id: input.userId,
    generation_trigger: input.trigger,
    generation_time: new Date().toISOString(),
    goal_summary: goalAndStrategy.goalSummary,
    strategy_summary: goalAndStrategy.strategySummary,
    active_tactic: tacticSummary,
    portfolio_summary: portfolioSummary,
    market_summary: marketSummary,
    constraint_summary: constraintSummary,
    open_tasks: openTasks,
    recent_execution_intents: executionIntents,
    decomposition_context: decompositionContext,
  };
}

// ── Tactic Summary ───────────────────────────────────────

async function buildTacticSummary(
  tacticId: string,
  container: Container,
): Promise<TacticSummary> {
  const { tacticRepo } = container;
  const tactic = await tacticRepo.findById(tacticId);
  if (!tactic) {
    return {
      tactic_id: tacticId,
      tactic_type: 'unknown',
      description: 'Tactic not found',
    };
  }

  const params = tactic.parameters as Record<string, unknown> | null;
  return {
    tactic_id: tactic.id,
    tactic_type: tactic.actionType,
    description: tactic.description,
    parameters: params ?? undefined,
  };
}

// ── Goal & Strategy Summary ──────────────────────────────

async function buildGoalAndStrategySummary(
  userId: string,
  strategyId: string,
  container: Container,
): Promise<{ goalSummary?: string; strategySummary?: string }> {
  const { strategyRepo, goalRepo } = container;

  const strategies = await strategyRepo.findActiveByUserId(userId).catch(() => []);
  const strategy = strategies.find(s => s.id === strategyId);
  if (!strategy) return {};

  const versions = await strategyRepo.findVersionsByStrategyId(strategyId);
  const latestVersion = versions.sort((a, b) => b.version - a.version)[0];

  let goalSummary: string | undefined;
  if (strategy.goalId) {
    const goal = await goalRepo.findById(strategy.goalId);
    if (goal) {
      goalSummary = [
        goal.title,
        goal.description,
        goal.targetAmount ? `Target: ${goal.targetAmount}` : null,
        goal.targetDate ? `By: ${goal.targetDate}` : null,
      ].filter(Boolean).join('. ');
    }
  }

  const strategySummary = latestVersion
    ? `${strategy.name}: ${latestVersion.methodology}`
    : strategy.name;

  return { goalSummary, strategySummary };
}

// ── Portfolio Summary ────────────────────────────────────

async function buildPortfolioSummary(
  userId: string,
  strategyId: string,
  container: Container,
): Promise<PortfolioSummary> {
  const { portfolioRepo, portfolioSnapshotRepo } = container;

  // Find the portfolio linked to this strategy, or the first active portfolio
  const portfolios = await portfolioRepo.findActiveByUserId(userId);
  const linkedPortfolio = portfolios.find(p => p.linkedStrategyId === strategyId)
    ?? portfolios[0];

  if (!linkedPortfolio) {
    return {
      snapshot_id: 'no_portfolio',
      snapshot_time: new Date().toISOString(),
      total_value: 0,
      cash_pct: 100,
      positions: [],
    };
  }

  // Try to get latest snapshot for richer data
  const snapshot = await portfolioSnapshotRepo.getLatestSnapshot(linkedPortfolio.id);

  // Get live positions
  const rawPositions = await portfolioRepo.findAllPositions(linkedPortfolio.id);
  const totalValue = rawPositions.reduce(
    (sum, p) => sum + parseFloat(p.marketValue ?? p.costBasis),
    parseFloat(linkedPortfolio.initialCash ?? '0'),
  );

  const positions: PositionSummary[] = rawPositions
    .map(p => {
      const mv = parseFloat(p.marketValue ?? p.costBasis);
      const weightPct = totalValue > 0 ? (mv / totalValue) * 100 : 0;
      const costBasis = parseFloat(p.costBasis);
      const unrealizedPnlPct = costBasis > 0 ? ((mv - costBasis) / costBasis) * 100 : 0;

      return {
        symbol: p.symbol,
        sector: p.assetType,
        weight_pct: Math.round(weightPct * 10) / 10,
        unrealized_pnl_pct: Math.round(unrealizedPnlPct * 10) / 10,
      };
    })
    // Token optimization: drop positions < 1% weight
    .filter(p => p.weight_pct >= 1);

  // Compute sector weights
  const sectorWeights: Record<string, number> = {};
  for (const pos of positions) {
    const sector = pos.sector ?? 'other';
    sectorWeights[sector] = (sectorWeights[sector] ?? 0) + pos.weight_pct;
  }

  // Compute cash percentage
  const cashValue = parseFloat(linkedPortfolio.initialCash ?? '0');
  const cashPct = totalValue > 0 ? (cashValue / totalValue) * 100 : 100;

  return {
    snapshot_id: snapshot?.id ?? `live_${linkedPortfolio.id}`,
    snapshot_time: snapshot?.createdAt ?? new Date().toISOString(),
    total_value: Math.round(totalValue),
    cash_pct: Math.round(cashPct * 10) / 10,
    positions,
    sector_weights: sectorWeights,
    concentration_flags: computeConcentrationFlags(positions, sectorWeights, cashPct),
  };
}

function computeConcentrationFlags(
  positions: PositionSummary[],
  sectorWeights: Record<string, number>,
  cashPct: number,
): string[] {
  const flags: string[] = [];

  // Single stock over 15%
  for (const p of positions) {
    if (p.weight_pct > 15) {
      flags.push(`single_stock_${p.symbol}_over_15pct`);
    }
  }

  // Sector over 35%
  for (const [sector, weight] of Object.entries(sectorWeights)) {
    if (weight > 35) {
      flags.push(`${sector}_exceeds_upper_band_35pct`);
    }
  }

  // Cash below 5%
  if (cashPct < 5) {
    flags.push('cash_below_min_5pct');
  }

  return flags;
}

// ── Market Summary ───────────────────────────────────────

async function buildMarketSummary(
  container: Container,
): Promise<MarketSummary> {
  const { marketRepo } = container;

  const snapshot = await marketRepo.getLatestSnapshot();
  if (!snapshot) {
    return {
      snapshot_id: 'no_market_data',
      snapshot_time: new Date().toISOString(),
    };
  }

  // Map legacy volatility regime to contract enum
  const regimeMap: Record<string, VolatilityRegime> = {
    low: 'low_vol',
    normal: 'normal',
    high: 'high_vol',
    extreme: 'crisis',
    // New values pass through directly
    low_vol: 'low_vol',
    elevated_vol: 'elevated_vol',
    high_vol: 'high_vol',
    crisis: 'crisis',
  };

  // Get recent news (limit for token optimization)
  const recentNews = await marketRepo.findNews(5);
  const newsDigest = recentNews.map(n => ({
    headline: n.title,
    related_assets: n.symbols ?? [],
    sentiment: n.sentiment as 'positive' | 'neutral' | 'negative',
    published_at: n.publishedAt,
  }));

  return {
    snapshot_id: snapshot.id,
    snapshot_time: `${snapshot.snapshotDate}T${snapshot.snapshotTime}`,
    regime: regimeMap[snapshot.volatilityRegime] ?? 'normal',
    key_indices: snapshot.indices as Record<string, { value: number; change_1d_pct: number; change_5d_pct?: number }>,
    recent_news_digest: newsDigest,
  };
}

// ── Constraint Summary ───────────────────────────────────

async function buildConstraintSummary(
  strategyId: string,
  userId: string,
  container: Container,
): Promise<ConstraintSummary> {
  const { strategyRepo, portfolioRepo, portfolioSnapshotRepo } = container;

  // Get strategy constraints from latest version
  const versions = await strategyRepo.findVersionsByStrategyId(strategyId);
  const latestVersion = versions.sort((a, b) => b.version - a.version)[0];
  const constraints = (latestVersion?.constraints ?? {}) as Record<string, unknown>;
  const riskParams = (latestVersion?.riskParameters ?? {}) as Record<string, unknown>;

  // Extract constraint values with sensible defaults
  const riskTolerance = (riskParams.risk_tolerance ?? riskParams.riskTolerance ?? 'moderate') as string;
  const maxSinglePositionPct = parseFloat(String(constraints.max_single_position_pct ?? 15));
  const maxSectorConcentrationPct = parseFloat(String(constraints.max_sector_concentration_pct ?? 35));
  const minCashPct = parseFloat(String(constraints.min_cash_pct ?? 5));
  const restrictedAssets = (constraints.restricted_assets ?? []) as string[];

  // Pre-compute triggered constraints against live portfolio
  const triggeredConstraints: string[] = [];
  const portfolios = await portfolioRepo.findActiveByUserId(userId);
  const linked = portfolios.find(p => p.linkedStrategyId === strategyId) ?? portfolios[0];

  if (linked) {
    const rawPositions = await portfolioRepo.findAllPositions(linked.id);
    const totalValue = rawPositions.reduce(
      (sum, p) => sum + parseFloat(p.marketValue ?? p.costBasis),
      parseFloat(linked.initialCash ?? '0'),
    );

    if (totalValue > 0) {
      // Check single position limits
      for (const pos of rawPositions) {
        const mv = parseFloat(pos.marketValue ?? pos.costBasis);
        const weightPct = (mv / totalValue) * 100;
        if (weightPct > maxSinglePositionPct) {
          triggeredConstraints.push(`single_position_${pos.symbol}_over_${maxSinglePositionPct}pct`);
        }
      }

      // Check sector concentration
      const sectorWeights: Record<string, number> = {};
      for (const pos of rawPositions) {
        const sector = pos.assetType;
        const mv = parseFloat(pos.marketValue ?? pos.costBasis);
        sectorWeights[sector] = (sectorWeights[sector] ?? 0) + (mv / totalValue) * 100;
      }
      for (const [sector, weight] of Object.entries(sectorWeights)) {
        if (weight > maxSectorConcentrationPct) {
          triggeredConstraints.push(`sector_${sector}_over_${maxSectorConcentrationPct}pct`);
        }
      }

      // Check cash minimum
      const cashPct = (parseFloat(linked.initialCash ?? '0') / totalValue) * 100;
      if (cashPct < minCashPct) {
        triggeredConstraints.push(`cash_below_${minCashPct}pct`);
      }
    }
  }

  return {
    risk_tolerance: riskTolerance as 'conservative' | 'moderate' | 'aggressive',
    max_single_position_pct: maxSinglePositionPct,
    max_sector_concentration_pct: maxSectorConcentrationPct,
    min_cash_pct: minCashPct,
    restricted_assets: restrictedAssets,
    active_constraints_triggered: triggeredConstraints,
  };
}

// ── Open Tasks Summary ───────────────────────────────────

async function buildOpenTasksSummary(
  userId: string,
  container: Container,
): Promise<OpenTaskSummary[]> {
  const { dailyTaskRepo } = container;

  const today = new Date().toISOString().slice(0, 10);
  const endDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const tasks = await dailyTaskRepo.findByDateRangeAndUser(userId, today, endDate, 20, 0);

  return tasks
    .filter(t => t.dailyTask.status === 'pending' || t.dailyTask.status === 'in_progress')
    .map(t => ({
      task_id: t.task.id,
      task_type: t.task.actionType ?? 'monitor',
      title: t.task.title,
      target_assets: t.task.targetAsset ? [t.task.targetAsset] : [],
      status: t.dailyTask.status,
      created_at: t.task.createdAt,
    }));
}

// ── Execution Intents Summary ────────────────────────────

async function buildExecutionIntentsSummary(
  userId: string,
  container: Container,
): Promise<ExecutionIntentSummary[]> {
  const { executionRepo } = container;

  const pending = await executionRepo.findPendingByUserId(userId, 10);

  return pending.map(ei => ({
    intent_id: ei.id,
    action: ei.intentType,
    symbol: ei.symbol,
    status: ei.status,
  }));
}
