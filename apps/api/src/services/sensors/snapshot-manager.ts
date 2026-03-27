/**
 * S5: Snapshot Manager — Assembles S1 + S2 + S3 into a frozen
 * TaskGenerationContext, computes derived fields (drift, constraints),
 * and provides the single entry point for context creation.
 *
 * The returned context is Object.freeze()'d — downstream modules
 * (M2, M3, M4, M5) read it but never mutate it.
 */

import type { Container } from '../../container.js';
import type {
  TaskGenerationContext,
  ConstraintEvaluation,
  ConstraintViolationItem,
  GenerationTrigger,
} from '@intellinvest/domain';
import { createId } from '@intellinvest/domain';
import {
  PORTFOLIO_SINGLE_STOCK_ALERT_PCT,
  PORTFOLIO_SECTOR_ALERT_PCT,
  PORTFOLIO_MIN_CASH_PCT,
} from '@intellinvest/config';

import { sensePortfolioState, computeDrift } from './portfolio-sensor.js';
import { senseMarketEnvironment } from './market-sensor.js';
import { senseUserContext } from './user-context-sensor.js';

// ── Public API ───────────────────────────────────────────

export interface SnapshotManagerInput {
  userId: string;
  strategyId: string;
  generationRunId: string;
  trigger: GenerationTrigger;
}

/**
 * Build an immutable TaskGenerationContext by orchestrating S1, S2, S3
 * in parallel, then computing derived fields (drift + constraints).
 */
export async function buildTaskGenerationContext(
  input: SnapshotManagerInput,
  container: Container,
): Promise<TaskGenerationContext> {
  const { userId, strategyId, generationRunId, trigger } = input;

  // S1, S2, S3 run in parallel — no dependencies between them
  const [portfolio, userContext] = await Promise.all([
    sensePortfolioState(userId, strategyId, container),
    senseUserContext(userId, strategyId, container),
  ]);

  // S2 needs held symbols from S1 for relevance filtering
  const heldSymbols = portfolio.positions.map(p => p.symbol);
  const market = await senseMarketEnvironment(heldSymbols, container);

  // Data freshness SLA check — warn if context is built on stale data
  if (market.data_freshness) {
    const { status, summary } = market.data_freshness;
    if (status === 'stale' || status === 'expired') {
      console.warn(
        `[snapshot-manager] Building context with ${status} market data (run=${generationRunId}): ${summary}`,
      );
    }
  }

  // Derived: drift report (S1 positions × S3 tactic target allocations)
  const driftReport = computeDrift(portfolio.positions, userContext.active_tactics);

  // Derived: constraint evaluation (strategy constraints × S1 portfolio state)
  const constraintEvaluation = await evaluateConstraints(
    strategyId,
    portfolio,
    container,
  );

  const context: TaskGenerationContext = {
    context_id: createId(),
    generation_run_id: generationRunId,
    user_id: userId,
    trigger,
    created_at: new Date().toISOString(),
    portfolio,
    market,
    user_context: userContext,
    constraint_evaluation: constraintEvaluation,
    drift_report: driftReport,
  };

  // Freeze the entire context tree — immutable from here on
  return deepFreeze(context);
}

// ── Constraint Evaluation ────────────────────────────────

