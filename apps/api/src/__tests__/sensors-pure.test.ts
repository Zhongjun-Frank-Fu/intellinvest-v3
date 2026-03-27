/**
 * Pure function tests for Round 2 Sensing modules.
 * No DB, no I/O — tests computeDrift, computeConcentrationFlags,
 * generateContextAwareTasks, and trigger evaluator logic.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { computeDrift, computeConcentrationFlags } from '../services/sensors/portfolio-sensor.js';
import {
  generateContextAwareTasks,
  type NewTaskSpec,
} from '../services/task-generator.js';
import {
  evaluateTrigger,
  clearAllCooldowns,
  resetCooldown,
} from '../services/sensors/trigger-evaluator.js';
import type {
  TaskGenerationContext,
  PositionDetail,
  TacticSummary,
  PortfolioStateSnapshot,
  MarketEnvironmentSnapshot,
  UserContextSnapshot,
  ConstraintEvaluation,
  DriftReport,
} from '@intellinvest/domain';

// ── Test Data Builders ──────────────────────────────────

function makePosition(overrides: Partial<PositionDetail> = {}): PositionDetail {
  return {
    symbol: 'AAPL',
    asset_type: 'stock',
    quantity: 10,
    cost_basis: 1500,
    market_value: 1800,
    weight_pct: 18,
    unrealized_pnl_pct: 20,
    ...overrides,
  };
}

function makeTactic(overrides: Partial<TacticSummary> = {}): TacticSummary {
  return {
    tactic_id: 'tac-1',
    tactic_type: 'rebalance',
    description: 'Rebalance portfolio',
    ...overrides,
  };
}

function makePortfolio(overrides: Partial<PortfolioStateSnapshot> = {}): PortfolioStateSnapshot {
  return {
    snapshot_id: 'snap-1',
    snapshot_time: '2026-03-25T10:00:00Z',
    portfolio_id: 'pf-1',
    total_value: 100000,
    cash_balance: 10000,
    cash_pct: 10,
    positions: [
      makePosition({ symbol: 'AAPL', weight_pct: 18 }),
      makePosition({ symbol: 'GOOGL', weight_pct: 25, asset_type: 'stock' }),
      makePosition({ symbol: 'BND', weight_pct: 15, asset_type: 'bond' }),
    ],
    sector_weights: { stock: 43, bond: 15 },
    concentration_flags: [],
    pnl_summary: { total_unrealized_pnl: 5000, total_unrealized_pnl_pct: 5.5 },
    position_changes: { added: [], removed: [], weight_changed: [], has_changes: false },
    ...overrides,
  };
}

function makeMarket(overrides: Partial<MarketEnvironmentSnapshot> = {}): MarketEnvironmentSnapshot {
  return {
    snapshot_id: 'mkt-1',
    snapshot_time: '2026-03-25T10:00:00Z',
    regime: 'normal',
    regime_changed: false,
    sentiment: { regime: 'neutral', fear_greed_index: 50, confidence: 0.7 },
    key_indices: {},
    relevant_signals: [],
    sector_heatmap: {},
    recent_news_digest: [],
    ...overrides,
  };
}

function makeUserContext(overrides: Partial<UserContextSnapshot> = {}): UserContextSnapshot {
  return {
    strategy_id: 'strat-1',
    active_tactics: [makeTactic()],
    open_tasks: [],
    pending_executions: [],
    completion_rate_7d: 0.8,
    recent_intents: [],
    preferences: { risk_tolerance: 'moderate' },
    ...overrides,
  };
}

function makeConstraints(overrides: Partial<ConstraintEvaluation> = {}): ConstraintEvaluation {
  return {
    risk_tolerance: 'moderate',
    max_single_position_pct: 15,
    max_sector_concentration_pct: 35,
    min_cash_pct: 5,
    restricted_assets: [],
    violations: [],
    ...overrides,
  };
}

function makeDriftReport(overrides: Partial<DriftReport> = {}): DriftReport {
  return {
    items: [],
    total_drift_score: 0,
    has_actionable_drift: false,
    ...overrides,
  };
}

function makeContext(overrides: Partial<TaskGenerationContext> = {}): TaskGenerationContext {
  return {
    context_id: 'ctx-1',
    generation_run_id: 'run-1',
    user_id: 'u-1',
    trigger: 'scheduled_refresh',
    created_at: '2026-03-25T10:00:00Z',
    portfolio: makePortfolio(),
    market: makeMarket(),
    user_context: makeUserContext(),
    constraint_evaluation: makeConstraints(),
    drift_report: makeDriftReport(),
    ...overrides,
  };
}

// ── computeDrift ─────────────────────────────────────────

describe('computeDrift', () => {
  it('returns empty report when no tactics have target allocations', () => {
    const positions = [makePosition({ symbol: 'AAPL', weight_pct: 20 })];
    const tactics = [makeTactic({ target_allocation: undefined })];

    const report = computeDrift(positions, tactics);

    expect(report.items).toHaveLength(0);
    expect(report.total_drift_score).toBe(0);
    expect(report.has_actionable_drift).toBe(false);
  });

  it('computes drift for positions vs target allocations', () => {
    const positions = [
      makePosition({ symbol: 'AAPL', weight_pct: 25 }),
      makePosition({ symbol: 'GOOGL', weight_pct: 10 }),
    ];
    const tactics = [
      makeTactic({
        tactic_id: 'tac-1',
        target_allocation: {
          AAPL: { target_pct: 20, min_pct: 15, max_pct: 25 },
          GOOGL: { target_pct: 15, min_pct: 10, max_pct: 20 },
        },
      }),
    ];

    const report = computeDrift(positions, tactics);

    expect(report.items).toHaveLength(2);
    const aapl = report.items.find(d => d.symbol === 'AAPL')!;
    expect(aapl.drift_pct).toBe(5); // 25 - 20
    expect(aapl.actionable).toBe(true); // >=5% threshold

    const googl = report.items.find(d => d.symbol === 'GOOGL')!;
    expect(googl.drift_pct).toBe(-5); // 10 - 15
    expect(googl.actionable).toBe(true);
  });

  it('marks small drift as non-actionable', () => {
    const positions = [makePosition({ symbol: 'AAPL', weight_pct: 21 })];
    const tactics = [
      makeTactic({
        target_allocation: { AAPL: { target_pct: 20, min_pct: 15, max_pct: 25 } },
      }),
    ];

    const report = computeDrift(positions, tactics);

    expect(report.items[0]!.drift_pct).toBe(1);
    expect(report.items[0]!.actionable).toBe(false);
    expect(report.has_actionable_drift).toBe(false);
  });

  it('computes RMS drift score', () => {
    const positions = [
      makePosition({ symbol: 'AAPL', weight_pct: 30 }),
      makePosition({ symbol: 'GOOGL', weight_pct: 5 }),
    ];
    const tactics = [
      makeTactic({
        target_allocation: {
          AAPL: { target_pct: 20, min_pct: 15, max_pct: 25 },
          GOOGL: { target_pct: 15, min_pct: 10, max_pct: 20 },
        },
      }),
    ];

    const report = computeDrift(positions, tactics);

    // RMS = sqrt((10² + (-10)²) / 2) = sqrt(100) = 10
    expect(report.total_drift_score).toBe(10);
    expect(report.has_actionable_drift).toBe(true);
  });

  it('handles missing positions gracefully (weight = 0)', () => {
    const positions: PositionDetail[] = []; // No positions
    const tactics = [
      makeTactic({
        target_allocation: { AAPL: { target_pct: 20, min_pct: 15, max_pct: 25 } },
      }),
    ];

    const report = computeDrift(positions, tactics);

    expect(report.items).toHaveLength(1);
    expect(report.items[0]!.current_weight_pct).toBe(0);
    expect(report.items[0]!.drift_pct).toBe(-20);
    expect(report.items[0]!.actionable).toBe(true);
  });
});

// ── computeConcentrationFlags ────────────────────────────

describe('computeConcentrationFlags', () => {
  it('flags single stock over threshold', () => {
    const positions = [makePosition({ symbol: 'TSLA', weight_pct: 20 })];
    const flags = computeConcentrationFlags(positions, {}, 10);

    expect(flags).toContain('single_stock_TSLA_over_15pct');
  });

  it('flags sector over threshold', () => {
    const flags = computeConcentrationFlags([], { tech: 40 }, 10);

    expect(flags).toContain('tech_exceeds_upper_band_35pct');
  });

  it('flags low cash', () => {
    const flags = computeConcentrationFlags([], {}, 3);

    expect(flags).toContain('cash_below_min_5pct');
  });

  it('returns no flags when all within limits', () => {
    const positions = [makePosition({ symbol: 'AAPL', weight_pct: 10 })];
    const flags = computeConcentrationFlags(positions, { stock: 30 }, 10);

    expect(flags).toHaveLength(0);
  });
});

// ── generateContextAwareTasks ────────────────────────────

describe('generateContextAwareTasks', () => {
  const today = '2026-03-25';

  it('returns empty when context has no actionable signals', () => {
    const ctx = makeContext();
    const result = generateContextAwareTasks(ctx, today);

    expect(result.tasks).toHaveLength(0);
    expect(result.reasons).toHaveLength(0);
  });

  it('generates drift rebalance tasks for actionable drift', () => {
    const ctx = makeContext({
      drift_report: {
        items: [
          {
            symbol: 'AAPL',
            tactic_id: 'tac-1',
            target_weight_pct: 20,
            current_weight_pct: 30,
            drift_pct: 10,
            actionable: true,
          },
          {
            symbol: 'GOOGL',
            tactic_id: 'tac-1',
            target_weight_pct: 15,
            current_weight_pct: 8,
            drift_pct: -7,
            actionable: true,
          },
        ],
        total_drift_score: 8.6,
        has_actionable_drift: true,
      },
    });

    const result = generateContextAwareTasks(ctx, today);

    expect(result.tasks.length).toBeGreaterThanOrEqual(2);
    expect(result.tasks[0]!.actionType).toBe('rebalance');
    expect(result.tasks[0]!.targetAsset).toBe('AAPL');
    // drift of exactly 10 → 'should' (must requires >10)
    expect(result.tasks[0]!.category).toBe('should');
    expect(result.tasks[1]!.category).toBe('should');
    expect(result.reasons.some(r => r.includes('Drift'))).toBe(true);
  });

  it('generates constraint violation alert tasks', () => {
    const ctx = makeContext({
      constraint_evaluation: makeConstraints({
        violations: [
          {
            constraint_type: 'single_position',
            key: 'TSLA',
            current_value: 22,
            threshold_value: 15,
            severity: 'violation',
            description: 'TSLA at 22% exceeds 15% single position limit',
          },
        ],
      }),
    });

    const result = generateContextAwareTasks(ctx, today);

    expect(result.tasks.length).toBe(1);
    expect(result.tasks[0]!.title).toContain('Risk Alert');
    expect(result.tasks[0]!.targetAsset).toBe('TSLA');
    expect(result.tasks[0]!.category).toBe('must');
    expect(result.reasons.some(r => r.includes('Violations'))).toBe(true);
  });

  it('generates regime change task when regime changed', () => {
    const ctx = makeContext({
      market: makeMarket({
        regime: 'high_vol',
        regime_changed: true,
        previous_regime: 'normal',
      }),
    });

    const result = generateContextAwareTasks(ctx, today);

    expect(result.tasks.length).toBe(1);
    expect(result.tasks[0]!.title).toContain('Market Regime Change');
    expect(result.tasks[0]!.actionType).toBe('alert'); // high_vol = crisis-level
    expect(result.tasks[0]!.category).toBe('must');
    expect(result.reasons.some(r => r.includes('Regime'))).toBe(true);
  });

  it('generates signal-based research tasks for high-relevance signals', () => {
    const ctx = makeContext({
      market: makeMarket({
        relevant_signals: [
          {
            signal_id: 'tech_overbought_AAPL',
            signal_type: 'technical_breakout',
            summary: 'AAPL RSI at 82 — overbought',
            relevance_score: 0.9,
          },
          {
            signal_id: 'econ_cpi_2026-03-24',
            signal_type: 'economic_event',
            summary: 'CPI data released',
            relevance_score: 0.9,
          },
        ],
      }),
    });

    const result = generateContextAwareTasks(ctx, today);

    expect(result.tasks.length).toBe(2);
    expect(result.tasks[0]!.title).toContain('Signal');
    expect(result.tasks[0]!.targetAsset).toBe('AAPL'); // extracted from signal_id
    expect(result.reasons.some(r => r.includes('Signals'))).toBe(true);
  });

  it('suppresses signal tasks when completion rate is low', () => {
    const ctx = makeContext({
      user_context: makeUserContext({ completion_rate_7d: 0.3 }), // below 0.4 threshold
      market: makeMarket({
        relevant_signals: [
          {
            signal_id: 'tech_overbought_AAPL',
            signal_type: 'technical_breakout',
            summary: 'AAPL RSI at 82',
            relevance_score: 0.9,
          },
        ],
      }),
    });

    const result = generateContextAwareTasks(ctx, today);

    // Signal tasks should be suppressed
    expect(result.tasks.filter(t => t.title.includes('Signal'))).toHaveLength(0);
  });

  it('halves drift tasks when completion rate is low', () => {
    const driftItems = Array.from({ length: 6 }, (_, i) => ({
      symbol: `SYM${i}`,
      tactic_id: 'tac-1',
      target_weight_pct: 10,
      current_weight_pct: 20,
      drift_pct: 10,
      actionable: true,
    }));

    const ctx = makeContext({
      user_context: makeUserContext({ completion_rate_7d: 0.3 }),
      drift_report: {
        items: driftItems,
        total_drift_score: 10,
        has_actionable_drift: true,
      },
    });

    const result = generateContextAwareTasks(ctx, today);

    // CONTEXT_MAX_DRIFT_TASKS=5, halved = ceil(5/2)=3
    const driftTasks = result.tasks.filter(t => t.actionType === 'rebalance');
    expect(driftTasks.length).toBeLessThanOrEqual(3);
  });

  it('always generates violation tasks even when completion is low', () => {
    const ctx = makeContext({
      user_context: makeUserContext({ completion_rate_7d: 0.2 }),
      constraint_evaluation: makeConstraints({
        violations: [
          {
            constraint_type: 'restricted_asset',
            key: 'WEED',
            current_value: 5,
            threshold_value: 0,
            severity: 'violation',
            description: 'WEED is on restricted list',
          },
        ],
      }),
    });

    const result = generateContextAwareTasks(ctx, today);

    expect(result.tasks.length).toBe(1);
    expect(result.tasks[0]!.category).toBe('must');
  });

  it('combines multiple rule categories in one run', () => {
    const ctx = makeContext({
      drift_report: {
        items: [{
          symbol: 'AAPL', tactic_id: 'tac-1',
          target_weight_pct: 20, current_weight_pct: 30,
          drift_pct: 10, actionable: true,
        }],
        total_drift_score: 10,
        has_actionable_drift: true,
      },
      constraint_evaluation: makeConstraints({
        violations: [{
          constraint_type: 'cash_minimum',
          key: 'cash', current_value: 2, threshold_value: 5,
          severity: 'warning',
          description: 'Cash at 2% below 5%',
        }],
      }),
      market: makeMarket({
        regime: 'crisis',
        regime_changed: true,
        previous_regime: 'normal',
      }),
    });

    const result = generateContextAwareTasks(ctx, today);

    // Should have drift + violation + regime tasks
    expect(result.tasks.length).toBeGreaterThanOrEqual(3);
    expect(result.reasons.length).toBeGreaterThanOrEqual(3);
  });
});

// ── Trigger Evaluator ────────────────────────────────────

describe('evaluateTrigger', () => {
  // We need a minimal container mock for feature flag check
  const mockContainer = {
    featureFlagRepo: {
      getFlag: async () => null, // No flag = enabled
    },
  } as any;

  beforeEach(() => {
    clearAllCooldowns();
  });

  it('maps known events to generation triggers', async () => {
    const result = await evaluateTrigger(
      { userId: 'u-1', eventType: 'portfolio.updated' },
      mockContainer,
    );

    expect(result.should_fire).toBe(true);
    expect(result.trigger).toBe('portfolio_change');
  });

  it('rejects unknown event types', async () => {
    const result = await evaluateTrigger(
      { userId: 'u-1', eventType: 'unknown.event' },
      mockContainer,
    );

    expect(result.should_fire).toBe(false);
    expect(result.reason).toContain('Unknown event type');
  });

  it('enforces cooldown between triggers', async () => {
    // First call — should fire
    const first = await evaluateTrigger(
      { userId: 'u-1', eventType: 'portfolio.updated' },
      mockContainer,
    );
    expect(first.should_fire).toBe(true);

    // Second call immediately — should be on cooldown
    const second = await evaluateTrigger(
      { userId: 'u-1', eventType: 'portfolio.updated' },
      mockContainer,
    );
    expect(second.should_fire).toBe(false);
    expect(second.reason).toContain('cooldown');
  });

  it('allows different triggers for same user without cooldown', async () => {
    await evaluateTrigger(
      { userId: 'u-1', eventType: 'portfolio.updated' },
      mockContainer,
    );

    const result = await evaluateTrigger(
      { userId: 'u-1', eventType: 'market.regime.changed' },
      mockContainer,
    );
    expect(result.should_fire).toBe(true);
    expect(result.trigger).toBe('market_event');
  });

  it('allows different users without shared cooldown', async () => {
    await evaluateTrigger(
      { userId: 'u-1', eventType: 'portfolio.updated' },
      mockContainer,
    );

    const result = await evaluateTrigger(
      { userId: 'u-2', eventType: 'portfolio.updated' },
      mockContainer,
    );
    expect(result.should_fire).toBe(true);
  });

  it('respects force flag to skip cooldown', async () => {
    await evaluateTrigger(
      { userId: 'u-1', eventType: 'portfolio.updated' },
      mockContainer,
    );

    const result = await evaluateTrigger(
      { userId: 'u-1', eventType: 'portfolio.updated', force: true },
      mockContainer,
    );
    expect(result.should_fire).toBe(true);
  });

  it('blocks when feature flag disables generation', async () => {
    const disabledContainer = {
      featureFlagRepo: {
        getFlag: async () => ({ enabled: false, metadata: null }),
      },
    } as any;

    const result = await evaluateTrigger(
      { userId: 'u-1', eventType: 'portfolio.updated' },
      disabledContainer,
    );

    expect(result.should_fire).toBe(false);
    expect(result.reason).toContain('feature flag');
  });

  it('respects feature flag allowlist', async () => {
    const allowlistContainer = {
      featureFlagRepo: {
        getFlag: async () => ({
          enabled: true,
          metadata: { allowlist: ['u-allowed'] },
        }),
      },
    } as any;

    const blocked = await evaluateTrigger(
      { userId: 'u-blocked', eventType: 'portfolio.updated' },
      allowlistContainer,
    );
    expect(blocked.should_fire).toBe(false);

    const allowed = await evaluateTrigger(
      { userId: 'u-allowed', eventType: 'portfolio.updated' },
      allowlistContainer,
    );
    expect(allowed.should_fire).toBe(true);
  });

  it('maps all strategy events correctly', async () => {
    for (const [event, expected] of [
      ['strategy.activated', 'strategy_changed'],
      ['strategy.version.created', 'strategy_changed'],
      ['goal.updated', 'goal_changed'],
      ['market.snapshot.created', 'market_event'],
      ['cron.daily.tasks', 'scheduled_refresh'],
      ['manual.recompute', 'manual_recompute'],
    ] as const) {
      clearAllCooldowns();
      const result = await evaluateTrigger(
        { userId: 'u-map', eventType: event },
        mockContainer,
      );
      expect(result.trigger).toBe(expected);
    }
  });
});
