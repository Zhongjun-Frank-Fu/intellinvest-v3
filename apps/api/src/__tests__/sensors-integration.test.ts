/**
 * Integration tests for Round 2 Sensing modules.
 * Uses in-memory SQLite with full schema to test S1, S2, S3, S5.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';
import type { Container } from '../container.js';
import { sensePortfolioState } from '../services/sensors/portfolio-sensor.js';
import { senseMarketEnvironment } from '../services/sensors/market-sensor.js';
import { senseUserContext } from '../services/sensors/user-context-sensor.js';
import { buildTaskGenerationContext } from '../services/sensors/snapshot-manager.js';

describe('Sensing Layer Integration', () => {
  let app: FastifyInstance;
  let container: Container;
  let userId: string;
  const strategyId = 'strat-sense-1';
  const strategyVersionId = 'sv-sense-1';
  const tacticId = 'tac-sense-1';
  const portfolioId = 'pf-sense-1';

  beforeAll(async () => {
    ({ app, container } = await createFullTestApp());
    const result = await registerAndLogin(app, 'sensor@test.com', 'securepass12345');
    userId = result.user.id;

    const { db } = container;

    // Seed: goal
    await db.run(sql`
      INSERT INTO user_goals (id, user_id, title, description, target_amount, target_date, priority, status)
      VALUES ('goal-s1', ${userId}, 'Retirement Fund', 'Save for retirement', '500000', '2040-01-01', 1, 'active')
    `);

    // Seed: strategy + version
    await db.run(sql`
      INSERT INTO strategies (id, user_id, goal_id, name, status)
      VALUES (${strategyId}, ${userId}, 'goal-s1', 'Growth Strategy', 'active')
    `);
    await db.run(sql`
      INSERT INTO strategy_versions (id, strategy_id, version, methodology, asset_allocation, risk_parameters, constraints)
      VALUES (${strategyVersionId}, ${strategyId}, 1, 'Long-term growth',
        '{"AAPL":20,"GOOGL":15,"BND":30,"CASH":35}',
        '{"risk_tolerance":"moderate"}',
        '{"max_single_position_pct":15,"max_sector_concentration_pct":35,"min_cash_pct":5,"restricted_assets":["WEED"]}')
    `);

    // Seed: tactic with target allocation
    await db.run(sql`
      INSERT INTO tactics (id, strategy_version_id, title, description, action_type, frequency, priority, status, target_asset, parameters)
      VALUES (${tacticId}, ${strategyVersionId}, 'Core Holdings', 'Maintain core positions',
        'rebalance', 'weekly', 2, 'active', null,
        '{"target_allocation":{"AAPL":{"target_pct":20,"min_pct":15,"max_pct":25},"GOOGL":{"target_pct":15,"min_pct":10,"max_pct":20}}}')
    `);

    // Seed: portfolio with positions
    await db.run(sql`
      INSERT INTO portfolios (id, user_id, name, portfolio_type, initial_cash, linked_strategy_id, status)
      VALUES (${portfolioId}, ${userId}, 'Main Portfolio', 'paper', '10000', ${strategyId}, 'active')
    `);
    await db.run(sql`
      INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value, current_price)
      VALUES ('pos-aapl', ${portfolioId}, 'AAPL', 'stock', '50', '7500', '9000', '180')
    `);
    await db.run(sql`
      INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value, current_price)
      VALUES ('pos-googl', ${portfolioId}, 'GOOGL', 'stock', '20', '5000', '6000', '300')
    `);
    await db.run(sql`
      INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value, current_price)
      VALUES ('pos-bnd', ${portfolioId}, 'BND', 'bond', '100', '10000', '10000', '100')
    `);

    // Seed: market snapshot
    await db.run(sql`
      INSERT INTO market_snapshots (id, snapshot_date, snapshot_time, indices, trend_bias, volatility_regime, key_drivers, source)
      VALUES ('ms-1', '2026-03-25', '10:00:00', '{"SP500":{"value":5200,"change_1d_pct":0.5}}', 'bullish', 'normal', '[]', 'fmp')
    `);

    // Seed: sentiment
    await db.run(sql`
      INSERT INTO sentiment_snapshots (id, snapshot_date, sentiment_regime, fear_greed_index, confidence, data_sources)
      VALUES ('sent-1', '2026-03-25', 'greed', 72, '0.85', '["cnn"]')
    `);

    // Seed: news
    await db.run(sql`
      INSERT INTO news_items (id, title, source_name, source_url, published_at, relevance_score, symbols, sentiment)
      VALUES ('news-1', 'AAPL beats earnings', 'Reuters', 'https://example.com', '2026-03-25T08:00:00Z', '0.9', '["AAPL"]', 'positive')
    `);

    // Seed: execution intent
    await db.run(sql`
      INSERT INTO execution_intents (id, user_id, portfolio_id, intent_type, symbol, quantity, risk_level, risk_warnings, status, proposed_by)
      VALUES ('ei-1', ${userId}, ${portfolioId}, 'buy', 'MSFT', '10', 'low', '[]', 'proposed', 'system')
    `);

    // Seed: user settings
    await db.run(sql`
      INSERT INTO user_settings (id, user_id, language)
      VALUES ('us-1', ${userId}, 'en')
    `);
  });

  afterAll(async () => {
    await app.close();
  });

  // ── S1: Portfolio Sensor ─────────────────────────────

  describe('S1: sensePortfolioState', () => {
    it('returns portfolio snapshot with positions and weights', async () => {
      const snapshot = await sensePortfolioState(userId, strategyId, container);

      expect(snapshot.portfolio_id).toBe(portfolioId);
      expect(snapshot.total_value).toBeGreaterThan(0);
      expect(snapshot.cash_balance).toBe(10000);
      expect(snapshot.positions.length).toBeGreaterThanOrEqual(3);

      const aapl = snapshot.positions.find(p => p.symbol === 'AAPL');
      expect(aapl).toBeDefined();
      expect(aapl!.market_value).toBe(9000);
      expect(aapl!.weight_pct).toBeGreaterThan(0);
    });

    it('computes sector weights', async () => {
      const snapshot = await sensePortfolioState(userId, strategyId, container);

      expect(snapshot.sector_weights).toHaveProperty('stock');
      expect(snapshot.sector_weights).toHaveProperty('bond');
    });

    it('computes P&L summary', async () => {
      const snapshot = await sensePortfolioState(userId, strategyId, container);

      expect(snapshot.pnl_summary.total_unrealized_pnl).toBeDefined();
      expect(snapshot.pnl_summary.best_performer).toBeDefined();
      expect(snapshot.pnl_summary.worst_performer).toBeDefined();
    });

    it('returns empty snapshot when no portfolio exists', async () => {
      const snapshot = await sensePortfolioState('nonexistent-user', strategyId, container);

      expect(snapshot.snapshot_id).toBe('no_portfolio');
      expect(snapshot.positions).toHaveLength(0);
    });
  });

  // ── S2: Market Sensor ────────────────────────────────

  describe('S2: senseMarketEnvironment', () => {
    it('returns market snapshot with indices and sentiment', async () => {
      const snapshot = await senseMarketEnvironment(['AAPL', 'GOOGL'], container);

      expect(snapshot.snapshot_id).toBeTruthy();
      expect(snapshot.regime).toBe('normal');
      expect(snapshot.sentiment.regime).toBe('greed');
      expect(snapshot.sentiment.fear_greed_index).toBe(72);
    });

    it('returns news digest', async () => {
      const snapshot = await senseMarketEnvironment(['AAPL'], container);

      expect(snapshot.recent_news_digest.length).toBeGreaterThanOrEqual(1);
      expect(snapshot.recent_news_digest[0]!.headline).toBe('AAPL beats earnings');
    });

    it('returns empty snapshot when no market data exists', async () => {
      // Delete market data temporarily
      const { db } = container;
      await db.run(sql`DELETE FROM market_snapshots`);

      const snapshot = await senseMarketEnvironment([], container);

      expect(snapshot.snapshot_id).toBe('no_market_data');
      expect(snapshot.regime).toBe('normal');

      // Restore
      await db.run(sql`
        INSERT INTO market_snapshots (id, snapshot_date, snapshot_time, indices, trend_bias, volatility_regime, key_drivers, source)
        VALUES ('ms-1', '2026-03-25', '10:00:00', '{"SP500":{"value":5200,"change_1d_pct":0.5}}', 'bullish', 'normal', '[]', 'fmp')
      `);
    });
  });

  // ── S3: User Context Sensor ──────────────────────────

  describe('S3: senseUserContext', () => {
    it('returns user context with goal and strategy summaries', async () => {
      const ctx = await senseUserContext(userId, strategyId, container);

      expect(ctx.strategy_id).toBe(strategyId);
      expect(ctx.goal_summary).toContain('Retirement Fund');
      expect(ctx.strategy_summary).toContain('Growth Strategy');
    });

    it('returns active tactics', async () => {
      const ctx = await senseUserContext(userId, strategyId, container);

      expect(ctx.active_tactics.length).toBeGreaterThanOrEqual(1);
      const tactic = ctx.active_tactics[0]!;
      expect(tactic.tactic_id).toBe(tacticId);
      expect(tactic.tactic_type).toBe('rebalance');
    });

    it('returns pending executions', async () => {
      const ctx = await senseUserContext(userId, strategyId, container);

      expect(ctx.pending_executions.length).toBeGreaterThanOrEqual(1);
      expect(ctx.pending_executions[0]!.symbol).toBe('MSFT');
    });

    it('returns preferences with risk tolerance from strategy', async () => {
      const ctx = await senseUserContext(userId, strategyId, container);

      expect(ctx.preferences.risk_tolerance).toBe('moderate');
      expect(ctx.preferences.language).toBe('en');
    });

    it('returns completion rate (1.0 when no tasks exist)', async () => {
      const ctx = await senseUserContext(userId, strategyId, container);

      // No daily tasks seeded = default 1.0
      expect(ctx.completion_rate_7d).toBe(1.0);
    });
  });

  // ── S5: Snapshot Manager ─────────────────────────────

  describe('S5: buildTaskGenerationContext', () => {
    it('assembles frozen context from all sensors', async () => {
      const context = await buildTaskGenerationContext(
        {
          userId,
          strategyId,
          generationRunId: 'test-run-1',
          trigger: 'manual_recompute',
        },
        container,
      );

      // Verify structure
      expect(context.context_id).toBeTruthy();
      expect(context.generation_run_id).toBe('test-run-1');
      expect(context.user_id).toBe(userId);
      expect(context.trigger).toBe('manual_recompute');

      // S1
      expect(context.portfolio.portfolio_id).toBe(portfolioId);
      expect(context.portfolio.positions.length).toBeGreaterThanOrEqual(3);

      // S2
      expect(context.market.regime).toBe('normal');

      // S3
      expect(context.user_context.strategy_id).toBe(strategyId);
      expect(context.user_context.active_tactics.length).toBeGreaterThanOrEqual(1);

      // Derived: drift
      expect(context.drift_report).toBeDefined();
      expect(context.drift_report.items.length).toBeGreaterThanOrEqual(0);

      // Derived: constraints
      expect(context.constraint_evaluation).toBeDefined();
      expect(context.constraint_evaluation.risk_tolerance).toBe('moderate');
      expect(context.constraint_evaluation.max_single_position_pct).toBe(15);
    });

    it('returns frozen (immutable) context', async () => {
      const context = await buildTaskGenerationContext(
        {
          userId,
          strategyId,
          generationRunId: 'test-run-2',
          trigger: 'scheduled_refresh',
        },
        container,
      );

      expect(Object.isFrozen(context)).toBe(true);
      expect(Object.isFrozen(context.portfolio)).toBe(true);
      expect(Object.isFrozen(context.market)).toBe(true);
      expect(Object.isFrozen(context.user_context)).toBe(true);

      // Attempting to mutate should throw in strict mode / be silently ignored
      expect(() => {
        (context as any).user_id = 'hacked';
      }).toThrow();
    });

    it('evaluates constraint violations against portfolio', async () => {
      const context = await buildTaskGenerationContext(
        {
          userId,
          strategyId,
          generationRunId: 'test-run-3',
          trigger: 'manual_recompute',
        },
        container,
      );

      // With our test data (AAPL ~25.7%, GOOGL ~17.1%, BND ~28.6%, cash ~28.6%):
      // AAPL exceeds 15% single position limit → should have a violation
      const singlePosViolations = context.constraint_evaluation.violations
        .filter(v => v.constraint_type === 'single_position');

      // At least AAPL should be flagged (market_value 9000 / total ~35000 = ~25%)
      expect(singlePosViolations.length).toBeGreaterThanOrEqual(1);
    });

    it('computes drift report from positions vs tactic targets', async () => {
      const context = await buildTaskGenerationContext(
        {
          userId,
          strategyId,
          generationRunId: 'test-run-4',
          trigger: 'manual_recompute',
        },
        container,
      );

      // Tactic has target_allocation for AAPL (20%) and GOOGL (15%)
      // Actual weights differ → should produce drift items
      const aaplDrift = context.drift_report.items.find(d => d.symbol === 'AAPL');
      const googlDrift = context.drift_report.items.find(d => d.symbol === 'GOOGL');

      expect(aaplDrift).toBeDefined();
      expect(googlDrift).toBeDefined();
      expect(aaplDrift!.tactic_id).toBe(tacticId);
    });
  });
});