async function evaluateConstraints(
  strategyId: string,
  portfolio: TaskGenerationContext['portfolio'],
  container: Container,
): Promise<ConstraintEvaluation> {
  const { strategyRepo } = container;

  // Read strategy constraints from latest version
  let riskTolerance: ConstraintEvaluation['risk_tolerance'] = 'moderate';
  let maxSinglePositionPct = PORTFOLIO_SINGLE_STOCK_ALERT_PCT;
  let maxSectorConcentrationPct = PORTFOLIO_SECTOR_ALERT_PCT;
  let minCashPct = PORTFOLIO_MIN_CASH_PCT;
  let restrictedAssets: string[] = [];

  try {
    const versions = await strategyRepo.findVersionsByStrategyId(strategyId);
    const latest = versions.sort((a, b) => b.version - a.version)[0];
    if (latest) {
      const constraints = (latest.constraints ?? {}) as Record<string, unknown>;
      const riskParams = (latest.riskParameters ?? {}) as Record<string, unknown>;

      const rt = String(riskParams.risk_tolerance ?? riskParams.riskTolerance ?? 'moderate');
      if (rt === 'conservative' || rt === 'moderate' || rt === 'aggressive') {
        riskTolerance = rt;
      }

      maxSinglePositionPct = parseFloat(String(constraints.max_single_position_pct ?? maxSinglePositionPct));
      maxSectorConcentrationPct = parseFloat(String(constraints.max_sector_concentration_pct ?? maxSectorConcentrationPct));
      minCashPct = parseFloat(String(constraints.min_cash_pct ?? minCashPct));
      restrictedAssets = (constraints.restricted_assets ?? []) as string[];
    }
  } catch {
    // Default constraints on error
  }

  // Evaluate violations against live portfolio
  const violations = computeViolations(
    portfolio,
    maxSinglePositionPct,
    maxSectorConcentrationPct,
    minCashPct,
    restrictedAssets,
  );

  return {
    risk_tolerance: riskTolerance,
    max_single_position_pct: maxSinglePositionPct,
    max_sector_concentration_pct: maxSectorConcentrationPct,
    min_cash_pct: minCashPct,
    restricted_assets: restrictedAssets,
    violations,
  };
}

function computeViolations(
  portfolio: TaskGenerationContext['portfolio'],
  maxSinglePct: number,
  maxSectorPct: number,
  minCashPct: number,
  restrictedAssets: string[],
): ConstraintViolationItem[] {
  const violations: ConstraintViolationItem[] = [];

  // Single position violations
  for (const pos of portfolio.positions) {
    if (pos.weight_pct > maxSinglePct) {
      const severity = classifySeverity(pos.weight_pct, maxSinglePct);
      violations.push({
        constraint_type: 'single_position',
        key: pos.symbol,
        current_value: pos.weight_pct,
        threshold_value: maxSinglePct,
        severity,
        description: `${pos.symbol} at ${pos.weight_pct}% exceeds ${maxSinglePct}% single position limit`,
      });
    }
  }

  // Sector concentration violations
  for (const [sector, weight] of Object.entries(portfolio.sector_weights)) {
    if (weight > maxSectorPct) {
      const severity = classifySeverity(weight, maxSectorPct);
      violations.push({
        constraint_type: 'sector_concentration',
        key: sector,
        current_value: weight,
        threshold_value: maxSectorPct,
        severity,
        description: `${sector} sector at ${weight}% exceeds ${maxSectorPct}% concentration limit`,
      });
    }
  }

  // Cash minimum violation
  if (portfolio.cash_pct < minCashPct) {
    const severity = portfolio.cash_pct < minCashPct * 0.5 ? 'violation' as const
      : portfolio.cash_pct < minCashPct * 0.8 ? 'warning' as const
      : 'approaching' as const;
    violations.push({
      constraint_type: 'cash_minimum',
      key: 'cash',
      current_value: portfolio.cash_pct,
      threshold_value: minCashPct,
      severity,
      description: `Cash at ${portfolio.cash_pct}% is below ${minCashPct}% minimum`,
    });
  }

  // Restricted asset violations
  for (const pos of portfolio.positions) {
    if (restrictedAssets.includes(pos.symbol)) {
      violations.push({
        constraint_type: 'restricted_asset',
        key: pos.symbol,
        current_value: pos.weight_pct,
        threshold_value: 0,
        severity: 'violation',
        description: `${pos.symbol} is on the restricted assets list`,
      });
    }
  }

  return violations;
}

function classifySeverity(
  currentValue: number,
  threshold: number,
): ConstraintViolationItem['severity'] {
  const overshoot = ((currentValue - threshold) / threshold) * 100;
  if (overshoot > 30) return 'violation';
  if (overshoot > 10) return 'warning';
  return 'approaching';
}

// ── Deep Freeze ──────────────────────────────────────────

function deepFreeze<T extends object>(obj: T): T {
  Object.freeze(obj);
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      deepFreeze(value as object);
    }
  }
  return obj;
}
